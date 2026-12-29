import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// المدفوعات من جانب الفريق.
//
// الدفع كامل، والإيصال صورة مع الرقم المرجعي للتحويل — وهما شرطان يُمنعان من
// الواجهة قبل أن يُمنعا من الخادم، كي لا يرسل الفريق ما سيُرفض.

const h = vi.hoisted(() => ({
    getPayments: vi.fn(),
    paymentsResult: { data: undefined as any, loading: false },
    submit: vi.fn(),
    submitBatch: vi.fn(),
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
    query: {} as Record<string, string>,
    push: vi.fn(),
    online: undefined as any,
    startOnline: vi.fn(),
}));

vi.mock("next/router", () => ({ useRouter: () => ({ query: h.query, push: h.push }) }));

vi.mock("../../graphql", () => ({
    useRequestPayments: () => [h.getPayments, h.paymentsResult],
    useSubmitPaymentReceipt: () => [h.submit, { loading: false }],
    useSubmitPaymentsReceipt: () => [h.submitBatch, { loading: false }],
    useOnlinePaymentAvailable: () => ({ data: h.online }),
    useStartOnlinePayment: () => [h.startOnline, { loading: false }],
}));

vi.mock("notyf", () => ({
    Notyf: class { success = h.notyfSuccess; error = h.notyfError; open = vi.fn(); },
}));

import Payments from "../../pages/payments";

const payment = (over: any = {}) => ({
    id: "pay-1",
    fee_type: "transfer",
    label: "انتقال لاعب",
    amount: 50,
    status: "waiting",
    reference_number: null,
    receipt: null,
    note: "انتقال اللاعب سالم — طلب رقم ١٤",
    decision_note: null,
    paid_at: null,
    decided_at: null,
    createdAt: "2026-10-27",
    club: { id: "club-1", name: "نادي الاتفاق" },
    ...over,
});

const renderPage = () =>
    render(
        <MantineProvider theme={{ dir: "rtl" }}>
            <Payments />
        </MantineProvider>
    );

const openDialog = async () =>
    fireEvent.click(await screen.findByRole("button", { name: /رفع الإيصال/ }));

beforeEach(() => {
    vi.clearAllMocks();
    h.query = {};
    h.online = undefined;
    h.paymentsResult = { data: { requestPayments: [payment()] }, loading: false };
});

describe("صفحة المدفوعات (الفريق)", () => {
    it("تجمع ما هو مطلوب الآن وحده", async () => {
        h.paymentsResult = {
            data: {
                requestPayments: [
                    payment(),
                    payment({ id: "pay-2", amount: 15, label: "تسجيل لاعب" }),
                    payment({ id: "pay-3", amount: 90, status: "accepted" }),
                ],
            },
            loading: false,
        };
        renderPage();

        // ٥٠ + ١٥ — والمعتمدة ليست ديناً.
        expect(await screen.findByText("مطلوب 65 ر.ع")).toBeInTheDocument();
    });

    it("تعرض بيان الطلب وسبب الرفض معاً", async () => {
        h.paymentsResult = {
            data: { requestPayments: [payment({ decision_note: "الإيصال غير واضح" })] },
            loading: false,
        };
        renderPage();

        expect(await screen.findByText(/بيان الطلب: انتقال اللاعب سالم/)).toBeInTheDocument();
        expect(screen.getByText(/سبب الرفض: الإيصال غير واضح/)).toBeInTheDocument();
    });

    it("والغرامة تظهر بسببها، ويُرفع إيصالها كأي مطالبة", async () => {
        h.paymentsResult = { data: { requestPayments: [payment({ fee_type: "fine", label: "غرامة", amount: 40, note: "التأخر عن المباراة" })] }, loading: false };
        renderPage();
        expect(await screen.findByText("غرامة")).toBeInTheDocument();
        expect(screen.getByText("سبب الغرامة: التأخر عن المباراة")).toBeInTheDocument();
        await openDialog();
        const notice = await screen.findByText(/والإيصال الذي يقلّ عن المبلغ يُرفض/);
        expect(notice.textContent).toMatch(/40 ر.ع عن غرامة/);
        expect(notice.textContent).toMatch(/التأخر عن المباراة/);
    });

    it("تذكر المبلغ المطلوب في نافذة الرفع", async () => {
        renderPage();
        await openDialog();

        // المبلغ والطلب في جملة واحدة: ما تدفعه، وعمّ تدفعه.
        const notice = await screen.findByText(/والإيصال الذي يقلّ عن المبلغ يُرفض/);
        expect(notice.textContent).toMatch(/50 ر.ع/);
        expect(notice.textContent).toMatch(/انتقال لاعب/);
    });

    it("لا ترفع بلا رقم مرجعي", async () => {
        renderPage();
        await openDialog();

        fireEvent.click(await screen.findByRole("button", { name: /إرسال الإيصال/ }));

        expect(h.submit).not.toHaveBeenCalled();
        expect(h.notyfError).toHaveBeenCalledWith("أدخل الرقم المرجعي للتحويل");
    });

    it("ولا ترفع بلا صورة الإيصال", async () => {
        renderPage();
        await openDialog();

        fireEvent.change(await screen.findByLabelText(/الرقم المرجعي للتحويل/), {
            target: { value: "TRX-2026-0099" },
        });
        fireEvent.click(screen.getByRole("button", { name: /إرسال الإيصال/ }));

        expect(h.submit).not.toHaveBeenCalled();
        expect(h.notyfError).toHaveBeenCalledWith("أرفق صورة الإيصال");
    });

    it("ترفع الإيصال مع رقمه المرجعي", async () => {
        h.submit.mockImplementation((opts: any) => opts.onCompleted());
        renderPage();
        await openDialog();

        fireEvent.change(await screen.findByLabelText(/الرقم المرجعي للتحويل/), {
            target: { value: "TRX-2026-0099" },
        });
        const file = new File(["إيصال"], "receipt.png", { type: "image/png" });
        const input = document.querySelector("input[type=file]") as HTMLInputElement;
        fireEvent.change(input, { target: { files: [file] } });

        fireEvent.click(screen.getByRole("button", { name: /إرسال الإيصال/ }));

        await waitFor(() => expect(h.submit).toHaveBeenCalledTimes(1));
        expect(h.submit.mock.calls[0][0].variables).toEqual({
            id: "pay-1", reference_number: "TRX-2026-0099", receipt: file,
        });
        expect(h.notyfSuccess).toHaveBeenCalled();
    });

    it("لا ترفع إيصالاً على دفعة معتمدة", async () => {
        h.paymentsResult = {
            data: { requestPayments: [payment({ status: "accepted", reference_number: "TRX-88" })] },
            loading: false,
        };
        renderPage();

        expect(await screen.findByText("معتمد")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /الإيصال/ })).not.toBeInTheDocument();
    });

    it("وتسدّد عدّة مطالبات بإيصال واحد — ويرى النادي ما يخصّ كل لاعب", async () => {
        // «يرسل مية ريال مرة واحدة… النادي ما يعرف هذا مال مين» (العميل).
        h.paymentsResult = {
            data: {
                requestPayments: [
                    payment({ id: "pay-a", label: "إعارة لاعب", subject: "محمد", amount: 20 }),
                    payment({ id: "pay-b", label: "إعارة لاعب", subject: "معاوية", amount: 30 }),
                    payment({ id: "pay-c", status: "accepted", subject: "علي", amount: 20 }),
                ],
            },
            loading: false,
        };
        h.submitBatch.mockImplementation((opts: any) => opts.onCompleted({
            submitPaymentsReceipt: { status: true, message: "سُدّدت 2 مطالبات بإيصال واحد (50 ر.ع)" },
        }));
        renderPage();

        // المعتمدة لا تُختار.
        const boxes = await screen.findAllByRole("checkbox");
        expect(boxes).toHaveLength(2);
        boxes.forEach((box) => fireEvent.click(box));
        expect(screen.getByText("2 مطالبات — 50 ر.ع")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "سداد المحدّد بإيصال واحد" }));
        expect(await screen.findByText("إعارة لاعب — محمد")).toBeInTheDocument();
        expect(screen.getByText("إعارة لاعب — معاوية")).toBeInTheDocument();

        fireEvent.change(screen.getByLabelText(/الرقم المرجعي للتحويل/), { target: { value: "TR-COMP-9" } });
        const file = new File(["r"], "receipt.png", { type: "image/png" });
        fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });
        fireEvent.click(screen.getByRole("button", { name: "إرسال الإيصال" }));

        await waitFor(() => expect(h.submitBatch).toHaveBeenCalledTimes(1));
        expect(h.submitBatch.mock.calls[0][0].variables).toMatchObject({
            ids: ["pay-a", "pay-b"], reference_number: "TR-COMP-9", amount: 50,
        });
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith("سُدّدت 2 مطالبات بإيصال واحد (50 ر.ع)"));
    });

    it("«ادفع الآن» من الرئيسية يفتح نافذة الرفع على مطالبته", async () => {
        h.query = { pay: "pay-2" };
        h.paymentsResult = {
            data: {
                requestPayments: [
                    payment(),
                    payment({ id: "pay-2", fee_type: "team_registration", label: "انتساب فريق للنادي", amount: 100, note: "رسوم انتساب الفريق للنادي لعام 2027م" }),
                ],
            },
            loading: false,
        };
        renderPage();

        const notice = await screen.findByText(/والإيصال الذي يقلّ عن المبلغ يُرفض/);
        expect(notice.textContent).toMatch(/100 ر.ع/);
        expect(notice.textContent).toMatch(/انتساب فريق للنادي/);
    });

    it("لا زرّ «ادفع إلكترونياً» ما لم يُفعَّل", async () => {
        renderPage();
        expect(await screen.findByRole("button", { name: /رفع الإيصال/ })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "ادفع إلكترونياً" })).not.toBeInTheDocument();
    });

    it("وحين يُفعَّل يقف بجانب رفع الإيصال ويأخذ إلى صفحة Paymob", async () => {
        h.online = { onlinePaymentAvailable: true };
        h.startOnline.mockImplementation((opts: any) => opts.onCompleted({
            startOnlinePayment: { id: "tx-1", checkout_url: "https://om.checkout.paymob.com/?publicKey=pk&clientSecret=cs" },
        }));
        renderPage();

        expect(await screen.findByRole("button", { name: /رفع الإيصال/ })).toBeInTheDocument();
        const pay = screen.getByRole("button", { name: "ادفع إلكترونياً" });
        fireEvent.click(pay);
        fireEvent.click(pay);

        // المبلغ لا يُرسل: الخادم يقرؤه. وضغطتان لا تفتحان دفعتين.
        expect(h.startOnline).toHaveBeenCalledTimes(1);
        expect(h.startOnline.mock.calls[0][0].variables).toEqual({ idPayment: "pay-1" });
        expect(h.push).toHaveBeenCalledWith("https://om.checkout.paymob.com/?publicKey=pk&clientSecret=cs");
    });

    it("ورفضُ الخادم يُقال، ولا تنتقل الصفحة", async () => {
        h.online = { onlinePaymentAvailable: true };
        h.startOnline.mockImplementation((opts: any) => opts.onError(new Error("هذه المطالبة سُدّدت أو بانتظار اعتماد النادي")));
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "ادفع إلكترونياً" }));

        expect(h.notyfError).toHaveBeenCalledWith("هذه المطالبة سُدّدت أو بانتظار اعتماد النادي");
        expect(h.push).not.toHaveBeenCalled();
    });

    it("والمدفوعة إلكترونياً تعرض رقم العملية، بلا إيصالٍ يُعدَّل ولا دفعٍ ثانٍ", async () => {
        h.online = { onlinePaymentAvailable: true };
        h.paymentsResult = {
            data: { requestPayments: [payment({ status: "submitted", payment_method: "online", gateway_txn_id: "192036465", reference_number: "192036465" })] },
            loading: false,
        };
        renderPage();

        expect(await screen.findByText("مدفوع إلكترونياً")).toBeInTheDocument();
        expect(screen.getByText("192036465")).toBeInTheDocument();
        expect(screen.queryByText(/الرقم المرجعي:/)).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /الإيصال|ادفع/ })).not.toBeInTheDocument();
    });

    // المال إلى حساب النادي الذي أصدر المطالبة (2026-12-27): الزرّ لكل مطالبة بحساب مُصدرها.
    it("زرّ كل مطالبة بحساب مُصدرها، لا بنادي الفريق", async () => {
        h.online = { onlinePaymentAvailable: false };
        h.paymentsResult = {
            data: { requestPayments: [
                payment({ id: "pay-own", online_payable: false }),
                payment({ id: "pay-other", label: "تسجيل في المسابقات", online_payable: true }),
            ] },
            loading: false,
        };
        h.startOnline.mockImplementation((opts: any) => opts.onCompleted({ startOnlinePayment: { id: "tx", checkout_url: "https://om.checkout.paymob.com/?x" } }));
        renderPage();

        const buttons = await screen.findAllByRole("button", { name: "ادفع إلكترونياً" });
        expect(buttons).toHaveLength(1);
        fireEvent.click(buttons[0]);
        expect(h.startOnline.mock.calls[0][0].variables).toEqual({ idPayment: "pay-other" });
    });

    it("وحساب النادي التجريبي: الزرّ يقول «تجريبي بلا مال»", async () => {
        h.paymentsResult = { data: { requestPayments: [payment({ online_payable: true, online_test: true })] }, loading: false };
        renderPage();
        expect(await screen.findByRole("button", { name: "ادفع إلكترونياً — تجريبي بلا مال" })).toBeInTheDocument();
    });

    it("ونافذة الدفع تقول لماذا لا دفع إلكتروني حين لم يربط النادي حسابه", async () => {
        h.online = { onlinePaymentAvailable: true };
        h.paymentsResult = { data: { requestPayments: [payment({ online_payable: false })] }, loading: false };
        renderPage();
        await openDialog();

        // لا يقول «لم تربط الجهة»: قد يكون حساب المنصة غير مفعّل (2026-12-29).
        expect(await screen.findByText("الدفع الإلكتروني غير متاح الآن — ارفع إيصال التحويل")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "ادفع إلكترونياً" })).not.toBeInTheDocument();
    });

    it("ولا يفتح شيئاً لمطالبة سُدّدت", async () => {
        h.query = { pay: "pay-1" };
        h.paymentsResult = { data: { requestPayments: [payment({ status: "submitted" })] }, loading: false };
        renderPage();

        expect(await screen.findByText("بانتظار اعتماد النادي")).toBeInTheDocument();
        expect(screen.queryByText(/والإيصال الذي يقلّ عن المبلغ يُرفض/)).not.toBeInTheDocument();
    });
});

describe("صاحب المطالبة على كل سطرٍ وفي نافذتَي الإيصال (2026-12-29)", () => {
    const twins = [
        payment({ id: "pay-m1", fee_type: "member_registration_under18", label: "رسوم العضوية تحت 18 سنة", amount: 5,
            subject: "عضو أول الاختبار", subject_card: "70000001", subject_age: 16, subject_birth: "2010-03-01" }),
        payment({ id: "pay-m2", fee_type: "member_registration", label: "رسوم العضوية", amount: 5,
            subject: "عضو ثان الاختبار", subject_card: "70000002", subject_age: 36, subject_birth: "1990-05-05" }),
    ];

    it("الاسم والرقم المدني والعمر على كل مطالبة", async () => {
        h.paymentsResult = { data: { requestPayments: twins }, loading: false };
        renderPage();
        expect(await screen.findByText("— عضو أول الاختبار · الرقم المدني 70000001 · العمر 16")).toBeInTheDocument();
        expect(screen.getByText("— عضو ثان الاختبار · الرقم المدني 70000002 · العمر 36")).toBeInTheDocument();
    });

    it("ونافذة «رفع إيصال الدفع» تقول عمّن", async () => {
        h.paymentsResult = { data: { requestPayments: [twins[0]] }, loading: false };
        renderPage();
        await openDialog();
        expect(await screen.findByText("عن: عضو أول الاختبار · الرقم المدني 70000001 · العمر 16")).toBeInTheDocument();
    });
});
