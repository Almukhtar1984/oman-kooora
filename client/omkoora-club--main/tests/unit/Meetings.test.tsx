// نظام الاجتماعات (وثيقة العميل 2026-12-10): اللوحة والقائمة، وإنشاء الاجتماع، والرد على
// الدعوة، وصفحة الاجتماع — والخادم يقرّر ما يُعرض (canView، canCreate، permissions).
// الملف نفسه في لوحتي النادي والفريق.
import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const h = vi.hoisted(() => ({
    push: vi.fn(),
    query: {} as Record<string, unknown>,
    dashboard: null as any,
    list: [] as any[],
    invitations: [] as any[],
    details: null as any,
    types: [{ id: "t1", name: "اجتماع مجلس الإدارة", code: "board", isDefault: true }],
    people: [
        { key: "club_management:1", source: "club_management", sourceLabel: "إدارة النادي", source_id: "1", name: "أحمد سعيد", title: "مدير النادي", hasAccount: true },
        { key: "assembly:9", source: "assembly", sourceLabel: "الجمعية العمومية", source_id: "9", name: "خالد ناصر", title: null, hasAccount: false },
    ],
    schedule: vi.fn(),
    respond: vi.fn(),
    invite: vi.fn(),
    listFilter: null as any,
}));

vi.mock("next/router", () => ({ useRouter: () => ({ query: h.query, push: h.push }) }));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); } }));
vi.mock("../../graphql", () => {
    const mutation = (fn: any) => () => [fn, { loading: false }];
    return {
    useMeetingDashboard: () => ({ data: h.dashboard ? { meetingDashboard: h.dashboard } : undefined, loading: false }),
    useMeetingsList: (filter: any) => { h.listFilter = filter; return { data: { meetings: { total: h.list.length, items: h.list } }, loading: false }; },
    useMyMeetingInvitations: () => ({ data: { myMeetingInvitations: h.invitations }, loading: false }),
    useMeetingDetails: () => ({ data: h.details ? { meeting: h.details } : undefined, loading: false }),
    useMeetingTypes: () => ({ data: { meetingTypes: h.types } }),
    useMeetingPeople: () => ({ data: { meetingPeople: h.people }, loading: false }),
    useMeetingFileLink: () => [vi.fn()],
    useScheduleMeeting: mutation(h.schedule),
    useEditMeeting: mutation(vi.fn()),
    useSetMeetingStatus: mutation(vi.fn()),
    useSendMeetingInvitations: mutation(h.invite),
    useRespondMeetingInvitation: mutation(h.respond),
    useRecordMeetingAttendance: mutation(vi.fn()),
    useSaveMeetingAgendaItem: mutation(vi.fn()),
    useDeleteMeetingAgendaItem: mutation(vi.fn()),
    useReorderMeetingAgenda: mutation(vi.fn()),
    useAddMeetingFiles: mutation(vi.fn()),
    useDeleteMeetingFile: mutation(vi.fn()),
    useDeleteMeeting: mutation(vi.fn()),
    useSaveMeetingType: mutation(vi.fn()),
    useDeleteMeetingType: mutation(vi.fn()),
    // المحضر تبويبٌ في صفحة الاجتماع (اختباراته في Minutes.test.tsx).
    useMeetingMinutes: () => ({ data: { meetingMinutes: null }, loading: false }),
    useMeetingMinutesVersion: () => [vi.fn()],
    useCreateMeetingMinutes: mutation(vi.fn()),
    useSaveMeetingMinutes: mutation(vi.fn()),
    useSubmitMeetingMinutes: mutation(vi.fn()),
    useForwardMeetingMinutes: mutation(vi.fn()),
    useApproveMeetingMinutes: mutation(vi.fn()),
    useReturnMeetingMinutes: mutation(vi.fn()),
    useReopenMeetingMinutes: mutation(vi.fn()),
    useDeleteMeetingMinutes: mutation(vi.fn()),
    useAddMeetingMinutesNote: mutation(vi.fn()),
    useSignMeetingMinutes: mutation(vi.fn()),
    useSaveMinutesSigners: mutation(vi.fn()),
    // والقرارات تبويبٌ فيها (اختباراتها في Decisions.test.tsx).
    useMeetingCommittees: () => ({ data: { meetingCommittees: [{ id: "c1", name: "لجنة المسابقات" }] } }),
    useMeetingSearchElsewhere: (search: string) => ({ data: search ? { meetingMinutesList: { total: 0 }, meetingDecisions: { total: 2 } } : undefined }),
    useMeetingDecision: () => ({ data: undefined, loading: false }),
    useMeetingDecisionPeople: () => ({ data: { meetingDecisionPeople: [] }, loading: false }),
    useMeetingDecisionFileLink: () => [vi.fn()],
    useSaveMeetingDecision: mutation(vi.fn()),
    useDeleteMeetingDecision: mutation(vi.fn()),
    useDeleteMeetingDecisionFile: mutation(vi.fn()),
    useSignatureSettings: () => [vi.fn(), { data: undefined, loading: false }],
    useUploadSignatureAsset: mutation(vi.fn()),
    useRemoveSignatureAsset: mutation(vi.fn()),
    useSetSignatureGrant: mutation(vi.fn()),
    useSetSignaturePin: mutation(vi.fn()),
    };
});

import { MeetingsHome } from "../../components/Meetings/MeetingsHome";
import { MeetingFormModal } from "../../components/Meetings/MeetingFormModal";
import { MeetingView } from "../../components/Meetings/MeetingView";

// خيارات Mantine v6 تُختار بـmousedown، والقائمة في بوابةٍ يعلّمها فخّ التركيز aria-hidden.
const openAndPick = async (input: HTMLElement, label: string) => {
    userEvent.click(input);
    fireEvent.mouseDown(await screen.findByRole("option", { name: label, hidden: true }));
};

const wrap = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);

const dashboard = (extra: Record<string, unknown> = {}) => ({
    total: 7, upcoming: 2, held: 4, postponed: 0, cancelled: 1, thisMonth: 3, pendingInvitations: 1,
    canView: true, canCreate: true, canManageTypes: true, nextMeeting: null, ...extra,
});

const meeting = (extra: Record<string, unknown> = {}) => ({
    id: "m1", reference: "MTG-2026-0003", subject: "الاجتماع الدوري لمجلس الإدارة", isLegacy: false, status: "scheduled",
    statusLabel: "مجدول", status_reason: null, meeting_date: "2026-12-20", weekday: "الأحد", start_time: "18:30", end_time: "20:00",
    location: "مقر النادي", mode: "in_person", modeLabel: "حضوري", remote_link: null, isUpcoming: true, createdAt: "2026-12-11 10:00:00",
    chairName: "أحمد سعيد", secretaryName: null, meetingType: { id: "t1", name: "اجتماع مجلس الإدارة" },
    attendance: { invited: 3, accepted: 1, declined: 1, pending: 1, present: 0, absent: 0, excused: 0, unmarked: 3 },
    myParticipation: null, ...extra,
});

beforeEach(() => {
    h.push.mockReset(); h.schedule.mockReset(); h.respond.mockReset(); h.invite.mockReset();
    h.query = {}; h.dashboard = dashboard(); h.list = [meeting()]; h.invitations = []; h.details = null;
});

describe("صفحة الاجتماعات", () => {
    it("المؤشرات والقائمة وزر الاجتماع الجديد لمن يملك الإضافة", () => {
        wrap(<MeetingsHome />);
        expect(screen.getByRole("button", { name: "اجتماعات قادمة: 2" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "دعوات بانتظار ردّك: 1" })).toBeInTheDocument();
        expect(screen.getByText("الاجتماع الدوري لمجلس الإدارة")).toBeInTheDocument();
        expect(screen.getByText("MTG-2026-0003")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /اجتماع جديد/ })).toBeInTheDocument();
        expect(h.listFilter.tab).toBe("upcoming");
    });

    it("أقسامها وما ينتظر في كلٍّ منها؛ والتقارير لمن يملك العرض وحده", () => {
        h.dashboard = { ...h.dashboard, minutesMine: 2, decisions: { total: 5, inProgress: 2, completed: 1, late: 1, mine: 1 } };
        const view = wrap(<MeetingsHome />);
        for (const name of [/^الاجتماعات/, /^المحاضر\s*2$/, /^القرارات\s*1$/, "التقارير"]) expect(screen.getByRole("button", { name })).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "متأخرة: 1" }));
        expect(h.push).toHaveBeenCalledWith("/meetings/decisions?tab=late");
        view.unmount();
        h.dashboard = { ...h.dashboard, canView: false };
        wrap(<MeetingsHome />);
        expect(screen.queryByRole("button", { name: "التقارير" })).not.toBeInTheDocument();
    });

    it("والبحث يدلّ على ما يطابقه في المحاضر والقرارات", async () => {
        wrap(<MeetingsHome />);
        expect(screen.queryByText(/ويطابق البحث أيضاً/)).not.toBeInTheDocument();
        fireEvent.change(screen.getByLabelText("بحث في الاجتماعات"), { target: { value: "الملعب" } });
        const link = await screen.findByText("القرارات (2)");
        expect(link.closest("a")?.getAttribute("href")).toBe(`/meetings/decisions?tab=all&search=${encodeURIComponent("الملعب")}`);
        expect(screen.queryByText(/^المحاضر \(/)).not.toBeInTheDocument();
    });

    it("المؤشر يفتح قائمته", () => {
        wrap(<MeetingsHome />);
        fireEvent.click(screen.getByRole("button", { name: "منعقدة: 4" }));
        expect(h.push).toHaveBeenCalledWith({ query: { tab: "held" } }, undefined, { shallow: true });
    });

    it("بلا صلاحية «عرض»: دعواته وحدها، بلا زر إنشاء", () => {
        h.dashboard = dashboard({ canView: false, canCreate: false, canManageTypes: false });
        h.invitations = [meeting({ id: "m9", subject: "اجتماع النادي مع رؤساء الفرق", club: { id: "c", name: "نادي التجربة" },
            myParticipation: { id: "p1", response: "pending", responseLabel: "بانتظار الرد" }, permissions: { canRespond: true } })];
        wrap(<MeetingsHome />);
        expect(screen.queryByRole("button", { name: /اجتماع جديد/ })).not.toBeInTheDocument();
        expect(screen.queryByRole("tab", { name: "كل الاجتماعات" })).not.toBeInTheDocument();
        expect(screen.getByText("اجتماع النادي مع رؤساء الفرق")).toBeInTheDocument();
        expect(screen.getByText("من نادي التجربة")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /تأكيد الحضور/ })).toBeInTheDocument();
    });
});

describe("الرد على الدعوة", () => {
    it("التأكيد يرسل accepted، والاعتذار يرسل السبب", async () => {
        h.respond.mockResolvedValue({ data: {} });
        h.dashboard = dashboard({ canView: false });
        h.invitations = [meeting({ myParticipation: { id: "p1", response: "pending", responseLabel: "بانتظار الرد" }, permissions: { canRespond: true } })];
        wrap(<MeetingsHome />);
        fireEvent.click(screen.getByRole("button", { name: /تأكيد الحضور/ }));
        await waitFor(() => expect(h.respond).toHaveBeenCalledWith({ variables: { idParticipant: "p1", response: "accepted", note: null } }));

        fireEvent.click(screen.getByRole("button", { name: /اعتذار/ }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/سبب الاعتذار/), { target: { value: "سفر" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "تسجيل الاعتذار" }));
        await waitFor(() => expect(h.respond).toHaveBeenLastCalledWith({ variables: { idParticipant: "p1", response: "declined", note: "سفر" } }));
    });
});

describe("اجتماع جديد", () => {
    it("لا يُرسل نموذجٌ ناقص، ويقول ما ينقصه", async () => {
        wrap(<MeetingFormModal opened onClose={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: "حفظ الاجتماع" }));
        expect(await screen.findByText("اكتب عنوان الاجتماع")).toBeInTheDocument();
        expect(screen.getByText("اختر رئيس الاجتماع")).toBeInTheDocument();
        expect(h.schedule).not.toHaveBeenCalled();
    });

    it("يرسل الاجتماع بمدعوّيه من السجلات، ويطلب إرسال الدعوات", async () => {
        h.schedule.mockResolvedValue({ data: { scheduleMeeting: { id: "new", reference: "MTG-2026-0004" } } });
        const onSaved = vi.fn();
        wrap(<MeetingFormModal opened onClose={vi.fn()} onSaved={onSaved} />);
        fireEvent.change(screen.getByLabelText(/عنوان الاجتماع/), { target: { value: "اجتماع الميزانية" } });
        fireEvent.change(screen.getByLabelText(/مكان الاجتماع/), { target: { value: "المقر" } });
        fireEvent.change(screen.getByLabelText(/وقت البداية/), { target: { value: "18:30" } });

        // النوع، والتاريخ، والرئيس — من قوائمها.
        await openAndPick(screen.getByLabelText(/نوع الاجتماع/), "اجتماع مجلس الإدارة");
        await openAndPick(screen.getByLabelText(/رئيس الاجتماع/), "أحمد سعيد — مدير النادي");

        // التاريخ يُكتب: DateInput يقبل النص بصيغة القيمة.
        const date = screen.getByLabelText(/التاريخ/);
        fireEvent.change(date, { target: { value: "2026-12-20" } });
        fireEvent.blur(date);

        fireEvent.click(screen.getByRole("button", { name: "حفظ الاجتماع" }));
        await waitFor(() => expect(h.schedule).toHaveBeenCalled());
        const variables = h.schedule.mock.calls[0][0].variables;
        expect(variables.sendInvitations).toBe(true);
        expect(variables.input).toMatchObject({
            title: "اجتماع الميزانية", id_meeting_type: "t1", meeting_date: "2026-12-20", start_time: "18:30", mode: "in_person", location: "المقر",
            participants: [{ role: "chair", source: "club_management", source_id: "1", name: null, title: null }],
        });
        await waitFor(() => expect(onSaved).toHaveBeenCalledWith("new"));
    });
});

describe("صفحة الاجتماع", () => {
    const details = (extra: Record<string, unknown> = {}) => ({
        ...meeting(), names_attending: "—", ownerType: "club", notes: "ملاحظة", invitations_sent_at: null,
        club: { id: "c1", name: "نادي التجربة" }, team: null,
        participants: [
            { id: "p1", role: "chair", roleLabel: "رئيس الاجتماع", source: "club_management", sourceLabel: "إدارة النادي", source_id: "1", name: "أحمد سعيد", title: "مدير النادي", hasAccount: true, isMe: false, invited_at: null, response: "pending", responseLabel: "بانتظار الرد", response_note: null, responded_at: null, attendance: null, attendanceLabel: null, check_in: null, check_out: null, attendance_note: null },
        ],
        agendaItems: [], files: [], attachment: [], log: [],
        permissions: { canEdit: true, canDelete: true, canInvite: true, canAttend: false, canRespond: false },
        ...extra,
    });

    it("المنظّم يرى الإرسال والتعديل، ويرسل الدعوات", async () => {
        h.invite.mockResolvedValue({ data: { sendMeetingInvitations: { sent: 1, withoutAccount: 0 } } });
        h.details = details();
        wrap(<MeetingView id="m1" />);
        expect(screen.getByText("الاجتماع الدوري لمجلس الإدارة")).toBeInTheDocument();
        expect(screen.getByText("الأحد، 20 ديسمبر 2026")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /تعديل/ })).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: /إرسال الدعوات \(1\)/ }));
        await waitFor(() => expect(h.invite).toHaveBeenCalledWith({ variables: { id: "m1" } }));
    });

    it("المدعوّ بلا صلاحية تعديل: يرى دعوته ويردّ، بلا أزرار الإدارة", () => {
        h.details = details({
            permissions: { canEdit: false, canDelete: false, canInvite: false, canAttend: false, canRespond: true },
            myParticipation: { id: "p2", role: "member", response: "pending", responseLabel: "بانتظار الرد", response_note: null, invited_at: "2026-12-11 10:00" },
        });
        wrap(<MeetingView id="m1" />);
        expect(screen.getByText("دعوتك لهذا الاجتماع")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /تأكيد الحضور/ })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /تعديل/ })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /إرسال الدعوات/ })).not.toBeInTheDocument();
    });

    it("السجل السابق يُعرض بأسمائه كما كُتبت", () => {
        h.details = details({ isLegacy: true, reference: null, names_attending: "ناصر، سالم", permissions: { canEdit: false, canDelete: false, canInvite: false, canAttend: false, canRespond: false } });
        wrap(<MeetingView id="m1" />);
        expect(screen.getByText("سجل سابق")).toBeInTheDocument();
        expect(screen.getByText("ناصر، سالم")).toBeInTheDocument();
    });
});
