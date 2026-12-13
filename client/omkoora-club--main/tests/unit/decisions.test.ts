// قرارات الاجتماعات والتقارير — قواعد الواجهة المحضة. الملف نفسه في لوحتي النادي والفريق.
import { describe, expect, it } from "vitest";
import {
    decisionFrom, decisionProblems, emptyDecision, isDecisionTab, isReport, lateText, messageFromDecision, periodPresets, periodText,
    progressProblem, REPORTS, reportFileName, reportSheet, statusColor, statusText, toDecisionInput, toProgressInput, waitingDecisionsText,
} from "../../lib/helpers/decisions";
import { reportHtml } from "../../lib/helpers/reportPrint";
import { minutesHtml } from "../../lib/helpers/minutesPrint";

describe("الحالة كما تُقرأ", () => {
    it("قبل الاعتماد، وبعد التسليم، وفيما سواهما ما قاله الخادم", () => {
        expect(statusText({ issued: false, statusLabel: "جديد" })).toBe("بانتظار اعتماد المحضر");
        expect(statusText({ issued: true, awaitingClosure: true, statusLabel: "قيد التنفيذ" })).toBe("بانتظار الإغلاق");
        expect(statusText({ issued: true, status: "late", statusLabel: "متأخر" })).toBe("متأخر");
        expect(statusColor({ issued: true, status: "late" })).toBe("red");
    });
    it("العدد بالعربية", () => {
        expect([0, 1, 2, 4, 15].map(lateText)).toEqual(["", "متأخر يوماً", "متأخر يومين", "متأخر 4 أيام", "متأخر 15 يوماً"]);
        expect([1, 2, 5, 12].map(waitingDecisionsText).map((t) => t.split(" ").slice(0, 3).join(" "))).toEqual(["لديك قرارٌ ينتظر", "لديك قراران ينتظران", "لديك 5 قرارات", "لديك 12 قراراً"]);
    });
    it("التبويبات والتقارير المعروفة وحدها", () => {
        expect([isDecisionTab("late"), isDecisionTab("x"), isReport("responsibles"), isReport("x")]).toEqual([true, false, true, false]);
        expect(REPORTS.flatMap((g) => g.items)).toHaveLength(9);
    });
});

describe("نموذج القرار", () => {
    it("النص مطلوب، والاستحقاق لا يسبق الاجتماع", () => {
        expect(decisionProblems(emptyDecision())).toEqual({ text: "اكتب نص القرار" });
        expect(decisionProblems({ ...emptyDecision(), kind: "recommendation" }).text).toBe("اكتب نص التوصية");
        expect(decisionProblems({ ...emptyDecision(), text: "نص", dueDate: "2026-12-01" }, "2026-12-10").dueDate).toBeTruthy();
        expect(decisionProblems({ ...emptyDecision(), text: "نص", dueDate: "2026-12-10" }, "2026-12-10")).toEqual({});
    });
    it("يُفتح بما حُفظ ويُرسل نظيفاً", () => {
        const form = decisionFrom({ kind: "recommendation", text: " نص ", priority: "urgent", responsibleKey: "member:1", dueDate: null });
        expect(toDecisionInput(form)).toEqual({ kind: "recommendation", text: "نص", idAgendaItem: null, responsibleKey: "member:1", dueDate: null, priority: "urgent" });
    });
    it("«تم التنفيذ» يحتاج ما يثبته", () => {
        const form = { status: "done", progress: null, note: " " };
        expect([progressProblem(form, 0), progressProblem(form, 1), progressProblem({ ...form, note: "تم" }, 0), progressProblem({ ...form, status: "in_progress" }, 0)].map(Boolean)).toEqual([true, false, false, false]);
        expect(toProgressInput({ ...form, note: " تم " })).toEqual({ status: "done", progress: null, note: "تم" });
    });
});

describe("التحويل إلى معاملة", () => {
    const decision = { kind: "decision", reference: "DEC-2026-0001", text: "شراء <b>معدات</b>", meetingTitle: "مجلس الإدارة", meetingDate: "2026-12-10", minutesReference: "MIN-2026-0001", dueDate: "2026-12-20", priority: "urgent" };
    it("رقم القرار والمحضر في النص، وما كُتب فيه نصٌّ لا وسوم", () => {
        const message = messageFromDecision(decision);
        expect(message.subject).toBe("بشأن تنفيذ القرار DEC-2026-0001");
        expect(message.content).toContain("MIN-2026-0001");
        expect(message.content).toContain("10 ديسمبر 2026");
        expect(message.content).toContain("&lt;b&gt;معدات");
        expect(message.content).toContain("في موعدٍ أقصاه 20 ديسمبر 2026");
        expect(message.priority).toBe("urgent");
    });
    it("وموعدٌ فات لا يُطلب", () => {
        expect(messageFromDecision({ ...decision, daysLate: 3 }).content).not.toContain("أقصاه");
    });
});

describe("التقارير", () => {
    const report = { key: "decisions_status", title: "القرارات حسب حالة التنفيذ", clubName: "نادي <الواحة>", teamName: null, from: "2026-12-01", to: null, createdAt: "2026-12-13 10:00", columns: ["رقم القرار", "العدد"], rows: [{ cells: ["DEC-2026-0001", "12"] }, { cells: ["—", "45%"] }], summary: [{ label: "القرارات", value: "2" }] };
    it("فتراتٌ جاهزة", () => {
        expect(periodPresets("2026-12-13").map((p) => [p.from, p.to])).toEqual([["2026-12-01", "2026-12-13"], ["2026-10-01", "2026-12-13"], ["2026-01-01", "2026-12-31"]]);
        expect(periodPresets("2026-01-05")[1].from).toBe("2025-11-01");
        expect([periodText(), periodText("a"), periodText(null, "b"), periodText("a", "b")]).toEqual(["كل الفترات", "من a", "حتى b", "من a إلى b"]);
    });
    it("ورقة Excel: الأعداد أعداد، والفارغ فارغ", () => {
        const sheet = reportSheet(report);
        expect(sheet.slice(-2)).toEqual([["DEC-2026-0001", 12], ["", "45%"]]);
        expect(sheet[0]).toEqual(["القرارات حسب حالة التنفيذ"]);
        expect(reportFileName({ title: "أ/ب", from: "2026-12-01" })).toBe("أ ب - 2026-12-01");
    });
    it("الصفحة المطبوعة تحرس النص", () => {
        const html = reportHtml(report);
        expect(html).toContain("نادي &lt;الواحة&gt;");
        expect(html).toContain("DEC-2026-0001");
        expect(reportHtml({ ...report, rows: [] })).toContain("لا سجلات في هذه الفترة");
    });
});

describe("القرارات في المحضر المطبوع", () => {
    const doc = { status: "approved", isCurrent: true, reference: "MIN-2026-0001", title: "مجلس", attendance: [], agenda: [], files: [], signers: [], bodyHtml: "<p>أ</p>", closingNotes: "ختام",
        decisions: [{ number: 1, reference: "DEC-2026-0001", kindLabel: "قرار", text: "شراء <x>", agendaNumber: 2, responsible: null, dueDate: "2026-12-20", priorityLabel: "عاجل", files: [{ id: "f", label: "عرض.pdf" }] }] };
    it("بعد المناقشات وقبل الختام، ومرفقها مع المرفقات", () => {
        const html = minutesHtml(doc);
        expect(html.indexOf("وقائع الاجتماع")).toBeLessThan(html.indexOf("القرارات والتوصيات</h3>"));
        expect(html.indexOf("القرارات والتوصيات</h3>")).toBeLessThan(html.indexOf("الملاحظات الختامية</h3>"));
        expect(html).toContain("البند 2");
        expect(html).toContain("شراء &lt;x&gt;");
        expect(html).toContain("عرض.pdf");
    });
    it("ومحضرٌ بلا قرارات بلا قسمٍ لها", () => {
        expect(minutesHtml({ ...doc, decisions: [] })).not.toContain("القرارات والتوصيات</h3>");
        expect(minutesHtml({ ...doc, decisions: undefined })).not.toContain("القرارات والتوصيات</h3>");
    });
});
