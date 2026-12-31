// اسم رئيس الفريق في اللوحتين من Team.president_name ومصدره (العميل، 2026-12-31).
import { describe, expect, it } from "vitest";

import { PRESIDENT_LABEL, presidentIsNotAccountOwner, presidentName, presidentText } from "../../lib/helpers/teamPresident";

describe("رئيس الفريق", () => {
    it("العنوان «رئيس الفريق» لا «مدير الفريق»", () => {
        expect(PRESIDENT_LABEL).toBe("رئيس الفريق");
    });

    it("الاسم من الخادم قبل manager_name القديم", () => {
        expect(presidentName({ president_name: "الرئيس الجديد", manager_name: "الرئيس الأول" })).toBe("الرئيس الجديد");
    });

    it("ولا اسم من الخادم: manager_name، ولا شيء: null", () => {
        expect(presidentName({ manager_name: " الرئيس الأول " })).toBe("الرئيس الأول");
        expect(presidentName({ president_name: "", manager_name: "" })).toBeNull();
        expect(presidentName(null)).toBeNull();
    });

    it("ولوحة الفريق لا تسأل عن الحساب", () => {
        expect(presidentText({ president_name: "الرئيس الجديد", president_source: "member" })).toBe("الرئيس الجديد");
        expect(presidentText({})).toBeNull();
    });
});

describe("لوحة النادي: لا يُقال شيءٌ غير صحيح عن الحساب", () => {
    const account = { id: "u" };

    it("لا حساب رأس للفريق: «(بدون حساب)» كما كان", () => {
        expect(presidentText({ president_name: "الرئيس الأول", president_source: "manager_name", admin: null }, { markNoAccount: true }))
            .toBe("الرئيس الأول (بدون حساب)");
        expect(presidentText({ president_name: "رئيس بلا حساب", president_source: "member", admin: null }, { markNoAccount: true }))
            .toBe("رئيس بلا حساب (بدون حساب)");
    });

    it("للفريق حساب رأس والاسم لعضوٍ بلا حساب: «(عضو بلا حساب)»", () => {
        expect(presidentText({ president_name: "رئيس بلا حساب", president_source: "member", admin: account }, { markNoAccount: true }))
            .toBe("رئيس بلا حساب (عضو بلا حساب)");
    });

    it("والاسم لصاحب الحساب أو من manager_name: الاسم وحده", () => {
        expect(presidentText({ president_name: "الرئيس الجديد", president_source: "admin", admin: account }, { markNoAccount: true })).toBe("الرئيس الجديد");
        expect(presidentText({ president_name: "اسم إنسان", president_source: "manager_name", admin: account }, { markNoAccount: true })).toBe("اسم إنسان");
    });

    it("البطاقة تكتب صاحب الحساب حين يكون الاسم لغيره", () => {
        expect(presidentIsNotAccountOwner({ president_source: "admin", admin: account })).toBe(false);
        expect(["account", "member", "manager_name"].map((source) => presidentIsNotAccountOwner({ president_source: source, admin: account })))
            .toEqual([true, true, true]);
        expect(presidentIsNotAccountOwner({ president_source: "member", admin: null })).toBe(false);
        expect(presidentIsNotAccountOwner({ admin: account })).toBe(false);
    });
});
