// اسم رئيس الفريق كما يعرضه الخادم (Team.president_name): صاحب حساب رأس الفريق — الرئيس،
// ثم الحساب الأساسي — وإلا teams.manager_name (العميل، 2026-12-31: «الفرق تطالب يكون الرئيس
// الجديد في صفحة الفريق»). والملف نفسه في لوحتي النادي والفريق.

export const PRESIDENT_LABEL = "رئيس الفريق";

type TeamLike = {
    president_name?: string | null;
    manager_name?: string | null;
    admin?: unknown;
} | null | undefined;

/** اسم الرئيس، أو null. */
export const presidentName = (team: TeamLike): string | null =>
    (team?.president_name || team?.manager_name || "").trim() || null;

/**
 * سطر «رئيس الفريق» في صفحة الفريق. وحين يُسأل عن الحساب (لوحة النادي) فاسمٌ بلا حساب
 * رأسٍ يُعلَّم «(بدون حساب)».
 */
export const presidentText = (team: TeamLike, { markNoAccount = false } = {}): string | null => {
    const name = presidentName(team);
    if (!name) return null;
    return markNoAccount && !team?.admin ? `${name} (بدون حساب)` : name;
};
