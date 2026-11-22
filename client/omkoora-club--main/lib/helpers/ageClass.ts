// الفئة العمرية من تاريخ الميلاد مباشرة (العميل، 2026-11-22): لا تُختار، بل
// تُحسب — والخادم يكتبها ويُعيد حسابها كل ليلة (src/Helpers/ageClass.mjs).
// الملف نفسه في تطبيقي النادي والفريق.
//
//   البراعم 5–10 · الأشبال 11–13 · الناشئون 14–16 · الشباب 17–20
//   الفريق الأولمبي 21–23 · الفريق الأول فوق 23

export const AGE_CLASSES = [
    { value: "buds", label: "البراعم", maxAge: 10 },
    { value: "cubs", label: "الأشبال", maxAge: 13 },
    { value: "juniors", label: "الناشئون", maxAge: 16 },
    { value: "youth", label: "الشباب", maxAge: 20 },
    { value: "olympic", label: "الفريق الأولمبي", maxAge: 23 },
    { value: "firstDegree", label: "الفريق الأول", maxAge: Infinity },
];

/** الفئات القديمة التي كانت تُختار يدوياً — تبقى لمن لا تاريخ ميلاد له. */
export const LEGACY_AGE_CLASSES = [
    { value: "secondDegree", label: "تحت 23 سنة" },
    { value: "young", label: "تحت 18 سنة" },
    { value: "rookies", label: "تحت 16 سنة" },
];

/** خيارات القائمة لمن لا يُفهم تاريخ ميلاده: الفئات الست وحدها. */
export const AGE_CLASS_OPTIONS = AGE_CLASSES.map(({ value, label }) => ({ value, label }));

const LABELS: Record<string, string> = Object.fromEntries(
    [...AGE_CLASSES, ...LEGACY_AGE_CLASSES].map((c) => [c.value, c.label]),
);

/** اسم الفئة بالعربية. */
export const ageClassLabel = (value?: string | null) => (value ? LABELS[value] || "" : "");

type Ymd = { y: number; m: number; d: number };

const validDate = (y: number, m: number, d: number): Ymd | null => {
    if (!(y > 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? { y, m, d } : null;
};

/** تاريخ الميلاد كما خُزّن أو أُدخل (نصاً أو Date) ← {y, m, d}، أو null. */
export const parseBirthDate = (raw: unknown): Ymd | null => {
    if (raw instanceof Date) {
        return isNaN(raw.getTime()) ? null : validDate(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
    }
    const s = String(raw ?? "").trim();
    if (!s) return null;
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return validDate(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (m) return validDate(+m[3], +m[2], +m[1]);
    m = s.match(/^(\d{4,5})(\.\d+)?$/);
    if (m) {
        const date = new Date(Date.UTC(1899, 11, 30) + Number(m[1]) * 86400000);
        return validDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    }
    return null;
};

const todayYmd = (now = new Date()): Ymd => ({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });

/** العمر بالسنوات الكاملة، أو null إن لم يُفهم التاريخ أو كان العمر مستحيلاً. */
export const ageFromBirth = (raw: unknown, today: Ymd = todayYmd()): number | null => {
    const b = parseBirthDate(raw);
    if (!b) return null;
    const age = today.y - b.y - (today.m < b.m || (today.m === b.m && today.d < b.d) ? 1 : 0);
    return age >= 3 && age <= 80 ? age : null;
};

/** الفئة العمرية من تاريخ الميلاد، أو null إن لم يُفهم. */
export const ageClassFromBirth = (raw: unknown, today?: Ymd): string | null => {
    const age = ageFromBirth(raw, today);
    return age === null ? null : AGE_CLASSES.find((c) => age <= c.maxAge)!.value;
};

/** ما يُعرض على البطاقة والجدول: الفئة من العمر إن عُرف، وإلا المخزّنة. */
export const playerAgeClassLabel = (storedClass?: string | null, birth?: unknown) =>
    ageClassLabel(ageClassFromBirth(birth) || storedClass) || "";

/** فئة اللاعب كما تُعرض وتُصفّى: من عمره إن عُرف، وإلا المخزّنة. */
export const playerAgeClass = (player: any): string | null =>
    ageClassFromBirth(player?.person?.date_birth ?? player?.date_birth) || player?.class || null;

/** خيارات فلتر «الفئة»: الست، ثم القديمة لمن لا تاريخ ميلاد له. */
export const AGE_CLASS_FILTER_OPTIONS = [...AGE_CLASSES, ...LEGACY_AGE_CLASSES].map(({ value, label }) => ({ value, label }));
