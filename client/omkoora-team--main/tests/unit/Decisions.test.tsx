// القرارات والتوصيات: تبويبها في الاجتماع، وصفحة القرار، وقائمة المتابعة — والخادم يقول ما
// يحقّ لكلٍّ (permissions). الملف نفسه في لوحتي النادي والفريق.
import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const h = vi.hoisted(() => ({
    toWrite: [] as any[], purpose: "",
    push: vi.fn(), query: {} as Record<string, unknown>, decision: null as any, dashboard: null as any, list: [] as any[], filter: null as any, report: null as any,
    save: vi.fn(), remove: vi.fn(), update: vi.fn(), assign: vi.fn(), close: vi.fn(), giveBack: vi.fn(), cancel: vi.fn(), reactivate: vi.fn(), fetchReport: vi.fn(),
    error: vi.fn(), message: null as any, compact: false,
}));
vi.mock("next/router", () => ({ useRouter: () => ({ query: h.query, push: h.push }) }));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = h.error; } }));
vi.mock("@mantine/hooks", async (original) => ({ ...(await original() as any), useMediaQuery: () => h.compact }));
vi.mock("../../components/Modal/AddMessage", () => ({ AddMessage: (props: any) => { h.message = props; return <div>نافذة الرسالة</div>; } }));
vi.mock("../../graphql", () => {
    const mutation = (fn: any) => () => [fn, { loading: false }];
    return {
        useMeetingDecision: (id: any) => ({ data: id ? { meetingDecision: h.decision } : undefined, loading: false }),
        useMeetingDecisions: (filter: any) => { h.filter = filter; return { data: { meetingDecisions: { total: h.list.length, items: h.list, responsibles: [] } }, loading: false }; },
        useMeetingDecisionPeople: () => ({ data: { meetingDecisionPeople: [{ key: "participant:1", group: "المشاركون في الاجتماع", name: "خالد سعيد", title: null, hasAccount: true }] }, loading: false }),
        useMeetingDecisionFileLink: () => [vi.fn()], useDeleteMeetingDecisionFile: mutation(vi.fn()),
        useMeetingsToWrite: (purpose: string) => { h.purpose = purpose; return { data: { meetingsToWrite: h.toWrite }, loading: false }; },
        useMeetingDashboard: () => ({ data: { meetingDashboard: h.dashboard }, loading: false }), useMeetingTypes: () => ({ data: { meetingTypes: [] } }),
        useMeetingReport: () => [h.fetchReport, { data: h.report ? { meetingReport: h.report } : undefined, loading: false }],
        useSaveMeetingDecision: mutation(h.save), useDeleteMeetingDecision: mutation(h.remove), useUpdateMeetingDecision: mutation(h.update), useAssignMeetingDecision: mutation(h.assign),
        useCloseMeetingDecision: mutation(h.close), useReturnMeetingDecision: mutation(h.giveBack), useCancelMeetingDecision: mutation(h.cancel), useReactivateMeetingDecision: mutation(h.reactivate),
        useMeetingFileLink: () => [vi.fn()], useAddMeetingFiles: mutation(vi.fn()), useDeleteMeetingFile: mutation(vi.fn()),
    };
});

import { DecisionsPanel } from "../../components/Meetings/DecisionsPanel";
import { DecisionView } from "../../components/Meetings/DecisionView";
import { DecisionsHome } from "../../components/Meetings/DecisionsHome";
import { ReportsHome } from "../../components/Meetings/ReportsHome";

const wrap = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);
const NO = { canEdit: false, canDelete: false, canUpdate: false, canAssign: false, canClose: false, canReturn: false, canCancel: false, canReactivate: false, canConvert: false };
const decision = (extra: Record<string, unknown> = {}, can: Record<string, boolean> = {}) => ({
    id: "d1", reference: "DEC-2026-0001", kind: "decision", kindLabel: "قرار", text: "شراء معدات", priority: "normal", priorityLabel: "عادي", issued: true, status: "new", statusLabel: "جديد",
    daysLate: 0, progress: null, dueDate: "2026-12-20", assignedAt: "2026-12-11 10:00", awaitingClosure: false, responsible: { name: "خالد سعيد", title: null, hasAccount: true, isMe: false }, responsibleKey: "participant:1",
    idAgendaItem: null, idMeeting: "m1", meetingTitle: "مجلس الإدارة", meetingDate: "2026-12-10", minutesReference: "MIN-2026-0001", files: [], updates: [], messages: [], pendingAction: null, permissions: { ...NO, ...can }, ...extra,
});
const meeting = (permissions: Record<string, unknown>, decisions: any[] = []) => ({ id: "m1", meeting_date: "2026-12-10", agendaItems: [], permissions, decisions });
const button = (name: string | RegExp) => screen.queryByRole("button", { name });

beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(h, { query: {}, decision: null, list: [], report: null, message: null, compact: false });
    h.dashboard = { canView: true, decisions: { total: 4, new: 1, inProgress: 1, completed: 1, late: 1, mine: 0, assigned: 0 } };
    for (const fn of [h.save, h.remove, h.update, h.assign, h.close, h.giveBack, h.cancel, h.reactivate]) fn.mockResolvedValue({ data: {} });
});

describe("تبويب القرارات في الاجتماع", () => {
    it("لا زر إضافة لمن لا يحقّ له، ويُقال لكاتب المحضر لماذا لا يضيف الآن", () => {
        wrap(<DecisionsPanel meeting={meeting({ canAddDecision: false, decisionsBlocker: "تُسجَّل القرارات بعد انعقاد الاجتماع" })} />);
        expect(button(/إضافة قرار/)).toBeNull();
        expect(screen.getByText(/بعد انعقاد الاجتماع/)).toBeTruthy();
    });
    it("الإضافة: النص مطلوب، ثم يُرسل", async () => {
        wrap(<DecisionsPanel meeting={meeting({ canAddDecision: true })} />);
        fireEvent.click(button(/إضافة قرار/)!);
        fireEvent.click(await screen.findByRole("button", { name: "حفظ القرار" }));
        expect(await screen.findByText("اكتب نص القرار")).toBeTruthy();
        expect(h.save).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText(/نص القرار/), { target: { value: "صيانة الملعب" } });
        fireEvent.click(screen.getByRole("button", { name: "حفظ القرار" }));
        await waitFor(() => expect(h.save).toHaveBeenCalledWith({ variables: { idMeeting: "m1", id: null, files: [], input: { kind: "decision", text: "صيانة الملعب", idAgendaItem: null, responsibleKey: null, dueDate: null, priority: "normal" } } }));
    });
    it("النافذ يُعدَّل نصّه، وتكليفه من صفحته؛ ولا زر حذف", async () => {
        h.decision = decision({}, { canEdit: true });
        wrap(<DecisionsPanel meeting={meeting({ canAddDecision: true }, [h.decision])} />);
        expect(button("حذف DEC-2026-0001")).toBeNull();
        expect(screen.getByText("متابعة التنفيذ")).toBeTruthy();
        fireEvent.click(button("تعديل DEC-2026-0001")!);
        expect(await screen.findByText(/تُعدَّل من صفحة القرار/)).toBeTruthy();
        expect(screen.queryByLabelText("الأولوية")).toBeNull();
    });
});

describe("صفحة القرار", () => {
    it("القارئ يقرأ ولا يفعل", () => {
        h.decision = decision();
        wrap(<DecisionView id="d1" />);
        for (const name of ["تحديث التنفيذ", "اعتماد الإغلاق", "إعادة للمسؤول", "إجراءات القرار"]) expect(button(name)).toBeNull();
        expect(screen.getByText("مجلس الإدارة").closest("a")?.getAttribute("href")).toBe("/meetings/m1");
    });
    it("من كُلّف ولم يُدعَ يرى عنوان الاجتماع بلا رابط", () => {
        h.decision = decision({ idMeeting: null });
        wrap(<DecisionView id="d1" />);
        expect(screen.getByText("مجلس الإدارة").closest("a")).toBeNull();
    });
    it("المسؤول يسلّم التنفيذ بما يثبته", async () => {
        h.decision = decision({ pendingAction: "execute" }, { canUpdate: true });
        wrap(<DecisionView id="d1" />);
        fireEvent.click(button("تحديث التنفيذ")!);
        fireEvent.click(await screen.findByLabelText("تم التنفيذ"));
        fireEvent.click(await screen.findByRole("button", { name: "إرسال لاعتماد الإغلاق" }));
        expect(await screen.findByText("اكتب ما أُنجز أو أرفق ما يثبته")).toBeTruthy();
        fireEvent.change(screen.getByLabelText("ما أُنجز"), { target: { value: "رُكّبت الإنارة" } });
        fireEvent.click(screen.getByRole("button", { name: "إرسال لاعتماد الإغلاق" }));
        await waitFor(() => expect(h.update).toHaveBeenCalledWith({ variables: { id: "d1", files: [], input: { status: "done", progress: null, note: "رُكّبت الإنارة" } } }));
    });
    it("الرئيس يعيده بملاحظةٍ لا بغيرها، أو يعتمد إغلاقه", async () => {
        h.decision = decision({ awaitingClosure: true, pendingAction: "close" }, { canClose: true, canReturn: true });
        wrap(<DecisionView id="d1" />);
        fireEvent.click(button("إعادة للمسؤول")!);
        const dialog = await screen.findByRole("dialog");
        const send = within(dialog).getByRole("button", { name: "إعادة للمسؤول" }) as HTMLButtonElement;
        expect(send.disabled).toBe(true);
        fireEvent.change(within(dialog).getByLabelText(/ما ينقص/), { target: { value: "أرفق الفاتورة" } });
        fireEvent.click(send);
        await waitFor(() => expect(h.giveBack).toHaveBeenCalledWith({ variables: { id: "d1", note: "أرفق الفاتورة" } }));
    });
    it("والتحويل إلى معاملة يفتح الرسالة بنصّ القرار مربوطةً به", async () => {
        h.decision = decision({}, { canConvert: true });
        wrap(<DecisionView id="d1" />);
        fireEvent.click(button("إجراءات القرار")!);
        fireEvent.click(await screen.findByRole("menuitem", { name: "تحويل إلى معاملة" }));
        expect(await screen.findByText("نافذة الرسالة")).toBeTruthy();
        expect(h.message.fromDecision.id).toBe("d1");
        expect(h.message.fromDecision.content).toContain("DEC-2026-0001");
    });
});

describe("متابعة القرارات", () => {
    it("تُفتح على ما ينتظر المستخدم إن وُجد، وإلا على الكل", () => {
        h.dashboard.decisions.mine = 2;
        const view = wrap(<DecisionsHome />);
        expect(h.filter.tab).toBe("mine");
        view.unmount();
        h.dashboard.decisions.mine = 0;
        wrap(<DecisionsHome />);
        expect(h.filter.tab).toBe("all");
    });
    it("والبحث الآتي من الاجتماعات يُطبَّق", () => {
        h.query = { tab: "all", search: "الملعب" };
        wrap(<DecisionsHome />);
        expect(h.filter.search).toBe("الملعب");
    });
    it("المؤشر يفتح سجلاته، والصف يفتح القرار", () => {
        h.list = [decision({ status: "late", statusLabel: "متأخر", daysLate: 3 })];
        wrap(<DecisionsHome />);
        fireEvent.click(button("متأخرة: 1")!);
        expect(h.push).toHaveBeenCalledWith({ query: { tab: "late" } }, undefined, { shallow: true });
        expect(screen.getByText(/متأخر 3 أيام/)).toBeTruthy();
        fireEvent.click(button("فتح DEC-2026-0001")!);
        expect(h.push).toHaveBeenCalledWith("/meetings/decisions/d1");
    });
    it("وعلى الهاتف التصفية مطويّة", () => {
        h.compact = true;
        wrap(<DecisionsHome />);
        expect(screen.queryByLabelText("الأولوية")).toBeNull();
        fireEvent.click(button("تصفية")!);
        expect(screen.getByLabelText("الأولوية")).toBeTruthy();
    });
});

describe("التقارير", () => {
    const report = { key: "meetings", title: "الاجتماعات حسب الفترة", columns: ["رقم الاجتماع"], rows: [{ idMeeting: "m1", idDecision: null, cells: ["MTG-2026-0001"] }], summary: [{ label: "الاجتماعات", value: "1" }] };
    it("تُطلب بالفترة المختارة، والصف يفتح سجلّه", async () => {
        h.report = report;
        wrap(<ReportsHome />);
        expect(h.fetchReport).toHaveBeenCalledWith({ variables: { key: "meetings", filter: { from: null, to: null, idType: null } } });
        fireEvent.click(button("هذه السنة")!);
        await waitFor(() => expect(h.fetchReport.mock.calls.at(-1)![0].variables.filter.from).toMatch(/-01-01$/));
        fireEvent.click(screen.getByText("MTG-2026-0001"));
        expect(h.push).toHaveBeenCalledWith("/meetings/m1");
    });
    it("تقريرٌ سابق لا يظهر تحت عنوان غيره", () => {
        h.query = { report: "board" };
        h.report = report;
        wrap(<ReportsHome />);
        expect(screen.queryByText("MTG-2026-0001")).toBeNull();
    });
    it("ومن لا يملك العرض لا تُطلب له", () => {
        h.dashboard = { canView: false };
        wrap(<ReportsHome />);
        expect(h.fetchReport).not.toHaveBeenCalled();
        expect(screen.getByText(/لمن له صلاحية عرض/)).toBeTruthy();
    });
});

describe("«إضافة قرار» من الصفحة العامة", () => {
    const row = (id: string, state: string, subject: string, extra: Record<string, unknown> = {}) => ({ state, meeting: { id, reference: `MTG-2026-000${id}`, subject, meeting_date: "2026-12-21", weekday: "الإثنين", start_time: "18:00", meetingType: { id: "t", name: "دوري" }, ...extra } });

    it("لمن يكتب وحده", () => {
        h.dashboard = { ...h.dashboard, canWrite: false };
        wrap(<DecisionsHome />);
        expect(button("إضافة قرار")).toBeNull();
    });
    it("يختار اجتماعه فيُفتح على تبويبه، ومن ينتظر حضوره ظاهرٌ بملاحظته", async () => {
        h.dashboard = { ...h.dashboard, canWrite: true };
        h.toWrite = [row("1", "attendance", "اجتماع اليوم"), row("2", "ready", "اجتماع الأسبوع الماضي"), row("3", "upcoming", "اجتماع الغد")];
        wrap(<DecisionsHome />);
        fireEvent.click(button("إضافة قرار")!);
        const dialog = await screen.findByRole("dialog");
        expect(h.purpose).toBe("decisions");
        const rows = within(dialog).getAllByLabelText(/^اختيار/);
        expect(rows.map((r) => /ينتظر تسجيل الحضور|لم يأتِ يومه بعد/.exec(r.textContent || "")?.[0])).toEqual(["ينتظر تسجيل الحضور", undefined, "لم يأتِ يومه بعد"]);
        fireEvent.click(rows[0]);
        expect(h.push).toHaveBeenCalledWith("/meetings/1?tab=decisions");
    });
    it("والبحث حين تكثر، وبلا اجتماعات يُدلّ على صفحتها", async () => {
        h.dashboard = { ...h.dashboard, canWrite: true };
        h.toWrite = ["1", "2", "3", "4", "5", "6"].map((id) => row(id, "ready", `اجتماع ${id}`));
        const view = wrap(<DecisionsHome />);
        fireEvent.click(button("إضافة قرار")!);
        fireEvent.change(await screen.findByLabelText("بحث عن الاجتماع"), { target: { value: "٠٠٠٤" } });
        expect(screen.getAllByLabelText(/^اختيار/)).toHaveLength(1);
        view.unmount();
        h.toWrite = [];
        wrap(<DecisionsHome />);
        fireEvent.click(button("إضافة قرار")!);
        fireEvent.click((await screen.findByText("صفحة الاجتماعات")).closest("button")!);
        expect(h.push).toHaveBeenCalledWith("/meetings");
    });
});
