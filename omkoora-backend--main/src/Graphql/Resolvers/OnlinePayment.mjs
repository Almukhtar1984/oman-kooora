import { ApolloError } from 'apollo-server-express';

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { testKeys } from "../../Config/paymob.mjs";
import { Club, PaymentGatewayAccount, PaymentGatewayEvent, RequestPayment } from '../../Models/index.mjs';
import { callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import { assertRole, forbid, SUPER_ADMIN, TEAM } from "../../Helpers/accessScope.mjs";
import { claimName } from "../../Helpers/clubFees.mjs";
import {
    accountKeys, activeAccount, findTeamTransaction, inquire, missingKeys, redirectionUrl, startPayment, webhookUrl,
} from "../../Helpers/onlinePayments.mjs";
import { keyProblem, lastFour, MODES, normalizeIntegrationId, PROVIDER } from "../../Helpers/paymob.mjs";
import {
    accountForClaim, changedKeysPatch, keyChange, OWNER_PLATFORM, PLATFORM_IDS, platformAccountId,
} from "../../Helpers/paymentAccounts.mjs";
import { PAYMENT_WAITING } from "../../Helpers/clubFees.mjs";
import { decryptSecret, encryptSecret, isEncryptionConfigured } from "../../Helpers/Secrets.mjs";

// حارسا الدور من accessScope.mjs، كبقية الكتابات.
const requireSuperAdmin = (context) => {
    if (!context?.isAuth || !context?.user) throw new ApolloError("يلزم تسجيل الدخول", "AUTH_REQUIRED");
    assertRole(context, [SUPER_ADMIN], "إعدادات الدفع للسوبر أدمن وحده");
};

/**
 * الدفع من حساب الفريق وحده — وحساباته الفرعية — لمطالبات فريقه: لا النادي ولا السوبر
 * أدمن يدفع عنه. والمطالبة نفسها تُقاس على فريقه في canPayOnline.
 */
const requireTeam = async (context) => {
    const message = "الدفع الإلكتروني من حساب الفريق";
    if (!context?.isAuth || String(context?.user?.role) !== TEAM) forbid(message, "FORBIDDEN_PAYMENT");
    return (await callerTeamId(context)) || forbid(message, "FORBIDDEN_PAYMENT");
};

const requireMode = (mode) => {
    if (!MODES.includes(mode)) throw new ApolloError("وضعٌ غير معروف", "MODE_INVALID");
    return mode;
};

const accountOf = (mode) => PaymentGatewayAccount.findByPk(platformAccountId(mode));

// حساب المنصة لا يقبض مالاً حقيقياً (2026-12-27): «دون مرور الأموال عبر حساب منصة
// الطموح». فوضعه الحقيقي لا تُحفظ له مفاتيح ولا يُفعَّل — المال إلى حساب كل جهة
// (Helpers/paymentAccounts.mjs). ويبقى وضعه التجريبي لتجربة نادٍ بلا مال.
const PLATFORM_LIVE_OFF = {
    code: "PLATFORM_LIVE_OFF",
    message: "الوضع الحقيقي لحساب المنصة موقوف: المال يُدفع إلى حساب النادي أو الفريق مباشرة، ولا يمرّ بحساب المنصة",
};
const refusePlatformLive = (mode) => {
    if (mode === "live") throw new ApolloError(PLATFORM_LIVE_OFF.message, PLATFORM_LIVE_OFF.code);
};

/** الحساب الذي تُدفع إليه هذه المطالبة، أو null — سؤالٌ واحد لكل نادٍ في الطلب الواحد. */
const accountFor = (context, claim) => {
    const cache = context.__onlinePayable || (context.__onlinePayable = new Map());
    const key = String(claim.id_club ?? "");
    if (!cache.has(key)) cache.set(key, accountForClaim(claim).catch(() => null));
    return cache.get(key);
};

const ENCRYPTED = ["secret_key", "hmac_secret", "api_key"];
const KEY_FIELDS = ["secret_key", "public_key", "hmac_secret", "api_key"];

const storedKey = (account, field) => {
    const value = account?.[field];
    return { stored: Boolean(value), last4: lastFour(ENCRYPTED.includes(field) ? decryptSecret(value) : value) };
};

const accountView = (mode, account) => ({
    mode,
    active: Boolean(account?.active),
    missing: missingKeys(account),
    ...Object.fromEntries(KEY_FIELDS.map((field) => [field, storedKey(account, field)])),
    integration_card: account?.integration_card || null,
    integration_omannet: account?.integration_omannet || null,
    id_club: account?.id_club || null,
});

const paymentView = async (tx) => {
    if (!tx) return null;
    const claim = await RequestPayment.findByPk(tx.id_payment, { paranoid: false });
    return {
        id: tx.id,
        status: tx.status,
        amount: Number(tx.amount),
        label: claim ? claimName(claim.fee_type) : null,
        gateway_txn_id: tx.gateway_txn_id || null,
        paid_at: tx.paid_at || null,
        test: tx.mode === "test",
        unapplied: tx.attention === "claim_not_waiting",
    };
};

/** خطأٌ متوقّع يصل بنصّه، وغيره يُسجَّل ويُقال عنه نصٌّ عام. */
const guarded = async (name, work) => {
    try {
        return await work();
    } catch (error) {
        if (error instanceof ApolloError) throw error;
        logger.error(`OnlinePayment.${name}: ${error?.message || error}`);
        throw new ApolloError("تعذّر تنفيذ العملية — حاول بعد قليل", "ONLINE_PAYMENT_FAILED");
    }
};

export const resolvers = {
    RequestPayment: {
        // زرّ «ادفع إلكترونياً» لهذه المطالبة: تنتظر الدفع، وناديها ربط حساباً مفعّلاً.
        online_payable: async (claim, args, context) => {
            if (claim?.status !== PAYMENT_WAITING) return false;
            return Boolean(await accountFor(context || {}, claim));
        },
        // حساب النادي في الوضع التجريبي: الزرّ يقول «تجريبي — بلا مال» (مراجعة 2026-12-27).
        online_test: async (claim, args, context) => {
            if (claim?.status !== PAYMENT_WAITING) return false;
            return (await accountFor(context || {}, claim))?.mode === "test";
        },
    },

    Query: {
        onlinePaymentAvailable: async (obj, args, context) => {
            // تعذّر السؤال يُخفي الزرّ ولا يُسقط صفحة المدفوعات: الإيصال باقٍ.
            try {
                return Boolean(await callerTeamId(context)) && Boolean(await activeAccount(await callerClubId(context)));
            } catch (error) {
                logger.error(`OnlinePayment.onlinePaymentAvailable: ${error?.message || error}`);
                return false;
            }
        },

        onlinePayment: (obj, { ref }, context) => guarded("onlinePayment", async () =>
            paymentView(await findTeamTransaction(ref, await requireTeam(context)))),

        paymentGateway: (obj, args, context) => guarded("paymentGateway", async () => {
            requireSuperAdmin(context);
            const [accounts, last] = await Promise.all([
                Promise.all(MODES.map(accountOf)),
                PaymentGatewayEvent.findOne({ where: { source: "webhook" }, order: [["createdAt", "DESC"]] }),
            ]);
            return {
                platform_live_off: true,
                webhook_url: webhookUrl(),
                redirection_url: redirectionUrl(),
                accounts: MODES.map((mode, index) => accountView(mode, accounts[index])),
                last_event_at: last?.createdAt || null,
                last_event_verified: last ? Boolean(last.verified) : null,
            };
        }),
    },

    Mutation: {
        startOnlinePayment: (obj, { idPayment }, context) => guarded("startOnlinePayment", async () => startPayment({
            idPayment,
            idTeam: await requireTeam(context),
            idUser: context.user.id,
            origin: context.origin,
        })),

        refreshOnlinePayment: (obj, { ref }, context) => guarded("refreshOnlinePayment", async () => {
            const idTeam = await requireTeam(context);
            const tx = await findTeamTransaction(ref, idTeam);
            if (!tx) return null;
            await inquire(tx);
            return paymentView(await findTeamTransaction(tx.id, idTeam));
        }),

        savePaymentGateway: (obj, { content }, context) => guarded("savePaymentGateway", async () => {
            requireSuperAdmin(context);
            const mode = requireMode(content.mode);
            refusePlatformLive(mode);
            if (!isEncryptionConfigured()) {
                throw new ApolloError("مفتاح التشفير غير مضبوط على الخادم — لا تُحفظ المفاتيح بلا تشفير", "ENCRYPTION_NOT_CONFIGURED");
            }

            const patch = {};
            for (const field of KEY_FIELDS) {
                const value = String(content[field] ?? "").trim();
                if (!value) continue;             // لم يُكتب: يبقى المحفوظ
                const problem = keyProblem(field, value, mode);
                if (problem) throw new ApolloError(problem, "KEY_INVALID", { field });
                patch[field] = ENCRYPTED.includes(field) ? encryptSecret(value) : value;
            }
            for (const field of ["integration_card", "integration_omannet"]) {
                if (content[field] === undefined || content[field] === null) continue;
                const value = normalizeIntegrationId(content[field]);
                if (value === undefined) throw new ApolloError("رقم التكامل أرقامٌ فقط", "INTEGRATION_INVALID", { field });
                patch[field] = value;
            }
            if (content.id_club !== undefined && content.id_club !== null) {
                patch.id_club = String(content.id_club).trim() || null;
                if (patch.id_club && !(await Club.findByPk(patch.id_club))) throw new ApolloError("النادي غير موجود", "CLUB_NOT_FOUND");
            }
            if (!Object.keys(patch).length) throw new ApolloError("لم تُدخل شيئاً يُحفظ", "NOTHING_TO_SAVE");
            patch.id_updated_by = context.user.id || null;

            const account = await accountOf(mode) || await PaymentGatewayAccount.create({
                id: platformAccountId(mode), provider: PROVIDER, mode, owner_type: OWNER_PLATFORM, active: false,
            });
            if (keyChange(account, patch).any) Object.assign(patch, changedKeysPatch());
            // حسابٌ مفعّل لا يُترك ناقصاً: محو رقم التكامل الوحيد يُسقط زرّ الدفع بصمت.
            const missing = missingKeys({ ...account.get({ plain: true }), ...patch });
            if (account.active && missing.length) {
                throw new ApolloError(`هذا الوضع مفعّل ولا يُترك بلا ${missing.join(" و")} — أوقفه أولاً`, "ACCOUNT_INCOMPLETE");
            }
            await account.update(patch);
            return { status: true, message: "حُفظت الإعدادات" };
        }),

        setPaymentGatewayActive: (obj, { mode, active }, context) => guarded("setPaymentGatewayActive", async () => {
            requireSuperAdmin(context);
            const account = await accountOf(requireMode(mode));
            if (!active) {
                if (account) await account.update({ active: false, id_updated_by: context.user.id || null });
                return { status: true, message: "أُوقف الدفع الإلكتروني — يبقى رفع الإيصال" };
            }
            refusePlatformLive(mode);
            const missing = missingKeys(account);
            if (missing.length) throw new ApolloError(`أكمل أولاً: ${missing.join("، ")}`, "ACCOUNT_INCOMPLETE");
            // المفعّل واحد: تشغيل وضعٍ يوقف الآخر في المعاملة نفسها.
            await DB.transaction(async (transaction) => {
                await PaymentGatewayAccount.update({ active: false }, { where: { id: PLATFORM_IDS }, transaction });
                await account.update({ active: true, id_updated_by: context.user.id || null }, { transaction });
            });
            return {
                status: true,
                message: "فُعّل الوضع التجريبي — زرّ «ادفع إلكترونياً» (بلا مال) يظهر "
                    + (account.id_club ? "لفرق النادي المختار وحده" : "لكل الفرق")
                    + "، ما لم يربط ناديهم حسابه",
            };
        }),

        testPaymentGateway: (obj, { mode }, context) => guarded("testPaymentGateway", async () => {
            requireSuperAdmin(context);
            const account = await accountOf(requireMode(mode));
            const { secretKey, apiKey } = accountKeys(account);
            if (!secretKey) return { ok: false, message: "احفظ المفتاح السري أولاً" };
            const result = await testKeys({ secretKey, apiKey });
            await account.update({ last_tested_at: new Date(), last_test_ok: Boolean(result.ok) });
            return result;
        }),
    },
};
