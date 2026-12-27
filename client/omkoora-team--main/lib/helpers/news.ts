import dayjs from "dayjs";
import "dayjs/locale/ar";
import relativeTime from "dayjs/plugin/relativeTime";
import { searchSortedData, sortedData } from "./sort";

// الملحق هنا لا في _app وحده: البطاقة تعرض «منذ …» أينما رُكّبت.
dayjs.extend(relativeTime);

// «الأخبار» و«الاستمارات» بتصميم «المراسلات» و«الاجتماعات»: تبويبات بحالة الخبر،
// وبحثٌ واحد، وصاحب كل خبر. الملف نفسه في لوحتي النادي والفريق.

export type NewsTab = "all" | "accepted" | "waiting" | "rejected";

/** حالة الخبر كما تُكتب على بطاقته. */
export const NEWS_STATUS: Record<string, { label: string; color: string }> = {
    accepted: { label: "مقبول", color: "teal" },
    waiting: { label: "قيد الانتظار", color: "yellow" },
    rejected: { label: "مرفوض", color: "red" },
};

export const NEWS_TABS: { value: NewsTab; label: string }[] = [
    { value: "all", label: "الكل" },
    { value: "accepted", label: "مقبولة" },
    { value: "waiting", label: "قيد الانتظار" },
    { value: "rejected", label: "مرفوضة" },
];

export const isNewsTab = (value: unknown): value is NewsTab => NEWS_TABS.some((tab) => tab.value === value);

/** صاحب الخبر: الفريق إن كتبه فريق، وإلا النادي. */
export const newsSource = (blog: any): { kind: "team" | "club"; name: string; logo: string | null } =>
    blog?.team
        ? { kind: "team", name: blog.team.name || "", logo: blog.team.logo || blog.team.club?.logo || null }
        : { kind: "club", name: blog?.club?.name || "", logo: blog?.club?.logo || null };

/** صورة الغلاف: أول مرفق. */
export const newsCover = (blog: any): string | null => blog?.attachment?.[0]?.content || null;

const NEWS_KEYS = ["subject", "short_description", "team.name", "club.name"];

/** الأحدث أولاً، ثم التبويب، ثم البحث في العنوان والوصف واسم الجهة. */
export const filterNews = (list: any[], { tab = "all", search = "" }: { tab?: NewsTab; search?: string } = {}) => {
    const rows = sortedData(list || []) as any[];
    const inTab = tab === "all" ? rows : rows.filter((blog) => blog?.status === tab);
    const query = search.trim();
    return query ? (sortedData(searchSortedData(inTab, NEWS_KEYS, query)) as any[]) : inTab;
};

/** عدد الأخبار في كل تبويب. */
export const newsCounts = (list: any[]): Record<NewsTab, number> => {
    const counts: Record<NewsTab, number> = { all: 0, accepted: 0, waiting: 0, rejected: 0 };
    (list || []).forEach((blog) => {
        counts.all += 1;
        if (isNewsTab(blog?.status) && blog.status !== "all") counts[blog.status as NewsTab] += 1;
    });
    return counts;
};

/** الاستمارات: الأحدث أولاً، والبحث في العنوان. */
export const filterForms = (list: any[], search = "") => {
    const rows = sortedData(list || []) as any[];
    const query = search.trim();
    return query ? (sortedData(searchSortedData(rows, ["subject"], query)) as any[]) : rows;
};

/** «منذ 3 أيام» — أو لا شيء إن لم يكن تاريخ. */
export const newsAgo = (date?: string | null): string => {
    if (!date) return "";
    const day = dayjs(date);
    return day.isValid() ? day.locale("ar").fromNow() : "";
};

/** «27 ديسمبر 2026» — أو لا شيء إن لم يكن تاريخ. */
export const newsDay = (date?: string | null): string => {
    if (!date) return "";
    const day = dayjs(date);
    return day.isValid() ? day.locale("ar").format("D MMMM YYYY") : "";
};
