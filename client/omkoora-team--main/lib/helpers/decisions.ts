// القرارات والتوصيات ومتابعتها والتقارير (وثيقة العميل 2026-12-10، الأقسام 8 و9 و14 و17) —
// قرارات الواجهة المحضة: الألوان، والتبويبات، والنماذج، والتقارير. الخادم يقرّر الصلاحيات
// و«متأخر» ويعيد كل فحص. والملف نفسه في لوحتي النادي والفريق.

import { formatArabicDate } from "./meetings";

export type DecisionTab = "mine" | "assigned" | "all" | "late" | "in_progress" | "new" | "closing" | "completed" | "cancelled" | "pending";

export const DECISION_COLORS: Record<string, string> = {
    new: "blue", in_progress: "yellow", completed: "teal", late: "red", cancelled: "gray",
};
export const PRIORITY_COLORS: Record<string, string> = { urgent: "red", medium: "orange", normal: "gray" };

export const KIND_OPTIONS = [
    { value: "decision", label: "قرار" },
    { value: "recommendation", label: "توصية" },
];
export const PRIORITY_OPTIONS = [
    { value: "urgent", label: "عاجل" },
    { value: "medium", label: "متوسط" },
    { value: "normal", label: "عادي" },
];

export const DECISION_TABS: { value: DecisionTab; label: string }[] = [
    { value: "mine", label: "تنتظر إجراءك" },
    { value: "assigned", label: "المسندة إليّ" },
    { value: "all", label: "كل القرارات" },
    { value: "late", label: "متأخرة" },
    { value: "in_progress", label: "قيد التنفيذ" },
    { value: "new", label: "جديدة" },
    { value: "closing", label: "بانتظار الإغلاق" },
    { value: "completed", label: "مكتملة" },
    { value: "cancelled", label: "ملغاة" },
    { value: "pending", label: "لم يُعتمد محضرها" },
];
export const isDecisionTab = (value: unknown): value is DecisionTab => DECISION_TABS.some((tab) => tab.value === value);

export const ACTION_LABELS: Record<string, string> = { execute: "بانتظار تنفيذك", close: "بانتظار اعتمادك للإغلاق" };

export const UPDATE_LABELS: Record<string, { label: string; color: string }> = {
    progress: { label: "تحديث", color: "blue" },
    done: { label: "تم التنفيذ", color: "teal" },
    assign: { label: "تكليف", color: "indigo" },
    close: { label: "اعتماد الإغلاق", color: "teal" },
    return: { label: "لم يُعتمد الإغلاق", color: "orange" },
    cancel: { label: "إلغاء", color: "red" },
    reactivate: { label: "إعادة للتنفيذ", color: "grape" },
};

/** الحالة كما تُقرأ: من سلّم التنفيذ يظهر «بانتظار الإغلاق» لا «قيد التنفيذ». */
export const statusText = (decision: any): string =>
    (!decision?.issued ? "بانتظار اعتماد المحضر" : decision.awaitingClosure ? "بانتظار الإغلاق" : decision.statusLabel || "");
export const statusColor = (decision: any): string =>
    (!decision?.issued ? "gray" : decision.awaitingClosure ? "cyan" : DECISION_COLORS[decision.status] || "gray");

/** «متأخر 3 أيام». */
export const lateText = (days?: number | null): string => {
    const n = Number(days || 0);
    if (n <= 0) return "";
    if (n === 1) return "متأخر يوماً";
    if (n === 2) return "متأخر يومين";
    return `متأخر ${n} ${n <= 10 ? "أيام" : "يوماً"}`;
};

/** «لديك قراران ينتظران إجراءً منك». */
export const waitingDecisionsText = (count: number): string => {
    if (count === 1) return "لديك قرارٌ ينتظر إجراءً منك";
    if (count === 2) return "لديك قراران ينتظران إجراءً منك";
    return `لديك ${count} ${count <= 10 ? "قرارات" : "قراراً"} تنتظر إجراءً منك`;
};

// ───────────────────────── نموذج القرار ─────────────────────────

export type DecisionForm = {
    kind: string; text: string; idAgendaItem: string | null; responsibleKey: string | null; dueDate: string; priority: string;
};

export const emptyDecision = (): DecisionForm => ({
    kind: "decision", text: "", idAgendaItem: null, responsibleKey: null, dueDate: "", priority: "normal",
});

export const decisionFrom = (decision: any): DecisionForm => ({
    kind: decision?.kind || "decision", text: decision?.text || "", idAgendaItem: decision?.idAgendaItem || null,
    responsibleKey: decision?.responsibleKey || null, dueDate: decision?.dueDate || "", priority: decision?.priority || "normal",
});

export const decisionProblems = (form: DecisionForm, meetingDate?: string | null): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!form.text.trim()) errors.text = form.kind === "recommendation" ? "اكتب نص التوصية" : "اكتب نص القرار";
    if (form.dueDate && meetingDate && form.dueDate < meetingDate) errors.dueDate = "تاريخ الاستحقاق قبل تاريخ الاجتماع";
    return errors;
};

export const toDecisionInput = (form: DecisionForm) => ({
    kind: form.kind, text: form.text.trim(), idAgendaItem: form.idAgendaItem, responsibleKey: form.responsibleKey, dueDate: form.dueDate || null, priority: form.priority,
});

// ───────────────────────── تحديث التنفيذ ─────────────────────────

export type ProgressForm = { status: string; progress: number | null; note: string };

/** ما يُفتح به النموذج: «قيد التنفيذ» لقرارٍ لم يبدأ بعد. */
export const progressFrom = (decision: any): ProgressForm => ({ status: "in_progress", progress: decision?.progress ?? null, note: "" });

export const PROGRESS_OPTIONS = [
    { value: "new", label: "لم يبدأ" },
    { value: "in_progress", label: "قيد التنفيذ" },
    { value: "done", label: "تم التنفيذ" },
];

export const progressProblem = (form: ProgressForm, files: number): string | null =>
    (form.status === "done" && !form.note.trim() && !files ? "اكتب ما أُنجز أو أرفق ما يثبته" : null);

export const toProgressInput = (form: ProgressForm) => ({ status: form.status, progress: form.progress, note: form.note.trim() || null });

// ───────────────────────── التحويل إلى معاملة (القسم 17) ─────────────────────────

const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** الرسالة كما تُفتح: موضوعها ونصّها من القرار، ورقمه ورقم محضره فيها — ويعدّلها المرسل. */
export const messageFromDecision = (decision: any): { subject: string; content: string; priority: string } => {
    const what = decision?.kind === "recommendation" ? "التوصية" : "القرار";
    const lines = [
        `إشارةً إلى ${what} رقم ${decision?.reference || ""} الصادر عن «${decision?.meetingTitle || ""}» بتاريخ ${formatArabicDate(decision?.meetingDate)}`
            + `${decision?.minutesReference ? `، والوارد في المحضر رقم ${decision.minutesReference}` : ""}، ونصّه:`,
        `«${decision?.text || ""}»`,
        // موعدٌ فات لا يُطلب «قبله».
        `نأمل اتخاذ اللازم${decision?.dueDate && !decision?.daysLate ? ` في موعدٍ أقصاه ${formatArabicDate(decision.dueDate)}` : ""}.`,
    ];
    return {
        subject: `بشأن تنفيذ ${what} ${decision?.reference || ""}`,
        content: lines.map((line) => `<p>${escapeHtml(line).replace(/\n/g, "<br>")}</p>`).join(""),
        // أولويات المراسلات: عادي، عاجل، عاجل جداً.
        priority: decision?.priority === "urgent" ? "urgent" : "normal",
    };
};

// ───────────────────────── التقارير (القسم 14) ─────────────────────────

export const REPORTS: { group: string; items: { value: string; label: string }[] }[] = [
    { group: "الاجتماعات", items: [
        { value: "meetings", label: "الاجتماعات حسب الفترة" },
        { value: "board", label: "اجتماعات مجلس الإدارة" },
        { value: "committees", label: "اجتماعات اللجان" },
    ] },
    { group: "المحاضر", items: [
        { value: "minutes_approved", label: "المحاضر المعتمدة" },
        { value: "minutes_pending", label: "المحاضر بانتظار الاعتماد" },
    ] },
    { group: "القرارات", items: [
        { value: "decisions_status", label: "القرارات حسب حالة التنفيذ" },
        { value: "decisions_late", label: "القرارات المتأخرة" },
        { value: "responsibles", label: "إنجاز القرارات حسب المسؤول" },
        { value: "decisions_issued", label: "القرارات الصادرة خلال الفترة" },
    ] },
];
export const isReport = (value: unknown): value is string => REPORTS.some((g) => g.items.some((item) => item.value === value));

/** فترةٌ جاهزة تنتهي اليوم: هذا الشهر، وآخر ثلاثة أشهر، وهذه السنة. */
export const periodPresets = (today: string): { label: string; from: string; to: string }[] => {
    const [year, month] = today.split("-").map(Number);
    const back = new Date(Date.UTC(year, month - 3, 1)).toISOString().slice(0, 10);
    return [
        { label: "هذا الشهر", from: `${today.slice(0, 7)}-01`, to: today },
        { label: "آخر 3 أشهر", from: back, to: today },
        { label: "هذه السنة", from: `${year}-01-01`, to: `${year}-12-31` },
    ];
};

/** «من 2026-12-01 إلى 2026-12-31» — أو «كل الفترات». */
export const periodText = (from?: string | null, to?: string | null): string => {
    if (from && to) return `من ${from} إلى ${to}`;
    if (from) return `من ${from}`;
    if (to) return `حتى ${to}`;
    return "كل الفترات";
};

export const reportFileName = (report: any): string =>
    [report?.title, report?.from, report?.to].filter(Boolean).join(" - ").replace(/[\\/:*?"<>|]/g, " ");

/** صفوف ورقة Excel: العنوان والفترة والملخّص، ثم الجدول. الأرقام أرقامٌ ليجمعها الجدول. */
export const reportSheet = (report: any): (string | number)[][] => {
    const value = (cell: string) => (/^\d{1,9}$/.test(cell) ? Number(cell) : cell === "—" ? "" : cell);
    return [
        [report.title], [[report.clubName, report.teamName].filter(Boolean).join(" — ")], [`الفترة: ${periodText(report.from, report.to)}`], [],
        ...(report.summary || []).map((s: any) => [s.label, value(s.value)]), [],
        report.columns, ...(report.rows || []).map((row: any) => row.cells.map(value)),
    ];
};
