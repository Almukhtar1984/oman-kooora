import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// استمارة الطلب في درجه (العميل، 2026-12-20): حالها وخاناتها، والتوقيع برمز المفوَّض لمن حانت
// خانته، والعرض والطباعة. والطلب يمضي وقّعها أحدٌ أم لا.

vi.setConfig({ testTimeout: 15_000 });

const h = vi.hoisted(() => ({
    load: vi.fn(),
    result: { data: undefined as any },
    sign: vi.fn(),
    loadOne: vi.fn(),
    one: { data: undefined as any, loading: false, error: undefined as any },
    notyf: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useRequestEForms: () => [h.load, h.result],
    useSignEForm: () => [h.sign, { loading: false }],
    useEForm: () => [h.loadOne, h.one],
}));
vi.mock("notyf", () => ({ Notyf: class { success = h.notyf; error = vi.fn(); } }));

import RequestEForms from "../../components/EForms/RequestEForms";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const form = (over: any = {}) => ({
    id: "ef-1", form_type: "transfer", form_label: "استمارة انتقال", serial: "EF-2026-0001", version: 1, status: "active",
    statusCode: "awaiting", statusLabel: "بانتظار توقيع: رئيس الفريق المُرسِل", subject: "لاعب التجريبي", changedSince: false,
    canSign: true, signBlocker: null, mySlot: "team_from",
    slots: [
        { key: "team_from", label: "رئيس الفريق المُرسِل", party: "الأول", open: true, opensLabel: "عند تقديم الطلب", signed: false },
        { key: "team_to", label: "رئيس الفريق المستقبِل", party: "الثاني", open: false, opensLabel: "حين يقبل الناديان الطلب مبدئياً", signed: false },
        { key: "club", label: "اعتماد النادي والختم", party: "نادي أ", open: false, opensLabel: "عند الاعتماد النهائي", signed: false },
    ],
    ...over,
});

const renderDrawerPart = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <RequestEForms flow={{ id: "fl-1", stage: "submitted" }} />
    </MantineProvider>,
);

beforeEach(() => {
    vi.clearAllMocks();
    h.result = { data: { requestEForms: [form()] } };
    h.one = { data: undefined, loading: false, error: undefined };
    h.sign.mockResolvedValue({ data: { signEForm: { id: "ef-1", statusCode: "partial", statusLabel: "موقّعة جزئياً" } } });
});

describe("استمارة الطلب في درجه", () => {
    it("تُقرأ استمارات الطلب، وتقول حالها وخاناتها ومتى تُفتح", () => {
        renderDrawerPart();
        expect(h.load).toHaveBeenCalledWith({ variables: { id_flow: "fl-1" } });
        const card = screen.getByTestId("eform-card");
        expect(within(card).getByText(/استمارة انتقال EF-2026-0001/)).toBeInTheDocument();
        expect(within(card).getByText("رئيس الفريق المُرسِل (الأول): بانتظار التوقيع")).toBeInTheDocument();
        expect(within(card).getByText(/تُفتح عند الاعتماد النهائي/)).toBeInTheDocument();
    });

    it("والمفوَّض يوقّع خانته برمزه", async () => {
        renderDrawerPart();
        fireEvent.click(screen.getByRole("button", { name: "توقيع: رئيس الفريق المُرسِل" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText(/في خانة «رئيس الفريق المُرسِل»/)).toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع" }));
        expect(await within(dialog).findByRole("alert")).toHaveTextContent("أدخل رمز التوقيع");
        expect(h.sign).not.toHaveBeenCalled();
        fireEvent.change(within(dialog).getByLabelText("رمز التوقيع"), { target: { value: "135790" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع" }));
        await waitFor(() => expect(h.sign).toHaveBeenCalledWith({ variables: { id: "ef-1", pin: "135790" } }));
        await waitFor(() => expect(h.notyf).toHaveBeenCalledWith(expect.stringContaining("موقّعة جزئياً")));
    });

    it("ورفض الخادم يُعرض بنصّه", async () => {
        h.sign.mockRejectedValue({ graphQLErrors: [{ message: "رمز التوقيع غير صحيح — بقيت محاولتان" }] });
        renderDrawerPart();
        fireEvent.click(screen.getByRole("button", { name: "توقيع: رئيس الفريق المُرسِل" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("رمز التوقيع"), { target: { value: "000000" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع" }));
        expect(await within(dialog).findByRole("alert")).toHaveTextContent("بقيت محاولتان");
    });

    it("ومن لم يُخوَّل يرى لماذا، بلا زرّ", () => {
        h.result = { data: { requestEForms: [form({ canSign: false, signBlocker: "حسابك غير مخوّل بالتوقيع — يخوّله مدير الحساب" })] } };
        renderDrawerPart();
        expect(screen.queryByRole("button", { name: /توقيع/ })).toBeNull();
        expect(screen.getByText(/غير مخوّل بالتوقيع/)).toBeInTheDocument();
    });

    it("والملغاة تحت «إصدارات ملغاة»", () => {
        h.result = { data: { requestEForms: [form({ id: "ef-2", version: 2 }), form({ status: "cancelled", statusCode: "cancelled", statusLabel: "أُلغيت: أُعيد الطلب للتعديل بعد توقيعها", canSign: false })] } };
        renderDrawerPart();
        expect(screen.getAllByTestId("eform-card")).toHaveLength(1);
        expect(screen.getByText(/الإصدار 2/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "إصدارات ملغاة (1)" }));
        expect(screen.getAllByTestId("eform-card")).toHaveLength(2);
    });

    it("والعرض يبني الاستمارة بتوقيعاتها", async () => {
        h.one = {
            loading: false, error: undefined,
            data: { eForm: {
                id: "ef-1", form_type: "resignation", form_label: "استمارة استقالة", template: "v1", serial: "EF-2026-0001", version: 1, status: "active",
                statusLabel: "مكتملة التوقيع", changedSince: true,
                snapshot: JSON.stringify({ player: { person: { first_name: "لاعب" } }, club: { name: "نادي أ" }, team: { name: "الأول" }, reason: "الدراسة" }),
                slots: [{ key: "team_from", signed: true, valid: true, signerName: "مدير أ1", signerTitle: "رئيس الفريق", signatureImage: PNG }],
            } },
        };
        renderDrawerPart();
        fireEvent.click(screen.getByRole("button", { name: "عرض وطباعة" }));
        const dialog = await screen.findByRole("dialog");
        await waitFor(() => expect(h.loadOne).toHaveBeenCalledWith({ variables: { id: "ef-1" } }));
        expect(within(dialog).getByText(/تغيّرت بيانات الطلب بعد توقيع/)).toBeInTheDocument();
        const frame = dialog.querySelector("iframe") as HTMLIFrameElement;
        expect(frame.getAttribute("srcdoc")).toContain("مدير أ1");
        expect(frame.getAttribute("srcdoc")).toContain("الدراسة");
    });

    it("وطلبٌ بلا استمارة لا يُظهر شيئاً", () => {
        h.result = { data: { requestEForms: [] } };
        renderDrawerPart();
        expect(screen.queryByTestId("request-eforms")).toBeNull();
    });
});
