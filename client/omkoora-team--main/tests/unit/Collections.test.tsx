import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «المدفوعات والمطالبات المالية» (2026-12-27): لا مطالبة بلا حسابٍ مربوط، والرابط يُنسخ ويُشارك.

const h = vi.hoisted(() => ({
    result: { data: undefined as any, loading: false, refetch: vi.fn() },
    create: vi.fn(),
    cancel: vi.fn(),
}));

vi.mock("next/router", () => ({ useRouter: () => ({ query: {}, push: vi.fn(), pathname: "/collections" }) }));
vi.mock("../../store/useStore", () => ({ default: (selector: any) => selector({ userData: { person: { member: { team: { name: "الأول" } } } } }) }));
vi.mock("../../graphql", () => ({
    useTeamCollections: () => h.result,
    useCollectionCandidates: () => ({ data: { collectionCandidates: [{ id_person: "p1", name: "سالم الحارثي", role: "لاعب" }] } }),
    useCreateTeamCollection: () => [h.create, { loading: false }],
    useCancelTeamCollection: () => [h.cancel, { loading: false }],
}));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); } }));

import Collections from "../../pages/collections";

const collection = (over: any = {}) => ({
    id: "c1", title: "اشتراك يناير", reason: "subscriptions", reason_label: "اشتراكات", note: null, amount: 5, open_amount: false,
    due_date: null, status: "open", public_url: null, public_whatsapp_url: null, createdAt: "2026-12-27 10:00",
    payer_count: 1, paid_count: 0, unpaid_count: 1, paid_total: 0, expected_total: 5, remaining_total: 5,
    payers: [{ id: "py1", kind: "guest", name: "خالد", phone: "91234567", amount: 5, status: "unpaid", paid_amount: null, paid_at: null,
        receipt_no: null, gateway_txn_id: null, test: false, link: "https://omkooora.com/pay/abc", whatsapp_url: "https://wa.me/91234567?text=x" }],
    ...over,
});

// المودال والطيّ ينتقلان بمؤقّتات (Mantine use-transition)، ومؤقّت الـ10 ms لا يُمسح عند
// الإزالة: تحت الضغط ينطلق بعد إغلاق بيئة الاختبار فيرمي «window is not defined». فالحركة
// مخفّضة هنا — مدة الانتقال صفر، فلا مؤقّت أصلاً.
const reducedMotion = (query: string) => ({
    matches: query.includes("prefers-reduced-motion"), media: query, onchange: null,
    addListener: () => {}, removeListener: () => {}, addEventListener: () => {}, removeEventListener: () => {},
    dispatchEvent: () => false,
});
window.matchMedia = reducedMotion as any;

const renderPage = () => render(
    <MantineProvider theme={{ dir: "rtl", respectReducedMotion: true }}><Collections /></MantineProvider>,
);

beforeEach(() => {
    vi.clearAllMocks();
    h.result = { data: { teamCollections: { account_ready: true, account_mode: "live", can_link: true, collections: [collection()], attention: [] } }, loading: false, refetch: vi.fn() };
});

describe("صفحة التحصيلات (الفريق)", () => {
    // «ربط حسابات الفرق» (2026-12-29)، والمال إلى حساب الفريق وحده (شرط العميل 2026-12-24).
    const page = (over: any) => ({ data: { teamCollections: { account_ready: false, account_mode: null, linking_enabled: true, can_link: true,
        collections: [], attention: [], ...over } }, loading: false, refetch: vi.fn() });

    it("بلا حسابٍ مربوط: لا مطالبة جديدة، وتشرح كيف يُربط", async () => {
        h.result = page({});
        renderPage();
        expect(await screen.findByText("اربط حساب الفريق في Paymob أولاً")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /مطالبة جديدة/ })).toBeDisabled();
        expect(screen.getByRole("link", { name: "الدفع الإلكتروني" })).toHaveAttribute("href", "/online-payment");
    });

    it("والحساب الفرعي يُقال له اطلبه من رئيس الفريق", async () => {
        h.result = page({ can_link: false });
        renderPage();
        expect(await screen.findByText(/ربط الحساب لرئيس الفريق/)).toBeInTheDocument();
    });

    it("ومفتاح «ربط حسابات الفرق» مطفأ: الخدمة لم تُفعَّل بعد — لا دعوة للربط ولا مطالبة جديدة", async () => {
        h.result = page({ linking_enabled: false, can_link: false, collections: [collection()] });
        renderPage();
        expect(await screen.findByText("خدمة التحصيلات الإلكترونية لم تُفعَّل بعد")).toBeInTheDocument();
        expect(screen.getByText(/وروابط المطالبات المفتوحة متوقفة عن الدفع حتى ذلك الحين — لم يُحذف شيء/)).toBeInTheDocument();
        expect(screen.queryByRole("link", { name: "الدفع الإلكتروني" })).toBeNull();
        expect(screen.queryByText("اربط حساب الفريق في Paymob أولاً")).toBeNull();
        expect(screen.getByRole("button", { name: /مطالبة جديدة/ })).toBeDisabled();
    });

    it("والمال إلى حساب الفريق مباشرة — لا إلى حساب المنصة", async () => {
        h.result = page({ account_ready: true, account_mode: "live" });
        renderPage();
        expect(await screen.findByText(/والمال إلى حساب الفريق مباشرة/)).toBeInTheDocument();
        expect(screen.queryByText(/حساب المنصة في Paymob/)).toBeNull();
    });

    it("تعرض المطالبة وتقدّمها، ورابط الدافع للنسخ وواتساب", async () => {
        renderPage();
        expect(await screen.findByText("اشتراك يناير")).toBeInTheDocument();
        expect(screen.getByText(/دفع 0 من 1/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: /الدافعون/ }));
        expect(await screen.findByRole("link", { name: "مشاركة عبر واتساب" })).toHaveAttribute("href", "https://wa.me/91234567?text=x");
    });

    it("«تحتاج نظراً»: السبب بالعربية ورقم العملية والمبلغ", async () => {
        h.result = { data: { teamCollections: { account_ready: true, account_mode: "live", can_link: true, collections: [collection()],
            attention: [{ id: "tx1", reason: "reversed", reason_label: "استُرجعت من لوحة Paymob", amount: 5, gateway_txn_id: "777", payer_name: "خالد", collection_title: "اشتراك يناير", at: "2026-12-27 10:00", test: false }] } },
            loading: false, refetch: vi.fn() };
        renderPage();
        expect(await screen.findByText("تحتاج نظراً (1)")).toBeInTheDocument();
        expect(screen.getByText("استُرجعت من لوحة Paymob")).toBeInTheDocument();
        expect(screen.getByText("777")).toBeInTheDocument();
    });

    it("والدافع التجريبي والمسترجَع بحالهما، لا «مدفوع»", async () => {
        h.result = { data: { teamCollections: { account_ready: true, account_mode: "test", can_link: true, attention: [], collections: [collection({
            test_count: 1,
            payers: [
                { ...collection().payers[0], id: "a", name: "تجريبي", status: "paid", test: true, paid_amount: 5, paid_at: "2026-12-27 10:00" },
                { ...collection().payers[0], id: "b", name: "مسترجع", status: "reversed", paid_amount: 5, paid_at: "2026-12-27 11:00" },
            ],
        })] } }, loading: false, refetch: vi.fn() };
        renderPage();
        expect(await screen.findByText(/دفعة تجريبية بلا مال — لا تدخل المحصّل/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: /الدافعون/ }));
        expect(await screen.findByText("تجريبي — بلا مال")).toBeInTheDocument();
        expect(screen.getAllByText("مسترجع").length).toBeGreaterThan(0);
        expect(screen.queryByText("مدفوع")).not.toBeInTheDocument();
    });

    it("تنشئ المطالبة بدافعيها", async () => {
        h.create.mockResolvedValue({ data: { createTeamCollection: collection() } });
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: /مطالبة جديدة/ }));
        fireEvent.change(screen.getByLabelText(/العنوان/), { target: { value: "اشتراك فبراير" } });
        fireEvent.change(screen.getByLabelText(/المبلغ/), { target: { value: "7" } });
        fireEvent.click(screen.getByRole("button", { name: /إضافة شخص/ }));
        fireEvent.change(screen.getByPlaceholderText("الاسم"), { target: { value: "خالد" } });
        fireEvent.click(screen.getByRole("button", { name: "إنشاء المطالبة" }));
        await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
        expect(h.create.mock.calls[0][0].variables.content).toMatchObject({
            title: "اشتراك فبراير", reason: "subscriptions", amount: 7, open_amount: false, public_link: false,
            payers: [{ name: "خالد", phone: null }],
        });
    });

    it("والإلغاء بعد تأكيد", async () => {
        h.cancel.mockResolvedValue({ data: { cancelTeamCollection: { status: true, message: "أُلغيت" } } });
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: /إلغاء المطالبة/ }));
        const buttons = await screen.findAllByRole("button", { name: "إلغاء المطالبة" });
        fireEvent.click(buttons[buttons.length - 1]);
        await waitFor(() => expect(h.cancel).toHaveBeenCalledWith({ variables: { id: "c1" } }));
    });
});
