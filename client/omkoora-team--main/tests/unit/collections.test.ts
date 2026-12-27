import { describe, expect, it } from "vitest";

import { filterLedger, formProblem, ledgerOf, ledgerTotals, money, progressPercent } from "../../lib/helpers/collections";

// سجلّ الفريق المالي من مطالباته (2026-12-27).

const collections = [
    {
        id: "c1", title: "اشتراك يناير", status: "open", payer_count: 2, paid_count: 1,
        payers: [
            { id: "p1", kind: "member", name: "سالم", status: "paid", paid_amount: 5, amount: 5, paid_at: "2026-12-20 10:00", receipt_no: "R-2612-AAA", test: false },
            { id: "p2", kind: "guest", name: "خالد", status: "unpaid", amount: 5 },
            { id: "p3", kind: "public", name: "داعم", status: "unpaid", amount: 3 },
        ],
    },
    {
        id: "c2", title: "دعم", status: "cancelled",
        payers: [
            { id: "p4", kind: "public", name: "محبّ", status: "paid", paid_amount: 12.5, paid_at: "2026-12-25 09:00", receipt_no: "R-2612-BBB", test: true },
            { id: "p5", kind: "guest", name: "عمر", status: "unpaid", amount: null },
        ],
    },
];

describe("سجلّ التحصيلات", () => {
    it("المدفوع أولاً، ثم التجريبي، ثم ما لم يُدفع — وداعمٌ لم يدفع ليس مستحقاً", () => {
        const rows = ledgerOf(collections);
        expect(rows.map((r) => r.id)).toEqual(["p1", "p4", "p2", "p5"]);
        expect(rows[1]).toMatchObject({ name: "محبّ", amount: 12.5, status: "test", cancelled: true, receiptNo: "R-2612-BBB" });
    });

    it("والمسترجَع «مسترجع» لا «مدفوع»", () => {
        const rows = ledgerOf([{ id: "c", title: "x", status: "open", payers: [{ id: "r", kind: "guest", name: "ع", status: "reversed", paid_amount: 5 }] }]);
        expect(rows[0]).toMatchObject({ status: "reversed", amount: 5 });
        expect(ledgerTotals(rows)).toEqual({ paid: 0, paidCount: 0, unpaidCount: 1, testCount: 0 });
    });

    it("التصفية بالمطالبة والحالة والبحث", () => {
        const rows = ledgerOf(collections);
        expect(filterLedger(rows, { collectionId: "c1" }).map((r) => r.id)).toEqual(["p1", "p2"]);
        expect(filterLedger(rows, { status: "unpaid" }).map((r) => r.id)).toEqual(["p4", "p2", "p5"]);
        expect(filterLedger(rows, { status: "paid" }).map((r) => r.id)).toEqual(["p1"]);
        expect(filterLedger(rows, { search: "R-2612-AAA" }).map((r) => r.id)).toEqual(["p1"]);
    });

    it("المجاميع: المحصّل الحقيقي وحده — التجريبي لا يُحسب", () => {
        expect(ledgerTotals(ledgerOf(collections))).toEqual({ paid: 5, paidCount: 1, unpaidCount: 1, testCount: 1 });
    });

    it("المبلغ والنسبة", () => {
        expect([money(5), money(12.345), money(null)]).toEqual(["5 ر.ع", "12.345 ر.ع", "مبلغ مفتوح"]);
        expect([progressPercent({ payer_count: 4, paid_count: 1 }), progressPercent({ payer_count: 0, paid_count: 0 })]).toEqual([25, 0]);
    });

    it("النموذج يُفحص قبل الإرسال", () => {
        const base = { title: "اشتراك", reason: "subscriptions", amount: 5 as number | "", openAmount: false, members: ["x"], guests: [], publicLink: false };
        expect(formProblem(base)).toBeNull();
        expect(formProblem({ ...base, title: " " })).toMatch(/عنوان/);
        expect(formProblem({ ...base, openAmount: true })).toMatch(/للدعم وحده/);
        expect(formProblem({ ...base, reason: "support", openAmount: true, amount: "" })).toBeNull();
        expect(formProblem({ ...base, amount: 0 })).toMatch(/المبلغ/);
        expect(formProblem({ ...base, guests: [{ name: "", phone: "" }] })).toMatch(/اسم كل دافع/);
        expect(formProblem({ ...base, members: [] })).toMatch(/الدافعين/);
        expect(formProblem({ ...base, members: [], publicLink: true })).toBeNull();
    });
});
