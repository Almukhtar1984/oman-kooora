// تاريخ الميلاد: قارئٌ واحد للخادم كله.
//
// people.date_birth نصٌّ حرّ. تكتبه النماذج YYYY-MM-DD، وفي الصفوف القديمة والمستوردة:
//   - YYYY-DD-MM: دفعات استيراد قديمة (2025-08 حتى 2026-05) قلبت الشهر واليوم.
//     يُعرف المقلوب حين تكون الخانة الوسطى فوق 12 والأخيرة شهراً.
//   - D/M/YYYY (ومنها M/D/YYYY حين لا تكون الخانة الثانية شهراً).
//   - رقم يومٍ من Excel (خمسة أرقام: الأيام منذ 1899-12-30).
//   - أرقام عربية، وتواريخ بوقت («2008-05-11T00:00:00» أو «2008-05-11 00:00:00»).
// وما عدا ذلك (فارغ، «Invalid Date»، صيغ مكسورة) لا يُقرأ ولا يُخمَّن.

const toAsciiDigits = (text) => text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

/** {y, m, d} لتاريخٍ قائم في التقويم، وإلا null (31/02 لا يُقبل). */
const valid = (y, m, d) => {
    if (!(y >= MIN_YEAR && y <= MAX_YEAR && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? { y, m, d } : null;
};

// أكبر رقم Excel يُقبل تاريخَ ميلاد: 2100-12-31.
const EXCEL_MAX = 73415;

const fromExcel = (serial) => {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000);
    return valid(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};

/**
 * يقرأ تاريخ الميلاد ويقول بأي صيغةٍ كُتب:
 *   kind: "iso" | "swapped" | "dmy" | "mdy" | "excel" | "date" | "empty" | "invalid"
 *   date: {y, m, d} أو null
 */
export const readBirthDate = (raw) => {
    if (raw === null || raw === undefined) return { kind: "empty", date: null };
    if (raw instanceof Date) {
        if (Number.isNaN(raw.getTime())) return { kind: "invalid", date: null };
        const date = valid(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate());
        return { kind: date ? "date" : "invalid", date };
    }
    if (typeof raw === "number") raw = String(raw);
    const text = toAsciiDigits(String(raw)).trim();
    if (!text) return { kind: "empty", date: null };

    let m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/);
    if (m) {
        const [y, a, b] = [+m[1], +m[2], +m[3]];
        if (a <= 12) {
            const date = valid(y, a, b);
            return { kind: date ? "iso" : "invalid", date };
        }
        // الخانة الوسطى فوق 12: ليست شهراً، فالتاريخ مكتوب YYYY-DD-MM.
        const date = b <= 12 ? valid(y, b, a) : null;
        return { kind: date ? "swapped" : "invalid", date };
    }

    m = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:$|\s)/);
    if (m) {
        const [a, b, y] = [+m[1], +m[2], +m[3]];
        if (b <= 12) {
            const date = valid(y, b, a);
            return { kind: date ? "dmy" : "invalid", date };
        }
        const date = a <= 12 ? valid(y, a, b) : null;
        return { kind: date ? "mdy" : "invalid", date };
    }

    // رقم Excel: خمسة أرقام (ومعه كسرٌ أحياناً). أربعة أرقام سنةٌ لا تاريخ.
    m = text.match(/^(\d{5})(?:\.\d+)?$/);
    if (m && +m[1] <= EXCEL_MAX) {
        const date = fromExcel(+m[1]);
        return { kind: date ? "excel" : "invalid", date };
    }

    return { kind: "invalid", date: null };
};

/** {y, m, d} أو null. */
export const parseBirthDate = (raw) => readBirthDate(raw).date;

const pad = (n) => String(n).padStart(2, "0");

/** YYYY-MM-DD، أو null حين لا يُقرأ. */
export const formatBirthDate = (raw) => {
    const date = parseBirthDate(raw);
    return date ? `${date.y}-${pad(date.m)}-${pad(date.d)}` : null;
};

/**
 * العمر بالسنين الكاملة يوم `today` ({y, m, d} أو Date بتقويمه المحلي)، أو null.
 * لا حدود هنا للعمر: كلّ مستدعٍ يقرّر ما يقبله.
 */
export const ageFromBirthDate = (raw, today = new Date()) => {
    const b = parseBirthDate(raw);
    if (!b) return null;
    const t = today instanceof Date
        ? { y: today.getFullYear(), m: today.getMonth() + 1, d: today.getDate() }
        : today;
    return t.y - b.y - (t.m < b.m || (t.m === b.m && t.d < b.d) ? 1 : 0);
};
