import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
    filterMessages, matchesMessage, messageFilterFrom, messageStatusLabel, pendingMessagesCount, replySubject, unreadCount,
} from "../../lib/helpers/messages";

// نظام المراسلات (العميل، 2026-12-08): رقم المعاملة، وحالتها، والبحث الواحد،
// وفلتر الحالة، والمسودات — وصلاحيات الوارد والصادر منفصلة.

vi.setConfig({ testTimeout: 15_000 });

const ROWS_IN = [
    {
        id: "in-1", subject: "طلب ملعب للتدريب", reference: "MSG-2026-000101", priority: "urgent",
        status: "pending", read_at: null, is_draft: false, sender_name: "موظف المراسلات",
        team_sender: { id: "t1", name: "فريق الناشئين" }, createdAt: "2026-12-07 09:30:00", comment: [],
    },
    {
        id: "in-2", subject: "كشف اللاعبين", reference: "MSG-2026-000088", priority: "normal",
        status: "completed", read_at: "2026-11-21 10:00:00", is_draft: false, sender_name: null,
        team_sender: { id: "t2", name: "الفريق الأول" }, createdAt: "2026-11-20 08:00:00", comment: [],
    },
    {
        id: "in-3", subject: "رسالة قديمة", reference: null, priority: "normal",
        status: null, read_at: null, is_draft: false,
        team_sender: { id: "t2", name: "الفريق الأول" }, createdAt: "2026-06-01 08:00:00", comment: [],
    },
    {
        id: "in-4", subject: "تقرير منتهٍ", reference: "MSG-2026-000050", priority: "normal",
        status: "archived", read_at: "2026-10-01 10:00:00", is_draft: false,
        team_sender: { id: "t1", name: "فريق الناشئين" }, createdAt: "2026-09-30 08:00:00", comment: [],
    },
];

const ROWS_OUT = [
    {
        id: "out-1", subject: "تعميم المباريات", reference: "MSG-2026-000120", priority: "normal",
        status: null, is_draft: false, sender_archived: false,
        club_sender: { id: "club-1", name: "نادي تجريبي" }, team_receiver: null, createdAt: "2026-12-05 08:00:00", comment: [],
    },
    {
        id: "out-2", subject: "مسودة دعوة", reference: null, priority: null,
        status: null, is_draft: true, sender_archived: false,
        club_sender: { id: "club-1", name: "نادي تجريبي" }, team_receiver: null, createdAt: "2026-12-06 08:00:00", comment: [],
    },
];

// ---- الدوال المحضة ---------------------------------------------------------

describe("lib/helpers/messages", () => {
    it("names the four statuses in Arabic", () => {
        expect(["pending", "action_required", "completed", "archived"].map(messageStatusLabel))
            .toEqual(["قيد الانتظار", "الإجراءات اللازمة", "مكتملة", "مؤرشفة"]);
    });

    it("searches by transaction number, subject, sender, writer and date", () => {
        const row = ROWS_IN[0];
        expect(matchesMessage(row, "MSG-2026-000101")).toBe(true);
        expect(matchesMessage(row, "msg-2026-000101")).toBe(true);
        expect(matchesMessage(row, "ملعب")).toBe(true);
        expect(matchesMessage(row, "الناشئين")).toBe(true);
        expect(matchesMessage(row, "المراسلات")).toBe(true);
        expect(matchesMessage(row, "2026-12-07")).toBe(true);
        expect(matchesMessage(row, "2026-12")).toBe(true);
        expect(matchesMessage(row, "2026/12/07")).toBe(true);
        expect(matchesMessage(row, "٢٠٢٦-١٢")).toBe(true);
        // كل كلمة تطابق شيئاً: فريقٌ وشهر.
        expect(matchesMessage(row, "الناشئين 2026-12")).toBe(true);
        expect(matchesMessage(row, "الناشئين 2026-11")).toBe(false);
        expect(matchesMessage(row, "")).toBe(true);
    });

    it("filters by status, keeps archived and drafts out of «الكل»", () => {
        const ids = (rows: any[]) => rows.map((row) => row.id);
        expect(ids(filterMessages(ROWS_IN, { box: "inbox" }))).toEqual(["in-1", "in-2", "in-3"]);
        expect(ids(filterMessages(ROWS_IN, { box: "inbox", status: "unread" }))).toEqual(["in-1"]);
        expect(ids(filterMessages(ROWS_IN, { box: "inbox", status: "completed" }))).toEqual(["in-2"]);
        expect(ids(filterMessages(ROWS_IN, { box: "inbox", status: "archived" }))).toEqual(["in-4"]);
        expect(ids(filterMessages(ROWS_OUT, { box: "outbox" }))).toEqual(["out-1"]);
        expect(ids(filterMessages(ROWS_OUT, { box: "outbox", status: "drafts" }))).toEqual(["out-2"]);
    });

    it("counts new incoming messages, not old ones from before the transaction numbers", () => {
        expect(unreadCount(ROWS_IN)).toBe(1);
    });

    it("reads a filter from the link «الطلبات» opens", () => {
        expect(messageFilterFrom("unread", "inbox")).toBe("unread");
        expect(messageFilterFrom("drafts", "inbox")).toBe("all");
        expect(messageFilterFrom(undefined, "outbox")).toBe("all");
    });

    it("adds the message groups of the requests counter", () => {
        expect(pendingMessagesCount([
            { key: "players", count: 4 }, { key: "messagesUnread", count: 2 }, { key: "messagesAction", count: 1 },
        ])).toBe(3);
        expect(pendingMessagesCount(undefined)).toBe(0);
    });

    it("says «رد:» once", () => {
        expect(replySubject("رد: طلب")).toBe("رد: طلب");
        expect(replySubject("طلب")).toBe("رد: طلب");
    });
});

// ---- الصفحة ---------------------------------------------------------------

const h = vi.hoisted(() => ({
    query: {} as Record<string, string>,
    push: vi.fn(),
    userData: null as any,
    sendMessage: vi.fn(),
    archiveMessage: vi.fn(),
    setStatus: vi.fn(),
    markRead: vi.fn(),
}));

vi.mock("next/router", () => ({ useRouter: () => ({ query: h.query, push: h.push }) }));
vi.mock("../../store/useStore", () => {
    const store: any = (selector: any) => selector({ userData: h.userData });
    store.setState = () => {};
    return { default: store };
});
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); } }));
vi.mock("../../graphql", async (importOriginal) => ({
    ...(await importOriginal<any>()),
    useAllMessageReceiver: () => [vi.fn(), { loading: false, data: { allMessageClubReceiver: ROWS_IN } }],
    useAllMessagesSender: () => [vi.fn(), { loading: false, data: { allMessageClubSender: ROWS_OUT } }],
    useSendMessage: () => [h.sendMessage],
    useArchiveMessage: () => [h.archiveMessage],
}));
vi.mock("../../components/Messages/useMessageTransaction", () => ({
    useMessageTransaction: () => ({ setStatus: h.setStatus, markRead: h.markRead, saving: false }),
}));
vi.mock("../../components/Modal", () => ({
    AddMessage: () => null, DeleteMessageModal: () => null, ShowMessage: () => null,
}));
vi.mock("../../components/Modal/AddCommentModal", () => ({ AddCommentModal: () => null }));
vi.mock("../../components/Drawer", () => ({ CommentDrawer: () => null }));
vi.mock("../../components/Tables", async () => ({
    ...(await import("../../components/Tables/InboxTable")),
    ...(await import("../../components/Tables/OutboxTable")),
}));

import Messages from "../../pages/messages";

const page = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <Messages />
    </MantineProvider>
);

const subjects = () => Array.from(document.querySelectorAll(".rdt_TableBody .rdt_TableRow"))
    .map((row) => row.textContent || "");

const openActions = async (rowText: string) => {
    const row = Array.from(document.querySelectorAll(".rdt_TableRow")).find((el) => el.textContent?.includes(rowText)) as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "الإجراءات" }));
    return screen.findByRole("menu", { hidden: true });
};

beforeEach(() => {
    vi.clearAllMocks();
    h.query = {};
    // مشرفٌ في النادي، لا مديره: صلاحياته كما أعطاه إياها.
    h.userData = {
        person: { clubManagement: { role: "2", club: { id: "club-1", name: "نادي تجريبي" } } },
        permission: { inbox: "1,2,3", outbox: "1,2,4" },
    };
});

describe("pages/messages (club)", () => {
    it("shows the transaction number, the status and how many are new", () => {
        page();
        expect(screen.getByText("MSG-2026-000101")).toBeInTheDocument();
        expect(screen.getAllByText("قيد الانتظار").length).toBeGreaterThan(0);
        expect(screen.getByLabelText("1 رسائل جديدة")).toBeInTheDocument();
        // «الخيارات» صارت «الإجراءات».
        expect(screen.getByText("الإجراءات")).toBeInTheDocument();
        expect(screen.queryByText("الخيارات")).toBeNull();
        // المؤرشفة خارج «الكل».
        expect(subjects().some((text) => text.includes("تقرير منتهٍ"))).toBe(false);
    });

    it("finds a message by its transaction number, its sender, or its date", () => {
        page();
        const search = screen.getByLabelText("بحث في المراسلات");

        userEvent.type(search, "MSG-2026-000088");
        expect(subjects()).toHaveLength(1);
        expect(subjects()[0]).toContain("كشف اللاعبين");

        userEvent.clear(search);
        userEvent.type(search, "الناشئين");
        expect(subjects()).toHaveLength(1);
        expect(subjects()[0]).toContain("طلب ملعب للتدريب");

        userEvent.clear(search);
        userEvent.type(search, "2026-06");
        expect(subjects()).toHaveLength(1);
        expect(subjects()[0]).toContain("رسالة قديمة");
    });

    it("filters by the status «الطلبات» linked to", () => {
        h.query = { tab: "inbox", status: "unread" };
        page();
        expect(subjects()).toHaveLength(1);
        expect(subjects()[0]).toContain("طلب ملعب للتدريب");
    });

    it("filters by a status picked in the list", async () => {
        page();
        const filter = screen.getByLabelText("حالة المعاملة") as HTMLInputElement;
        userEvent.click(filter);
        fireEvent.mouseDown(await screen.findByRole("option", { name: "مكتملة", hidden: true }));
        await waitFor(() => expect(filter.value).toBe("مكتملة"));
        expect(subjects()).toHaveLength(1);
        expect(subjects()[0]).toContain("كشف اللاعبين");
    });

    it("lets the receiver change the status from the actions menu", async () => {
        page();
        const menu = await openActions("طلب ملعب للتدريب");
        fireEvent.click(within(menu).getByText("الإجراءات اللازمة"));
        expect(h.setStatus).toHaveBeenCalledWith("in-1", "action_required");
    });

    it("keeps inbox and outbox permissions apart — inbox «التعليقات» (3) is not outbox «حذف» (3)", async () => {
        h.query = { tab: "outbox" };
        page();
        const menu = await openActions("تعميم المباريات");
        expect(within(menu).getByText("فتح")).toBeInTheDocument();
        expect(within(menu).queryByText("حذف")).toBeNull();
        // ولا تعديل للمرسلة.
        expect(within(menu).queryByText("تعديل")).toBeNull();
    });

    it("lists drafts under «مسودات», editable and sendable", async () => {
        h.query = { tab: "outbox", status: "drafts" };
        h.sendMessage.mockResolvedValue({});
        page();
        expect(subjects()).toHaveLength(1);
        expect(subjects()[0]).toContain("مسودة دعوة");
        expect(subjects()[0]).toContain("مسودة");

        const menu = await openActions("مسودة دعوة");
        expect(within(menu).getByText("تعديل")).toBeInTheDocument();
        // حذف المسودة بصلاحية الإضافة.
        expect(within(menu).getByText("حذف")).toBeInTheDocument();
        fireEvent.click(within(menu).getByText("إرسال"));
        expect(h.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ variables: { id: "out-2" } }));
    });
});
