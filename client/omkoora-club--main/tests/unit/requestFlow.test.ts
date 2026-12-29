import { describe, expect, it } from "vitest";

import {
    ROAD, acceptSummary, bulkMoves, cardQuery, matchesFlow, normalizeSearch, remainingRoad, turnText,
} from "../../lib/helpers/requestFlow";

// ما بقي من الطريق.
//
// الشحنة تقول «في الطريق إليك» فيعرف صاحبها ما بقي. والطلب كان يقول حالته
// الآن ويسكت، فهذه الدالة هي بقية الخط.

describe("بقية طريق الطلب", () => {
    it("من التقديم يبقى الطريق كله إلا التقديم", () => {
        expect(remainingRoad({ stage: "submitted" }))
            .toEqual(["club_processing", "awaiting_payment", "paid_review", "approved"]);
    });

    it("ومن استكمال الإجراءات يبقى المال والاعتماد", () => {
        expect(remainingRoad({ stage: "club_processing" }))
            .toEqual(["awaiting_payment", "paid_review", "approved"]);
    });

    it("ومن السداد يبقى الاعتماد وحده", () => {
        expect(remainingRoad({ stage: "paid_review" })).toEqual(["approved"]);
    });

    it("والمنتهي لا يُوعَد بخطوة", () => {
        // لا يُقال للفريق «بانتظار الاعتماد» بعد أن اعتُمد أو رُفض أو أُلغي.
        expect(remainingRoad({ stage: "approved", done: true })).toEqual([]);
        expect(remainingRoad({ stage: "rejected_final", done: true })).toEqual([]);
        expect(remainingRoad({ stage: "cancelled", done: true })).toEqual([]);
    });

    it("والمرفوض مبدئياً يعود إلى أول الطريق", () => {
        // «يستطيع الفريق تعديل الطلب وإعادة إرساله» — فالخط يبدأ من التقديم.
        expect(remainingRoad({ stage: "rejected_initial" })).toEqual(ROAD);
    });

    it("والمسودة لم تدخل الطريق بعد", () => {
        expect(remainingRoad({ stage: "draft" })).toEqual(ROAD);
    });

    it("ولا طريق بلا مسار", () => {
        expect(remainingRoad(null)).toEqual([]);
        expect(remainingRoad({ stage: "لا شيء" })).toEqual([]);
    });

    it("ومرحلتا المال من الطريق دائماً — تُسدَّدان أو يُعفى منهما، ولا تُتخطّيان", () => {
        // «جميع الأندية تعتمد على هذا الشيء» (العميل، 2026-10-30).
        expect(remainingRoad({ stage: "club_processing" })).toContain("awaiting_payment");
        expect(remainingRoad({ stage: "club_processing" })).toContain("paid_review");
    });

    it("ومن عليه الدور يُقال بلسان من يقرأ", () => {
        expect(turnText({ stage: "awaiting_payment", actor: "team", side: "team" })).toBe("الدور عليك");
        expect(turnText({ stage: "awaiting_payment", actor: "team", side: "club" })).toBe("الدور على الفريق");
        expect(turnText({ stage: "submitted", actor: "club", side: "chain" }))
            .toBe("الدور على ناديك: موافقة أو رفض في سلسلة الناديين");
        expect(turnText({ stage: "submitted", actor: "club", side: "observer" }))
            .toBe("تتابع هذا الطلب — والقرار فيه لغيرك");
        expect(turnText({ stage: "approved", done: true })).toBeNull();
    });
});

describe("القرارات الجماعية", () => {
    const fee = [{ to: "awaiting_payment", kind: "bill" }, { to: "paid_review", kind: "waive" }];

    it("بعد القبول المبدئي: مطالبة بالسعر المعلن أو إعفاء", () => {
        expect(bulkMoves({ suggestedAmount: 25, actions: fee })).toEqual({ accept: false, approve: false, bill: true, waive: true });
    });

    it("ولا مطالبة جماعية بلا سعر معلن — يُطالَب به من مساره بمبلغه", () => {
        expect(bulkMoves({ suggestedAmount: null, actions: fee }).bill).toBe(false);
        expect(bulkMoves({ suggestedAmount: 0, actions: fee }).bill).toBe(false);
    });

    it("وبعد السداد: الاعتماد وحده", () => {
        expect(bulkMoves({ actions: [{ to: "approved" }, { to: "awaiting_payment", kind: "return_receipt" }] }))
            .toEqual({ accept: false, approve: true, bill: false, waive: false });
    });

    it("وما لا قرار فيه لا يُختار", () => {
        expect(bulkMoves(null)).toEqual({ accept: false, approve: false, bill: false, waive: false });
    });

    it("والقبول المبدئي جماعياً لما قُدّم — لا للانتقال، يمضي بسلسلة الناديين", () => {
        const submitted = [{ to: "club_processing" }, { to: "rejected_initial" }];
        expect(bulkMoves({ entity_type: "assembly", actions: submitted }).accept).toBe(true);
        expect(bulkMoves({ entity_type: "player", actions: submitted }).accept).toBe(true);
        expect(bulkMoves({ entity_type: "transfer", actions: submitted }).accept).toBe(false);
    });

    it("وملخّص القبول: العدد، وما يُطالَب به تلقائياً ومجموعه", () => {
        expect(acceptSummary([{ suggestedAmount: 5 }, { suggestedAmount: 2.5 }, { suggestedAmount: null }]))
            .toEqual(expect.objectContaining({ count: 3, billed: 2, unbilled: 1, total: 7.5 }));
        expect(acceptSummary([])).toEqual({ count: 0, billed: 0, unbilled: 0, total: 0, groups: [], fallback: [] });
        // كسور الريال لا تتراكم خطأً.
        expect(acceptSummary([{ suggestedAmount: 0.1 }, { suggestedAmount: 0.2 }]).total).toBe(0.3);
    });
});

describe("البحث في الطلبات", () => {
    it("الهمزات ألفٌ، والتاء المربوطة هاءٌ، ولا تشكيل", () => {
        expect(normalizeSearch("أحمد")).toBe(normalizeSearch("احمد"));
        expect(normalizeSearch("إسلام")).toBe("اسلام");
        expect(normalizeSearch("آمنة")).toBe("امنه");
        expect(normalizeSearch("مُحَمَّد")).toBe("محمد");
        expect(normalizeSearch("  فريق   النهضة ")).toBe("فريق النهضه");
    });

    it("والأرقام العربية والفارسية أرقامٌ إنجليزية", () => {
        expect(normalizeSearch("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
        expect(normalizeSearch("۱۲۳")).toBe("123");
    });

    it("والرقم المدني أربعة أرقام فأكثر، وحدها", () => {
        expect(cardQuery("٩٨٧٦٥٤٣٢")).toBe("98765432");
        expect(cardQuery("9876 5432")).toBe("98765432");
        expect(cardQuery("123")).toBeNull();
        expect(cardQuery("أحمد 1234")).toBeNull();
        expect(cardQuery("")).toBeNull();
    });

    it("وكل كلمةٍ تُطابق في الاسم أو الفريق أو نوع الطلب", () => {
        const row = { subject: "أحمد بن سالم", team: { name: "فريق النهضة" }, request_label: "تسجيل عضو جديد" };
        expect(matchesFlow(row, "")).toBe(true);
        expect(matchesFlow(row, "احمد النهضه")).toBe(true);
        expect(matchesFlow(row, "عضو")).toBe(true);
        expect(matchesFlow(row, "احمد السلام")).toBe(false);
        expect(matchesFlow({ subject: null, team: null }, "احمد")).toBe(false);
    });
});
