import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// المدفوعات من جانب النادي.
//
// الدفعة تسمّي طلبها: بيان الطلب الذي كتبه النادي شيء، وسبب رفض الإيصال شيء
// آخر — ولو كُتب أحدهما فوق الآخر لعاد السؤال الذي بُنيت الشاشة لإنهائه:
// «هذه الخمسون عن أيّ طلب؟».

const h = vi.hoisted(() => ({
    updateAmount: vi.fn(),
    getPayments: vi.fn(),
    paymentsResult: { data: undefined as any, loading: false },
    getFees: vi.fn(),
    feesResult: { data: undefined as any },
    getTeams: vi.fn(),
    teamsResult: { data: undefined as any },
    decide: vi.fn(),
    bill: vi.fn(),
    withdraw: vi.fn(),
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
    getSigning: vi.fn(),
    signingResult: { data: undefined as any },
}));

vi.mock("../../graphql", () => ({
    useUpdateRequestPaymentAmount: () => [h.updateAmount, { loading: false }],
    useCertificateSigning: () => [h.getSigning, h.signingResult],
    useRequestPayments: () => [h.getPayments, h.paymentsResult],
    useClubFees: () => [h.getFees, h.feesResult],
    useAllTeams: () => [h.getTeams, h.teamsResult],
    useDecidePayment: () => [h.decide, { loading: false }],
    useCreateRequestPayments: () => [h.bill, { loading: false }],
    useWithdrawRequestPayment: () => [h.withdraw, { loading: false }],
}));

vi.mock("notyf", () => ({
    Notyf: class { success = h.notyfSuccess; error = h.notyfError; open = vi.fn(); },
}));

vi.mock("next/link", () => ({ default: ({ children }: any) => <>{children}</> }));

vi.mock("../../store/useStore", () => ({
    default: (selector: any) => selector({
        userData: { person: { clubManagement: { club: { id: "club-1" } } } },
    }),
}));

import Payments from "../../pages/payments";
import { defaultClaimYear } from "../../lib/helpers/teamCertificate";

const payment = (over: any = {}) => ({
    id: "pay-1",
    fee_type: "transfer",
    label: "انتقال لاعب",
    amount: 50,
    status: "submitted",
    reference_number: "TRX-2026-0099",
    receipt: "receipt.png",
    note: "انتقال اللاعب سالم — طلب رقم ١٤",
    decision_note: null,
    paid_at: "2026-10-27",
    decided_at: null,
    createdAt: "2026-10-27",
    team: { id: "team-1", name: "فريق الاتفاق" },
    ...over,
});

const renderPage = () =>
    render(
        <MantineProvider theme={{ dir: "rtl" }}>
            <Payments />
        </MantineProvider>
    );

beforeEach(() => {
    vi.clearAllMocks();
    h.signingResult = { data: { certificateSigning: { canSign: false, withStamp: false, blocker: null, dataProblem: null } } };
    h.paymentsResult = { data: { requestPayments: [payment()] }, loading: false };
    h.feesResult = {
        data: {
            clubFees: [
                { fee_type: "player_registration", label: "تسجيل لاعب", amount: 15, active: true },
                { fee_type: "transfer", label: "انتقال لاعب", amount: 50, active: true },
                { fee_type: "loan", label: "إعارة لاعب", amount: 0, active: false },
            ],
        },
    };
    h.teamsResult = { data: { allTeam: [{ id: "team-1", name: "فريق الاتفاق" }] } };
});

describe("صفحة المدفوعات (النادي)", () => {
    it("تفتح على الإيصالات المنتظرة قرار النادي", () => {
        renderPage();
        expect(h.getPayments).toHaveBeenCalledWith(
            expect.objectContaining({ variables: { status: "submitted" } })
        );
    });

    it("تعرض الفريق والمبلغ والرقم المرجعي والإيصال", async () => {
        renderPage();
        expect(await screen.findByText(/فريق الاتفاق/)).toBeInTheDocument();
        expect(screen.getByText("50 ر.ع")).toBeInTheDocument();
        expect(screen.getByText(/TRX-2026-0099/)).toBeInTheDocument();
        expect(screen.getByText("الإيصال")).toBeInTheDocument();
    });

    it("تفصل بيان الطلب عن سبب الرفض", async () => {
        h.paymentsResult = {
            data: { requestPayments: [payment({ status: "waiting", decision_note: "الإيصال غير واضح" })] },
            loading: false,
        };
        renderPage();

        expect(await screen.findByText(/بيان الطلب: انتقال اللاعب سالم/)).toBeInTheDocument();
        expect(screen.getByText(/سبب الرفض: الإيصال غير واضح/)).toBeInTheDocument();
    });

    it("تعتمد الإيصال", async () => {
        h.decide.mockImplementation((opts: any) => opts.onCompleted());
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /اعتماد الإيصال/ }));

        await waitFor(() => expect(h.decide).toHaveBeenCalledTimes(1));
        expect(h.decide.mock.calls[0][0].variables).toEqual({ id: "pay-1", status: "accepted" });
    });

    it("لا ترفض إيصالاً بلا سبب", async () => {
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /^رفض$/ }));
        fireEvent.click(await screen.findByRole("button", { name: /تأكيد الرفض/ }));

        expect(h.decide).not.toHaveBeenCalled();
        expect(h.notyfError).toHaveBeenCalledWith("اذكر سبب الرفض ليصل للفريق");
    });

    it("ترفض مع السبب فيعود الطلب لانتظار الدفع", async () => {
        h.decide.mockImplementation((opts: any) => opts.onCompleted());
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /^رفض$/ }));
        fireEvent.change(await screen.findByLabelText(/سبب الرفض/), {
            target: { value: "الرقم المرجعي لا يطابق التحويل" },
        });
        fireEvent.click(screen.getByRole("button", { name: /تأكيد الرفض/ }));

        await waitFor(() => expect(h.decide).toHaveBeenCalledTimes(1));
        expect(h.decide.mock.calls[0][0].variables).toEqual({
            id: "pay-1", status: "rejected", note: "الرقم المرجعي لا يطابق التحويل",
        });
        expect(h.notyfSuccess).toHaveBeenCalledWith(expect.objectContaining({ message: "تم رفض الإيصال — عاد الطلب لانتظار الدفع" }));
    });

    it("ورفض إيصال تجديدٍ بعد موعده يقول ما قاله الخادم: أُقفلت لوحة الفريق", async () => {
        const said = "رُفض الإيصال — ومضت مهلة التجديد فأُقفلت لوحة الفريق حتى يرفع إيصالاً جديداً أو يدفع إلكترونياً";
        h.decide.mockImplementation((opts: any) => opts.onCompleted({ decidePayment: { status: true, message: said } }));
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /^رفض$/ }));
        fireEvent.change(await screen.findByLabelText(/سبب الرفض/), { target: { value: "الصورة غير واضحة" } });
        fireEvent.click(screen.getByRole("button", { name: /تأكيد الرفض/ }));

        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith(expect.objectContaining({ message: said })));
    });

    it("المدفوعة إلكترونياً: رقم العملية مكان الإيصال، وتُعتمد كما يُعتمد، ولا تُردّ", async () => {
        h.paymentsResult = {
            data: { requestPayments: [payment({ payment_method: "online", gateway_txn_id: "192036465", reference_number: "192036465", receipt: null })] },
            loading: false,
        };
        h.decide.mockImplementation((opts: any) => opts.onCompleted());
        renderPage();

        expect(await screen.findByText("مدفوع إلكترونياً")).toBeInTheDocument();
        expect(screen.getByText("192036465")).toBeInTheDocument();
        expect(screen.queryByText(/الرقم المرجعي:/)).not.toBeInTheDocument();
        expect(screen.queryByText("الإيصال")).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "رفض" })).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "اعتماد الدفع" }));
        await waitFor(() => expect(h.decide).toHaveBeenCalledTimes(1));
        expect(h.decide.mock.calls[0][0].variables).toEqual({ id: "pay-1", status: "accepted" });
    });

    it("والتجريبية تُعلَّم بلا مال، ويردّها النادي", async () => {
        h.paymentsResult = {
            data: { requestPayments: [payment({ payment_method: "online_test", gateway_txn_id: "7", receipt: null })] },
            loading: false,
        };
        renderPage();

        expect(await screen.findByText("دفع تجريبي — لم يُدفع مال")).toBeInTheDocument();
        expect(screen.queryByText("مدفوع إلكترونياً")).not.toBeInTheDocument();
        expect(screen.getByRole("button", { name: "رفض" })).toBeInTheDocument();
    });

    it("لا تعرض أزرار القرار لدفعة معتمدة", async () => {
        h.paymentsResult = {
            data: { requestPayments: [payment({ status: "accepted", decided_at: "2026-10-27" })] },
            loading: false,
        };
        renderPage();

        expect(await screen.findByText("معتمد")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /اعتماد الإيصال/ })).not.toBeInTheDocument();
    });

    it("لا تطالب فريقاً بلا نوع رسوم", async () => {
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /مطالبة فريق برسوم/ }));
        fireEvent.click(await screen.findByRole("button", { name: /إرسال المطالبة/ }));

        expect(h.bill).not.toHaveBeenCalled();
        expect(h.notyfError).toHaveBeenCalledWith("اختر الفرق ونوع الرسوم");
    });

    it("ترشد النادي لضبط الأسعار قبل المطالبة", async () => {
        h.feesResult = { data: { clubFees: [{ fee_type: "loan", label: "إعارة لاعب", amount: 0, active: false }] } };
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /مطالبة فريق برسوم/ }));

        // لا خدمة مسعّرة، فالقائمة فارغة والرسالة تقول للنادي من أين يبدأ.
        expect(await screen.findByText(/لم تسعّر أي خدمة بعد/)).toBeInTheDocument();
    });
});

// ——— «تحديد الكل» وحذف المطالبة (العميل، 2026-12-20) ———
// نادٍ يطالب فرقه كلها برسوم «انتساب فريق للنادي» كان يكرر النافذة فريقاً
// فريقاً، فطالب فريقاً مرتين، ولم يجد ما يحذف به المكررة.

const NOTE = "رسوم انتساب الفريق للنادي لعام 2027م";

// القوائم في Mantine v6 تختار على mousedown لا على click، وقائمتها في بوابة
// يُعلّمها الـfocus trap بـaria-hidden — فتُطلب بـhidden: true.
const pick = async (input: HTMLElement, label: string) => {
    await userEvent.click(input);
    fireEvent.mouseDown(await screen.findByRole("option", { name: label, hidden: true }));
};

const openBilling = async () => {
    fireEvent.click(await screen.findByRole("button", { name: /مطالبة فريق برسوم/ }));
    return screen.findByRole("dialog");
};

const fillFeeAndNote = async (dialog: HTMLElement) => {
    await pick(within(dialog).getByRole("searchbox", { name: /نوع الرسوم/ }), "انتساب فريق للنادي — 25 ر.ع");
    fireEvent.change(within(dialog).getByLabelText(/بيان الطلب/), { target: { value: NOTE } });
};

describe("مطالبة عدّة فرق دفعةً واحدة", () => {
    beforeEach(() => {
        h.feesResult = {
            data: { clubFees: [{ fee_type: "team_registration", label: "انتساب فريق للنادي", amount: 25, active: true }] },
        };
        h.teamsResult = {
            data: {
                allTeam: [
                    { id: "t1", name: "فريق الأمل", account_status: true, registration_end: "2099-12-31" },
                    { id: "t2", name: "فريق النجم", account_status: true, registration_end: null },
                    { id: "t3", name: "فريق الموقوف", account_status: false, registration_end: null },
                    { id: "t4", name: "فريق المنتهي", account_status: true, registration_end: "2020-01-01" },
                ],
            },
        };
    });

    it("«تحديد الكل» يعدّ الفرق العاملة وحدها ويحدّدها", async () => {
        h.bill.mockImplementation((opts: any) => opts.onCompleted({
            createRequestPayments: {
                created: [{ id: "p1" }, { id: "p2" }],
                skipped: [],
                message: "طولب فريقان — وصل كلَّ فريق إشعارٌ بالمبلغ",
            },
        }));
        renderPage();
        const dialog = await openBilling();

        const all = within(dialog).getByRole("checkbox", { name: "تحديد كل الفرق (2)" });
        expect(within(dialog).getByText(/الموقوفة والمنتهية مدتها \(2\) تُختار باليد/)).toBeInTheDocument();
        fireEvent.click(all);
        await fillFeeAndNote(dialog);
        fireEvent.click(within(dialog).getByRole("button", { name: "إرسال المطالبة (2)" }));

        await waitFor(() => expect(h.bill).toHaveBeenCalledTimes(1));
        // ورسوم الانتساب تحمل سنتها: المقترحة ما لم يختر النادي غيرها.
        expect(h.bill.mock.calls[0][0].variables).toEqual({
            content: { fee_type: "team_registration", amount: 25, note: NOTE, year: defaultClaimYear() },
            idTeams: ["t1", "t2"],
        });
        expect(h.notyfSuccess).toHaveBeenCalledWith(expect.objectContaining({
            message: "طولب فريقان — وصل كلَّ فريق إشعارٌ بالمبلغ",
        }));
    });

    it("الموقوف والمنتهية مدته يُعلَّمان ويُختاران باليد", async () => {
        renderPage();
        const dialog = await openBilling();

        await userEvent.click(within(dialog).getByRole("searchbox", { name: /الفرق/ }));
        expect(await screen.findByRole("option", { name: "فريق الموقوف (موقوف)", hidden: true })).toBeInTheDocument();
        expect(screen.getByRole("option", { name: "فريق المنتهي (انتهت مدته)", hidden: true })).toBeInTheDocument();
        fireEvent.mouseDown(screen.getByRole("option", { name: "فريق الموقوف (موقوف)", hidden: true }));
        await fillFeeAndNote(dialog);
        fireEvent.click(within(dialog).getByRole("button", { name: "إرسال المطالبة" }));

        await waitFor(() => expect(h.bill).toHaveBeenCalledTimes(1));
        expect(h.bill.mock.calls[0][0].variables.idTeams).toEqual(["t3"]);
    });

    it("تقول كم طولب وكم تُخطّي، والنافذة تبقى حين لا يُطالَب أحد", async () => {
        h.bill.mockImplementation((opts: any) => opts.onCompleted({
            createRequestPayments: {
                created: [],
                skipped: [{ id: "t1", name: "فريق الأمل" }, { id: "t2", name: "فريق النجم" }],
                message: "لم يُطالَب أي فريق: الفرق المختارة كلها عليها مطالبة قائمة بالرسوم نفسها والبيان نفسه",
            },
        }));
        renderPage();
        const dialog = await openBilling();

        fireEvent.click(within(dialog).getByRole("checkbox", { name: /تحديد كل الفرق/ }));
        await fillFeeAndNote(dialog);
        fireEvent.click(within(dialog).getByRole("button", { name: /إرسال المطالبة/ }));

        await waitFor(() => expect(h.notyfError).toHaveBeenCalledWith(expect.objectContaining({
            message: "لم يُطالَب أي فريق: الفرق المختارة كلها عليها مطالبة قائمة بالرسوم نفسها والبيان نفسه",
        })));
        expect(screen.getByRole("dialog")).toBeInTheDocument();
        expect(h.getPayments).toHaveBeenCalledTimes(1);   // لا شيء جديد يُعاد جلبه
    });

    it("ضغطتان على «إرسال» لا ترسلان مرتين", async () => {
        h.bill.mockImplementation(() => undefined);   // الطلب ما زال في الطريق
        renderPage();
        const dialog = await openBilling();

        fireEvent.click(within(dialog).getByRole("checkbox", { name: /تحديد كل الفرق/ }));
        await fillFeeAndNote(dialog);
        const send = within(dialog).getByRole("button", { name: /إرسال المطالبة/ });
        fireEvent.click(send);
        fireEvent.click(send);

        expect(h.bill).toHaveBeenCalledTimes(1);
    });
});

// ——— «غرامات» (العميل، 2026-12-21) ———
// بلا سعرٍ محفوظ: متاحةٌ لنادٍ لم يسعّر شيئاً، ومبلغها وسببها مطلوبان.
describe("«غرامات» في مطالبة الفرق", () => {
    const openFine = async () => {
        h.feesResult = { data: { clubFees: [{ fee_type: "loan", label: "إعارة لاعب", amount: 0, active: false }] } };
        h.teamsResult = { data: { allTeam: [{ id: "t1", name: "فريق الأمل", account_status: true }, { id: "t2", name: "فريق النجم", account_status: true }] } };
        renderPage();
        const dialog = await openBilling();
        fireEvent.click(within(dialog).getByRole("checkbox", { name: /تحديد كل الفرق/ }));
        await pick(within(dialog).getByRole("searchbox", { name: /نوع الرسوم/ }), "غرامات");
        return { dialog, send: () => fireEvent.click(within(dialog).getByRole("button", { name: /إرسال المطالبة/ })) };
    };

    it("لا تُرسل بلا مبلغٍ ولا بلا سبب، ثم تُرسل للفرق كلها", async () => {
        const { dialog, send } = await openFine();
        expect(within(dialog).getByLabelText(/المبلغ/)).toHaveValue("");
        send();
        expect(h.notyfError).toHaveBeenLastCalledWith("اكتب مبلغ الغرامة، أكبر من صفر");
        fireEvent.change(within(dialog).getByLabelText(/المبلغ/), { target: { value: "0" } });
        send();
        expect(h.notyfError).toHaveBeenLastCalledWith("اكتب مبلغ الغرامة، أكبر من صفر");
        fireEvent.change(within(dialog).getByLabelText(/المبلغ/), { target: { value: "40" } });
        send();
        expect(h.notyfError).toHaveBeenLastCalledWith("اكتب سبب الغرامة");
        expect(h.bill).not.toHaveBeenCalled();
        expect(within(dialog).queryByLabelText(/بيان الطلب/)).not.toBeInTheDocument();
        fireEvent.change(within(dialog).getByLabelText(/سبب الغرامة/), { target: { value: " التأخر عن المباراة " } });
        send();
        expect(h.bill.mock.calls[0][0].variables).toEqual({ content: { fee_type: "fine", amount: 40, note: "التأخر عن المباراة" }, idTeams: ["t1", "t2"] });
    });

    it("وفي القائمة: «غرامة» بسببها، واعتماد إيصالها بلا نافذة الشهادة", async () => {
        h.decide.mockImplementation((opts: any) => opts.onCompleted());
        h.paymentsResult = { data: { requestPayments: [payment({ fee_type: "fine", label: "غرامة", amount: 40, note: "التأخر عن المباراة" })] }, loading: false };
        renderPage();
        expect(await screen.findByText("غرامة")).toBeInTheDocument();
        expect(screen.getByText("سبب الغرامة: التأخر عن المباراة")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: /اعتماد الإيصال/ }));
        expect(h.decide.mock.calls[0][0].variables).toEqual({ id: "pay-1", status: "accepted" });
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
});

describe("حذف المطالبة", () => {
    it("زر «حذف» على المطالبة المنتظرة الدفع وحدها، مع تأكيد", async () => {
        h.withdraw.mockImplementation((opts: any) => opts.onCompleted({
            withdrawRequestPayment: { status: true, message: "حُذفت المطالبة — وأُبلغ الفريق أنها سُحبت" },
        }));
        h.paymentsResult = {
            data: {
                requestPayments: [payment({
                    id: "pay-9", status: "waiting", fee_type: "team_registration", label: "انتساب فريق للنادي",
                    amount: 25, note: NOTE, reference_number: null, receipt: null, entity_type: null,
                })],
            },
            loading: false,
        };
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: "حذف" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText(/تُحذف مطالبة «انتساب فريق للنادي»/)).toBeInTheDocument();
        expect(h.withdraw).not.toHaveBeenCalled();   // الضغطة الأولى تسأل فقط

        fireEvent.change(within(dialog).getByLabelText(/سبب الحذف/), { target: { value: "مطالبة مكررة" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "تأكيد الحذف" }));

        await waitFor(() => expect(h.withdraw).toHaveBeenCalledTimes(1));
        expect(h.withdraw.mock.calls[0][0].variables).toEqual({ id: "pay-9", reason: "مطالبة مكررة" });
        expect(h.notyfSuccess).toHaveBeenCalledWith("حُذفت المطالبة — وأُبلغ الفريق أنها سُحبت");
    });

    it("لا «حذف» لإيصالٍ مرفوع ولا لمعتمد", async () => {
        h.paymentsResult = {
            data: { requestPayments: [payment({ id: "a", status: "submitted" }), payment({ id: "b", status: "accepted" })] },
            loading: false,
        };
        renderPage();

        expect(await screen.findByText("معتمد")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "حذف" })).not.toBeInTheDocument();
    });

    it("ومطالبة طلبٍ على المسار تُسحب بإلغاء طلبها", async () => {
        h.paymentsResult = {
            data: { requestPayments: [payment({ status: "waiting", entity_type: "player", receipt: null })] },
            loading: false,
        };
        renderPage();

        expect(await screen.findByText(/تُسحب بإلغائه من «مسار الطلبات»/)).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "حذف" })).not.toBeInTheDocument();
    });
});

// ——— شهادة الانتساب (العميل، 2026-12-20) ———
// «لعام» في مطالبة الانتساب، واعتماد إيصاله يُنشئ الشهادة — ويوقّعها الآن من يملك التوقيع.

describe("«لعام» في مطالبة الانتساب", () => {
    beforeEach(() => {
        h.feesResult = {
            data: {
                clubFees: [
                    { fee_type: "team_registration", label: "انتساب فريق للنادي", amount: 100, active: true },
                    { fee_type: "transfer", label: "انتقال لاعب", amount: 50, active: true },
                ],
            },
        };
        h.teamsResult = { data: { allTeam: [{ id: "t1", name: "فريق الأمل", account_status: true, registration_end: null }] } };
    });

    it("تظهر لمطالبة الانتساب وحدها، مقترحةً السنة القادمة في نوفمبر وديسمبر", async () => {
        renderPage();
        const dialog = await openBilling();
        expect(within(dialog).queryByRole("searchbox", { name: /لعام/ })).not.toBeInTheDocument();

        await pick(within(dialog).getByRole("searchbox", { name: /نوع الرسوم/ }), "انتساب فريق للنادي — 100 ر.ع");
        const year = within(dialog).getByRole("searchbox", { name: /لعام/ }) as HTMLInputElement;
        expect(year.value).toBe(`${defaultClaimYear()}م`);
    });

    it("وتُرسل السنة المختارة", async () => {
        h.bill.mockImplementation((opts: any) => opts.onCompleted({
            createRequestPayments: { created: [{ id: "p1" }], skipped: [], message: "تمت مطالبة الفريق — وصله إشعار بالمبلغ" },
        }));
        renderPage();
        const dialog = await openBilling();
        fireEvent.click(within(dialog).getByRole("checkbox", { name: /تحديد كل الفرق/ }));
        await pick(within(dialog).getByRole("searchbox", { name: /نوع الرسوم/ }), "انتساب فريق للنادي — 100 ر.ع");
        const next = new Date().getFullYear() + 2;
        await pick(within(dialog).getByRole("searchbox", { name: /لعام/ }), `${next}م`);
        fireEvent.click(within(dialog).getByRole("button", { name: /إرسال المطالبة/ }));

        await waitFor(() => expect(h.bill).toHaveBeenCalledTimes(1));
        expect(h.bill.mock.calls[0][0].variables.content).toEqual({ fee_type: "team_registration", amount: 100, year: next });
    });

    it("ولغير الانتساب لا سنة", async () => {
        h.bill.mockImplementation((opts: any) => opts.onCompleted({
            createRequestPayments: { created: [{ id: "p1" }], skipped: [], message: "تمت" },
        }));
        renderPage();
        const dialog = await openBilling();
        fireEvent.click(within(dialog).getByRole("checkbox", { name: /تحديد كل الفرق/ }));
        await pick(within(dialog).getByRole("searchbox", { name: /نوع الرسوم/ }), "انتقال لاعب — 50 ر.ع");
        fireEvent.click(within(dialog).getByRole("button", { name: /إرسال المطالبة/ }));

        await waitFor(() => expect(h.bill).toHaveBeenCalledTimes(1));
        expect(h.bill.mock.calls[0][0].variables.content).toEqual({ fee_type: "transfer", amount: 50 });
    });
});

describe("اعتماد إيصال الانتساب والشهادة", () => {
    const registration = (over: any = {}) => payment({
        id: "reg-1", fee_type: "team_registration", label: "انتساب فريق للنادي", amount: 100,
        note: "رسوم انتساب الفريق للنادي لعام 2027م", year: null, certificate_year: 2027, entity_type: null, ...over,
    });

    it("يفتح نافذةً تقول إن الشهادة تُنشأ، وبلا تخويلٍ تنتظر توقيع المفوَّض", async () => {
        h.paymentsResult = { data: { requestPayments: [registration()] }, loading: false };
        h.decide.mockResolvedValue({ data: { decidePayment: { status: true, message: "اعتُمد الإيصال — وشهادة انتساب الفريق لعام 2027 بانتظار التوقيع في «شهادات الانتساب»" } } });
        renderPage();

        expect(await screen.findByText("لعام 2027م")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: /اعتماد الإيصال/ }));
        const dialog = await screen.findByRole("dialog");
        expect(h.decide).not.toHaveBeenCalled();
        expect(within(dialog).getByText(/تُنشأ شهادة انتساب الفريق لعام 2027م/)).toBeInTheDocument();
        expect(within(dialog).getByText(/ويوقّعها المفوَّض من «شهادات الانتساب»/)).toBeInTheDocument();
        expect(within(dialog).queryByLabelText(/رمز التوقيع/)).not.toBeInTheDocument();

        fireEvent.click(within(dialog).getByRole("button", { name: "اعتماد الإيصال" }));
        await waitFor(() => expect(h.decide).toHaveBeenCalledTimes(1));
        expect(h.decide.mock.calls[0][0].variables).toEqual({ id: "reg-1", status: "accepted" });
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith(expect.objectContaining({
            message: "اعتُمد الإيصال — وشهادة انتساب الفريق لعام 2027 بانتظار التوقيع في «شهادات الانتساب»",
        })));
    });

    it("ومن يملك التوقيع يوقّعها الآن برمزه — والرمز مطلوب", async () => {
        h.signingResult = { data: { certificateSigning: { canSign: true, withStamp: true, blocker: null, dataProblem: null } } };
        h.paymentsResult = { data: { requestPayments: [registration()] }, loading: false };
        h.decide.mockResolvedValue({ data: { decidePayment: { status: true, message: "اعتُمد الإيصال، وصدرت شهادة انتساب الفريق لعام 2027 (AFF-2027-0001) — وأُبلغ الفريق" } } });
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /اعتماد الإيصال/ }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByRole("checkbox", { name: "وقّع الشهادة الآن (مع ختم النادي)" })).toBeChecked();
        fireEvent.click(within(dialog).getByRole("button", { name: "اعتماد الإيصال وتوقيع الشهادة" }));
        expect(await within(dialog).findByText("أدخل رمز التوقيع (6 أرقام)")).toBeInTheDocument();
        expect(h.decide).not.toHaveBeenCalled();

        fireEvent.change(within(dialog).getByLabelText(/رمز التوقيع/), { target: { value: "382917" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "اعتماد الإيصال وتوقيع الشهادة" }));
        await waitFor(() => expect(h.decide).toHaveBeenCalledTimes(1));
        expect(h.decide.mock.calls[0][0].variables).toEqual({ id: "reg-1", status: "accepted", pin: "382917" });
    });

    it("والرمز الخاطئ يبقي النافذة ويقول السبب", async () => {
        h.signingResult = { data: { certificateSigning: { canSign: true, withStamp: false, blocker: null, dataProblem: null } } };
        h.paymentsResult = { data: { requestPayments: [registration()] }, loading: false };
        h.decide.mockRejectedValue({ graphQLErrors: [{ message: "رمز التوقيع غير صحيح — بقيت 4 محاولات قبل القفل" }] });
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /اعتماد الإيصال/ }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/رمز التوقيع/), { target: { value: "111222" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "اعتماد الإيصال وتوقيع الشهادة" }));

        expect(await within(dialog).findByText("رمز التوقيع غير صحيح — بقيت 4 محاولات قبل القفل")).toBeInTheDocument();
        expect((within(dialog).getByLabelText(/رمز التوقيع/) as HTMLInputElement).value).toBe("");
        expect(h.notyfSuccess).not.toHaveBeenCalled();
    });

    it("ومطالبةٌ قديمة لا سنة فيها تُسأل سنتها", async () => {
        h.paymentsResult = { data: { requestPayments: [registration({ note: "رسوم الانتساب", certificate_year: null })] }, loading: false };
        h.decide.mockResolvedValue({ data: { decidePayment: { status: true, message: "تم" } } });
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /اعتماد الإيصال/ }));
        const dialog = await screen.findByRole("dialog");
        const year = within(dialog).getByRole("searchbox", { name: /لعام/ }) as HTMLInputElement;
        expect(year.value).toBe(`${defaultClaimYear()}م`);
        fireEvent.click(within(dialog).getByRole("button", { name: "اعتماد الإيصال" }));

        await waitFor(() => expect(h.decide).toHaveBeenCalledTimes(1));
        expect(h.decide.mock.calls[0][0].variables).toEqual({ id: "reg-1", status: "accepted", year: defaultClaimYear() });
    });

    it("وإيصال طلبٍ على المسار يُعتمد كما كان (شهادته عند الاعتماد النهائي)", async () => {
        h.paymentsResult = { data: { requestPayments: [registration({ entity_type: "team" })] }, loading: false };
        h.decide.mockImplementation((opts: any) => opts.onCompleted());
        renderPage();

        fireEvent.click(await screen.findByRole("button", { name: /اعتماد الإيصال/ }));
        await waitFor(() => expect(h.decide).toHaveBeenCalledTimes(1));
        expect(h.decide.mock.calls[0][0].variables).toEqual({ id: "reg-1", status: "accepted" });
    });
});

// الوضع التجريبي لنادٍ حقيقي (مراجعة 2026-12-27): دفعةٌ تجريبية بلا مال لا تُعتمد بضغطةٍ واحدة.
describe("الدفعة التجريبية", () => {
    const trial = () => payment({ payment_method: "online_test", gateway_txn_id: "555", reference_number: "555", receipt: null });

    it("اعتمادها يُسأل عنه أولاً، ولا يُرسل شيء", async () => {
        h.paymentsResult = { data: { requestPayments: [trial()] }, loading: false };
        renderPage();
        expect(await screen.findByText("دفع تجريبي — لم يُدفع مال")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: /اعتماد الدفع/ }));
        // لا يسمّي الحساب (2026-12-29): قد يكون حساب المنصة.
        expect(await screen.findByText(/ولم يُدفع أي مال/)).toBeInTheDocument();
        expect(h.decide).not.toHaveBeenCalled();
    });

    it("ورفضها يفتح الرفض بسببٍ جاهز", async () => {
        h.paymentsResult = { data: { requestPayments: [trial()] }, loading: false };
        h.decide.mockImplementation((opts: any) => opts.onCompleted?.());
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: /اعتماد الدفع/ }));
        fireEvent.click(await screen.findByRole("button", { name: "رفضها وإعادتها للانتظار" }));
        expect(await screen.findByDisplayValue("دفعة تجريبية بلا مال — ادفع المبلغ فعلاً")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "تأكيد الرفض" }));
        await waitFor(() => expect(h.decide).toHaveBeenCalledTimes(1));
        expect(h.decide.mock.calls[0][0].variables).toMatchObject({ id: "pay-1", status: "rejected" });
    });

    it("واعتمادها رغم ذلك بعد التأكيد", async () => {
        h.paymentsResult = { data: { requestPayments: [trial()] }, loading: false };
        h.decide.mockImplementation((opts: any) => opts.onCompleted?.());
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: /اعتماد الدفع/ }));
        fireEvent.click(await screen.findByRole("button", { name: "اعتمادها رغم ذلك" }));
        await waitFor(() => expect(h.decide).toHaveBeenCalledTimes(1));
        expect(h.decide.mock.calls[0][0].variables).toEqual({ id: "pay-1", status: "accepted" });
    });
});

// تعديل مبلغ مطالبةٍ خاطئة (موظف نادٍ، 2026-12-27).
describe("تعديل المبلغ", () => {
    it("في الانتظار: مبلغٌ جديد وسببٌ مطلوب", async () => {
        h.paymentsResult = { data: { requestPayments: [payment({ status: "waiting", receipt: null, reference_number: null, amount: 5 })] }, loading: false };
        h.updateAmount.mockImplementation((opts: any) => opts.onCompleted({ updateRequestPaymentAmount: { status: true, message: "صار المبلغ 2 ر.ع — وأُبلغ الفريق" } }));
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "تعديل المبلغ" }));
        const input = screen.getByLabelText("المبلغ الصحيح");
        fireEvent.change(input, { target: { value: "2" } });
        const save = screen.getByRole("button", { name: "تعديل إلى 2 ر.ع" });
        expect(save).toBeDisabled();
        fireEvent.change(screen.getByLabelText(/سبب التعديل/), { target: { value: "العضو تحت 18 سنة" } });
        expect(save).not.toBeDisabled();
        fireEvent.click(save);
        await waitFor(() => expect(h.updateAmount).toHaveBeenCalledTimes(1));
        expect(h.updateAmount.mock.calls[0][0].variables).toEqual({ id: "pay-1", amount: 2, reason: "العضو تحت 18 سنة" });
        expect(h.notyfSuccess).toHaveBeenCalledWith("صار المبلغ 2 ر.ع — وأُبلغ الفريق");
    });

    it("بعد رفع الإيصال: الخفض وحده", async () => {
        h.paymentsResult = { data: { requestPayments: [payment({ status: "submitted", amount: 50 })] }, loading: false };
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "تعديل المبلغ" }));
        expect(screen.getByText(/يُخفض المبلغ فقط/)).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText("المبلغ الصحيح"), { target: { value: "60" } });
        fireEvent.change(screen.getByLabelText(/سبب التعديل/), { target: { value: "x" } });
        expect(screen.getByRole("button", { name: /تعديل إلى|تعديل المبلغ/ })).toBeDisabled();
    });

    it("ولا تعديل للمعتمدة ولا للمدفوعة إلكترونياً", async () => {
        h.paymentsResult = { data: { requestPayments: [
            payment({ id: "a", status: "accepted" }),
            payment({ id: "o", status: "submitted", payment_method: "online", gateway_txn_id: "1" }),
        ] }, loading: false };
        renderPage();
        await screen.findAllByText(/انتقال لاعب/);
        expect(screen.queryByRole("button", { name: "تعديل المبلغ" })).not.toBeInTheDocument();
    });

    it("وحقل المبلغ لا تغيّره العجلة، والضغط يحدّد ما فيه", async () => {
        h.paymentsResult = { data: { requestPayments: [payment({ status: "waiting", receipt: null, amount: 5 })] }, loading: false };
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "تعديل المبلغ" }));
        const input = screen.getByLabelText("المبلغ الصحيح") as HTMLInputElement;
        input.focus();
        expect(input.selectionStart).toBe(0);
        expect(input.selectionEnd).toBe(input.value.length);
        fireEvent.wheel(input);
        expect(document.activeElement).not.toBe(input);
        expect(input.value).toBe("5.00");
    });
});

describe("صاحب المطالبة على كل سطرٍ وفي «تعديل المبلغ» (2026-12-29)", () => {
    // مطالبتا عضوية للفريق نفسه بالتاريخ والرقم المرجعي نفسيهما: يُعرف أيّهما لمن.
    const twins = [
        payment({ id: "pay-m1", fee_type: "member_registration_under18", label: "رسوم العضوية تحت 18 سنة", amount: 5, reference_number: "REF-1",
            subject: "عضو أول الاختبار", subject_card: "70000001", subject_age: 16, subject_birth: "2010-03-01" }),
        payment({ id: "pay-m2", fee_type: "member_registration", label: "رسوم العضوية", amount: 5, reference_number: "REF-1",
            subject: "عضو ثان الاختبار", subject_card: "70000002", subject_age: 36, subject_birth: "1990-05-05" }),
    ];

    it("الاسم والرقم المدني والعمر على كل مطالبة", async () => {
        h.paymentsResult = { data: { requestPayments: twins }, loading: false };
        renderPage();
        expect(await screen.findByText("— عضو أول الاختبار · الرقم المدني 70000001 · العمر 16")).toBeInTheDocument();
        expect(screen.getByText("— عضو ثان الاختبار · الرقم المدني 70000002 · العمر 36")).toBeInTheDocument();
    });

    it("والبحث بالرقم المدني يجد مطالبته وحدها", async () => {
        h.paymentsResult = { data: { requestPayments: twins }, loading: false };
        renderPage();
        fireEvent.change(await screen.findByPlaceholderText(/بحث/), { target: { value: "70000002" } });
        await waitFor(() => expect(screen.queryByText(/عضو أول الاختبار/)).not.toBeInTheDocument());
        expect(screen.getByText(/عضو ثان الاختبار/)).toBeInTheDocument();
    });

    it("ونافذة «تعديل المبلغ» تقول لمن المطالبة", async () => {
        h.paymentsResult = { data: { requestPayments: [twins[0]] }, loading: false };
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "تعديل المبلغ" }));
        expect(await screen.findByText("عن: عضو أول الاختبار · الرقم المدني 70000001 · العمر 16")).toBeInTheDocument();
    });
});
