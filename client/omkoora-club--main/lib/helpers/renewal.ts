// تجديد انتساب الفرق بمهلةٍ وقفل (العميل، 2026-12-31) — ما تعرضه قائمة النادي، كما يقرّره الخادم
// (omkoora-backend--main/src/Helpers/teamRenewal.mjs). محضٌ: يُختبر بلا واجهة.

export type RenewalStage = "renewed" | "waived" | "review" | "locked" | "overdue" | "due" | "open" | "none";

export const RENEWAL_MIN_DAYS = 1;
export const RENEWAL_MAX_DAYS = 365;
export const RENEWAL_NOTE = "الرجاء تجديد شهادة الانتساب";

// قاعدة القفل كما يقرّرها الخادم (مراجعة 2026-12-31): الإيصال المرفوع في الموعد لا يقفل ما دام عند النادي.
export const RENEWAL_LOCK_RULE = "بعد آخر موعد لا يرى الفريق إلا صفحة «تجديد شهادة الانتساب» حتى يدفع إلكترونياً أو يُعتمد إيصاله."
    + " ومن رفع إيصاله في الموعد لا تُقفل لوحته ما دام الإيصال عندك — وإن رفضته بعد الموعد أُقفلت حتى يرفع غيره أو يدفع.";

export const RENEWAL_STAGE_LABEL: Record<RenewalStage, string> = {
    renewed: "جدّد",
    waived: "أُعفي",
    review: "إيصال بانتظار اعتمادك",
    locked: "اللوحة مقفلة",
    overdue: "مضت المهلة",
    due: "في المهلة",
    open: "مطالبة بلا موعد",
    none: "لم يُذكَّر",
};

export const RENEWAL_STAGE_COLOR: Record<RenewalStage, string> = {
    renewed: "teal",
    waived: "teal",
    review: "blue",
    locked: "red",
    overdue: "orange",
    due: "yellow",
    open: "gray",
    none: "gray",
};

/**
 * تاريخٌ يُقرأ كما كُتب وسط النص العربي (2027-01-30 لا 30-01-2027)، ولا ينكسر سطره عند الشَّرطة على
 * الجوال: شَرطةٌ لا تنكسر (U+2011) بين عزلٍ من اليسار إلى اليمين.
 */
export const ltrDate = (day: string | null | undefined) => (day ? `\u2066${String(day).replace(/-/g, "\u2011")}\u2069` : "");

/** اليوم بتوقيت مسقط، YYYY-MM-DD. */
export const omanToday = (now: Date = new Date()) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Muscat" }).format(now);

/** اليوم بعد n يوماً — بالتقويم وحده. */
export const addDays = (day: string, n: number): string => {
    const base = new Date(`${String(day).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(base.getTime())) return "";
    base.setUTCDate(base.getUTCDate() + Number(n || 0));
    return base.toISOString().slice(0, 10);
};

/** «30 يوماً»، «يومان»، «يوم واحد». */
export const daysText = (n: number) => {
    if (n === 1) return "يوم واحد";
    if (n === 2) return "يومان";
    const tail = n % 100;
    if (tail >= 3 && tail <= 10) return `${n} أيام`;
    return `${n} يوماً`;
};

/** «بقي 12 يوماً»، «اليوم آخر يوم»، «مضى يومان». */
export const daysLeftText = (left: number | null | undefined) => {
    if (left === null || left === undefined) return "";
    if (left > 0) return `بقي ${daysText(left)}`;
    if (left === 0) return "اليوم آخر يوم";
    return `مضى ${daysText(-left)}`;
};

/** مهلةٌ يقبلها الخادم. */
export const validDays = (value: unknown) => {
    const n = Number(value);
    return Number.isInteger(n) && n >= RENEWAL_MIN_DAYS && n <= RENEWAL_MAX_DAYS;
};

/** من يصله التذكير: من لم يُذكَّر، ومن عليه مطالبةٌ بلا موعد. */
export const remindable = (stage: string) => stage === "none" || stage === "open";

/** ما يُفعل بمطالبةٍ في كل حال. */
export const renewalActions = (row: { stage: string; claim?: any }) => {
    const claim = row?.claim;
    const open = ["locked", "overdue", "due", "review"].includes(row?.stage);
    return {
        extend: Boolean(claim?.due_date) && open,
        waive: Boolean(claim) && claim.status === "waiting" && ["locked", "overdue", "due", "open"].includes(row.stage),
        withdraw: Boolean(claim?.due_date) && open,
        review: row?.stage === "review" || (row?.stage === "locked" && claim?.status === "submitted"),
    };
};
