// رمز التوقيع (PIN): ستة أرقام تفتح التوقيع والختم، ولا يقرؤها أحد.
//
// العميل (2026-12-08): «استخدام التوقيع أو الختم يحتاج رمزاً من ستة أرقام…
// لا أحد يستطيع قراءته، ولا حتى مدير النظام… والحماية من المحاولات الخاطئة
// المتكرّرة». فالرمز يُخزَّن تجزئةً bcrypt بملحٍ خاص بكل رمز (كما كلمة المرور في
// Password.mjs)، ولا يُعاد إلى أي واجهة، والمحاولات الخاطئة تُعدّ في القاعدة —
// لا في الذاكرة كما في Portal.mjs — فإعادة تشغيل الخادم لا تمسح العدّاد.
//
// قرارات محضة إلا hashPin/verifyPin: لا قاعدة بيانات.

import bcrypt from "bcryptjs";

export const PIN_LENGTH = 6;

// تكلفة bcrypt أعلى من كلمة المرور (10): الرمز ستة أرقام فقط — مليون احتمال —
// فكل محاولةٍ على نسخةٍ مسروقة من القاعدة يجب أن تكون غالية.
const PIN_COST = 12;

// خمس محاولات خاطئة متتالية ثم قفل، والقفل يطول كلما تكرّر.
export const MAX_FAILED = 5;
export const LOCK_STEPS_MS = [15 * 60 * 1000, 60 * 60 * 1000, 24 * 60 * 60 * 1000];

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** الرمز كما كُتب — بالأرقام العربية أو الهندية أو اللاتينية — أرقاماً لاتينية بلا مسافات. */
export const normalizePin = (raw) => String(raw ?? "")
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/\s+/g, "");

const isSequence = (pin) => {
    const digits = [...pin].map(Number);
    const step = digits[1] - digits[0];
    if (Math.abs(step) !== 1) return false;
    return digits.every((d, i) => i === 0 || d - digits[i - 1] === step);
};

/** سبب رفض الرمز الجديد، أو null حين يصلح. */
export const pinProblem = (raw) => {
    const pin = normalizePin(raw);
    if (!new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin)) return `الرمز ${PIN_LENGTH} أرقام بالضبط`;
    if (/^(\d)\1+$/.test(pin)) return "رمزٌ من رقمٍ واحد مكرّر سهل التخمين — اختر غيره";
    if (isSequence(pin)) return "رمزٌ متسلسل (مثل 123456) سهل التخمين — اختر غيره";
    return null;
};

export const hashPin = (raw) => bcrypt.hash(normalizePin(raw), PIN_COST);

// تجزئةٌ وهمية تُقارَن حين لا رمز مخزّناً، فيستغرق الردّ الوقت نفسه.
let dummyHash = null;
const dummy = async () => (dummyHash ||= await bcrypt.hash("000000", PIN_COST));

/** يقارن دائماً، حتى بلا تجزئة مخزّنة، كي لا يكشف التوقيت وجود الرمز. */
export const verifyPin = async (raw, hash) => {
    const pin = normalizePin(raw);
    if (!hash || !/^\d+$/.test(pin)) {
        await bcrypt.compare(pin || "0", await dummy());
        return false;
    }
    return bcrypt.compare(pin, hash);
};

const time = (value) => {
    if (!value) return null;
    const t = value instanceof Date ? value.getTime() : new Date(value).getTime();
    return Number.isNaN(t) ? null : t;
};

/**
 * حال القفل الآن.
 * @param {{failed_count?: number, locked_until?: Date|string|null}} record
 * @returns {{locked: boolean, until: Date|null, remaining: number}}
 */
export const lockState = (record, now = Date.now()) => {
    const until = time(record?.locked_until);
    if (until && until > now) return { locked: true, until: new Date(until), remaining: 0 };
    // قفلٌ انقضى: تبدأ المحاولات من جديد.
    const failed = until ? 0 : Number(record?.failed_count || 0);
    return { locked: false, until: null, remaining: Math.max(0, MAX_FAILED - failed) };
};

/**
 * ما يُحفظ بعد محاولةٍ خاطئة. القفل الأول ربع ساعة، ثم ساعة، ثم يوم.
 * @returns {{failed_count: number, lock_count: number, locked_until: Date|null, locked: boolean, remaining: number}}
 */
export const afterFailure = (record, now = Date.now()) => {
    const until = time(record?.locked_until);
    const expired = until && until <= now;
    const failed = (expired ? 0 : Number(record?.failed_count || 0)) + 1;
    const locks = Number(record?.lock_count || 0);

    if (failed >= MAX_FAILED) {
        const step = LOCK_STEPS_MS[Math.min(locks, LOCK_STEPS_MS.length - 1)];
        return {
            failed_count: 0,
            lock_count: locks + 1,
            locked_until: new Date(now + step),
            locked: true,
            remaining: 0,
        };
    }
    return { failed_count: failed, lock_count: locks, locked_until: null, locked: false, remaining: MAX_FAILED - failed };
};

/** ما يُحفظ بعد رمزٍ صحيح: العدّادات تُصفَّر. */
export const afterSuccess = () => ({ failed_count: 0, lock_count: 0, locked_until: null });

/** «مقفل حتى …» بتوقيت مسقط، للرسالة. */
export const lockMessage = (until) => {
    const at = until instanceof Date ? until : new Date(until);
    const label = Number.isNaN(at.getTime())
        ? ""
        : ` حتى ${at.toLocaleString("ar-OM", { timeZone: "Asia/Muscat", hour: "2-digit", minute: "2-digit", day: "numeric", month: "numeric" })}`;
    return `رمز التوقيع مقفل بعد محاولات خاطئة متكرّرة${label}`;
};

export const wrongPinMessage = (remaining) => remaining > 0
    ? `رمز التوقيع غير صحيح — بقيت ${remaining} ${remaining === 1 ? "محاولة" : "محاولات"} قبل القفل`
    : "رمز التوقيع غير صحيح";
