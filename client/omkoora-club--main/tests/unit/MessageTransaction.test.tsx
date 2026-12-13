import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { MessageTransaction } from "../../components/Messages/MessageTransaction";

// نافذة الرسالة (العميل، 2026-12-08): رقم المعاملة، وحالتها يغيّرها المستقبِل،
// و«رد»، والسلسلة: الأصل ورُدوده.

const MESSAGE = {
    id: "m-2", subject: "رد: طلب ملعب", reference: "MSG-2026-000101", status: "pending", read_at: null,
    is_draft: false, sender_name: "موظف المراسلات",
    team_sender: { id: "t1", name: "فريق الناشئين" },
    thread: [
        { id: "m-1", subject: "طلب ملعب", createdAt: "2026-12-06 09:00:00", club_sender: { id: "c1", name: "نادي تجريبي" }, team_receiver: { id: "t1", name: "فريق الناشئين" }, attachment: [] },
        { id: "m-2", subject: "رد: طلب ملعب", createdAt: "2026-12-07 10:00:00", team_sender: { id: "t1", name: "فريق الناشئين" }, sender_name: "موظف المراسلات", attachment: [] },
    ],
};

const mount = (props: Partial<React.ComponentProps<typeof MessageTransaction>> = {}) => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <MessageTransaction message={MESSAGE} box="inbox" {...props} />
    </MantineProvider>
);

describe("MessageTransaction", () => {
    it("shows the number, the writer and the whole transaction", () => {
        mount();
        expect(screen.getByText("MSG-2026-000101")).toBeInTheDocument();
        expect(screen.getByText("موظف المراسلات")).toBeInTheDocument();
        expect(screen.getByText("2 رسائل")).toBeInTheDocument();
        expect(document.querySelectorAll("[data-thread-item]")).toHaveLength(2);
        expect(screen.getByText("رد: طلب ملعب (هذه الرسالة)")).toBeInTheDocument();
    });

    it("تقول عن أي قرارٍ صدرت، ورابطه لمن يراه", () => {
        const meetingDecision = { id: "d1", reference: "DEC-2026-0001", kindLabel: "قرار", minutesReference: "MIN-2026-0001" };
        const { unmount } = mount({ message: { ...MESSAGE, meetingDecision } });
        expect(screen.getByText("DEC-2026-0001").closest("a")?.getAttribute("href")).toBe("/meetings/decisions/d1");
        expect(document.querySelector("[data-meeting-decision]")?.textContent).toContain("MIN-2026-0001");
        unmount();
        mount({ message: { ...MESSAGE, meetingDecision: { ...meetingDecision, id: null } } });
        expect(screen.getByText("DEC-2026-0001").closest("a")).toBeNull();
    });

    it("lets the receiver reply", () => {
        const onReply = vi.fn();
        mount({ canReply: true, onReply });
        fireEvent.click(screen.getByRole("button", { name: "رد" }));
        expect(onReply).toHaveBeenCalledWith(MESSAGE);
    });

    it("gives the receiver the status, and the sender only reads it", () => {
        const { unmount } = mount({ canChangeStatus: true });
        expect(screen.getByLabelText("حالة المعاملة")).toBeInTheDocument();
        unmount();

        mount({ box: "outbox", canChangeStatus: true, canReply: true });
        expect(screen.queryByLabelText("حالة المعاملة")).toBeNull();
        expect(screen.getByText("قيد الانتظار")).toBeInTheDocument();
        expect(screen.getByText("لم تُقرأ بعد")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "رد" })).toBeNull();
    });
});
