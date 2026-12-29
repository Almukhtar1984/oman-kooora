import { describe, expect, it } from "vitest";

import { dateForSave } from "../../lib/helpers/date";

// التاريخ كما يُحفظ من نافذة إضافةٍ أو تعديل (2026-12-29). الملف نفسه في اللوحتين.

describe("dateForSave", () => {
    it("الفارغ null — لا «Invalid Date» ولا تاريخ اليوم ولا 1970", () => {
        expect(dateForSave(null)).toBeNull();
        expect(dateForSave(undefined)).toBeNull();
        expect(dateForSave("")).toBeNull();
        expect(dateForSave(null, null)).toBeNull();
        expect(dateForSave(null, "")).toBeNull();
    });

    it("والمختار YYYY-MM-DD", () => {
        expect(dateForSave(new Date(2024, 2, 1))).toBe("2024-03-01");
        expect(dateForSave(new Date(2024, 2, 1), "2023-01-01")).toBe("2024-03-01");
    });

    it("وما لم يُلمس يعود كما حُفظ، ولو بصيغةٍ قديمة", () => {
        expect(dateForSave(new Date(2008, 2, 15), "15/03/2008")).toBe("15/03/2008");
        expect(dateForSave(new Date(2024, 2, 1), "2024-03-01T00:00:00.000Z")).toBe("2024-03-01T00:00:00.000Z");
    });

    it("والمحفوظ الذي لا يُقرأ ظهر فارغاً، فيعود كما هو (لم يُلمس)", () => {
        expect(dateForSave(null, "2008-25-03")).toBe("2008-25-03");
        expect(dateForSave(null, "Invalid Date")).toBe("Invalid Date");
    });

    it("ومن فرّغ تاريخاً مقروءاً فرّغه", () => {
        expect(dateForSave(null, "2024-03-01")).toBeNull();
    });

    it("وDate غير صالح فارغ", () => {
        expect(dateForSave(new Date("x"))).toBeNull();
    });
});
