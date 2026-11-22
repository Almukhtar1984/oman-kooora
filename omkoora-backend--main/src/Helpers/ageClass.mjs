// الفئة العمرية من تاريخ الميلاد مباشرة (العميل، 2026-11-22): لا يختارها أحد،
// والنظام ينقل اللاعب إلى الفئة التالية يوم يكمل سنته — دون تعديل يدوي.
//
//   البراعم 5–10 · الأشبال 11–13 · الناشئون 14–16 · الشباب 17–20
//   الفريق الأولمبي 21–23 · الفريق الأول فوق 23
//
// العمر يُحسب بتاريخ اليوم في عُمان. ومن لا يُفهم تاريخ ميلاده (فارغ، أو
// «Invalid Date»، أو عمرٌ مستحيل) تبقى فئته كما هي.

/** الفئات بالترتيب، وأكبر عمرٍ في كل فئة. */
export const AGE_CLASSES = [
    { value: "buds", label: "البراعم", maxAge: 10 },
    { value: "cubs", label: "الأشبال", maxAge: 13 },
    { value: "juniors", label: "الناشئون", maxAge: 16 },
    { value: "youth", label: "الشباب", maxAge: 20 },
    { value: "olympic", label: "الفريق الأولمبي", maxAge: 23 },
    { value: "firstDegree", label: "الفريق الأول", maxAge: Infinity },
];

export const AGE_CLASS_VALUES = AGE_CLASSES.map((c) => c.value);

/** الفئات القديمة التي كانت تُختار يدوياً — تبقى لمن لا تاريخ ميلاد له. */
export const LEGACY_AGE_CLASSES = [
    { value: "secondDegree", label: "تحت 23 سنة" },
    { value: "young", label: "تحت 18 سنة" },
    { value: "rookies", label: "تحت 16 سنة" },
];

/** كل قيم عمود players.class — الجديدة والقديمة. */
export const ALL_CLASS_VALUES = [...AGE_CLASS_VALUES, ...LEGACY_AGE_CLASSES.map((c) => c.value)];

const LABELS = Object.fromEntries([...AGE_CLASSES, ...LEGACY_AGE_CLASSES].map((c) => [c.value, c.label]));

export const ageClassLabel = (value) => LABELS[value] || "";

const MIN_AGE = 3;
const MAX_AGE = 80;

const validDate = (y, m, d) => {
    if (!(y > 1900 && m >= 1 && m <= 12 && d >= 1 && d <= 31)) return null;
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? { y, m, d } : null;
};

/** تاريخ الميلاد كما خُزّن ← {y, m, d}، أو null إن لم يُفهم. */
export const parseBirthDate = (raw) => {
    const s = String(raw ?? "").trim();
    if (!s) return null;
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return validDate(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
    if (m) return validDate(+m[3], +m[2], +m[1]);
    // رقم يوم Excel (ملفات اللاعبين المستوردة): الأيام منذ 1899-12-30.
    m = s.match(/^(\d{4,5})(\.\d+)?$/);
    if (m) {
        const date = new Date(Date.UTC(1899, 11, 30) + Number(m[1]) * 86400000);
        return validDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    }
    return null;
};

/** تاريخ اليوم في عُمان، مهما كانت ساعة الخادم. */
export const todayInOman = (now = new Date()) => {
    const [y, m, d] = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Muscat", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(now).split("-").map(Number);
    return { y, m, d };
};

/** العمر بالسنوات الكاملة، أو null إن لم يُفهم التاريخ أو كان العمر مستحيلاً. */
export const ageFromBirth = (raw, today = todayInOman()) => {
    const b = parseBirthDate(raw);
    if (!b) return null;
    const age = today.y - b.y - (today.m < b.m || (today.m === b.m && today.d < b.d) ? 1 : 0);
    return age >= MIN_AGE && age <= MAX_AGE ? age : null;
};

/** الفئة العمرية لعمرٍ معلوم بالسنوات الكاملة. */
export const ageClassForAge = (age) =>
    Number.isFinite(age) && age >= 0 ? AGE_CLASSES.find((c) => age <= c.maxAge).value : null;

/** الفئة العمرية من تاريخ الميلاد، أو null إن لم يُفهم. */
export const ageClassFromBirth = (raw, today = todayInOman()) => ageClassForAge(ageFromBirth(raw, today));

/** قيمة الفئة ← اسمها بالعربية (الجديدة والقديمة). */
export const AGE_CLASS_LABELS = LABELS;

/** [الاسم، القيمة] للفئات الست ثم القديمة — لإحصاء الفئات بترتيبها. */
export const AGE_CLASS_ENTRIES = [...AGE_CLASSES, ...LEGACY_AGE_CLASSES].map((c) => [c.label, c.value]);

/** اسم الفئة بالعربية ← قيمتها، لفلاتر الإحصاء (ومنها كتابات قديمة للاسم). */
export const AGE_CLASS_BY_LABEL = {
    ...Object.fromEntries(AGE_CLASS_ENTRIES),
    "الفريق الاول": "firstDegree",
    "الأولمبي": "olympic",
};

/** صفوف إحصاء الفئات: الست دائماً بترتيبها، والقديمة إن بقي فيها أحد. */
export const ageCategoryRows = (countsByLabel = {}) => [
    ...AGE_CLASSES.map((c) => ({ name: c.label, count: countsByLabel[c.label] || 0 })),
    ...LEGACY_AGE_CLASSES.filter((c) => countsByLabel[c.label]).map((c) => ({ name: c.label, count: countsByLabel[c.label] })),
];
