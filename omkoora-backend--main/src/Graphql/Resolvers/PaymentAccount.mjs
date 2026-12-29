import { ApolloError } from 'apollo-server-express';

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { appUrl } from "../../Config/runtime.mjs";
import { testKeys } from "../../Config/paymob.mjs";
import {
    ActionLog, Club, ClubManagement, Notification, PaymentGatewayAccount, PaymentTransaction, Team, User,
} from '../../Models/index.mjs';
import { callerTeamId } from "../../Helpers/clubScope.mjs";
import { assertRole, callerRole, CLUB, forbid, isTeamHead, SUPER_ADMIN, TEAM } from "../../Helpers/accessScope.mjs";
import { CreateDirectNotification } from "../../Helpers/Notification.mjs";
import { minutesUntilSettled, redirectionUrl, settleInFlight, TX_PAID, webhookUrl } from "../../Helpers/onlinePayments.mjs";
import {
    accountKeys, assertStaysComplete, changedKeysPatch, ENTITY_OWNERS, entityAccountId, INTEGRATION_FIELDS, KEY_FIELDS,
    keyChange, keysPatch, LINKING_OFF, linkingEnabled, missingKeys, OWNER_CLUB, OWNER_TEAM, ownerColumns,
} from "../../Helpers/paymentAccounts.mjs";
import { MODES, PROVIDER } from "../../Helpers/paymob.mjs";

// حساب Paymob لكل جهة (2026-12-27) — منذ 2026-12-29 وراء مفتاحين مستقلين (Helpers/paymentAccounts.mjs):
// حساب النادي وراء «ربط حسابات الأندية» (مطفأً: رسومه إلى حساب المنصة)، وحساب الفريق وراء «ربط حسابات الفرق»
// (مطفأً: لا تحصيلات إلكترونية). ومطفأً لا يُحفظ ولا يُختبر ولا يُفعَّل حساب تلك الجهة، والإيقاف ممكن.
//
// يربطه صاحب الجهة وحده: مدير النادي — حساب النادي الرئيسي (club_management.role 1)،
// لا المشرفون — ورئيس الفريق (isTeamHead)، لا الحسابات الفرعية. فهو من يملك الحساب
// البنكي الذي يُدفع إليه، وتفعيل الوضع الحقيقي قرارٌ ماليّ لجهته.

const CLUB_DIRECTOR = "1";
const MODE_NAME = { test: "التجريبي", live: "الحقيقي" };
const OWNER_NAME = { club: "النادي", team: "الفريق" };

/** جهة المستدعي التي يربط لها حساباً: { type, id } — وإلا يُرفض. */
export const paymentOwnerOf = async (context) => {
    const role = callerRole(context);
    if (!role) throw new ApolloError("يلزم تسجيل الدخول", "AUTH_REQUIRED");
    if (role === CLUB) {
        const mgmt = await ClubManagement.findOne({ where: { id_person: context.user.id_person } });
        if (mgmt?.id_club && String(mgmt.role) === CLUB_DIRECTOR) return { type: OWNER_CLUB, id: mgmt.id_club };
        forbid("ربط حساب الدفع من حساب النادي الرئيسي (المدير) وحده", "FORBIDDEN_PAYMENT_ACCOUNT");
    }
    if (role === TEAM) {
        const idTeam = await callerTeamId(context);
        if (idTeam && await isTeamHead(context.user)) return { type: OWNER_TEAM, id: idTeam };
        forbid("ربط حساب الدفع لرئيس الفريق وحده", "FORBIDDEN_PAYMENT_ACCOUNT");
    }
    return forbid("ربط حساب الدفع للنادي أو الفريق", "FORBIDDEN_PAYMENT_ACCOUNT");
};

/**
 * مفتاح نوع الجهة مطفأ (2026-12-29، الافتراضي): لا يُحفظ مفتاح ولا يُختبر ولا يُفعَّل حسابها. والإيقاف يبقى
 * ممكناً، والمحفوظ لا يُحذف.
 */
const requireLinking = async (owner) => {
    if (!(await linkingEnabled(owner.type))) {
        throw new ApolloError(LINKING_OFF[owner.type], owner.type === OWNER_TEAM ? "TEAM_ACCOUNTS_OFF" : "CLUB_ACCOUNTS_OFF");
    }
};

const requireSuperAdmin = (context) => {
    if (!context?.isAuth || !context?.user) throw new ApolloError("يلزم تسجيل الدخول", "AUTH_REQUIRED");
    assertRole(context, [SUPER_ADMIN], "حسابات الجهات للسوبر أدمن وحده");
};

const requireMode = (mode) => {
    if (!MODES.includes(mode)) throw new ApolloError("وضعٌ غير معروف", "MODE_INVALID");
    return mode;
};

const accountIdOf = (owner, mode) => entityAccountId(owner.type, owner.id, mode);
const accountOf = (owner, mode) => PaymentGatewayAccount.findByPk(accountIdOf(owner, mode));

const ownerName = async (owner) => {
    const row = owner.type === OWNER_CLUB ? await Club.findByPk(owner.id) : await Team.findByPk(owner.id);
    return row?.name || null;
};

/** صفحة العودة بعد الدفع: النادي يدفع له فريقه من لوحته، والفريق يدفع له الناس من صفحة عامة. */
export const ownerRedirectionUrl = (ownerType, origin) =>
    (ownerType === OWNER_TEAM ? `${appUrl("landing")}/pay/result` : redirectionUrl(origin));

const accountView = (owner, mode, account) => {
    const id = accountIdOf(owner, mode);
    return {
        id,
        mode,
        active: Boolean(account?.active),
        suspended: Boolean(account?.suspended),
        suspended_reason: account?.suspended ? account?.suspended_reason || null : null,
        missing: missingKeys(account),
        secret_key: Boolean(account?.secret_key),
        public_key: Boolean(account?.public_key),
        hmac_secret: Boolean(account?.hmac_secret),
        api_key: Boolean(account?.api_key),
        integration_card: account?.integration_card || null,
        integration_omannet: account?.integration_omannet || null,
        keys_updated_at: account?.keys_updated_at || null,
        last_tested_at: account?.last_tested_at || null,
        last_test_ok: account?.last_tested_at ? Boolean(account.last_test_ok) : null,
        webhook_url: webhookUrl({ id, owner_type: owner.type }),
    };
};

/** السوبر أدمن يُبلَّغ في صندوق حسابه (allNotificationUser). */
export const notifySuperAdmins = async (body) => {
    try {
        const admins = await User.findAll({ where: { role: SUPER_ADMIN }, attributes: ["id"] });
        await Promise.all(admins.map((admin) => Notification.create({ body: body.slice(0, 255), id_user: admin.id })));
    } catch (error) {
        logger.error(`PaymentAccount.notifySuperAdmins: ${error?.message || error}`);
    }
};

/**
 * سطرٌ في سجل العمليات: من غيّر مفاتيح حساب الدفع ومتى، وأيّ الخانات — بلا قيمها.
 * وفشله لا يُفشل الحفظ.
 */
const logKeyChange = async (context, account, patch, stopped) => {
    try {
        const fields = [...KEY_FIELDS, ...INTEGRATION_FIELDS].filter((field) => field in patch);
        await ActionLog.create({
            action_name: "saveMyPaymentAccount",
            action_type: "Update",
            entity_type: "PaymentGatewayAccount",
            entity_id: account.id,
            success: true,
            id_user: context?.user?.id || null,
            level: String(context?.user?.role || "4"),
            id_club: account.owner_type === OWNER_CLUB ? account.id_club : null,
            id_team: account.owner_type === OWNER_TEAM ? account.id_team : null,
            action_variables: `الوضع ${MODE_NAME[account.mode]} — ${fields.join("، ")}${stopped ? " — أُوقف الحساب الحقيقي" : ""}`.slice(0, 255),
        });
    } catch (error) {
        logger.error(`PaymentAccount.logKeyChange: ${error?.message || error}`);
    }
};

const notifyOwner = (account, body) => CreateDirectNotification({
    ...(account.owner_type === OWNER_TEAM ? { id_team: account.id_team } : { id_club: account.id_club }),
    body: body.slice(0, 255),
});

const guarded = async (name, work) => {
    try {
        return await work();
    } catch (error) {
        if (error instanceof ApolloError) throw error;
        logger.error(`PaymentAccount.${name}: ${error?.message || error}`);
        throw new ApolloError("تعذّر تنفيذ العملية — حاول بعد قليل", "PAYMENT_ACCOUNT_FAILED");
    }
};

export const resolvers = {
    Query: {
        myPaymentAccount: (obj, args, context) => guarded("myPaymentAccount", async () => {
            const owner = await paymentOwnerOf(context);
            const accounts = await Promise.all(MODES.map((mode) => accountOf(owner, mode)));
            return {
                enabled: await linkingEnabled(owner.type),
                owner_type: owner.type,
                owner_name: await ownerName(owner),
                redirection_url: ownerRedirectionUrl(owner.type, context.origin),
                accounts: MODES.map((mode, index) => accountView(owner, mode, accounts[index])),
            };
        }),

        entityPaymentAccounts: (obj, args, context) => guarded("entityPaymentAccounts", async () => {
            requireSuperAdmin(context);
            const accounts = await PaymentGatewayAccount.findAll({ where: { provider: PROVIDER, owner_type: ENTITY_OWNERS } });
            const teamIds = accounts.filter((a) => a.owner_type === OWNER_TEAM).map((a) => a.id_team);
            const teams = teamIds.length ? await Team.findAll({ where: { id: teamIds }, attributes: ["id", "name", "id_club"], paranoid: false }) : [];
            const clubIds = [...new Set([...accounts.map((a) => a.id_club), ...teams.map((t) => t.id_club)].filter(Boolean))];
            const clubs = clubIds.length ? await Club.findAll({ where: { id: clubIds }, attributes: ["id", "name"] }) : [];
            const teamOf = new Map(teams.map((t) => [String(t.id), t]));
            const clubName = (id) => clubs.find((c) => String(c.id) === String(id))?.name || null;

            const rows = await Promise.all(accounts.map(async (account) => {
                const last = await PaymentTransaction.findOne({
                    where: { id_account: account.id, status: TX_PAID }, order: [["paid_at", "DESC"]],
                });
                const team = account.owner_type === OWNER_TEAM ? teamOf.get(String(account.id_team)) : null;
                return {
                    id: account.id,
                    owner_type: account.owner_type,
                    owner_name: team ? team.name : clubName(account.id_club),
                    club_name: team ? clubName(team.id_club) : null,
                    mode: account.mode,
                    active: Boolean(account.active),
                    suspended: Boolean(account.suspended),
                    suspended_reason: account.suspended ? account.suspended_reason || null : null,
                    complete: missingKeys(account).length === 0,
                    keys_updated_at: account.keys_updated_at || null,
                    last_tested_at: account.last_tested_at || null,
                    last_test_ok: account.last_tested_at ? Boolean(account.last_test_ok) : null,
                    last_paid_at: last?.paid_at || null,
                };
            }));
            // المفعّل الحقيقي أولاً: هو ما يقبض مالاً.
            const rank = (row) => (row.active ? (row.mode === "live" ? 0 : 1) : row.suspended ? 2 : 3);
            return rows.sort((a, b) => rank(a) - rank(b) || String(a.owner_name).localeCompare(String(b.owner_name), "ar"));
        }),
    },

    Mutation: {
        saveMyPaymentAccount: (obj, { content }, context) => guarded("saveMyPaymentAccount", async () => {
            const owner = await paymentOwnerOf(context);
            await requireLinking(owner);
            const mode = requireMode(content?.mode);
            const patch = keysPatch(content, mode);
            if (!Object.keys(patch).length) throw new ApolloError("لم تُدخل شيئاً يُحفظ", "NOTHING_TO_SAVE");
            patch.id_updated_by = context.user.id || null;

            const account = await accountOf(owner, mode) || await PaymentGatewayAccount.create({
                id: accountIdOf(owner, mode), provider: PROVIDER, mode, active: false, ...ownerColumns(owner.type, owner.id),
            });
            assertStaysComplete(account, patch);
            const change = keyChange(account, patch);

            // دفعاتٌ بدأت بالمفاتيح الحالية تُسوّى بها أولاً، ولا تُبدَّل المفاتيح وواحدةٌ معلّقة.
            if (change.keys) {
                const waiting = await settleInFlight(account.id);
                if (waiting.length) {
                    throw new ApolloError(
                        `لم تُحفظ المفاتيح: ${waiting.length} دفعة بدأت بالمفاتيح الحالية ولم يصل إشعارها بعد. `
                        + `تبديلها الآن يرفض إشعارها فلا تُحتسب — `
                        // حسابٌ مفعّل تبدأ فيه دفعاتٌ جديدة دائماً (الرابط المفتوح) لا يأتي وقته أبداً.
                        + (account.active ? "أوقف الوضع أولاً حتى لا تبدأ دفعات جديدة، ثم " : "")
                        + `أعد الحفظ بعد ${minutesUntilSettled(waiting)} دقيقة على الأكثر`,
                        "PAYMENTS_IN_FLIGHT",
                    );
                }
            }

            // تبديل مفاتيح حسابٍ حقيقي مفعّل قد يحوّل المال إلى حسابٍ آخر بصمت (مراجعة
            // 2026-12-27): يُوقَف حتى اختبارٍ ناجح وتفعيلٍ جديد، ويُبلَّغ السوبر أدمن والجهة.
            const stopsLive = change.any && account.mode === "live" && Boolean(account.active);
            if (change.any) Object.assign(patch, changedKeysPatch());
            if (stopsLive) patch.active = false;
            await account.update(patch);

            if (change.any) {
                await logKeyChange(context, account, patch, stopsLive);
                if (account.mode === "live") {
                    void notifyOwner(account, `غُيّرت مفاتيح حساب الدفع الإلكتروني (الوضع الحقيقي)${stopsLive ? " فأُوقف حتى يُختبر ويُفعَّل من جديد" : ""} — إن لم تكن أنت فتواصل مع إدارة المنصة فوراً`);
                }
                if (stopsLive) {
                    const name = await ownerName(owner);
                    void notifySuperAdmins(`غيّر ${OWNER_NAME[owner.type]} «${name || "—"}» مفاتيح حسابه الحقيقي في Paymob فأُوقف حتى يُختبر ويُفعَّل من جديد — راجع «حسابات الجهات»`);
                }
            }
            return {
                status: true,
                message: stopsLive
                    ? "حُفظت المفاتيح، وأُوقف الوضع الحقيقي لأنها تغيّرت: اختبر الاتصال ثم فعّله من جديد. حتى ذلك تدفع الفرق برفع الإيصال"
                    : "حُفظت المفاتيح مشفّرة — اختبر الاتصال ثم فعّل الوضع",
            };
        }),

        testMyPaymentAccount: (obj, { mode }, context) => guarded("testMyPaymentAccount", async () => {
            const owner = await paymentOwnerOf(context);
            await requireLinking(owner);
            const account = await accountOf(owner, requireMode(mode));
            const { secretKey, apiKey } = accountKeys(account);
            if (!secretKey) return { ok: false, message: "احفظ المفتاح السري أولاً" };
            const result = await testKeys({ secretKey, apiKey });
            await account.update({ last_tested_at: new Date(), last_test_ok: Boolean(result.ok) });
            return result;
        }),

        setMyPaymentAccountActive: (obj, { mode, active }, context) => guarded("setMyPaymentAccountActive", async () => {
            const owner = await paymentOwnerOf(context);
            const account = await accountOf(owner, requireMode(mode));
            if (!active) {
                if (account?.active) await account.update({ active: false, id_updated_by: context.user.id || null });
                return { status: true, message: "أُوقف الدفع الإلكتروني لجهتك — يبقى رفع الإيصال" };
            }
            await requireLinking(owner);
            if (account?.suspended) {
                throw new ApolloError("أوقفت إدارة المنصة هذا الحساب — تواصل معها لرفع الإيقاف", "ACCOUNT_SUSPENDED");
            }
            const missing = missingKeys(account);
            if (missing.length) throw new ApolloError(`أكمل أولاً: ${missing.join("، ")}`, "ACCOUNT_INCOMPLETE");
            // الحقيقي يقبض مالاً: لا يُفعَّل بمفاتيح لم تقبلها Paymob منذ حُفظت.
            if (mode === "live" && !account.last_test_ok) {
                throw new ApolloError("اختبر الاتصال بنجاح أولاً — ثم فعّل الوضع الحقيقي", "TEST_REQUIRED");
            }
            const ids = MODES.map((m) => accountIdOf(owner, m));
            await DB.transaction(async (transaction) => {
                await PaymentGatewayAccount.update({ active: false }, { where: { id: ids }, transaction });
                await account.update({ active: true, id_updated_by: context.user.id || null }, { transaction });
            });
            const name = await ownerName(owner);
            if (mode === "live") {
                void notifySuperAdmins(`فعّل ${OWNER_NAME[owner.type]} «${name || "—"}» الدفع الإلكتروني الحقيقي بحسابه في Paymob — راجع «حسابات الجهات»`);
            }
            return {
                status: true,
                message: mode === "live"
                    ? "فُعّل الوضع الحقيقي — المدفوعات تذهب الآن إلى حسابك في Paymob مباشرة"
                    : "فُعّل الوضع التجريبي — بطاقات Paymob التجريبية، بلا مال",
            };
        }),

        setPaymentAccountSuspended: (obj, { id, suspended, reason }, context) => guarded("setPaymentAccountSuspended", async () => {
            requireSuperAdmin(context);
            const account = await PaymentGatewayAccount.findByPk(String(id ?? "").slice(0, 36));
            if (!account || !ENTITY_OWNERS.includes(account.owner_type)) {
                throw new ApolloError("حساب الجهة غير موجود", "ACCOUNT_NOT_FOUND");
            }
            const why = String(reason ?? "").trim().slice(0, 255) || null;
            if (suspended) {
                await account.update({
                    suspended: true, active: false, suspended_reason: why, suspended_at: new Date(),
                    id_suspended_by: context.user.id || null,
                });
                void notifyOwner(account, `أوقفت إدارة المنصة حساب الدفع الإلكتروني (الوضع ${MODE_NAME[account.mode]})${why ? ` — ${why}` : ""} — يبقى رفع الإيصال`);
                return { status: true, message: "أُوقف الحساب — لا يُفتح به دفعٌ جديد، وما دُفع قبله يُحتسب" };
            }
            await account.update({ suspended: false, suspended_reason: null, suspended_at: null, id_suspended_by: null });
            void notifyOwner(account, `رُفع إيقاف حساب الدفع الإلكتروني (الوضع ${MODE_NAME[account.mode]}) — فعّله من «الدفع الإلكتروني» إن أردت`);
            return { status: true, message: "رُفع الإيقاف — تفعّله الجهة بنفسها" };
        }),
    },
};
