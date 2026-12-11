// مركز الإشعارات: إشعارات النادي (أو الفريق) وإشعارات الحساب نفسه معاً — دعوة اجتماعٍ
// تصل صاحبها وحده، لا كل حسابات ناديه. الملف نفسه في لوحتي النادي والفريق.

type Item = { id: string; createdAt?: string | null; isRead?: boolean | null };

/** «11/12/2026 22:30:00» → «2026-12-11 22:30:00»: ترتيبٌ صحيح بين الأيام والشهور. */
export const feedSortKey = (createdAt?: string | null): string => {
    const match = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2}(?::\d{2})?)/.exec(String(createdAt || ""));
    return match ? `${match[3]}-${match[2]}-${match[1]} ${match[4]}` : String(createdAt || "");
};

/** يجمع القوائم بلا تكرار، الأحدث أولاً. */
export const mergeFeeds = <T extends Item>(...lists: (T[] | null | undefined)[]): T[] => {
    const seen = new Set<string>();
    const all: T[] = [];
    for (const list of lists) {
        for (const item of list || []) {
            if (!item?.id || seen.has(item.id)) continue;
            seen.add(item.id);
            all.push(item);
        }
    }
    return all.sort((a, b) => feedSortKey(b.createdAt).localeCompare(feedSortKey(a.createdAt))).slice(0, 20);
};
