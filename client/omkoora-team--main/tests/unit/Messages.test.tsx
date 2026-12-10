import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { filterMessages, matchesMessage, messageReceiverName } from "../../lib/helpers/messages";

// نظام المراسلات في لوحة الفريق (العميل، 2026-12-08): رقم المعاملة، وحالتها،
// والبحث الواحد، وفلتر الحالة، والمسودات — وصادر الفريق بلا «حذف» لما أُرسل.

vi.setConfig({ testTimeout: 15_000 });

const ROWS_IN = [
    {
        id: "in-1", subject: "تعميم المباريات", reference: "MSG-2026-000120", priority: "normal",
        status: "pending", read_at: null, is_draft: false, sender_name: "مدير تجريبي",
        club_sender: { id: "club-1", name: "نادي تجريبي" }, team_sender: null, createdAt: "2026-12-05 08:00:00", comment: [],
    },
    {
        id: "in-2", subject: "رد: طلب ملعب", reference: "MSG-2026-000101", priority: "urgent",
        status: "action_required", read_at: "2026-12-07 11:00:00", is_draft: false,
        club_sender: { id: "club-1", name: "نادي تجريبي" }, team_sender: null, createdAt: "2026-12-07 10:00:00", comment: [],
    },
];

const ROWS_OUT = [
    {
        id: "out-1", subject: "طلب ملعب", reference: "MSG-2026-000101", priority: "urgent",
        status: "completed", is_draft: false, sender_archived: false,
        team_sender: { id: "team-own", name: "فريقي" }, team_receiver: null, club_receiver: { id: "club-1", name: "نادي تجريبي" },
        createdAt: "2026-12-06 09:00:00", comment: [{ id: "c1" }],
    },
    {
        id: "out-2", subject: "مسودة كشف", reference: null, priority: null,
        status: null, is_draft: true, sender_archived: false,
        team_sender: { id: "team-own", name: "فريقي" }, team_receiver: null, club_receiver: null,
        createdAt: "2026-12-07 09:00:00", comment: [],
    },
];

describe("lib/helpers/messages (team)", () => {
    it("names the club as the receiver of a team's message to it", () => {
        expect(messageReceiverName(ROWS_OUT[0])).toBe("نادي تجريبي");
    });

    it("finds the club's message by its number and by the club's name", () => {
        expect(matchesMessage(ROWS_IN[0], "000120")).toBe(true);
        expect(matchesMessage(ROWS_IN[0], "نادي تجريبي")).toBe(true);
    });

    it("keeps a draft out of the outbox until «مسودات» is picked", () => {
        expect(filterMessages(ROWS_OUT, { box: "outbox" }).map((row) => row.id)).toEqual(["out-1"]);
        expect(filterMessages(ROWS_OUT, { box: "outbox", status: "drafts" }).map((row) => row.id)).toEqual(["out-2"]);
    });
});

const h = vi.hoisted(() => ({
    query: {} as Record<string, string>,
    push: vi.fn(),
    userData: null as any,
    sendMessage: vi.fn(),
    archiveMessage: vi.fn(),
    setStatus: vi.fn(),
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
    useAllMessageReceiver: () => [vi.fn(), { loading: false, data: { allMessageTeamReceiver: ROWS_IN } }],
    useAllMessagesSender: () => [vi.fn(), { loading: false, data: { allMessageTeamSender: ROWS_OUT } }],
    useSendMessage: () => [h.sendMessage],
    useArchiveMessage: () => [h.archiveMessage],
}));
vi.mock("../../components/Messages/useMessageTransaction", () => ({
    useMessageTransaction: () => ({ setStatus: h.setStatus, markRead: vi.fn(), saving: false }),
}));
vi.mock("../../components/Modal", () => ({
    AddCommentModal: () => null, AddMessage: () => null, DeleteMessageModal: () => null, ShowMessage: () => null,
}));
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

const rows = () => Array.from(document.querySelectorAll(".rdt_TableBody .rdt_TableRow")).map((row) => row.textContent || "");

const openActions = async (rowText: string) => {
    const row = Array.from(document.querySelectorAll(".rdt_TableRow")).find((el) => el.textContent?.includes(rowText)) as HTMLElement;
    fireEvent.click(within(row).getByRole("button", { name: "الإجراءات" }));
    return screen.findByRole("menu", { hidden: true });
};

beforeEach(() => {
    vi.clearAllMocks();
    h.query = {};
    // عضوٌ في الفريق ليس رئيسه: صلاحياته كما أُعطيت.
    h.userData = {
        person: { member: { classification: "أمين السر", team: { id: "team-own", name: "فريقي", club: { id: "club-1" } } } },
        permission: { inbox: "1,2,3", outbox: "1,2,3" },
    };
});

describe("pages/messages (team)", () => {
    it("shows the number, the status and the new count, with «الإجراءات»", () => {
        page();
        expect(screen.getByText("MSG-2026-000120")).toBeInTheDocument();
        expect(screen.getByText("الإجراءات اللازمة")).toBeInTheDocument();
        expect(screen.getByLabelText("1 رسائل جديدة")).toBeInTheDocument();
        expect(screen.getByText("الإجراءات")).toBeInTheDocument();
        expect(screen.queryByText("الخيارات")).toBeNull();
    });

    it("searches by date and filters by status", async () => {
        page();
        userEvent.type(screen.getByLabelText("بحث في المراسلات"), "2026-12-07");
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toContain("رد: طلب ملعب");

        userEvent.clear(screen.getByLabelText("بحث في المراسلات"));
        const filter = screen.getByLabelText("حالة المعاملة") as HTMLInputElement;
        userEvent.click(filter);
        fireEvent.mouseDown(await screen.findByRole("option", { name: "قيد الانتظار", hidden: true }));
        await waitFor(() => expect(filter.value).toBe("قيد الانتظار"));
        expect(rows()).toHaveLength(1);
        expect(rows()[0]).toContain("تعميم المباريات");
    });

    it("lets the team reply and change the status from its inbox", async () => {
        page();
        const menu = await openActions("تعميم المباريات");
        expect(within(menu).getByText("رد")).toBeInTheDocument();
        fireEvent.click(within(menu).getByText("مكتملة"));
        expect(h.setStatus).toHaveBeenCalledWith("in-1", "completed");
    });

    it("never offers to delete or edit what the team already sent", async () => {
        h.query = { tab: "outbox" };
        page();
        expect(rows()[0]).toContain("نادي تجريبي");
        const menu = await openActions("طلب ملعب");
        expect(within(menu).getByText("فتح")).toBeInTheDocument();
        expect(within(menu).getByText("أرشفة")).toBeInTheDocument();
        expect(within(menu).queryByText("حذف")).toBeNull();
        expect(within(menu).queryByText("تعديل")).toBeNull();
        // التعليقات رمزها ٤ في صادر الفريق، لا ٣.
        expect(within(menu).queryByText("التعليقات")).toBeNull();
    });

    it("edits, sends and deletes its own drafts", async () => {
        h.query = { tab: "outbox", status: "drafts" };
        h.sendMessage.mockResolvedValue({});
        page();
        expect(rows()).toHaveLength(1);
        const menu = await openActions("مسودة كشف");
        expect(within(menu).getByText("تعديل")).toBeInTheDocument();
        expect(within(menu).getByText("حذف")).toBeInTheDocument();
        fireEvent.click(within(menu).getByText("إرسال"));
        expect(h.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ variables: { id: "out-2" } }));
    });
});
