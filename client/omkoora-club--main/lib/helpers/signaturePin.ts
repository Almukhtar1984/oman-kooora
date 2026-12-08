// رمز التوقيع في الواجهة: القواعد نفسها التي يفرضها الخادم
// (omkoora-backend--main/src/Helpers/signaturePin.mjs) — تُقال للمستخدم قبل الإرسال.
// والخادم يعيد التحقق دائماً: هذا تيسيرٌ لا حماية.
//
// العميل (2026-12-08): «رمز من ستة أرقام». الملف نفسه في لوحتَي النادي والفريق.

export const PIN_LENGTH = 6;

/** ما تقبله خانات الرمز: الأرقام اللاتينية والعربية والهندية. */
export const PIN_CHARS = /^[0-9٠-٩۰-۹]+$/;

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export const normalizePin = (raw?: string | null) => String(raw ?? "")
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/\s+/g, "");

const isSequence = (pin: string) => {
    const digits = pin.split("").map(Number);
    const step = digits[1] - digits[0];
    if (Math.abs(step) !== 1) return false;
    return digits.every((d, i) => i === 0 || d - digits[i - 1] === step);
};

/** سبب رفض الرمز الجديد، أو null. */
export const pinProblem = (raw?: string | null): string | null => {
    const pin = normalizePin(raw);
    if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) return `الرمز ${PIN_LENGTH} أرقام بالضبط`;
    if (/^(\d)\1+$/.test(pin)) return "رمزٌ من رقمٍ واحد مكرّر سهل التخمين — اختر غيره";
    if (isSequence(pin)) return "رمزٌ متسلسل (مثل 123456) سهل التخمين — اختر غيره";
    return null;
};

/** صورة التوقيع أو الختم قبل رفعها: PNG أو JPEG، حتى 2 ميغابايت. */
export const ASSET_MAX_BYTES = 2 * 1024 * 1024;
export const assetFileProblem = (file?: { name?: string; size?: number; type?: string } | null): string | null => {
    if (!file) return "اختر صورة";
    const ext = String(file.name || "").split(".").pop()?.toLowerCase() || "";
    if (!["png", "jpg", "jpeg"].includes(ext)) return "الصورة PNG أو JPG فقط";
    if (Number(file.size || 0) > ASSET_MAX_BYTES) return "حجم الصورة أكبر من 2 ميغابايت";
    return null;
};

/** رسالة الخطأ كما كتبها الخادم، وإلا رسالةٌ عامة. */
export const errorMessage = (error: any, fallback = "تعذّر إتمام العملية") =>
    error?.graphQLErrors?.[0]?.message || fallback;
