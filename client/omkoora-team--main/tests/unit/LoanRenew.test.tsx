import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «تجديد العقد» في الفريق (2026-12-29).
//
// كان يرسل updateTransfer بلا قرار، والخادم لا يحفظ شيئاً فيه: تُغلق النافذة كأنها نجحت والنهاية
// كما هي، فيعود اللاعب في موعده القديم. الآن updateLoan بتاريخ البداية المحفوظ والنهاية الجديدة
// (بعد الحالية)، ويُقال النجاح أو سبب الرفض. والزر لفريق اللاعب الأصلي (team_from) وحده.

const h = vi.hoisted(() => ({
    calls: [] as any[],
    reply: null as null | (() => Promise<any>),
    notes: [] as { message: string; color: string }[],
}));

vi.mock("../../graphql", () => ({
    AllTransferTeam: { kind: "Document", definitions: [] },
    useUpdateLoan: () => [
        (options: any) => { h.calls.push(options); return h.reply ? h.reply() : Promise.resolve({ data: { updateLoan: { status: "true" } } }); },
        { loading: false },
    ],
}));
vi.mock("@mantine/notifications", () => ({
    showNotification: ({ message, color }: any) => { h.notes.push({ message: String(message), color }); },
}));
// منتقي التاريخ: خانةٌ تُكتب فيها YYYY-MM-DD، بدل التنقّل في التقويم شهراً شهراً.
vi.mock("@mantine/dates", async (original) => ({
    ...(await original<any>()),
    DatePicker: ({ value, onChange }: any) => (
        <input aria-label="end" value={value ? value.toISOString().slice(0, 10) : ""} onChange={(e) => onChange(e.target.value ? new Date(`${e.target.value}T00:00:00`) : null)} />
    ),
}));

import { RenewLoanedModal } from "../../components/Modal/RenewLoanedModal";
import { PlayersTableLoan } from "../../components/Tables/PlayersTableLoan";
import { LOAN_RENEW_AFTER_END, LOAN_RENEW_END_REQUIRED, formatDay } from "../../lib/helpers/date";

const show = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);
const day = (offset: number) => formatDay(new Date(Date.now() + offset * 86400000), "");
const LOAN = { id: "loan-1", status: "accepted", date_start: "2026-09-01", date_end: day(20) };
const pick = (value: string) => fireEvent.change(screen.getByLabelText("end"), { target: { value } });
const submit = async () => {
    await waitFor(() => expect(document.getElementById("submit_form")).toBeTruthy());
    fireEvent.submit(document.getElementById("submit_form")!);
};
const errors = () => h.notes.filter((note) => note.color === "red").map((note) => note.message);

beforeEach(() => {
    h.calls = [];
    h.reply = null;
    h.notes = [];
});

describe("RenewLoanedModal", () => {
    it("يرسل updateLoan ببداية الإعارة المحفوظة والنهاية الجديدة، ويقول النجاح", async () => {
        const onClose = vi.fn();
        show(<RenewLoanedModal data={LOAN} opened onClose={onClose} />);
        pick(day(120));
        await submit();
        await waitFor(() => expect(h.calls).toHaveLength(1));
        expect(h.calls[0].variables).toEqual({ id: "loan-1", date_start: "2026-09-01", date_end: day(120) });
        await waitFor(() => expect(h.notes).toEqual([{ message: `مُدّدت الإعارة حتى ${day(120)}`, color: "green" }]));
        expect(onClose).toHaveBeenCalled();
    });

    it("بلا تاريخ: لا يُرسل", async () => {
        show(<RenewLoanedModal data={LOAN} opened onClose={() => {}} />);
        await submit();
        await waitFor(() => expect(errors()).toEqual([LOAN_RENEW_END_REQUIRED]));
        expect(h.calls).toHaveLength(0);
    });

    it("نهايةٌ ليست بعد النهاية الحالية: لا يُرسل — التجديد تمديد", async () => {
        const onClose = vi.fn();
        show(<RenewLoanedModal data={LOAN} opened onClose={onClose} />);
        pick(day(20));
        await submit();
        await waitFor(() => expect(errors()).toEqual([LOAN_RENEW_AFTER_END]));
        pick(day(5));
        await submit();
        await waitFor(() => expect(errors()).toEqual([LOAN_RENEW_AFTER_END, LOAN_RENEW_AFTER_END]));
        expect(h.calls).toHaveLength(0);
        expect(onClose).not.toHaveBeenCalled();
    });

    it("رفض الخادم: رسالته كما هي، ولا تُغلق النافذة كأنها نجحت", async () => {
        h.reply = () => Promise.reject({ graphQLErrors: [{ message: "هذا الانتقال أو الإعارة لا يخصّ ناديك أو فريقك" }] });
        const onClose = vi.fn();
        show(<RenewLoanedModal data={LOAN} opened onClose={onClose} />);
        pick(day(120));
        await submit();
        await waitFor(() => expect(errors()).toEqual(["هذا الانتقال أو الإعارة لا يخصّ ناديك أو فريقك"]));
        expect(onClose).not.toHaveBeenCalled();
    });

    it("ولا يحفظ الخادم شيئاً (status false): خطأ، لا نجاح", async () => {
        h.reply = () => Promise.resolve({ data: { updateLoan: { status: false } } });
        show(<RenewLoanedModal data={LOAN} opened onClose={() => {}} />);
        pick(day(120));
        await submit();
        await waitFor(() => expect(errors()).toEqual(["تعذّر تجديد عقد الإعارة"]));
        expect(h.notes.some((note) => note.color === "green")).toBe(false);
    });
});

describe("زرّ «تجديد العقد» في جدول الإعارات", () => {
    const ME = "team-me";
    const row = (side: "from" | "to") => ({
        id: "t-1", status: "accepted", transition_type: "loan", date_start: "2026-09-01", date_end: day(20),
        team_from: { id: side === "from" ? ME : "team-other", name: "الأصلي" },
        team_to: { id: side === "to" ? ME : "team-other", name: "المستعير" },
        player: { id: "p-1", person: { first_name: "راشد", card_number: "27208084" } },
    });
    const menuOf = async (side: "from" | "to") => {
        show(<PlayersTableLoan list={[row(side)]} search="" idTeam={ME} setOpenRenewModal={() => {}} setSelectedRow={() => {}} />);
        fireEvent.click(screen.getAllByRole("button").find((button) => button.closest(".td"))!);
        await waitFor(() => expect(screen.getByRole("menu")).toBeTruthy());
        return screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
    };

    it("للفريق الأصلي (team_from): يظهر", async () => {
        expect(await menuOf("from")).toContain("تجديد العقد");
    });

    it("وللفريق المستعير: لا يظهر — وتبقى «رجوع الى النادي القديم»", async () => {
        const items = await menuOf("to");
        expect(items).not.toContain("تجديد العقد");
        expect(items).toContain("رجوع الى النادي القديم");
    });
});
