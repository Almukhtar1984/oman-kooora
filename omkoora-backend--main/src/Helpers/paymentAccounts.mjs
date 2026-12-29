// حساب Paymob لكل جهة (2026-12-27)، ومن يقبض المال (2026-12-29). قاعدتان مستقلتان:
//
// ■ تحصيلات الفرق (/pay/<token>) — شرط العميل المكتوب (2026-12-24): المدفوعات «مرتبطة بالحساب البنكي الخاص
//   بالفريق أو الجهة المستفيدة… دون مرور الأموال عبر حساب منصة الطموح». فإلى حساب الفريق وحده دائماً، ولا رجوع
//   إلى حساب المنصة في أي حال. ووراء مفتاح «ربط حسابات الفرق» (السوبر أدمن، مطفأ افتراضياً):
//     مطفأ   لا ربط ولا روابط تحصيل جديدة، والرابط المفتوح لا يبدأ دفعاً («متوقف مؤقتاً»). لا يُحذف شيء،
//            ويعود كما كان بإعادة التفعيل. والدفعة الجارية تكمل على حساب الفريق.
//     مفعّل  كما في 2026-12-27: يربط الفريق حسابه، وتنزل فيه تحصيلاته مباشرة.
//
// ■ رسوم الأندية (request_payments) — قرار صاحب المنصة (2026-12-29)، يعكس قاعدة 2026-12-27 لهذه الرسوم:
//   «مبدئيا كلش في حساب الاستاذ الى ان نفعللهم ميزة ربط حسباتهم خليها كميزة المالك يفعل و يلغي ومبدءيا
//   مطفية». ووراء مفتاح «ربط حسابات الأندية» (السوبر أدمن، مطفأ افتراضياً):
//     مطفأ   كل الرسوم إلى حساب المنصة — ولو كان للنادي حسابٌ مفعّل محفوظ. ولا تُربط حسابات أندية
//            (PaymentAccount.mjs يرفض الحفظ والاختبار والتفعيل)، والمحفوظ لا يُحذف.
//     مفعّل  من له حسابٌ مكتمل مفعّل تُدفع إليه رسومه (كما كان في 2026-12-27)، والبقية إلى حساب المنصة.
//
//   وحساب المنصة: وضعه الحقيقي إن فعّله صاحب المنصة بيده (لا شيء في الكود أو الترحيل يفعّله)، وإلا وضعه
//   التجريبي — لا مال فيه — لفرق النادي المحصور به إن حُصر («نادي تجريبي»)، كما كان. والمفعّل منهما واحد.
//
// المفتاحان في payment_settings، وتعذّر قراءتهما مطفأ. وتفعيل أحدهما لا يفتح شيئاً للآخر. وبلا حسابٍ يُدفع
// إليه: لا زرّ دفعٍ إلكتروني، والإيصال كما كان. ودفعةٌ بدأت تكمل على الحساب الذي بدأت به
// (payment_transactions.id_account): الإشعار يُتحقق بسرّه والاستعلام بمفتاحه، أيّاً كان التوجيه بعدها.
//
// ── من يقبض كل مطالبة (request_payments) حين يُدفع إلى حساب جهة ──
//
// كل مطالبة رسومٍ يُصدرها نادٍ ويعتمدها هو نفسه، وهو عمودها id_club:
//
//   player_registration(_under18)  النادي الذي يُسجَّل فيه اللاعب — طريق الطلب
//                                  (requestFlowRunner.raiseFee: flow.id_club)
//   transfer / loan                النادي الذي يراجع الطلب على طريقه (flow.id_club)
//   transfer_external / loan_external
//                                  النادي المُرسِل يأخذ رسومه من فريقه المُرسِل
//                                  (Transfer.chargeSendingFee: id_club_from)
//   team_registration (انتساب)     نادي الفريق (ClubFees.createRequestPayments)
//   member_registration (العضوية)  نادي العضو (طريق «تسجيل عضو جديد»)
//   player_release                 نادي اللاعب (طريق إخلاء الطرف)
//   competition_registration       النادي صاحب المسابقة (competitionFee: league.id_club)
//   fine (غرامة)                    النادي الذي كتبها (ClubFees: النادي المستدعي)
//
// ومن يُصدر المطالبة هو من يعتمد دفعها (decidePayment بنطاق id_club). فالقاعدة واحدة:
// مطالبةٌ تُدفع إلى حساب النادي id_club — أيّاً كان نوعها. والفريق يدفع دائماً.
// وتحصيلات الفريق إلى حساب الفريق نفسه.

import crypto from "crypto";
import { ApolloError } from "apollo-server-express";

import logger from "../Config/logger.mjs";
import { PaymentGatewayAccount, PaymentSetting } from "../Models/index.mjs";
import { decryptSecret, encryptSecret, isEncryptionConfigured } from "./Secrets.mjs";
import { keyProblem, MODES, normalizeIntegrationId, PROVIDER } from "./paymob.mjs";

export const OWNER_PLATFORM = "platform";
export const OWNER_CLUB = "club";
export const OWNER_TEAM = "team";
export const ENTITY_OWNERS = [OWNER_CLUB, OWNER_TEAM];

/** حسابا المنصة بمعرّفيهما الثابتين، كما في المرحلة الأولى. */
export const platformAccountId = (mode) => `${PROVIDER}-${mode}`;
export const PLATFORM_IDS = MODES.map(platformAccountId);

/**
 * معرّف حساب الجهة في وضعٍ ما: UUID مشتقّ ثابتاً من (الجهة، الوضع).
 *
 * ثابتٌ ليُعرض رابط الإشعار (الذي يحمله) قبل أن تحفظ الجهة أي مفتاح، وليكون للجهة
 * صفٌّ واحد في كل وضع بمفتاح الجدول نفسه. والرابط ليس سراً: الإذن هو توقيع HMAC.
 */
export const entityAccountId = (ownerType, ownerId, mode) => {
    const hex = crypto.createHash("sha256").update(`${PROVIDER}:${ownerType}:${ownerId}:${mode}`).digest("hex");
    const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/** صفّ الصاحب: الصفوف القديمة بلا عمود owner_type حسابات المنصة. */
export const ownerTypeOf = (account) => account?.owner_type || OWNER_PLATFORM;
export const isPlatformAccount = (account) => ownerTypeOf(account) === OWNER_PLATFORM;

/** أعمدة صاحب الحساب لصفٍّ جديد. */
export const ownerColumns = (ownerType, ownerId) => ({
    owner_type: ownerType,
    id_club: ownerType === OWNER_CLUB ? ownerId : null,
    id_team: ownerType === OWNER_TEAM ? ownerId : null,
});

// ——— المفاتيح ———

/** مفاتيح الحساب مفكوكةً — لا تخرج من الخادم. */
export const accountKeys = (account) => ({
    secretKey: decryptSecret(account?.secret_key),
    publicKey: account?.public_key || null,
    hmacSecret: decryptSecret(account?.hmac_secret),
    apiKey: decryptSecret(account?.api_key),
    integrationIds: [account?.integration_card, account?.integration_omannet].filter(Boolean),
});

/** ما ينقص الحساب ليُدفع به — أسماءٌ تُعرض. */
export const missingKeys = (account) => {
    const keys = accountKeys(account);
    return [
        !keys.secretKey && "المفتاح السري",
        !keys.publicKey && "المفتاح العام",
        !keys.hmacSecret && "سرّ HMAC",
        !keys.integrationIds.length && "رقم التكامل",
    ].filter(Boolean);
};

/** مفعّلٌ مكتملٌ غير موقوف: يُفتح به دفعٌ جديد. */
export const isUsable = (account) =>
    Boolean(account) && Boolean(account.active) && !account.suspended && missingKeys(account).length === 0;

const firstUsable = (accounts) => accounts.find(isUsable) || null;

/** حساب الجهة المفعّل (تجريبياً أو حقيقياً)، أو null. */
export const entityAccount = async (ownerType, ownerId) => {
    if (!ENTITY_OWNERS.includes(ownerType) || !ownerId) return null;
    const ids = MODES.map((mode) => entityAccountId(ownerType, ownerId, mode));
    return firstUsable(await PaymentGatewayAccount.findAll({ where: { id: ids } }));
};

// ——— «ربط حسابات الأندية» و«ربط حسابات الفرق» ———

export const SETTINGS_ID = "default";
export const LINKING_KINDS = [OWNER_CLUB, OWNER_TEAM];
const LINKING_COLUMN = { [OWNER_CLUB]: "club_accounts_enabled", [OWNER_TEAM]: "team_accounts_enabled" };

/** المفتاحان: { club, team }. غياب الصفّ أو تعذّر قراءته (جدولٌ لم يُرحَّل بعد) مطفأ. */
export const linkingSettings = async () => {
    try {
        const row = await PaymentSetting.findByPk(SETTINGS_ID);
        return { club: Boolean(row?.club_accounts_enabled), team: Boolean(row?.team_accounts_enabled) };
    } catch (error) {
        logger.error(`paymentAccounts.linkingSettings: ${error?.message || error}`);
        return { club: false, team: false };
    }
};

/** مفتاح نوعٍ واحد (club | team) مفعّلٌ؟ */
export const linkingEnabled = async (kind) => Boolean((await linkingSettings())[kind]);
export const linkingColumn = (kind) => LINKING_COLUMN[kind] || null;

export const CLUB_ACCOUNTS_OFF = "ربط حسابات الأندية غير مفعّل الآن — رسوم النادي الإلكترونية تُدفع إلى حساب المنصة";
export const TEAM_ACCOUNTS_OFF = "خدمة التحصيلات الإلكترونية للفرق لم تُفعَّل بعد — تفعّلها إدارة المنصة";
export const LINKING_OFF = { [OWNER_CLUB]: CLUB_ACCOUNTS_OFF, [OWNER_TEAM]: TEAM_ACCOUNTS_OFF };

// ——— حساب المنصة — لرسوم الأندية وحدها ———

/** وضع المنصة الحقيقي إن فعّله صاحب المنصة. */
export const platformLiveAccount = async () => {
    const account = await PaymentGatewayAccount.findByPk(platformAccountId("live"));
    return isUsable(account) && isPlatformAccount(account) && account.mode === "live" ? account : null;
};

/** تجربة المنصة: وضعها التجريبي — لا مال فيه — ولفرق النادي المحصور به إن حُصر. */
export const platformTrialAccount = async (idClub) => {
    const account = await PaymentGatewayAccount.findByPk(platformAccountId("test"));
    if (!isUsable(account) || !isPlatformAccount(account) || account.mode !== "test") return null;
    return !account.id_club || String(account.id_club) === String(idClub) ? account : null;
};

/** حساب المنصة لرسوم نادٍ: الحقيقي إن فُعّل، وإلا التجريبي إن شمله، وإلا null. */
export const platformAccountFor = async (idClub) => (await platformLiveAccount()) || platformTrialAccount(idClub);

// ——— لمن يُدفع ———

/** رسوم النادي: إلى حسابه إن فُعّل «ربط حسابات الأندية» وله حسابٌ مكتمل مفعّل، وإلا إلى حساب المنصة. */
export const accountForClub = async (idClub) => {
    if (!idClub) return null;
    if (await linkingEnabled(OWNER_CLUB)) {
        const own = await entityAccount(OWNER_CLUB, idClub);
        if (own) return own;
    }
    return platformAccountFor(idClub);
};

/** مطالبة رسوم: إلى حساب النادي الذي أصدرها ويعتمدها (id_club) — أو المنصة. */
export const accountForClaim = (claim) => accountForClub(claim?.id_club);

/**
 * تحصيلات الفريق: إلى حساب الفريق وحده، و«ربط حسابات الفرق» مفعّل — وإلا null: لا دفع (شرط العميل 2026-12-24).
 * ولا رجوع إلى حساب المنصة أبداً، ولا إلى تجربته.
 */
export const accountForTeam = async (idTeam) => {
    if (!idTeam || !(await linkingEnabled(OWNER_TEAM))) return null;
    return entityAccount(OWNER_TEAM, idTeam);
};

// رسومٌ بلا حسابٍ يُدفع إليه: لا النادي ربط (أو الربط مطفأ)، ولا حساب المنصة مفعّل.
export const NO_ENTITY_ACCOUNT = "الدفع الإلكتروني غير متاح الآن — ارفع إيصال التحويل";

// ——— حفظ المفاتيح ———

export const KEY_FIELDS = ["secret_key", "public_key", "hmac_secret", "api_key"];
export const ENCRYPTED_FIELDS = ["secret_key", "hmac_secret", "api_key"];

const fail = (message, code, extensions) => { throw new ApolloError(message, code, extensions); };

/**
 * ما يُكتب في صفّ الحساب من نموذج المفاتيح — مشفّراً، ومفحوصاً شكلُه ووضعُه.
 * الفارغ لا يُكتب (يبقى المحفوظ)، ورقم التكامل الفارغ يُمحى. وما تغيّر فعلاً يقرّره
 * keyChange بعد قراءة الحساب.
 */
export const keysPatch = (content, mode) => {
    if (!isEncryptionConfigured()) {
        fail("مفتاح التشفير غير مضبوط على الخادم — لا تُحفظ المفاتيح بلا تشفير", "ENCRYPTION_NOT_CONFIGURED");
    }
    const patch = {};
    for (const field of KEY_FIELDS) {
        const value = String(content?.[field] ?? "").trim();
        if (!value) continue;
        const problem = keyProblem(field, value, mode);
        if (problem) fail(problem, "KEY_INVALID", { field });
        patch[field] = ENCRYPTED_FIELDS.includes(field) ? encryptSecret(value) : value;
    }
    for (const field of ["integration_card", "integration_omannet"]) {
        if (content?.[field] === undefined || content?.[field] === null) continue;
        const value = normalizeIntegrationId(content[field]);
        if (value === undefined) fail("رقم التكامل أرقامٌ فقط", "INTEGRATION_INVALID", { field });
        patch[field] = value;
    }
    return patch;
};

export const INTEGRATION_FIELDS = ["integration_card", "integration_omannet"];

/**
 * ما يغيّره الحفظ فعلاً في الحساب: keys — مفتاحٌ كُتب (لا يُقارن بالمحفوظ: المشفّر لا
 * يُقارن، وإعادة كتابته كتبديله)، integration — رقم تكاملٍ غير المحفوظ. وأيّهما يُصفّر
 * آخر اختبار: نجاحه كان لحسابٍ آخر قد يكون حساب تاجرٍ آخر (مراجعة 2026-12-27).
 */
export const keyChange = (account, patch) => {
    const keys = KEY_FIELDS.some((field) => field in patch);
    const integration = INTEGRATION_FIELDS.some((field) => field in patch && (patch[field] || null) !== (account?.[field] || null));
    return { keys, integration, any: keys || integration };
};

/** صفرُ الاختبار ووقتُ التعديل حين يتغيّر الحساب. */
export const changedKeysPatch = () => ({ keys_updated_at: new Date(), last_tested_at: null, last_test_ok: null });

/** حسابٌ مفعّل لا يُترك ناقصاً: محو رقم التكامل الوحيد يُسقط زرّ الدفع بصمت. */
export const assertStaysComplete = (account, patch) => {
    const missing = missingKeys({ ...(account?.get ? account.get({ plain: true }) : account), ...patch });
    if (account?.active && missing.length) {
        fail(`هذا الوضع مفعّل ولا يُترك بلا ${missing.join(" و")} — أوقفه أولاً`, "ACCOUNT_INCOMPLETE");
    }
};
