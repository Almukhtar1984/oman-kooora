// «المدفوعات والمطالبات المالية» في لوحة الفريق (2026-12-27) — القرارات المحضة.
//
// الفريق يطالب أعضاءه وداعميه: لكل دافعٍ رابطٌ عام فريد لا يُخمَّن، يفتح صفحةً بلا تسجيل
// دخول فيها اسم الفريق والسبب والمبلغ وزرّ الدفع، ثم Paymob بحساب الفريق، ثم الإيصال.
// والمال إلى حساب الفريق وحده (paymentAccounts.accountForTeam) — لا حساب المنصة ولا النادي.
//
// لا قاعدة بيانات ولا شبكة هنا.

import crypto from "crypto";

import { muscatClock } from "./omanTime.mjs";

export const PURPOSE_CLAIM = "claim";
export const PURPOSE_COLLECTION = "collection";

export const COLLECTION_OPEN = "open";
export const COLLECTION_CANCELLED = "cancelled";
export const PAYER_UNPAID = "unpaid";
export const PAYER_PAID = "paid";
export const PAYER_REVERSED = "reversed";

// الدفعة التجريبية (حساب الفريق في الوضع التجريبي) بطاقتها منشورة ولا مال فيها: لا تدخل
// مجموعاً ولا تقدّماً ولا «مدفوعاً» في Excel، ويبقى صاحبها يدفع حقاً حين يصير الحساب
// حقيقياً (مراجعة 2026-12-27). والمسترجَعة من لوحة Paymob لا تُحسب كذلك.

/** مالٌ وصل فعلاً: مدفوعٌ غير تجريبي. */
export const isRealPaid = (payer) => payer?.status === PAYER_PAID && !payer?.test;
/** دفعةٌ تجريبية بلا مال. */
export const isTestPaid = (payer) => payer?.status === PAYER_PAID && Boolean(payer?.test);

/**
 * هل دفع هذا الدافع بما يكفي ليُرفض دفعه ثانيةً بهذا الوضع؟ الحقيقي دائماً، والتجريبي
 * ما دام الحساب تجريبياً — فإذا صار حقيقياً دفع حقاً.
 */
export const paidFor = (payer, mode) => isRealPaid(payer) || (isTestPaid(payer) && mode !== "live");

// الرابط المفتوح: كل ضغطة «ادفع» دافعٌ جديد. ما لم يُدفع منها بعد يوم يُحذف، ولا يبقى منها
// أكثر من السقف في آنٍ واحد.
export const PUBLIC_STALE_MS = 24 * 60 * 60 * 1000;
export const PUBLIC_OPEN_CAP = 200;

export const KIND_MEMBER = "member";
export const KIND_GUEST = "guest";
export const KIND_PUBLIC = "public";

export const REASONS = [
    { key: "subscriptions", label: "اشتراكات" },
    { key: "contributions", label: "مساهمات" },
    { key: "support", label: "دعم" },
    { key: "other", label: "أخرى" },
];
export const reasonLabel = (key) => REASONS.find((r) => r.key === key)?.label || "أخرى";

// حدودٌ للمبلغ: ريالٌ بثلاث خانات (البيسة). والمفتوح يختاره الداعم بين الحدّين.
export const MIN_AMOUNT = 0.1;
export const MAX_AMOUNT = 5000;
export const MAX_PAYERS = 300;
export const TITLE_MAX = 150;
export const NAME_MAX = 150;

/** مبلغٌ بالريال يُقبل: موجب، بثلاث خانات على الأكثر، بين الحدّين — وإلا null. */
export const normalizeCollectionAmount = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    const rounded = Math.round(number * 1000) / 1000;
    if (Math.abs(rounded - number) > 1e-9) return null;
    return rounded >= MIN_AMOUNT && rounded <= MAX_AMOUNT ? rounded : null;
};

/** رابطٌ لا يُخمَّن: 256 بت عشوائية، بترميزٍ صالح للروابط (43 حرفاً). */
export const newToken = () => crypto.randomBytes(32).toString("base64url");
export const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
export const isTokenShape = (value) => typeof value === "string" && TOKEN_SHAPE.test(value);

const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** هاتفٌ يُحفظ للمشاركة عبر واتساب: أرقامٌ و«+» وحدها، أو null. */
export const normalizePhone = (value) => {
    const digits = String(value ?? "").replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[^\d+]/g, "");
    return /^\+?\d{6,15}$/.test(digits) ? digits : null;
};

/**
 * ما يمنع إنشاء هذه المطالبة — { code, message } أو null.
 * المبلغ مطلوبٌ ما لم يكن مفتوحاً. والمفتوح للدعم وحده («المبلغ ثابت، أو مفتوح للدعم»):
 * الاشتراك والمساهمة لهما قيمة، والدعم قد يكون ثابتاً أيضاً.
 */
export const collectionProblem = ({ title, reason, amount, open_amount, payers = [], public_link } = {}) => {
    if (!clean(title, TITLE_MAX)) return { code: "TITLE_REQUIRED", message: "اكتب عنوان المطالبة" };
    if (!REASONS.some((r) => r.key === reason)) return { code: "REASON_INVALID", message: "اختر سبب المطالبة" };
    if (open_amount) {
        if (reason !== "support") return { code: "OPEN_AMOUNT_SUPPORT_ONLY", message: "المبلغ المفتوح للدعم وحده — الاشتراكات والمساهمات بمبلغٍ ثابت" };
    } else if (normalizeCollectionAmount(amount) === null) {
        return { code: "AMOUNT_INVALID", message: `المبلغ بين ${MIN_AMOUNT} و${MAX_AMOUNT} ر.ع، بثلاث خانات على الأكثر` };
    }
    if (!payers.length && !public_link) return { code: "PAYERS_REQUIRED", message: "اختر الدافعين، أو افتح رابطاً عاماً للداعمين" };
    if (payers.length > MAX_PAYERS) return { code: "TOO_MANY_PAYERS", message: `حتى ${MAX_PAYERS} دافعاً في المطالبة الواحدة` };
    return null;
};

/** دافعٌ من النموذج: عضوٌ مسجّل باسمه من القاعدة، أو غير مسجّلٍ باسمه وهاتفه الاختياري. */
export const payerProblem = (payer) => {
    if (payer?.id_person) return null;
    if (!clean(payer?.name, NAME_MAX)) return { code: "PAYER_NAME_REQUIRED", message: "اكتب اسم كل دافعٍ غير مسجّل" };
    if (payer.phone && !normalizePhone(payer.phone)) return { code: "PAYER_PHONE_INVALID", message: `رقم هاتف «${clean(payer.name, 40)}» غير صحيح` };
    return null;
};

export const cleanName = (value) => clean(value, NAME_MAX);
export const cleanTitle = (value) => clean(value, TITLE_MAX);
export const cleanNote = (value) => clean(value, 255) || null;

/** اسم الداعم من الرابط المفتوح: ما كتبه، وإلا «داعم». */
export const supporterName = (value) => clean(value, 60) || "داعم";

/**
 * رقم الإيصال: R-<سنة وشهر مسقط>-<12 حرفاً من رقم المعاملة>. فريدٌ في الجدول، ويُقرأ
 * على الهاتف. رقم المعاملة عشوائيّ (UUID v4): 48 بتاً منه لا تتكرر عملياً.
 */
export const receiptNumber = (tx, at = new Date()) => {
    const clock = muscatClock(at);
    const yymm = `${String(clock.getUTCFullYear()).slice(2)}${String(clock.getUTCMonth() + 1).padStart(2, "0")}`;
    return `R-${yymm}-${String(tx.id).replace(/-/g, "").slice(0, 12).toUpperCase()}`;
};

/** تقدّم المطالبة: كم دُفع ومن، وكم بقي. المفتوح بلا «متوقّع». */
export const progressOf = (collection, payers) => {
    const named = payers.filter((p) => p.kind !== KIND_PUBLIC);
    const paid = payers.filter(isRealPaid);
    const paidTotal = paid.reduce((sum, p) => sum + Number(p.paid_amount || 0), 0);
    const expected = collection.amount === null || collection.amount === undefined ? null : Number(collection.amount) * named.length;
    return {
        payer_count: named.length,
        paid_count: paid.length,
        unpaid_count: named.filter((p) => !isRealPaid(p)).length,
        test_count: payers.filter(isTestPaid).length,
        paid_total: Math.round(paidTotal * 1000) / 1000,
        expected_total: expected === null ? null : Math.round(expected * 1000) / 1000,
        remaining_total: expected === null ? null : Math.max(0, Math.round((expected - named.filter(isRealPaid).reduce((s, p) => s + Number(p.paid_amount || 0), 0)) * 1000) / 1000),
    };
};

// ما يحتاج نظر الفريق في معاملات التحصيل (payment_transactions.attention) — بالعربية.
export const ATTENTION_LABELS = {
    payer_already_paid: "دفعة ثانية من دافعٍ دفع من قبل",
    amount_changed: "مبلغٌ لا يطابق المطالبة",
    collection_cancelled: "دُفعت بعد إلغاء المطالبة",
    second_charge: "عمليةٌ ثانية ناجحة على صفحة الدفع نفسها",
    reversed: "استُرجعت من لوحة Paymob",
    payer_missing: "دفعةٌ لدافعٍ لم يعد في المطالبة",
    amount_mismatch: "إشعارٌ بمبلغٍ غير ما طُلب",
    currency_mismatch: "إشعارٌ بعملةٍ أخرى",
    reference_mismatch: "إشعارٌ برقمٍ غير رقم المعاملة",
};
export const attentionLabel = (key) => ATTENTION_LABELS[key] || "تحتاج مراجعة";

/** نصّ واتساب الجاهز: لا هاتف ولا رقم مدني فيه، الرابط وحده. */
export const whatsappText = ({ teamName, title, amount, url }) =>
    `${teamName ? `${teamName}: ` : ""}${title}${amount ? ` — ${amount} ر.ع` : ""}\nللدفع الإلكتروني: ${url}`;
