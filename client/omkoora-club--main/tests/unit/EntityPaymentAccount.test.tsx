import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «الدفع الإلكتروني» للجهة (2026-12-27) — المكوّن نفسه في لوحتي النادي والفريق.

const h = vi.hoisted(() => ({ data: undefined as any, setActive: vi.fn(), save: vi.fn(), refetch: vi.fn() }));

vi.mock("../../graphql", () => ({
    useMyPaymentAccount: () => ({ data: h.data, loading: false, error: null, refetch: h.refetch }),
    useSaveMyPaymentAccount: () => [h.save, { loading: false }],
    useSetMyPaymentAccountActive: () => [h.setActive, { loading: false }],
    useTestMyPaymentAccount: () => [vi.fn(), { loading: false }],
}));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); } }));

import { EntityPaymentAccount } from "../../components/OnlinePayment/EntityPaymentAccount";

const account = (mode: string, over: any = {}) => ({
    id: `acc-${mode}`, mode, active: false, suspended: false, suspended_reason: null, missing: [],
    secret_key: true, public_key: true, hmac_secret: true, api_key: true, integration_card: "1", integration_omannet: null,
    keys_updated_at: "2026-12-27 10:00", last_tested_at: "2026-12-27 10:05", last_test_ok: true,
    webhook_url: `https://api.omkooora.com/webhooks/paymob/acc-${mode}`, ...over,
});
const entity = (accounts: any[]) => ({
    myPaymentAccount: { owner_type: "club", owner_name: "نادي أ", redirection_url: "https://team.omkooora.com/payment/result", accounts },
});
const renderIt = () => render(<MantineProvider theme={{ dir: "rtl" }}><EntityPaymentAccount /></MantineProvider>);

beforeEach(() => { vi.clearAllMocks(); });

describe("حساب Paymob للجهة", () => {
    it("لا مفتاح يُعرض: «محفوظ» وتاريخ آخر تعديل، ورابط إشعار هذا الحساب", async () => {
        h.data = entity([account("test"), account("live")]);
        renderIt();
        expect((await screen.findAllByText("محفوظ")).length).toBe(4);
        expect(screen.getByText(/آخر تعديل: 2026-12-27 10:00/)).toBeInTheDocument();
        expect(screen.getByDisplayValue("https://api.omkooora.com/webhooks/paymob/acc-test")).toBeInTheDocument();
    });

    it("تفعيل التجريبي يُسأل عنه: يشرح أن الدفعات بلا مال، ولا يُفعَّل قبل التأكيد", async () => {
        h.data = entity([account("test"), account("live")]);
        h.setActive.mockResolvedValue({ data: { setMyPaymentAccountActive: { message: "ok" } } });
        renderIt();
        fireEvent.click(await screen.findByRole("switch", { name: /تفعيل الوضع التجريبي/ }));
        expect(await screen.findByText(/ولا يصل أي مال/)).toBeInTheDocument();
        expect(h.setActive).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: /فهمت — فعّل التجريبي/ }));
        await waitFor(() => expect(h.setActive).toHaveBeenCalledWith({ variables: { mode: "test", active: true } }));
    });

    it("الحقيقي المفعّل ينبّه: تغيير المفاتيح يوقفه", async () => {
        h.data = entity([account("test"), account("live", { active: true })]);
        renderIt();
        expect(await screen.findByText(/تغيير أي مفتاح أو رقم تكامل يوقف الوضع الحقيقي/)).toBeInTheDocument();
    });

    it("حفظٌ أوقف الحقيقي لا ينقل الصفحة إلى التجريبي", async () => {
        h.data = entity([account("test"), account("live", { active: true })]);
        h.save.mockResolvedValue({ data: { saveMyPaymentAccount: { message: "حُفظت المفاتيح، وأُوقف الوضع الحقيقي" } } });
        const view = renderIt();
        expect(await screen.findByRole("button", { name: /الوضع الحقيقي — مفعّل/ })).toHaveAttribute("aria-pressed", "true");
        fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
        await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1));
        h.data = entity([account("test"), account("live", { active: false, last_test_ok: null })]);
        view.rerender(<MantineProvider theme={{ dir: "rtl" }}><EntityPaymentAccount /></MantineProvider>);
        expect(await screen.findByRole("button", { name: /^الوضع الحقيقي$/ })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByRole("button", { name: /^الوضع التجريبي$/ })).toHaveAttribute("aria-pressed", "false");
    });

    it("والحقيقي بلا اختبارٍ ناجح لا يُفعَّل", async () => {
        h.data = entity([account("test"), account("live", { last_test_ok: null, last_tested_at: null })]);
        renderIt();
        fireEvent.click(await screen.findByText(/الوضع الحقيقي/));
        expect(await screen.findByText(/اختبر الاتصال بنجاح أولاً/)).toBeInTheDocument();
        expect(screen.getByRole("switch", { name: /تفعيل الوضع الحقيقي/ })).toBeDisabled();
    });
});
