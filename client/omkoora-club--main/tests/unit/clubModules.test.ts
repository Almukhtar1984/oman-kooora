import { describe, expect, it } from "vitest";

import {
    applyModules, closedModule, disabledModulesOf, isModuleOn, moduleOfPage,
} from "../../lib/helpers/clubModules";
import { resolveNav } from "../../lib/helpers/navSections";

// أقسام النادي: ما أطفأه السوبر أدمن لا يظهر في الشريط، وصفحته تُغلق لمن فتح
// رابطها — في لوحتي النادي والفريق.

describe("أقسام النادي", () => {
    it("كل صفحة تُعرف بقسمها، والفرعية بأصلها", () => {
        expect(moduleOfPage("club", "/blog")).toBe("news");
        expect(moduleOfPage("club", "/team/[id]")).toBe("teams");
        expect(moduleOfPage("team", "/expenses")).toBe("finance");
        expect(moduleOfPage("team", "/leagues")).toBe("competitions");
        // «اللوائح والأنظمة» (العميل، 2026-12-24) مع الاستمارات، في اللوحتين.
        expect(moduleOfPage("club", "/regulations")).toBe("forms");
        expect(moduleOfPage("team", "/regulations")).toBe("forms");
        expect(closedModule("team", "/regulations", ["forms"])).toBe("forms");
        // «كشف الدفع الإلكتروني» مع المدفوعات: يُغلق معها.
        expect(moduleOfPage("club", "/payment_statement")).toBe("teams");
        // الرئيسية والصلاحيات لا تتبع قسماً، فلا تُغلق أبداً.
        expect(moduleOfPage("club", "/")).toBeNull();
        expect(moduleOfPage("team", "/powers")).toBeNull();
    });

    it("يُقرأ ما أُطفئ من نادي الحساب: النادي من إدارته، والفريق من نادي فريقه", () => {
        const clubUser = { person: { clubManagement: { club: { disabled_modules: ["news"] } } } };
        const teamUser = { person: { member: { team: { club: { disabled_modules: ["forms"] } } } } };
        expect(disabledModulesOf(clubUser)).toEqual(["news"]);
        expect(disabledModulesOf(teamUser)).toEqual(["forms"]);
        // قبل أن يُحمَّل المستخدم: لا شيء مُطفأ.
        expect(disabledModulesOf({})).toEqual([]);
    });

    it("الصفحة المُطفأ قسمها مغلقة، وغيرها مفتوح", () => {
        expect(closedModule("club", "/messages", ["messages"])).toBe("messages");
        expect(closedModule("club", "/meetings", ["messages"])).toBeNull();
        expect(isModuleOn(["news"], "news")).toBe(false);
        expect(isModuleOn(["news"], null)).toBe(true);
    });

    it("«أخبار فقط»: الشريط الرئيسية والأخبار والصلاحيات", () => {
        const items = [
            { path: "/", label: "الرئيسية" },
            { path: "/team", label: "الفرق" },
            {
                path: "/requests", label: "الطلبات",
                children: [{ path: "/requests", label: "بانتظار قرارك" }, { path: "/tracking", label: "مسار الطلبات" }],
            },
            { path: "/messages", label: "المراسلات" },
            { path: "https://league.example", label: "المسابقات", external: true, module: "competitions" as const },
            { path: "/blog", label: "الأخبار" },
            { path: "/powers", label: "الصلاحيات" },
        ];
        const off = ["teams", "members", "messages", "meetings", "forms", "finance", "competitions"];
        const labels = resolveNav(applyModules("club", items, off)).map((item) => item.label);
        expect(labels).toEqual(["الرئيسية", "الأخبار", "الصلاحيات"]);
    });

    it("ولا يُظهر ما أخفته الصلاحيات أصلاً", () => {
        const items = [{ path: "/blog", label: "الأخبار", show: false }];
        expect(resolveNav(applyModules("club", items, []))).toEqual([]);
    });
});
