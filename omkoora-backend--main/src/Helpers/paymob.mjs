// الدفع الإلكتروني عبر Paymob (عُمان) — القرارات المحضة: المبلغ، والتوقيع، وشكل
// المفاتيح، ونص الطلب، وقراءة العملية. لا قاعدة بيانات ولا شبكة.
//
// المصادر وما بقي للتحقق في الوضع التجريبي: docs/paymob.md.

import crypto from "crypto";

export const PROVIDER = "paymob";
export const CURRENCY = "OMR";
export const MODES = ["test", "live"];

// عناوين عُمان. الوضع التجريبي والحقيقي على العنوان نفسه: المفاتيح وحدها تفرّق.
export const PAYMOB_API = "https://oman.paymob.com";
export const PAYMOB_CHECKOUT = "https://om.checkout.paymob.com/";

// مهلة صفحة الدفع بالثواني: رابطٌ تُرك مفتوحاً لا يُدفع به بعد أن سُدّدت المطالبة بغيره.
export const CHECKOUT_EXPIRES_SECONDS = 3600;

// ——— المبلغ ———
//
// الريال ألف بيسة، وPaymob تأخذ المبلغ عدداً صحيحاً بأصغر وحدة. توثيقها يسمّيها cents
// بلا ذكرٍ لعُمان، وإضافتها الرسمية لووكومرس تضرب حساب عُمان (omn) في 1000. هذا هو
// الموضع الوحيد للتحويل: إن قال الوضع التجريبي غيره فالتعديل هنا وحده.
export const OMR_MINOR_UNITS = 1000;

/** الريال إلى بيسة: 25.5 ← 25500. وغير الموجب null. */
export const toMinorUnits = (amount) => {
    const value = Number(amount);
    if (amount === null || amount === "" || !Number.isFinite(value) || value <= 0) return null;
    return Math.round(value * OMR_MINOR_UNITS);
};

// ——— التوقيع (HMAC) ———
//
// حقولٌ بعينها بترتيبها، قيمُها متلاصقة بلا فاصل، ثم SHA-512 بسرّ HMAC.
// وmerchant_order_id — رقمنا — ليس بينها، وorder.id منها: فالعملية تُربط بمعاملتها
// بـorder.id الموقّع، لا برقمنا وحده (انظر matchProblem).
const HMAC_FIELDS = [
    "amount_cents", "created_at", "currency", "error_occured", "has_parent_transaction",
    "id", "integration_id", "is_3d_secure", "is_auth", "is_capture", "is_refunded",
    "is_standalone_payment", "is_voided", "order.id", "owner", "pending",
    "source_data.pan", "source_data.sub_type", "source_data.type", "success",
];

const read = (obj, path) => path.split(".").reduce((value, key) => value?.[key], obj);
// الفارغ نصٌّ فارغ — كما تفعل إضافة Paymob الرسمية (PHP).
const asText = (value) => (value === null || value === undefined ? "" : String(value));

/** النص الذي يُوقَّع من جسم الإشعار (obj). */
export const hmacText = (obj) => HMAC_FIELDS.map((path) => asText(read(obj, path))).join("");

export const signHmac = (obj, secret) =>
    crypto.createHmac("sha512", String(secret)).update(hmacText(obj), "utf8").digest("hex");

/** هل التوقيع صحيح؟ مقارنةٌ ثابتة الزمن، والناقص والمختلف طولاً مرفوض. */
export const verifyHmac = (obj, received, secret) => {
    if (!obj || typeof obj !== "object" || !secret || typeof received !== "string") return false;
    const expected = Buffer.from(signHmac(obj, secret), "utf8");
    const given = Buffer.from(received.trim().toLowerCase(), "utf8");
    return expected.length === given.length && crypto.timingSafeEqual(expected, given);
};

// ——— المفاتيح ———

// omn_sk_test_… وomn_pk_live_…، وبلا رمز البلد في بعض الحسابات.
const KEY_SHAPE = /^(?:([a-z]{2,4})_)?(sk|pk)_(test|live)/i;

const readKey = (value) => {
    const match = KEY_SHAPE.exec(value);
    return match && { country: match[1]?.toLowerCase() || null, kind: match[2].toLowerCase(), mode: match[3].toLowerCase() };
};

const KEY_NAMES = { sk: "المفتاح السري (Secret Key)", pk: "المفتاح العام (Public Key)" };
const MODE_NAMES = { test: "التجريبي", live: "الحقيقي" };

/**
 * ما يمنع حفظ هذا المفتاح في هذه الخانة — أو null.
 *
 * المفتاح العام يخرج إلى متصفح الفريق في رابط الدفع، فمفتاحٌ سريّ أُلصق في خانته
 * تسريبٌ له؛ لذلك تُقرأ بادئة كل مفتاح قبل حفظه.
 */
export const keyProblem = (field, value, mode) => {
    const key = readKey(value);
    const wanted = { secret_key: "sk", public_key: "pk" }[field];
    if (!wanted) {
        return key ? `هذا ${KEY_NAMES[key.kind]} — مكانه خانته، لا هنا` : null;
    }
    if (!key) return `القيمة لا تشبه ${KEY_NAMES[wanted]} — انسخه كاملاً من لوحة Paymob`;
    if (key.kind !== wanted) return `هذا ${KEY_NAMES[key.kind]} في خانة ${KEY_NAMES[wanted]}`;
    if (key.mode !== mode) return `هذا مفتاح الوضع ${MODE_NAMES[key.mode]}، وأنت في إعدادات الوضع ${MODE_NAMES[mode]}`;
    if (key.country && !["omn", "om"].includes(key.country)) return "هذا المفتاح لحساب Paymob في بلدٍ غير عُمان";
    return null;
};

/** رقم التكامل: أرقامٌ وحدها. الفارغ null (يُمحى)، وغير الصحيح undefined. */
export const normalizeIntegrationId = (value) => {
    const text = String(value ?? "").trim();
    if (!text) return null;
    return /^\d{1,15}$/.test(text) ? text : undefined;
};

/** «آخر أربعة» وحدها — ما يعرف به السوبر أدمن مفتاحه بلا أن يُعرض. */
export const lastFour = (value) => (value && String(value).length >= 12 ? String(value).slice(-4) : null);

// ——— نص طلب الدفع ———

const short = (value, max) => String(value ?? "").trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * جسم POST /v1/intention/.
 *
 * لا يخرج فيه إلا ما تطلبه Paymob: اسم الفريق وناديه، وبريد الحساب الدافع، وهاتف
 * الفريق، واسم الرسوم. لا اسم لاعبٍ ولا رقمه المدني.
 */
export const intentionBody = ({
    amountMinor, integrationIds, reference, label, teamName, clubName, email, phone, notificationUrl, redirectionUrl,
}) => ({
    amount: amountMinor,
    currency: CURRENCY,
    payment_methods: integrationIds.map(Number),
    items: [{ name: short(label, 50) || "رسوم", amount: amountMinor, quantity: 1 }],
    billing_data: {
        first_name: short(teamName, 50) || "NA",
        last_name: short(clubName, 50) || "NA",
        email: EMAIL.test(String(email ?? "").trim()) ? String(email).trim() : "noreply@omkooora.com",
        phone_number: short(phone, 20) || "NA",
        country: "OMN",
    },
    special_reference: reference,
    expiration: CHECKOUT_EXPIRES_SECONDS,
    notification_url: notificationUrl,
    redirection_url: redirectionUrl,
});

export const checkoutUrl = ({ publicKey, clientSecret }) =>
    `${PAYMOB_CHECKOUT}?${new URLSearchParams({ publicKey, clientSecret })}`;

// ——— قراءة العملية ———

/** عملية Paymob — من الإشعار (obj) أو من الاستعلام، فشكلهما واحد. */
export const readTransaction = (obj) => ({
    txnId: asText(obj?.id),
    orderId: asText(obj?.order?.id ?? (typeof obj?.order === "object" ? "" : obj?.order)),
    reference: asText(obj?.order?.merchant_order_id ?? obj?.merchant_order_id) || null,
    amountMinor: Number(obj?.amount_cents),
    currency: asText(obj?.currency),
    outcome: transactionOutcome(obj),
    reason: asText(obj?.data?.message).slice(0, 255) || null,
});

/**
 * ما حدث: success | failure | pending | reversed | other.
 *
 * النجاح مالٌ قُبض: لا حجزٌ لم يُحصَّل (is_auth)، ولا عمليةٌ أُلغيت أو استُرجعت.
 */
export const transactionOutcome = (obj) => {
    if (!obj || obj.pending === true) return "pending";
    if (obj.is_voided === true || obj.is_refunded === true || obj.is_void === true || obj.is_refund === true) return "reversed";
    if (obj.success === true) return obj.is_auth === true || obj.error_occured === true ? "other" : "success";
    return obj.success === false ? "failure" : "other";
};

/**
 * لماذا لا تخصّ هذه العملية معاملتنا — أو null.
 *
 * وصلت بـorder.id الموقّع نفسه؛ ويبقى أن يكون الحساب حسابها، والمبلغ والعملة ما
 * طُلب، والرقم رقمنا إن ذُكر.
 */
export const matchProblem = (tx, facts, accountIds) => {
    if (!accountIds.map(String).includes(String(tx.id_account))) return "account_mismatch";
    if (facts.reference && facts.reference !== tx.special_reference) return "reference_mismatch";
    if (facts.currency !== tx.currency) return "currency_mismatch";
    if (facts.amountMinor !== Number(tx.amount_minor)) return "amount_mismatch";
    return null;
};
