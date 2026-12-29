import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// تاريخا الإعارة بعد طلبها (2026-12-29).
//
// ست إعارات على الطريق مضت نهايتها، والاعتماد النهائي صار يمنعها: تُعدَّل من صفحة الإعارات ←
// «تمديد». فـ«تمديد» يظهر بعد اتفاق الناديين أيضاً (waiting_payment) و«إلغاء» يبقى مخفياً هناك،
// ونافذته (UpdateLoanModal) لا ترسل "" بدل تاريخ، ولا نهايةً قبل البداية، ولا نهايةً مضت لإعارةٍ
// لم تُقبل بعد — وتعرض رسالة الخادم إن رفض.

const h = vi.hoisted(() => ({
    calls: [] as any[],
    reply: null as null | (() => Promise<any>),
    errors: [] as string[],
    successes: [] as string[],
}));

vi.mock("../../graphql", () => ({
    AllPlayersClubLoan: { kind: "Document", definitions: [] },
    useUpdateLoan: () => [
        (options: any) => { h.calls.push(options); return h.reply ? h.reply() : Promise.resolve({ data: { updateLoan: { status: "true" } } }); },
        { loading: false },
    ],
}));
vi.mock("../../store/useStore", () => ({
    default: (pick: any) => pick({ userData: { person: { clubManagement: { club: { id: "club-1" } } }, permission: null } }),
}));
vi.mock("notyf", () => ({
    Notyf: class {
        success = (message: any) => { h.successes.push(String(message?.message ?? message)); };
        error = (message: any) => { h.errors.push(String(message?.message ?? message)); };
        open = vi.fn();
    },
}));

import { UpdateLoanModal } from "../../components/Modal/UpdateLoanModal";
import { MemberCard } from "../../components/Card/MemberCard";
import { LOAN_DATES_MISSING, LOAN_DATES_ORDER, LOAN_END_PASSED, formatDay, loanDatesError } from "../../lib/helpers/date";

const show = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);
const day = (offset: number) => formatDay(new Date(Date.now() + offset * 86400000), "");
const submit = async () => {
    await waitFor(() => expect(document.getElementById("update_form")).toBeTruthy());
    fireEvent.submit(document.getElementById("update_form")!);
};
const loan = (over: Record<string, any> = {}) => ({ id: "loan-1", status: "waiting_club_to", date_start: "2026-12-01", date_end: "2027-03-01", ...over });

beforeEach(() => {
    h.calls = [];
    h.reply = null;
    h.errors = [];
    h.successes = [];
});

describe("loanDatesError — كما يقول الخادم", () => {
    it("تاريخان قائمان، والنهاية ليست قبل البداية، ولا نهاية مضت لإعارةٍ لم تُقبل", () => {
        const today = "2026-12-29";
        expect(loanDatesError(null, "2027-01-01", { today })).toBe(LOAN_DATES_MISSING);
        expect(loanDatesError("2027-01-01", "", { today })).toBe(LOAN_DATES_MISSING);
        expect(loanDatesError("2027-02-01", "2027-01-01", { today })).toBe(LOAN_DATES_ORDER);
        expect(loanDatesError("2026-12-01", "2026-12-28", { today })).toBe(LOAN_END_PASSED);
        expect(loanDatesError("2026-12-01", "2026-12-29", { today })).toBeNull();
        // والمقبولة تُصحَّح كما شاء طرفاها: إنهاءٌ مبكر يعيد اللاعب في الجولة الليلية.
        expect(loanDatesError("2026-12-01", "2026-12-28", { today, accepted: true })).toBeNull();
    });
});

describe("UpdateLoanModal («تمديد»)", () => {
    it("بلا نهاية: لا يُرسل شيء — وكان يرسل \"\"", async () => {
        show(<UpdateLoanModal data={loan({ date_end: null })} opened onClose={() => {}} />);
        await submit();
        await waitFor(() => expect(h.errors).toContain(LOAN_DATES_MISSING));
        expect(h.calls).toHaveLength(0);
    });

    it("نهايةٌ قبل البداية: لا يُرسل", async () => {
        show(<UpdateLoanModal data={loan({ date_start: "2027-03-01", date_end: "2027-01-01" })} opened onClose={() => {}} />);
        await submit();
        await waitFor(() => expect(h.errors).toContain(LOAN_DATES_ORDER));
        expect(h.calls).toHaveLength(0);
    });

    it("إعارةٌ لم تُقبل بعد ونهايتها مضت: لا يُرسل، ويقول السبب", async () => {
        show(<UpdateLoanModal data={loan({ status: "waiting_payment", date_start: day(-40), date_end: day(-1) })} opened onClose={() => {}} />);
        await submit();
        await waitFor(() => expect(h.errors).toContain(LOAN_END_PASSED));
        expect(h.calls).toHaveLength(0);
    });

    it("تاريخان سليمان: يُرسلان بصيغة YYYY-MM-DD", async () => {
        const onClose = vi.fn();
        show(<UpdateLoanModal data={loan({ status: "waiting_payment", date_start: day(-40), date_end: day(30) })} opened onClose={onClose} />);
        await submit();
        await waitFor(() => expect(h.calls).toHaveLength(1));
        expect(h.calls[0].variables).toEqual({ id: "loan-1", date_start: day(-40), date_end: day(30) });
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(h.errors).toEqual([]);
    });

    it("والمقبولة بنهايةٍ مضت تُرسل (إنهاءٌ مبكر)", async () => {
        show(<UpdateLoanModal data={loan({ status: "accepted", date_start: day(-40), date_end: day(-1) })} opened onClose={() => {}} />);
        await submit();
        await waitFor(() => expect(h.calls).toHaveLength(1));
    });

    it("رفض الخادم: رسالته كما هي، لا رسالةٌ عامة، ولا تُغلق النافذة", async () => {
        h.reply = () => Promise.reject({ graphQLErrors: [{ message: "تاريخ نهاية الإعارة مضى — اختر تاريخاً من اليوم فصاعداً" }] });
        const onClose = vi.fn();
        show(<UpdateLoanModal data={loan({ date_start: day(-40), date_end: day(30) })} opened onClose={onClose} />);
        await submit();
        await waitFor(() => expect(h.errors).toEqual(["تاريخ نهاية الإعارة مضى — اختر تاريخاً من اليوم فصاعداً"]));
        expect(onClose).not.toHaveBeenCalled();
        expect(h.successes).toEqual([]);
    });
});

describe("بطاقة الإعارة في صفحة الإعارات", () => {
    const card = (status: string) => ({
        id: "pl-1",
        person: { id: "p-1", first_name: "سالم", second_name: "بن", third_name: "علي", tribe: "التجريبي", card_number: "1234567" },
        lastLoan: { id: "loan-1", status, date_start: "2026-12-01", date_end: "2027-03-01" },
    });
    const menuOf = async (status: string) => {
        show(<MemberCard type="loan" data={card(status)} hasPermission={() => true} onRenewSubscription={() => {}} onDelete={() => {}} />);
        // زرّ «الخيارات» (⋮) هو الثاني في رأس البطاقة، بعد «عرض التفاصيل».
        const buttons = Array.from(document.querySelectorAll("button"));
        fireEvent.click(buttons[1]);
        await waitFor(() => expect(screen.getByRole("menu")).toBeTruthy());
        return screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());
    };

    it("بعد اتفاق الناديين (waiting_payment): «تمديد» يظهر، و«إلغاء» لا", async () => {
        const items = await menuOf("waiting_payment");
        expect(items).toContain("تمديد");
        expect(items).not.toContain("إلغاء");
    });

    it("وقبل اتفاقهما: الاثنان كما كانا", async () => {
        const items = await menuOf("waiting_club_to");
        expect(items).toEqual(expect.arrayContaining(["تمديد", "إلغاء"]));
    });
});
