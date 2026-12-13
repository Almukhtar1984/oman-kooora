// العضوية الموحّدة: اللاعبون والجهاز الفني ومجلس الإدارة وأعضاء الجمعية في
// قائمة واحدة، لكل منهم تصنيفه.
//
// The club's membership lives in four tables, and the screen that was meant to
// show "the members" showed only the fourth — so a club with hundreds of
// players read "لا يوجد بيانات" and concluded the platform had lost them.
//
// The four tables stay as they are. In particular the assembly register keeps
// its own columns — membership number, membership date, subscription — which
// the owner asked explicitly not to lose in any merge. What is unified is the
// reading of them, not the storing.

export const MEMBERSHIP_KINDS = [
    { kind: "player",    label: "لاعب" },
    { kind: "technical", label: "جهاز فني" },
    { kind: "board",     label: "مجلس إدارة" },
    { kind: "assembly",  label: "عضو أساسي" },
];

const KIND_KEYS = MEMBERSHIP_KINDS.map((k) => k.kind);

export const kindLabel = (kind) =>
    MEMBERSHIP_KINDS.find((k) => k.kind === kind)?.label || "";

export const MEMBERSHIP_SORTS = ["number", "name", "joined", "registered"];

const PERSON_STATUSES = ["accepted", "waiting", "rejected", "suspended"];
const SUBSCRIPTIONS = ["active", "expired", "none"];
const MAX_SEARCH_WORDS = 6;

const toAsciiDigits = (text) => String(text ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/** كلمات البحث أنماطَ LIKE: كل كلمة توجد في أي موضع من الاسم، و% و_ حرفان لا رمزان. */
export const searchPatterns = (search) =>
    String(search ?? "").split(/\s+/).filter(Boolean).slice(0, MAX_SEARCH_WORDS)
        .map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`);

/**
 * Clean what the client asked for before it reaches SQL.
 *
 * An unknown classification or status is dropped rather than passed through:
 * a filter nobody can satisfy would read as "the club has no members", which
 * is the exact misunderstanding this screen exists to end.
 *
 * الترتيب الافتراضي الأحدث تسجيلاً، كما كانت الصفحة قبل أن يُطلب الترتيب.
 */
export const normalizeMembershipFilters = ({ kind, status, subscription, search, sort, direction, page, limit } = {}) => {
    const cleanLimit = Math.min(Math.max(Number(limit) || 50, 1), 200);
    const cleanPage = Math.max(Number(page) || 1, 1);
    const term = toAsciiDigits(search).replace(/\s+/g, " ").trim();
    // حالة الشخص «قيد الانتظار» تجمع من ينتظر الفريق ومن ينتظر النادي.
    const person = status === "waiting_club" ? "waiting" : status;
    const order = MEMBERSHIP_SORTS.includes(sort) ? sort : "registered";

    return {
        kind: KIND_KEYS.includes(kind) ? kind : null,
        status: PERSON_STATUSES.includes(person) ? person : null,
        subscription: SUBSCRIPTIONS.includes(subscription) ? subscription : null,
        search: term || null,
        sort: order,
        direction: ["asc", "desc"].includes(direction) ? direction : (order === "registered" ? "desc" : "asc"),
        limit: cleanLimit,
        offset: (cleanPage - 1) * cleanLimit,
        page: cleanPage,
    };
};

/**
 * جملة الترتيب — من قائمةٍ مغلقة، لا من نصّ المستدعي. من لا رقم له أو لا تاريخ
 * يأتي آخراً في الاتجاهين، ومن طابق رقمه البحث تماماً يأتي أولاً.
 */
export const membershipOrder = ({ sort, direction, search } = {}) => {
    const dir = direction === "desc" ? "DESC" : "ASC";
    const number = "CAST(person.membership_number AS UNSIGNED)";
    const name = "CONVERT(person.full_name USING utf8mb4) COLLATE utf8mb4_unicode_ci";
    const keys = {
        number:     ["(person.membership_number IS NULL)", `${number} ${dir}`, name],
        name:       [`${name} ${dir}`, number],
        joined:     ["(person.membership_date IS NULL)", `person.membership_date ${dir}`, number],
        registered: [`person.createdAt ${dir}`, number],
    }[sort] || [`person.createdAt ${dir}`];
    const exact = /^\d+$/.test(search || "")
        ? ["(COALESCE(person.membership_number, '') = :search) DESC", "(COALESCE(person.card_number, '') = :search) DESC"]
        : [];
    return [...exact, ...keys, "person.identity"].join(", ");
};

/** Counts per classification, every kind present even at zero. */
export const membershipCounts = (rawCounts = []) => {
    const found = new Map(rawCounts.map((row) => [row.kind, Number(row.count) || 0]));
    return MEMBERSHIP_KINDS.map(({ kind, label }) => ({
        kind,
        label,
        count: found.get(kind) || 0,
    }));
};
