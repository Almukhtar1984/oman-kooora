// اسم رئيس الفريق كما يعرضه الخادم (Team.president_name): أوّل اسم إنسان — صاحب حساب «رئيس»،
// ثم عضو «رئيس» بلا حساب، ثم الحساب الأساسي، ثم teams.manager_name (العميل، 2026-12-31: «الفرق
// تطالب يكون الرئيس الجديد في صفحة الفريق»). ومصدره (president_source) كي لا يُنسب بريد حساب
// الرأس إلى غير صاحبه: كثيرٌ من حسابات الفرق شخصه مسمّى باسم الفريق. والملف نفسه في اللوحتين.

export const PRESIDENT_LABEL = "رئيس الفريق";

/** admin: صاحب حساب الرأس نفسه؛ account: حسابٌ آخر في الفريق؛ member: عضوٌ بلا حساب. */
export type PresidentSource = "admin" | "account" | "member" | "manager_name";

type TeamLike = {
    president_name?: string | null;
    president_source?: PresidentSource | string | null;
    manager_name?: string | null;
    admin?: unknown;
} | null | undefined;

/** اسم الرئيس، أو null. */
export const presidentName = (team: TeamLike): string | null =>
    (team?.president_name || team?.manager_name || "").trim() || null;

/**
 * سطر «رئيس الفريق». وفي لوحة النادي (markNoAccount):
 *  - لا حساب رأس للفريق: «(بدون حساب)»، كما كان.
 *  - للفريق حساب رأس والاسم لعضوٍ بلا حساب: «(عضو بلا حساب)» — فالحساب لغيره.
 *  - وإلا الاسم وحده.
 */
export const presidentText = (team: TeamLike, { markNoAccount = false } = {}): string | null => {
    const name = presidentName(team);
    if (!name || !markNoAccount) return name;
    if (!team?.admin) return `${name} (بدون حساب)`;
    return team?.president_source === "member" ? `${name} (عضو بلا حساب)` : name;
};

/** هل الاسم المعروض لغير صاحب حساب الرأس؟ فيُكتب صاحب الحساب مع بريده. */
export const presidentIsNotAccountOwner = (team: TeamLike) =>
    Boolean(team?.admin && team?.president_source && team.president_source !== "admin");
