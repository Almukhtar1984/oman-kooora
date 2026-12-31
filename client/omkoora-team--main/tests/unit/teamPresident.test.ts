// اسم رئيس الفريق في اللوحتين من Team.president_name (العميل، 2026-12-31).
import { describe, expect, it } from "vitest";

import { PRESIDENT_LABEL, presidentName, presidentText } from "../../lib/helpers/teamPresident";

describe("رئيس الفريق", () => {
    it("العنوان «رئيس الفريق» لا «مدير الفريق»", () => {
        expect(PRESIDENT_LABEL).toBe("رئيس الفريق");
    });

    it("اسم صاحب حساب الرأس قبل manager_name القديم", () => {
        expect(presidentName({ president_name: "الرئيس الجديد", manager_name: "الرئيس الأول" })).toBe("الرئيس الجديد");
    });

    it("ولا اسم من الخادم: manager_name، ولا شيء: null", () => {
        expect(presidentName({ manager_name: " الرئيس الأول " })).toBe("الرئيس الأول");
        expect(presidentName({ president_name: "", manager_name: "" })).toBeNull();
        expect(presidentName(null)).toBeNull();
    });

    it("لوحة النادي تعلّم الاسم بلا حساب رأس", () => {
        expect(presidentText({ president_name: "الرئيس الأول", admin: null }, { markNoAccount: true })).toBe("الرئيس الأول (بدون حساب)");
        expect(presidentText({ president_name: "الرئيس الجديد", admin: { id: "u" } }, { markNoAccount: true })).toBe("الرئيس الجديد");
    });

    it("ولوحة الفريق لا تسأل عن الحساب", () => {
        expect(presidentText({ president_name: "الرئيس الجديد" })).toBe("الرئيس الجديد");
        expect(presidentText({})).toBeNull();
    });
});
