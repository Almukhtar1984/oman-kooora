// أقسام النادي — ما أطفأه السوبر أدمن لا يظهر للنادي ولا لفرقه.
//
// «بدل باقة نعمل نظام صلاحيات شو يطلع عنده وشو ما يطلع» (2026-12-02). الخادم
// يقرّر (Helpers/clubModules.mjs) ويرفض عمليات القسم المُطفأ؛ وهذا الملف يُخفي
// صفحاته من الشريط ويُغلقها لمن فتح رابطها. والملف نفسه في لوحتي النادي والفريق.
//
// قرارات محضة: لا واجهة.

import type { NavItem } from "./navSections";

export type ModuleKey =
    | "teams" | "members" | "messages" | "meetings" | "news" | "forms" | "finance" | "competitions";

export const MODULE_LABELS: Record<ModuleKey, string> = {
    teams: "الفرق واللاعبون والطلبات",
    members: "الأعضاء والجمعية العمومية",
    messages: "المراسلات",
    meetings: "الاجتماعات والمحاضر",
    news: "الأخبار",
    forms: "الاستمارات",
    finance: "المصروفات",
    competitions: "المسابقات",
};

export type App = "club" | "team";

// صفحات كل قسم في كل لوحة. صفحةٌ ليست هنا لا تتبع قسماً: الرئيسية، الصلاحيات،
// المراقبة، الطباعة… فلا تُغلق أبداً.
const PAGES: Record<App, Record<string, ModuleKey>> = {
    club: {
        "/team": "teams", "/players": "teams", "/technicalApparatus": "teams",
        "/requests": "teams", "/tracking": "teams", "/players_transfer": "teams", "/players_loan": "teams",
        "/releases": "teams", "/payments": "teams", "/payment_statement": "teams", "/fees": "teams", "/certificates": "teams",
        "/online-payment": "teams",
        "/members": "members", "/membership": "members", "/member_accounts": "members", "/assembly": "members",
        "/member_requirements": "members",
        "/messages": "messages", "/inbox": "messages", "/outbox": "messages",
        "/meetings": "meetings",
        "/blog": "news",
        "/forms": "forms", "/regulations": "forms",
    },
    team: {
        "/pending": "teams", "/tracking": "teams", "/players": "teams", "/technicalApparatus": "teams",
        "/members": "teams", "/players_loan": "teams", "/players_transfer": "teams",
        "/payments": "teams", "/payment": "teams", "/requests": "teams", "/certificates": "teams",
        "/assembly": "members",
        "/messages": "messages", "/inbox": "messages", "/outbox": "messages",
        "/meetings": "meetings",
        "/blog": "news",
        "/forms": "forms", "/regulations": "forms",
        "/expenses": "finance", "/collections": "finance",
        "/leagues": "competitions",
    },
};

/** قسم هذه الصفحة في هذه اللوحة — والصفحات الفرعية (/team/[id]) تتبع أصلها. */
export const moduleOfPage = (app: App, pathname: string): ModuleKey | null => {
    const pages = PAGES[app];
    if (pages[pathname]) return pages[pathname];
    const root = Object.keys(pages).find((page) => pathname.startsWith(`${page}/`));
    return root ? pages[root] : null;
};

/** ما أُطفئ لنادي المستخدم: حساب النادي من إدارته، وحساب الفريق من نادي فريقه. */
export const disabledModulesOf = (userData: any): string[] =>
    userData?.person?.clubManagement?.club?.disabled_modules
    || userData?.person?.member?.team?.club?.disabled_modules
    || [];

export const isModuleOn = (disabled: string[], key: ModuleKey | null | undefined) =>
    !key || !disabled.includes(key);

/** الصفحة مغلقة لهذا المستخدم؟ يُرجع قسمها حين تُغلق، وإلا null. */
export const closedModule = (app: App, pathname: string, disabled: string[]): ModuleKey | null => {
    const key = moduleOfPage(app, pathname);
    return key && !isModuleOn(disabled, key) ? key : null;
};

/**
 * الشريط بعد إطفاء الأقسام: بندٌ أو ابنٌ صفحته في قسمٍ مُطفأ لا يظهر. والبند
 * الذي ليس صفحةً (رابط المسابقات الخارجي) يُعطى قسمه صراحةً في `module`.
 */
export const applyModules = (
    app: App,
    items: (NavItem & { module?: ModuleKey })[],
    disabled: string[],
): NavItem[] => items.map(({ module, ...item }) => {
    const pageOn = (path: string) => isModuleOn(disabled, moduleOfPage(app, path));
    const on = isModuleOn(disabled, module) && (module ? true : pageOn(item.path) || Boolean(item.children));
    return {
        ...item,
        show: item.show !== false && on,
        children: item.children?.map((child) => ({
            ...child,
            show: child.show !== false && pageOn(child.path),
        })),
    };
});
