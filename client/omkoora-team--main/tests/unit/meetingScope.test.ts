import { describe, expect, it } from "vitest";

import { SCOPE_ALL, SCOPE_ALL_COMMITTEES, nextScope, scopeFromStored, scopeOptions, scopeProblem } from "../../lib/helpers/meetingScope";

// نطاق الاجتماعات في نافذة الصلاحيات (القسم 16، 2026-12-28). الملف نفسه في اللوحتين.

describe("نطاق الاجتماعات في نافذة الصلاحيات", () => {
    it("المحفوظ NULL يُعرض «كل الاجتماعات»، والقائمة كما هي", () => {
        expect(scopeFromStored(null)).toEqual([SCOPE_ALL]);
        expect(scopeFromStored(undefined)).toEqual([SCOPE_ALL]);
        expect(scopeFromStored(["committee:c1", "type:t1"])).toEqual(["committee:c1", "type:t1"]);
        // قائمةٌ فارغة محفوظة («لا شيء») لا تصير «كل الاجتماعات» في النافذة.
        expect(scopeFromStored([])).toEqual([]);
    });

    it("«كل الاجتماعات» لا تُجمع مع غيرها", () => {
        expect(nextScope(["type:t1"], ["type:t1", SCOPE_ALL])).toEqual([SCOPE_ALL]);
        expect(nextScope([SCOPE_ALL], [SCOPE_ALL, "type:t1"])).toEqual(["type:t1"]);
    });

    it("و«كل اللجان» تُغني عن اللجان واحدةً واحدة", () => {
        expect(nextScope(["committee:c1", "type:t1"], ["committee:c1", "type:t1", SCOPE_ALL_COMMITTEES])).toEqual(["type:t1", SCOPE_ALL_COMMITTEES]);
        expect(nextScope([SCOPE_ALL_COMMITTEES], [SCOPE_ALL_COMMITTEES, "committee:c2"])).toEqual(["committee:c2"]);
    });

    it("والقائمة الفارغة لا تُحفظ", () => {
        expect(scopeProblem([])).toMatch(/اختر نطاق الاجتماعات/);
        expect(scopeProblem([SCOPE_ALL])).toBeNull();
    });

    it("الخيارات: لا نوع «اجتماع لجنة» — اللجنة تُختار بنفسها، والفريق أنواعٌ وحدها", () => {
        const types = [{ id: "t1", name: "مجلس الإدارة", code: "board" }, { id: "tc", name: "اجتماع لجنة", code: "committee" }];
        const committees = [{ id: "c1", name: "المالية" }];
        const club = scopeOptions(types, committees).map((o) => [o.value, o.label]);
        expect(club).toEqual([
            [SCOPE_ALL, "كل الاجتماعات"], ["type:t1", "مجلس الإدارة"], [SCOPE_ALL_COMMITTEES, "كل اللجان"], ["committee:c1", "المالية"],
        ]);
        expect(scopeOptions(types, committees, { team: true }).map((o) => o.value)).toEqual([SCOPE_ALL, "type:t1"]);
    });

    it("وما حُفظ ثم حُذف يبقى ظاهراً «(محذوف)» فلا يُسقط بصمت", () => {
        const options = scopeOptions([], [], { selected: ["committee:gone"] });
        expect(options.find((o) => o.value === "committee:gone")?.label).toBe("(محذوف)");
    });
});
