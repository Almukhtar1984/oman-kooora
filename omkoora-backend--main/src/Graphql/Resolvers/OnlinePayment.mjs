import { ApolloError } from 'apollo-server-express';

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { testKeys } from "../../Config/paymob.mjs";
import {
    ActionLog, Club, PaymentGatewayAccount, PaymentGatewayEvent, PaymentSetting, Person, RequestPayment, User,
} from '../../Models/index.mjs';
import { callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import { assertRole, CLUB, forbid, SUPER_ADMIN, TEAM } from "../../Helpers/accessScope.mjs";
import { claimName } from "../../Helpers/clubFees.mjs";
import {
    accountKeys, activeAccount, findTeamTransaction, inquire, minutesUntilSettled, missingKeys, redirectionUrl, settleInFlight,
    startPayment, webhookUrl,
} from "../../Helpers/onlinePayments.mjs";
import { keyProblem, lastFour, MODES, normalizeIntegrationId, PROVIDER } from "../../Helpers/paymob.mjs";
import {
    accountForClaim, changedKeysPatch, keyChange, linkingColumn, linkingEnabled, LINKING_KINDS, linkingSettings, OWNER_CLUB,
    OWNER_PLATFORM, OWNER_TEAM, PLATFORM_IDS, platformAccountId, SETTINGS_ID,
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

// حساب المنصة يقبض المال الحقيقي (2026-12-29، يعكس قاعدة 2026-12-27 «لا يمرّ المال بحساب المنصة»):
// «مبدئيا كلش في حساب الاستاذ». فوضعه الحقيقي يُحفظ ويُفعَّل بيد السوبر أدمن وحده، وبحمايات حسابات
// الجهات نفسها: اختبارٌ ناجح منذ آخر حفظ قبل التفعيل، وتغيير المفاتيح يوقفه، ولا حفظ مفاتيح ودفعةٌ
// جارية، وسجلٌّ بلا قيم. ولا شيء في الكود أو الترحيل يفعّله.
const MODE_NAME = { test: "التجريبي", live: "الحقيقي" };

/** سطرٌ في سجل العمليات: من فعل ماذا بإعدادات الدفع ومتى — بلا قيم المفاتيح. وفشله لا يُفشل العمل. */
const logGateway = async (context, action, entityId, text) => {
    try {
        await ActionLog.create({
            action_name: action,
            action_type: "Update",
            entity_type: "PaymentGateway",
            entity_id: entityId,
            success: true,
            id_user: context?.user?.id || null,
            level: String(context?.user?.role || "1"),
            action_variables: String(text).slice(0, 255),
        });
    } catch (error) {
        logger.error(`OnlinePayment.logGateway: ${error?.message || error}`);
    }
};

const userName = async (idUser) => {
    if (!idUser) return null;
    const user = await User.findByPk(idUser, { attributes: ["id", "id_person", "email"] });
    const person = user?.id_person ? await Person.findByPk(user.id_person, { attributes: ["first_name", "second_name", "tribe"] }) : null;
    const name = [person?.first_name, person?.second_name, person?.tribe].filter(Boolean).join(" ").trim();
    return name || user?.email || null;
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
    keys_updated_at: account?.keys_updated_at || null,
    last_tested_at: account?.last_tested_at || null,
    last_test_ok: account?.last_tested_at ? Boolean(account.last_test_ok) : null,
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
            const setting = await PaymentSetting.findByPk(SETTINGS_ID).catch(() => null);
            const linking = await linkingSettings();
            return {
                platform_live_off: false,
                club_accounts_enabled: linking.club,
                team_accounts_enabled: linking.team,
                linking_updated_at: setting?.updatedAt || null,
                linking_updated_by: setting ? await userName(setting.id_updated_by) : null,
                webhook_url: webhookUrl(),
                redirection_url: redirectionUrl(),
                accounts: MODES.map((mode, index) => accountView(mode, accounts[index])),
                last_event_at: last?.createdAt || null,
                last_event_verified: last ? Boolean(last.verified) : null,
            };
        }),

        // لحساب النادي: «ربط حسابات الأندية». ولحساب الفريق: «ربط حسابات الفرق». ولغيرهما false. به تُظهر كل
        // لوحة صفحة ربط حسابها أو تخفيها. وتعذّر السؤال مطفأ.
        entityPaymentAccountsEnabled: (obj, args, context) => guarded("entityPaymentAccountsEnabled", async () => {
            if (!context?.isAuth || !context?.user) throw new ApolloError("يلزم تسجيل الدخول", "AUTH_REQUIRED");
            const role = String(context.user.role);
            if (role === CLUB) return linkingEnabled(OWNER_CLUB);
            if (role === TEAM) return linkingEnabled(OWNER_TEAM);
            return false;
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
                // الحصر بنادٍ لتجربةٍ بلا مال: الحقيقي لكل الأندية.
                if (patch.id_club && mode === "live") throw new ApolloError("الحصر بنادٍ للوضع التجريبي وحده — الحقيقي لكل الأندية", "LIVE_NOT_RESTRICTED");
                if (patch.id_club && !(await Club.findByPk(patch.id_club))) throw new ApolloError("النادي غير موجود", "CLUB_NOT_FOUND");
            }
            if (!Object.keys(patch).length) throw new ApolloError("لم تُدخل شيئاً يُحفظ", "NOTHING_TO_SAVE");
            patch.id_updated_by = context.user.id || null;

            const account = await accountOf(mode) || await PaymentGatewayAccount.create({
                id: platformAccountId(mode), provider: PROVIDER, mode, owner_type: OWNER_PLATFORM, active: false,
            });
            const change = keyChange(account, patch);
            // حسابٌ مفعّل لا يُترك ناقصاً: محو رقم التكامل الوحيد يُسقط زرّ الدفع بصمت.
            const missing = missingKeys({ ...account.get({ plain: true }), ...patch });
            if (account.active && missing.length) {
                throw new ApolloError(`هذا الوضع مفعّل ولا يُترك بلا ${missing.join(" و")} — أوقفه أولاً`, "ACCOUNT_INCOMPLETE");
            }
            // دفعاتٌ بدأت بالمفاتيح الحالية تُسوّى بها أولاً، ولا تُبدَّل المفاتيح وواحدةٌ معلّقة — كحساب الجهة.
            if (change.keys) {
                const waiting = await settleInFlight(account.id);
                if (waiting.length) {
                    throw new ApolloError(
                        `لم تُحفظ المفاتيح: ${waiting.length} دفعة بدأت بالمفاتيح الحالية ولم يصل إشعارها بعد. `
                        + "تبديلها الآن يرفض إشعارها فلا تُحتسب — "
                        + (account.active ? "أوقف الوضع أولاً حتى لا تبدأ دفعات جديدة، ثم " : "")
                        + `أعد الحفظ بعد ${minutesUntilSettled(waiting)} دقيقة على الأكثر`,
                        "PAYMENTS_IN_FLIGHT",
                    );
                }
            }
            // تبديل مفاتيح الحقيقي المفعّل قد يحوّل المال إلى حسابٍ آخر بصمت: يُوقَف حتى اختبارٍ ناجح وتفعيلٍ جديد.
            const stopsLive = change.any && mode === "live" && Boolean(account.active);
            if (change.any) Object.assign(patch, changedKeysPatch());
            if (stopsLive) patch.active = false;
            await account.update(patch);
            const fields = [...KEY_FIELDS, "integration_card", "integration_omannet", "id_club"].filter((field) => field in patch);
            await logGateway(context, "savePaymentGateway", account.id,
                `الوضع ${MODE_NAME[mode]} — ${fields.join("، ")}${stopsLive ? " — أُوقف الحقيقي" : ""}`);
            return {
                status: true,
                message: stopsLive
                    ? "حُفظت المفاتيح، وأُوقف الوضع الحقيقي لأنها تغيّرت: اختبر الاتصال ثم فعّله من جديد"
                    : change.any ? "حُفظت الإعدادات — اختبر الاتصال قبل التفعيل" : "حُفظت الإعدادات",
            };
        }),

        setPaymentGatewayActive: (obj, { mode, active }, context) => guarded("setPaymentGatewayActive", async () => {
            requireSuperAdmin(context);
            const account = await accountOf(requireMode(mode));
            if (!active) {
                if (account) await account.update({ active: false, id_updated_by: context.user.id || null });
                if (account) await logGateway(context, "setPaymentGatewayActive", account.id, `أُوقف الوضع ${MODE_NAME[mode]}`);
                return { status: true, message: "أُوقف الدفع الإلكتروني — يبقى رفع الإيصال" };
            }
            const missing = missingKeys(account);
            if (missing.length) throw new ApolloError(`أكمل أولاً: ${missing.join("، ")}`, "ACCOUNT_INCOMPLETE");
            // الحقيقي يقبض مالاً: لا يُفعَّل بمفاتيح لم تقبلها Paymob منذ حُفظت.
            if (mode === "live" && !account.last_test_ok) {
                throw new ApolloError("اختبر الاتصال بنجاح أولاً — ثم فعّل الوضع الحقيقي", "TEST_REQUIRED");
            }
            // المفعّل واحد: تشغيل وضعٍ يوقف الآخر في المعاملة نفسها.
            await DB.transaction(async (transaction) => {
                await PaymentGatewayAccount.update({ active: false }, { where: { id: PLATFORM_IDS }, transaction });
                await account.update({ active: true, id_updated_by: context.user.id || null }, { transaction });
            });
            await logGateway(context, "setPaymentGatewayActive", account.id, `فُعّل الوضع ${MODE_NAME[mode]}`);
            const linking = await linkingEnabled(OWNER_CLUB);
            // رسوم الأندية وحدها: تحصيلات الفرق إلى حساب الفريق دائماً (شرط العميل 2026-12-24).
            return {
                status: true,
                message: mode === "live"
                    ? "فُعّل الوضع الحقيقي لحساب المنصة — رسوم الأندية تُدفع إليه بالمال الحقيقي"
                        + (linking ? "، إلا نادياً ربط حسابه وفعّله" : "")
                    : "فُعّل الوضع التجريبي — زرّ «ادفع إلكترونياً» للرسوم (بلا مال) يظهر "
                        + (account.id_club ? "لفرق النادي المختار وحده" : "لكل الفرق")
                        + (linking ? "، ما لم يربط ناديهم حسابه" : ""),
            };
        }),

        // مفتاحان مستقلان (2026-12-29): kind = club («ربط حسابات الأندية») أو team («ربط حسابات الفرق»).
        setEntityAccountsEnabled: (obj, { kind, enabled }, context) => guarded("setEntityAccountsEnabled", async () => {
            requireSuperAdmin(context);
            if (!LINKING_KINDS.includes(kind)) throw new ApolloError("نوعٌ غير معروف — club أو team", "KIND_INVALID");
            const value = Boolean(enabled);
            const patch = { [linkingColumn(kind)]: value, id_updated_by: context.user.id || null };
            const row = await PaymentSetting.findByPk(SETTINGS_ID);
            if (row) await row.update(patch);
            else await PaymentSetting.create({ id: SETTINGS_ID, ...patch });
            const what = kind === OWNER_CLUB ? "ربط حسابات الأندية" : "ربط حسابات الفرق";
            await logGateway(context, "setEntityAccountsEnabled", SETTINGS_ID, `${value ? "فُعّل" : "أُطفئ"} ${what}`);
            const message = kind === OWNER_CLUB
                ? value
                    ? "فُعّل ربط حسابات الأندية — من ربط حسابه وفعّله تُدفع إليه رسومه، والبقية إلى حساب المنصة"
                    : "أُطفئ ربط حسابات الأندية — كل الرسوم الإلكترونية إلى حساب المنصة، والمفاتيح المحفوظة باقية"
                : value
                    ? "فُعّل ربط حسابات الفرق — يربط الفريق حسابه وتنزل فيه تحصيلاته مباشرة"
                    : "أُطفئ ربط حسابات الفرق — لا روابط تحصيل جديدة، والروابط المفتوحة متوقفة مؤقتاً، ولا يُحذف شيء";
            return { status: true, message };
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
