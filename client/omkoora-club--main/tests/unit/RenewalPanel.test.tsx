import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// تجديد انتساب الفرق من «الطلبات» (العميل، 2026-12-31): من جدّد، ومن بقي له كم يوماً، ومن انقفل،
// و«إرسال تذكير التجديد» و«تمديد المهلة» و«إعفاء مكتوب» و«سحب التذكير».

const h = vi.hoisted(() => ({
    result: { data: undefined as any, loading: false },
    send: vi.fn(),
    extend: vi.fn(),
    waive: vi.fn(),
    withdraw: vi.fn(),
    saveDays: vi.fn(),
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useClubRenewals: () => h.result,
    useSendRenewalReminders: () => [h.send, { loading: false }],
    useExtendRenewal: () => [h.extend, { loading: false }],
    useWaiveRenewal: () => [h.waive, { loading: false }],
    useWithdrawRenewalReminder: () => [h.withdraw, { loading: false }],
    useSaveRenewalDays: () => [h.saveDays, { loading: false }],
}));
vi.mock("notyf", () => ({ Notyf: class { success = h.notyfSuccess; error = h.notyfError; } }));
vi.mock("next/link", () => ({ default: ({ children }: any) => <>{children}</> }));

import { RenewalPanel } from "../../components/Renewal/RenewalPanel";
import { addDays, daysLeftText, renewalActions, validDays } from "../../lib/helpers/renewal";

const claim = (over: any = {}) => ({
    id: "ren-1", amount: 50, status: "waiting", year: 2027, due_date: "2027-01-30", days_left: 12,
    lock_after_due: true, payment_method: null, decision_note: null, ...over,
});

const list = () => ({
    year: 2027, days: 30, amount: 50, today: "2027-01-18",
    rows: [
        { stage: "locked", team: { id: "t-locked", name: "فريق الأمل" }, claim: claim({ id: "ren-locked", due_date: "2027-01-10", days_left: -8 }) },
        { stage: "due", team: { id: "t-due", name: "فريق الهدى" }, claim: claim({ id: "ren-due" }) },
        { stage: "review", team: { id: "t-review", name: "فريق النور" }, claim: claim({ id: "ren-review", status: "submitted" }) },
        { stage: "open", team: { id: "t-open", name: "فريق السلام" }, claim: claim({ id: "ren-open", due_date: null, days_left: null, lock_after_due: false }) },
        { stage: "none", team: { id: "t-none", name: "فريق الفجر" }, claim: null },
        { stage: "renewed", team: { id: "t-renewed", name: "فريق الصباح" }, claim: claim({ id: "ren-renewed", status: "accepted" }) },
    ],
    counts: { renewed: 1, waived: 0, review: 1, locked: 1, overdue: 0, due: 1, open: 1, none: 1 },
});

const renderPanel = () => render(<MantineProvider theme={{ dir: "rtl" }}><RenewalPanel /></MantineProvider>);
const rowOf = (name: string) => screen.getByText(name).closest("[data-stage]") as HTMLElement;

beforeEach(() => {
    vi.clearAllMocks();
    h.result = { data: { clubRenewals: list() }, loading: false };
    h.send.mockResolvedValue({ data: { sendRenewalReminders: { created: 1, attached: 1, skipped: 0, message: "أُرسل التذكير" } } });
    h.extend.mockResolvedValue({ data: { extendRenewal: { status: true, message: "مُدّدت" } } });
    h.waive.mockResolvedValue({ data: { waiveRenewal: { status: true, message: "أُعفي" } } });
    h.withdraw.mockResolvedValue({ data: { withdrawRenewalReminder: { status: true, message: "سُحب" } } });
});

describe("قواعد القائمة", () => {
    it("الأيام والموعد", () => {
        expect(addDays("2026-12-31", 30)).toBe("2027-01-30");
        expect([daysLeftText(12), daysLeftText(0), daysLeftText(-2)]).toEqual(["بقي 12 يوماً", "اليوم آخر يوم", "مضى يومان"]);
        expect([0, 1, 365, 366, 2.5].map(validDays)).toEqual([false, true, true, false, false]);
    });

    it("ما يُفعل بكل حال", () => {
        expect(renewalActions({ stage: "locked", claim: claim() })).toEqual({ extend: true, waive: true, withdraw: true, review: false });
        expect(renewalActions({ stage: "review", claim: claim({ status: "submitted" }) })).toEqual({ extend: true, waive: false, withdraw: true, review: true });
        expect(renewalActions({ stage: "open", claim: claim({ due_date: null }) })).toEqual({ extend: false, waive: true, withdraw: false, review: false });
        expect(renewalActions({ stage: "renewed", claim: claim({ status: "accepted" }) })).toEqual({ extend: false, waive: false, withdraw: false, review: false });
        expect(renewalActions({ stage: "none", claim: null })).toEqual({ extend: false, waive: false, withdraw: false, review: false });
    });
});

describe("لوحة تجديد الانتساب (النادي)", () => {
    it("تعرض كل فريق بحاله، والأعداد، والأيام الباقية", () => {
        renderPanel();
        expect(within(rowOf("فريق الأمل")).getByText("اللوحة مقفلة")).toBeInTheDocument();
        expect(within(rowOf("فريق الأمل")).getByText(/مضى 8 أيام/)).toBeInTheDocument();
        expect(within(rowOf("فريق الهدى")).getByText(/بقي 12 يوماً/)).toBeInTheDocument();
        expect(within(rowOf("فريق الفجر")).getByText("لم يُذكَّر")).toBeInTheDocument();
        expect(within(rowOf("فريق الصباح")).getByText("جدّد")).toBeInTheDocument();
        expect(screen.getByText("اللوحة مقفلة: 1")).toBeInTheDocument();
        expect(within(rowOf("فريق النور")).getByText(/مراجعة الإيصال/)).toBeInTheDocument();
    });

    it("«إرسال تذكير التجديد» يختار من لم يُذكَّر، ويقول آخر موعد، ويرسل بالقفل", async () => {
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: /إرسال تذكير التجديد/ }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("آخر موعد: \u20662027\u201102\u201117\u2069")).toBeInTheDocument();
        expect(within(dialog).getByLabelText(/تحديد كل من لم يُذكَّر \(2\)/)).toBeChecked();
        expect(within(dialog).getByLabelText(/قفل لوحة الفريق بعد الموعد/)).toBeChecked();
        // القاعدة كما يقرّرها الخادم: الإيصال المرفوع في الموعد لا يقفل ما دام عند النادي.
        expect(within(dialog).getByText(/ومن رفع إيصاله في الموعد لا تُقفل لوحته ما دام الإيصال عندك — وإن رفضته بعد الموعد أُقفلت/)).toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole("button", { name: /إرسال التذكير \(2\)/ }));
        await waitFor(() => expect(h.send).toHaveBeenCalledTimes(1));
        expect(h.send.mock.calls[0][0].variables).toEqual({
            content: { year: 2027, amount: 50, days: 30, lock: true, note: "الرجاء تجديد شهادة الانتساب لعام 2027" },
            idTeams: ["t-open", "t-none"],
        });
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith("أُرسل التذكير"));
    });

    it("بلا مبلغٍ لا يُرسل", async () => {
        h.result = { data: { clubRenewals: { ...list(), amount: null } }, loading: false };
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: /إرسال تذكير التجديد/ }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: /إرسال التذكير/ }));
        expect(h.send).not.toHaveBeenCalled();
        expect(h.notyfError).toHaveBeenCalledWith("اكتب مبلغ الانتساب، أكبر من صفر");
    });

    it("تمديد المهلة لفريقٍ مقفول: من اليوم، وتُفتح اللوحة", async () => {
        renderPanel();
        fireEvent.click(within(rowOf("فريق الأمل")).getByRole("button", { name: /أفعال فريق الأمل/ }));
        fireEvent.click(await screen.findByRole("menuitem", { name: /تمديد المهلة/ }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText(/الموعد الجديد: \u20662027\u201101\u201125\u2069 — وتُفتح اللوحة فوراً/)).toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole("button", { name: /^تمديد$/ }));
        await waitFor(() => expect(h.extend).toHaveBeenCalledWith({ variables: { id: "ren-locked", days: 7 } }));
    });

    it("الإعفاء المكتوب لا يمضي بلا سبب", async () => {
        renderPanel();
        fireEvent.click(within(rowOf("فريق الهدى")).getByRole("button", { name: /أفعال فريق الهدى/ }));
        fireEvent.click(await screen.findByRole("menuitem", { name: /إعفاء مكتوب/ }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: /^إعفاء$/ }));
        expect(h.waive).not.toHaveBeenCalled();
        fireEvent.change(within(dialog).getByLabelText(/سبب الإعفاء/), { target: { value: "فريقٌ ناشئ" } });
        fireEvent.click(within(dialog).getByRole("button", { name: /^إعفاء$/ }));
        await waitFor(() => expect(h.waive).toHaveBeenCalledWith({ variables: { id: "ren-due", reason: "فريقٌ ناشئ" } }));
    });

    it("سحب التذكير", async () => {
        renderPanel();
        fireEvent.click(within(rowOf("فريق الهدى")).getByRole("button", { name: /أفعال فريق الهدى/ }));
        fireEvent.click(await screen.findByRole("menuitem", { name: /سحب التذكير/ }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: /سحب التذكير/ }));
        await waitFor(() => expect(h.withdraw).toHaveBeenCalledWith({ variables: { id: "ren-due", reason: undefined } }));
    });

    it("مضى الموعد وإيصاله المرفوع في الموعد عندك: لا قفل، ويُقال لماذا", () => {
        h.result = { data: { clubRenewals: { ...list(), rows: [
            { stage: "review", team: { id: "t-late", name: "فريق الشروق" }, claim: claim({ id: "ren-late", status: "submitted", due_date: "2027-01-10", days_left: -8 }) },
        ] } }, loading: false };
        renderPanel();
        expect(within(rowOf("فريق الشروق")).getByText("إيصال بانتظار اعتمادك")).toBeInTheDocument();
        expect(within(rowOf("فريق الشروق")).getByText(/رُفع الإيصال في الموعد فلا قفل ما دام عندك/)).toBeInTheDocument();
        expect(within(rowOf("فريق الشروق")).queryByText(/بقفل/)).toBeNull();
    });

    it("ومن جدّد لا أفعال عليه", () => {
        renderPanel();
        expect(within(rowOf("فريق الصباح")).queryByRole("button", { name: /أفعال/ })).toBeNull();
    });
});
