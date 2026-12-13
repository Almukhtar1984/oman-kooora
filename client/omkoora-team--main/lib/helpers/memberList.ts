// ترتيب أعضاء الفريق والبحث عنهم برقم العضوية (العميل، 2026-12-13). نسخةٌ من
// لوحة النادي (client/omkoora-club--main/lib/helpers/memberList.ts) لما تحتاجه
// لوحة الفريق منها.

/** نص البحث: أرقام لاتينية، ومسافة واحدة بين الكلمات. */
const normalizeSearchQuery = (raw: string | null | undefined): string =>
    (raw || "")
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
        .replace(/\s+/g, " ")
        .trim();

export type SortDirection = "asc" | "desc";
export type MemberSort = "number" | "name" | "joined";

export const MEMBER_SORTS: { value: MemberSort; label: string }[] = [
    { value: "number", label: "رقم العضوية" },
    { value: "name", label: "الاسم" },
    { value: "joined", label: "تاريخ الانتساب" },
];

export const DIRECTION_LABELS: Record<MemberSort, Record<SortDirection, string>> = {
    number: { asc: "تصاعدي", desc: "تنازلي" },
    name: { asc: "أ ← ي", desc: "ي ← أ" },
    joined: { asc: "الأقدم أولاً", desc: "الأحدث أولاً" },
};

/** الاتجاه المعتاد لكل ترتيب: الأرقام والأسماء من أولها، والتواريخ من أحدثها. */
export const defaultDirection = (sort: MemberSort): SortDirection => (sort === "joined" ? "desc" : "asc");

export const memberName = (member: any): string =>
    [member?.first_name, member?.second_name, member?.third_name, member?.tribe].filter(Boolean).join(" ");

/** بحثٌ بالاسم أو الرقم المدني أو رقم العضوية؛ كل كلمة توجد في أي موضع من الاسم. */
export const matchesMember = (member: any, query: string): boolean => {
    const q = normalizeSearchQuery(query).toLowerCase();
    if (!q) return true;
    if ([member?.card_number, member?.membership_number].some((value) => String(value ?? "").toLowerCase().includes(q))) return true;
    const name = memberName(member).toLowerCase();
    return q.split(" ").every((word) => name.includes(word));
};

const numberOf = (member: any): number => {
    const value = parseInt(member?.membership_number, 10);
    return Number.isNaN(value) ? NaN : value;
};
const timeOf = (value: any): number => Date.parse(String(value || "").replace(" ", "T"));

/**
 * مرتَّبون — ومن لا رقم له أو لا تاريخ آخراً في الاتجاهين، ولا يُسقَط أحد.
 * query: من طابق رقمه البحث تماماً يأتي أولاً: البحث عن 12 يجد 12 قبل 112 و1203.
 */
export const sortMembers = <T,>(list: T[], sort: MemberSort, direction: SortDirection, query = ""): T[] => {
    const sign = direction === "desc" ? -1 : 1;
    const collator = new Intl.Collator("ar");
    const exact = normalizeSearchQuery(query);
    const keyed = list.map((member: any) => ({
        member,
        exact: Boolean(exact) && (member?.membership_number === exact || member?.card_number === exact),
        number: numberOf(member),
        name: memberName(member),
        time: timeOf(member?.membership_date || member?.createdAt),
    }));
    const missingLast = (a: number, b: number): number | null => {
        if (Number.isNaN(a) && Number.isNaN(b)) return 0;
        if (Number.isNaN(a)) return 1;
        if (Number.isNaN(b)) return -1;
        return null;
    };
    keyed.sort((a, b) => {
        if (a.exact !== b.exact) return a.exact ? -1 : 1;
        if (sort === "name") return sign * collator.compare(a.name, b.name);
        const [x, y] = sort === "number" ? [a.number, b.number] : [a.time, b.time];
        const missing = missingLast(x, y);
        return (missing ?? sign * (x - y)) || collator.compare(a.name, b.name);
    });
    return keyed.map(({ member }) => member as T);
};
