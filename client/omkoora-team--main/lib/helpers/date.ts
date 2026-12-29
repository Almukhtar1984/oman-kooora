// people.date_birth is a free-text column: besides the YYYY-MM-DD the forms
// write, older and imported rows hold DD/MM/YYYY, Arabic-Indic digits or raw
// Excel serial numbers. `new Date()` turns most of those into an Invalid Date,
// which date inputs then save back as the string "Invalid Date" and
// date-differencer throws on (taking the whole page down).

const toAsciiDigits = (value: string) =>
    value
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

const build = (year: number, month: number, day: number): Date | null => {
    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const date = new Date(year, month - 1, day);
    // Rejects overflow such as 31/02 rolling into March.
    return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
};

// Excel stores dates as days since 1899-12-30.
const fromExcelSerial = (serial: number): Date | null => {
    const utc = new Date(Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000);
    return build(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate());
};

export const isValidDate = (value: unknown): value is Date =>
    value instanceof Date && !Number.isNaN(value.getTime());

/** Best-effort parse of a stored date; returns null instead of an Invalid Date. */
export const parseDate = (value: unknown): Date | null => {
    if (value === null || value === undefined || value === "") return null;
    if (value instanceof Date) return isValidDate(value) ? value : null;
    if (typeof value === "number") return value > 0 && value < 100000 ? fromExcelSerial(value) : null;

    const text = toAsciiDigits(String(value)).trim();
    if (!text) return null;

    // YYYY-MM-DD, YYYY/MM/DD, and ISO timestamps (date part only, so the
    // stored day never shifts with the browser's timezone).
    let m = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/);
    if (m) return build(+m[1], +m[2], +m[3]);

    // DD/MM/YYYY is the local convention; fall back to MM/DD/YYYY only when
    // the second part cannot be a month.
    m = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
    if (m) {
        const [a, b, year] = [+m[1], +m[2], +m[3]];
        return b > 12 ? build(year, a, b) : build(year, b, a);
    }

    if (/^\d{4,5}(\.\d+)?$/.test(text)) {
        const n = Number(text);
        return n >= 10000 ? fromExcelSerial(n) : null; // a bare 4-digit value is a year, not a date
    }

    const fallback = new Date(text);
    return isValidDate(fallback) ? build(fallback.getFullYear(), fallback.getMonth() + 1, fallback.getDate()) : null;
};

/** Whole years between `birth` and `now`; null when the birth date is unusable. */
export const ageInYears = (birth: unknown, now: Date = new Date()): number | null => {
    const date = parseDate(birth);
    if (!date) return null;
    let years = now.getFullYear() - date.getFullYear();
    const beforeBirthday =
        now.getMonth() < date.getMonth() ||
        (now.getMonth() === date.getMonth() && now.getDate() < date.getDate());
    if (beforeBirthday) years--;
    return years;
};

/**
 * A stored date as YYYY-MM-DD, or a dash. `dayjs(null).format()` printed
 * "Invalid Date", and `dayjs(undefined)` silently printed TODAY for a date that
 * was never set — a membership "ending" the day you look at it.
 */
export const formatDay = (value: unknown, fallback = "—"): string => {
    const date = parseDate(value);
    if (!date) return fallback;
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/**
 * التاريخ كما يُحفظ من نافذة إضافةٍ أو تعديل (2026-12-29). original: ما في السجلّ قبل فتحها.
 *
 * كانت النوافذ تكتب للتاريخ الفارغ قيمةً خاطئة عند أي حفظ: new Date(null) يوم 1970-01-01،
 * وdayjs(null).format() النصّ «Invalid Date»، وdayjs(undefined).format() تاريخ اليوم. فصار:
 *   - تاريخٌ مختار: YYYY-MM-DD — وإن كان يوم المحفوظ نفسه أُعيد المحفوظ كما هو، فلا يتغيّر نصّه.
 *   - فارغ: null — إلا أن يكون المحفوظ ما لا يُقرأ فظهر فارغاً، فيُعاد كما هو: لم يُلمس.
 * فالفتح ثم الحفظ دون لمس التاريخ لا يغيّر فارغاً ولا موجوداً.
 */
export const dateForSave = (value: unknown, original: unknown = null): string | null => {
    const chosen = parseDate(value);
    const stored = original === undefined || original === null || original === "" ? null : original;
    const storedDay = stored === null ? null : parseDate(stored);
    if (chosen) {
        const day = formatDay(chosen, "");
        return storedDay && typeof stored === "string" && formatDay(storedDay, "") === day ? stored : day;
    }
    return stored !== null && !storedDay ? String(stored) : null;
};

/**
 * تاريخ بداية العضوية للأعضاء والجهاز الفني (2026-12-29): العمود NOT NULL، فالحفظ بدونه كان
 * يسقط — وفي التعديل بعد أن يُحفظ الشخص. يُتحقق منه قبل الإرسال (قاعدة useForm)، والخادم يرفضه أيضاً.
 */
export const MEMBERSHIP_START_REQUIRED = "اختر تاريخ بداية العضوية";
export const membershipStartError = (value: unknown): string | null => (parseDate(value) ? null : MEMBERSHIP_START_REQUIRED);

/**
 * تاريخا الإعارة في «تمديد» النادي و«تجديد العقد» في الفريق (2026-12-29) — كما يقولهما الخادم
 * (Helpers/loanDates.mjs): بدايةٌ ونهاية قائمتان، والنهاية ليست قبل البداية، وإعارةٌ لم تُقبل بعد
 * لا تأخذ نهايةً مضت (تُعتمد فيعود لاعبها في الليلة نفسها). today: YYYY-MM-DD، اليوم افتراضاً.
 */
export const LOAN_DATES_MISSING = "حدد تاريخ بداية ونهاية الإعارة";
export const LOAN_DATES_ORDER = "تاريخ النهاية يجب أن يكون بعد تاريخ البداية";
export const LOAN_END_PASSED = "تاريخ نهاية الإعارة مضى — اختر تاريخاً من اليوم فصاعداً";
export const loanDatesError = (
    start: unknown,
    end: unknown,
    { accepted = false, today = formatDay(new Date(), "") }: { accepted?: boolean; today?: string } = {},
): string | null => {
    const from = formatDay(start, "");
    const to = formatDay(end, "");
    if (!from || !to) return LOAN_DATES_MISSING;
    if (to < from) return LOAN_DATES_ORDER;
    if (!accepted && to < today) return LOAN_END_PASSED;
    return null;
};

/**
 * «تجديد العقد» في الفريق (2026-12-29): نهايةٌ جديدة بعد النهاية الحالية، وبداية الإعارة المحفوظة
 * كما هي — ثم قواعد التاريخين نفسها (loanDatesError).
 */
export const LOAN_RENEW_END_REQUIRED = "اختر تاريخ نهاية الإعارة الجديد";
export const LOAN_RENEW_AFTER_END = "تاريخ النهاية الجديد يجب أن يكون بعد نهاية الإعارة الحالية";
export const loanRenewError = (
    loan: { date_start?: unknown; date_end?: unknown; status?: string | null } | null | undefined,
    newEnd: unknown,
    options: { today?: string } = {},
): string | null => {
    const end = formatDay(newEnd, "");
    if (!end) return LOAN_RENEW_END_REQUIRED;
    const current = formatDay(loan?.date_end, "");
    if (current && end <= current) return LOAN_RENEW_AFTER_END;
    return loanDatesError(loan?.date_start, end, { accepted: loan?.status === "accepted", ...options });
};
