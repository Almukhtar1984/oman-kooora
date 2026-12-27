import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// مسار الطلبات من جانب النادي.
//
// اللوحة تفتح على ما ينتظر قرار النادي، والأزرار تُبنى من صلاحية الخادم.
// والرفض لا يمرّ بلا سبب — فهو ما كان الفريق يُحرم منه أصلاً.

const h = vi.hoisted(() => ({
    updateAmount: vi.fn(),
    getFlows: vi.fn(),
    flowsResult: { data: undefined as any, loading: false },
    getFlow: vi.fn(),
    flowResult: { data: undefined as any, loading: false },
    advance: vi.fn(),
    findByCard: vi.fn(),
    cardResult: { data: undefined as any },
    deleteAttachment: vi.fn(),
    removeDocument: vi.fn(),
    notyfError: vi.fn(),
    notyfSuccess: vi.fn(),
}));

const STAGES = [
    { stage: "submitted", label: "مقدم من الفريق", also: "بانتظار المراجعة المبدئية من النادي", actor: "club", done: false },
    { stage: "club_processing", label: "مقبول مبدئياً", also: "قيد استكمال إجراءات النادي", actor: "club", done: false },
    { stage: "awaiting_payment", label: "بانتظار سداد الرسوم", also: null, actor: "team", done: false },
    { stage: "paid_review", label: "تم السداد — بانتظار مراجعة النادي", also: "بانتظار الاعتماد النهائي", actor: "club", done: false },
    { stage: "approved", label: "معتمد نهائياً", also: null, actor: null, done: true },
];

const routerQuery = vi.hoisted(() => ({ current: {} as Record<string, string> }));
vi.mock("next/router", () => ({
    useRouter: () => ({ query: routerQuery.current, pathname: "/tracking", replace: vi.fn() }),
}));

vi.mock("../../graphql", () => ({
    useUpdateRequestPaymentAmount: () => [h.updateAmount, { loading: false }],
    // استمارة الطلب الموقّعة في الدرج: بلا استمارة هنا، فلا تظهر (EForms.test.tsx يختبرها).
    useRequestEForms: () => [vi.fn(), { data: undefined }],
    useMyRequestFlows: () => [h.getFlows, h.flowsResult],
    useRequestFlow: () => [h.getFlow, h.flowResult],
    useRequestFlowStages: () => ({ data: { requestFlowStages: STAGES }, loading: false }),
    useAdvanceRequestFlow: () => [h.advance, { loading: false }],
    useRequestFlowsByCard: () => [h.findByCard, h.cardResult],
    useDeleteMemberAttachment: () => [h.deleteAttachment, { loading: false }],
    useRemoveMemberDocument: () => [h.removeDocument, { loading: false }],
    useAllTeams: () => [vi.fn(), { data: { allTeam: [] } }],
    useUpdateTransfer: () => [vi.fn(), { loading: false }],
}));

vi.mock("../../store/useStore", () => ({
    default: (selector: any) => selector({ userData: { person: { clubManagement: { club: { id: "club-1" } } } } }),
}));

vi.mock("notyf", () => ({
    Notyf: class { success = h.notyfSuccess; error = h.notyfError; open = vi.fn(); },
}));

import Tracking from "../../pages/tracking";

const flow = (over: any = {}) => ({
    id: "flow-1",
    request_type: "player_registration",
    request_label: "تسجيل لاعب جديد",
    subject: "سالم بن محمد الهنائي",
    entity_type: "player",
    entity_id: "player-1",
    side: "club",
    stage: "submitted",
    label: "مقدم من الفريق",
    also: "بانتظار المراجعة المبدئية من النادي",
    actor: "club",
    done: false,
    reason: null,
    createdAt: "2026-10-28",
    payment: null,
    actions: [
        { to: "club_processing", label: "قبول مبدئي", needsReason: false },
        { to: "rejected_initial", label: "رفض مبدئي (مع السبب)", needsReason: true },
        { to: "cancelled", label: "إلغاء الطلب", needsReason: false },
    ],
    ...over,
});

const atTeam = flow({
    id: "flow-2", request_type: "transfer", request_label: "انتقال لاعب",
    entity_type: "transfer", entity_id: "transfer-2", subject: "خالد بن سيف",
    stage: "awaiting_payment", label: "بانتظار سداد الرسوم", also: null, actor: "team",
    payment: { id: "pay-1", label: "انتقال لاعب", amount: 50, status: "waiting" },
    actions: [{ to: "cancelled", label: "إلغاء الطلب", needsReason: false }],
});

// بعد القبول المبدئي: الرسوم قرارٌ أمام النادي — مبلغ أو إعفاء.
const atFee = flow({
    id: "flow-3", request_type: "loan", request_label: "إعارة لاعب",
    entity_type: "transfer", entity_id: "transfer-3", subject: "ناصر بن علي",
    stage: "club_processing", label: "مقبول مبدئياً", also: "قيد استكمال إجراءات النادي",
    suggestedAmount: 25,
    actions: [
        { to: "awaiting_payment", label: "مطالبة بالرسوم", kind: "bill", needsAmount: true, needsReason: false },
        { to: "paid_review", label: "إعفاء من الرسوم", kind: "waive", needsAmount: false, needsReason: true },
        { to: "rejected_final", label: "رفض نهائي (مع السبب)", needsReason: true },
        { to: "cancelled", label: "إلغاء الطلب", needsReason: false },
    ],
});

// سُدّدت رسومه بإيصال، ينتظر الاعتماد.
const paid = (id: string, subject: string) => flow({
    id, entity_id: `${id}-entity`, subject,
    stage: "paid_review", label: "تم السداد — بانتظار مراجعة النادي", also: "بانتظار الاعتماد النهائي",
    payment: { id: `${id}-pay`, label: "تسجيل لاعب", amount: 15, status: "submitted", reference_number: "TR-100" },
    actions: [
        { to: "approved", label: "اعتماد نهائي", needsReason: false },
        { to: "awaiting_payment", label: "ردّ الإيصال للسداد", kind: "return_receipt", needsReason: false },
        { to: "cancelled", label: "إلغاء الطلب", needsReason: false },
    ],
});

const renderPage = () =>
    render(
        <MantineProvider theme={{ dir: "rtl" }}>
            <Tracking />
        </MantineProvider>
    );

const openTrack = async () =>
    fireEvent.click(await screen.findByRole("button", { name: "فتح المسار" }));

// القوائم في Mantine v6 تختار على mousedown لا على click، وقائمتها في بوابة
// يُعلّمها الـfocus trap بـaria-hidden — فتُطلب بـhidden: true.
const pick = async (input: HTMLElement, label: string) => {
    await userEvent.click(input);
    fireEvent.mouseDown(await screen.findByRole("option", { name: label, hidden: true }));
};

beforeEach(() => {
    routerQuery.current = {};
    vi.clearAllMocks();
    h.cardResult = { data: undefined };
    h.flowsResult = { data: { myRequestFlows: [flow(), atTeam] }, loading: false };
    h.flowResult = { data: { requestFlow: flow({
        events: [{ id: "e1", stage: "submitted", label: "مقدم من الفريق", note: null, actor: "team", createdAt: "2026-10-28 09:10" }],
    }) }, loading: false };
});

describe("لوحة مسار الطلبات (النادي)", () => {
    it("ومن «الطلبات» تفتح على نوع طلبها", async () => {
        routerQuery.current = { type: "team_registration" };
        renderPage();
        await waitFor(() => {
            const asked = h.getFlows.mock.calls.map((call: any) => call[0].variables);
            expect(asked).toContainEqual({ request_type: "team_registration" });
        });
    });

    it("تفتح على ما ينتظر قرار النادي", async () => {
        renderPage();

        expect(await screen.findByText("1 بانتظار قرارك")).toBeInTheDocument();
        expect(screen.getByText("سالم بن محمد الهنائي")).toBeInTheDocument();
        // ما ينتظر سداد الفريق ليس في ملعب النادي.
        expect(screen.queryByText("خالد بن سيف")).not.toBeInTheDocument();
    });

    it("وتُظهر ما هو عند الفريق حين يُطلب، بمطالبته", async () => {
        renderPage();
        fireEvent.click(await screen.findByText("عند الفريق"));

        expect(await screen.findByText("خالد بن سيف")).toBeInTheDocument();
        expect(screen.getByText(/رسوم انتقال لاعب: 50 ر.ع/)).toBeInTheDocument();
    });

    it("وترشّح بنوع الطلب من الخادم لا في الذاكرة", async () => {
        renderPage();
        await waitFor(() => expect(h.getFlows).toHaveBeenCalled());
        h.getFlows.mockClear();

        await pick(screen.getByPlaceholderText("كل الأنواع"), "إعارة لاعب");

        await waitFor(() => expect(h.getFlows).toHaveBeenCalled());
        expect(h.getFlows.mock.calls[0][0].variables).toEqual({ request_type: "loan" });
    });

    it("والرفض لا يمرّ بلا سبب", async () => {
        renderPage();
        await openTrack();
        fireEvent.click(await screen.findByRole("button", { name: "رفض مبدئي (مع السبب)" }));

        const confirm = await screen.findByRole("button", { name: /تأكيد رفض مبدئي/ });
        expect(h.advance).not.toHaveBeenCalled();
        // زرٌّ معطّل أصدق من رفض يعود من الخادم.
        expect(confirm).toBeDisabled();

        fireEvent.change(screen.getByLabelText(/سبب القرار/), {
            target: { value: "شهادة إخلاء الطرف ناقصة" },
        });
        expect(confirm).not.toBeDisabled();
        fireEvent.click(confirm);

        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({
            id: "flow-1", to: "rejected_initial", reason: "شهادة إخلاء الطرف ناقصة",
        });
    });

    // فيديو العميل 2026-11-18: «أنا لما أفتح المسار… من دون ما أشوف الملف بتاعه».
    it("ويعرض ملف الطلب قبل القبول المبدئي، وما لم يُرفق منه", async () => {
        h.flowResult = { data: { requestFlow: flow({
            request_type: "member_registration", request_label: "تسجيل عضو جديد",
            entity_type: "assembly", entity_id: "member-1", subject: "يونس عبدالله الهنائي",
            events: [],
            file: {
                photo: null,
                fields: [
                    { label: "الرقم المدني", value: "12345678" },
                    { label: "رقم الهاتف", value: "+96899112233" },
                ],
                documents: [{ label: "البطاقة المدنية — الوجه الأمامي", file: "front.jpg", kind: "image" }],
                missing: ["البطاقة المدنية — الوجه الخلفي", "الصورة الشخصية"],
            },
        }) }, loading: false };
        renderPage();
        await openTrack();

        expect(await screen.findByText("ملف الطلب")).toBeInTheDocument();
        expect(screen.getByText("12345678")).toBeInTheDocument();
        expect(screen.getByText("+96899112233")).toBeInTheDocument();
        // المستند يُفتح بحجمه من الخادم.
        const front = screen.getByText("البطاقة المدنية — الوجه الأمامي").closest("a");
        expect(front?.getAttribute("href")).toMatch(/\/images\/front\.jpg$/);
        expect(front?.getAttribute("target")).toBe("_blank");
        // وما لم يُرفق مسمّى — في الملف، وعند زرّ القبول.
        expect(screen.getByText("لم يُرفق مع الطلب")).toBeInTheDocument();
        expect(screen.getByText(/لم يُرفق: البطاقة المدنية — الوجه الخلفي، الصورة الشخصية/)).toBeInTheDocument();
        // والقرار للنادي: الزرّ باقٍ.
        expect(screen.getByRole("button", { name: "قبول مبدئي" })).toBeInTheDocument();
    });

    it("والملف المكتمل لا يُنبَّه عليه", async () => {
        h.flowResult = { data: { requestFlow: flow({
            events: [],
            file: { photo: "p.png", fields: [{ label: "الاسم", value: "سالم" }], documents: [], missing: [] },
        }) }, loading: false };
        renderPage();
        await openTrack();

        expect(await screen.findByText("ملف الطلب")).toBeInTheDocument();
        expect(screen.queryByText("لم يُرفق مع الطلب")).not.toBeInTheDocument();
        expect(screen.queryByText(/لم يُرفق:/)).not.toBeInTheDocument();
    });

    it("والقبول المبدئي يمرّ بضغطة، ويُحدِّث اللوحة بعده", async () => {
        h.advance.mockImplementation((opts: any) => opts.onCompleted({
            advanceRequestFlow: { ok: true, code: null, message: "الطلب الآن: مقبول مبدئياً" },
        }));
        renderPage();
        await waitFor(() => expect(h.getFlows).toHaveBeenCalled());
        h.getFlows.mockClear();

        await openTrack();
        fireEvent.click(await screen.findByRole("button", { name: "قبول مبدئي" }));

        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({
            id: "flow-1", to: "club_processing", reason: null,
        });
        // القرار يغيّر اللوحة، فتُقرأ من الخادم لا من المخزن.
        await waitFor(() => expect(h.getFlows).toHaveBeenCalled());
    });

    it("والرسوم بعد القبول المبدئي: المبلغ مقترحٌ من سعر النادي، ولا زرّ اعتماد يتخطّاها", async () => {
        h.flowResult = { data: { requestFlow: { ...atFee, events: [] } }, loading: false };
        renderPage();
        await openTrack();

        expect(await screen.findByText("رسوم إعارة لاعب")).toBeInTheDocument();
        expect(screen.getByDisplayValue("25.00")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "اعتماد نهائي" })).not.toBeInTheDocument();
        // المطالبة والإعفاء في لوحة الرسوم، لا مكرّرةً بين أزرار الخط.
        expect(screen.getAllByRole("button", { name: /إعفاء من الرسوم/ })).toHaveLength(1);

        fireEvent.click(screen.getByRole("button", { name: /مطالبة الفريق بـ/ }));
        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({
            id: "flow-3", to: "awaiting_payment", reason: null, amount: 25,
        });
    });

    it("والإعفاء لا يمرّ بلا سبب يُكتب في الخط", async () => {
        h.flowResult = { data: { requestFlow: { ...atFee, events: [] } }, loading: false };
        renderPage();
        await openTrack();

        fireEvent.click(await screen.findByRole("button", { name: "إعفاء من الرسوم" }));
        const confirm = await screen.findByRole("button", { name: "تأكيد الإعفاء" });
        expect(confirm).toBeDisabled();

        fireEvent.click(screen.getByText("إعارة مجانية"));
        expect(confirm).not.toBeDisabled();
        fireEvent.click(confirm);

        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({
            id: "flow-3", to: "paid_review", reason: "إعارة مجانية", amount: null,
        });
    });

    // القبول المبدئي يطالب تلقائياً بسعر النادي (2026-12-27)، فيبقى الإعفاء ممكناً بعد المطالبة.
    it("والإعفاء بعد المطالبة من لوحة المطالبة نفسها، والمطالبة ظاهرة", async () => {
        h.flowResult = { data: { requestFlow: { ...flow({
            id: "flow-9", stage: "awaiting_payment", label: "بانتظار سداد الرسوم", actor: "team",
            payment: { id: "pay-9", label: "رسوم العضوية", amount: 5, status: "waiting" },
            actions: [
                { to: "paid_review", label: "إعفاء من الرسوم", kind: "waive", needsAmount: false, needsReason: true },
                { to: "rejected_final", label: "رفض نهائي (مع السبب)", needsReason: true },
                { to: "cancelled", label: "إلغاء الطلب", needsReason: false },
            ],
        }), events: [] } }, loading: false };
        renderPage();
        await openTrack();

        expect(await screen.findByText("رسوم العضوية: 5 ر.ع")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "إعفاء من الرسوم" }));
        const confirm = await screen.findByRole("button", { name: "تأكيد الإعفاء" });
        expect(confirm).toBeDisabled();
        fireEvent.change(screen.getByLabelText(/سبب الإعفاء/), { target: { value: "عضو شرف" } });
        fireEvent.click(confirm);
        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({ id: "flow-9", to: "paid_review", reason: "عضو شرف", amount: null });
    });

    // «إرجاع» و«إلغاء» و«رفض نهائي» يقول كلٌّ ما يفعله قبل الضغط (2026-12-27).
    it("والإرجاع للفريق يقول ما يفعله، ولا يمرّ بلا سبب", async () => {
        h.flowResult = { data: { requestFlow: { ...flow({
            id: "flow-r", stage: "club_processing", label: "مقبول مبدئياً",
            actions: [
                { to: "rejected_initial", label: "إرجاع للفريق للتعديل", kind: "return_to_team", needsReason: true, hint: "يعود الطلب إلى الفريق ليعدّله ويعيد إرساله، وتُسحب مطالبته غير المسددة" },
                { to: "cancelled", label: "إلغاء الطلب", needsReason: false, hint: "يُغلق الطلب نهائياً" },
            ],
        }), events: [] } }, loading: false };
        renderPage();
        await openTrack();
        expect(await screen.findByText("«إلغاء الطلب»: يُغلق الطلب نهائياً")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "إرجاع للفريق للتعديل" }));
        expect(screen.getByText("يعود الطلب إلى الفريق ليعدّله ويعيد إرساله، وتُسحب مطالبته غير المسددة")).toBeInTheDocument();
        const confirm = screen.getByRole("button", { name: "تأكيد إرجاع للفريق للتعديل" });
        expect(confirm).toBeDisabled();
        fireEvent.change(screen.getByLabelText(/سبب القرار/), { target: { value: "صورة الاستمارة غير واضحة" } });
        fireEvent.click(confirm);
        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toMatchObject({ id: "flow-r", to: "rejected_initial", reason: "صورة الاستمارة غير واضحة" });
    });

    it("والملغى يُعاد فتحه بسبب", async () => {
        h.flowResult = { data: { requestFlow: { ...flow({
            id: "flow-c", stage: "cancelled", label: "ملغي", done: true, actor: null,
            actions: [{ to: "submitted", label: "إعادة فتح الطلب", kind: "reopen", needsReason: true, hint: "يعود الطلب «مقدّماً» بانتظار مراجعتك المبدئية، ويُبلَّغ الفريق" }],
        }), events: [] } }, loading: false };
        renderPage();
        await openTrack();
        fireEvent.click(await screen.findByRole("button", { name: "إعادة فتح الطلب" }));
        fireEvent.change(screen.getByLabelText(/سبب القرار/), { target: { value: "أُلغي خطأً" } });
        fireEvent.click(screen.getByRole("button", { name: "تأكيد إعادة فتح الطلب" }));
        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toMatchObject({ id: "flow-c", to: "submitted", reason: "أُلغي خطأً" });
    });

    it("وما سُدّد يُعتمد معاً — موسم المسابقات", async () => {
        h.flowsResult = { data: { myRequestFlows: [paid("p1", "محمد"), paid("p2", "معاوية"), atTeam] }, loading: false };
        h.advance.mockResolvedValue({ data: { advanceRequestFlow: { ok: true } } });
        renderPage();

        // اختيار الكل، ثم اعتماد ما سُدّد.
        fireEvent.click(await screen.findByLabelText("تحديد كل الظاهر مما يقبل قراراً جماعياً (2)"));
        fireEvent.click(await screen.findByRole("button", { name: "اعتماد نهائي (2)" }));

        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(2));
        expect(h.advance.mock.calls.map((call: any) => call[0].variables)).toEqual([
            { id: "p1", to: "approved" }, { id: "p2", to: "approved" },
        ]);
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith("اعتُمد 2 طلبات نهائياً"));
    });

    it("وملف Excel بخمسين لاعباً: مطالبةٌ بالسعر المعلن معاً، وما لا سعر له لا يُخترع له مبلغ", async () => {
        const unpriced = { ...atFee, id: "flow-4", entity_id: "transfer-4", subject: "يوسف", suggestedAmount: null };
        h.flowsResult = { data: { myRequestFlows: [atFee, unpriced] }, loading: false };
        h.advance.mockResolvedValue({ data: { advanceRequestFlow: { ok: true } } });
        renderPage();

        fireEvent.click(await screen.findByLabelText("تحديد كل الظاهر مما يقبل قراراً جماعياً (2)"));
        expect(screen.getByText(/1 طلب بلا سعر معلن/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "مطالبة بالسعر المعلن (1)" }));

        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({ id: "flow-3", to: "awaiting_payment", amount: 25 });
    });

    it("والإعفاء الجماعي بسببٍ واحد، ولا يمرّ بلا سبب", async () => {
        const second = { ...atFee, id: "flow-5", entity_id: "transfer-5", subject: "سعيد" };
        h.flowsResult = { data: { myRequestFlows: [atFee, second] }, loading: false };
        h.advance.mockResolvedValue({ data: { advanceRequestFlow: { ok: true } } });
        renderPage();

        fireEvent.click(await screen.findByLabelText("تحديد كل الظاهر مما يقبل قراراً جماعياً (2)"));
        fireEvent.click(screen.getByRole("button", { name: "إعفاء من الرسوم (2)" }));
        const confirm = await screen.findByRole("button", { name: "تأكيد الإعفاء" });
        expect(confirm).toBeDisabled();

        fireEvent.click(screen.getByText("إعارة مجانية"));
        fireEvent.click(confirm);

        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(2));
        expect(h.advance.mock.calls.map((call: any) => call[0].variables)).toEqual([
            { id: "flow-3", to: "paid_review", reason: "إعارة مجانية" },
            { id: "flow-5", to: "paid_review", reason: "إعارة مجانية" },
        ]);
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith("أُعفي 2 طلبات من الرسوم — بانتظار اعتمادك النهائي"));
    });
});

// البحث والقبول المبدئي الجماعي (2026-12-27).
describe("البحث في مسار الطلبات، والقبول المبدئي جماعياً", () => {
    const nahda = { id: "team-n", name: "فريق النهضة" };
    const salam = { id: "team-s", name: "فريق السلام" };
    const member = (id: string, subject: string, team: any, over: any = {}) => flow({
        id, entity_id: `${id}-entity`, subject, team,
        request_type: "member_registration", request_label: "تسجيل عضو جديد", entity_type: "assembly",
        ...over,
    });
    const m1 = member("m1", "أحمد بن سالم", nahda, { suggestedAmount: 5 });
    const m2 = member("m2", "يوسف بن علي", salam, { suggestedAmount: 3 });
    const m3 = member("m3", "سعيد بن خلفان", nahda, { suggestedAmount: null });

    it("واسم الفريق على كل بطاقة", async () => {
        h.flowsResult = { data: { myRequestFlows: [m1, m2] }, loading: false };
        renderPage();
        expect(await screen.findByText("الفريق: فريق النهضة")).toBeInTheDocument();
        expect(screen.getByText("الفريق: فريق السلام")).toBeInTheDocument();
    });

    it("ويُبحث بالاسم كما يُكتب: بلا همزة، وبالتاء المربوطة هاءً، وبالفريق", async () => {
        h.flowsResult = { data: { myRequestFlows: [m1, m2] }, loading: false };
        renderPage();
        const box = await screen.findByLabelText("بحث في الطلبات");

        fireEvent.change(box, { target: { value: "احمد" } });
        expect(screen.getByText("أحمد بن سالم")).toBeInTheDocument();
        expect(screen.queryByText("يوسف بن علي")).not.toBeInTheDocument();

        fireEvent.change(box, { target: { value: "النهضه" } });
        expect(screen.getByText("أحمد بن سالم")).toBeInTheDocument();
        expect(screen.queryByText("يوسف بن علي")).not.toBeInTheDocument();

        fireEvent.change(box, { target: { value: "زياد" } });
        expect(await screen.findByText("لا طلب يطابق البحث")).toBeInTheDocument();
        // الاسم يُطابق في الذاكرة، فلا يُسأل الخادم عنه.
        expect(h.findByCard).not.toHaveBeenCalled();
    });

    it("والرقم المدني بالأرقام العربية يُسأل عنه الخادم داخل نطاق النادي", async () => {
        h.flowsResult = { data: { myRequestFlows: [m1, m2] }, loading: false };
        h.cardResult = { data: { requestFlowsByCard: ["m2"] } };
        renderPage();

        fireEvent.change(await screen.findByLabelText("بحث في الطلبات"), { target: { value: "٩٨٧٦٥٤٣٢" } });

        await waitFor(() => expect(h.findByCard).toHaveBeenCalledWith({ variables: { card: "98765432" } }));
        expect(screen.getByText("يوسف بن علي")).toBeInTheDocument();
        expect(screen.queryByText("أحمد بن سالم")).not.toBeInTheDocument();
    });

    it("والرقم المدني لا يُحمل مع القائمة", async () => {
        const { print } = await import("graphql");
        const { MyRequestFlows } = await import("../../graphql/queries/requestFlow/RequestFlow");
        expect(print(MyRequestFlows)).not.toMatch(/card/i);
    });

    it("وقائمة «الفريق» تحصر الطلبات في فريق", async () => {
        h.flowsResult = { data: { myRequestFlows: [m1, m2, m3] }, loading: false };
        renderPage();

        await pick(await screen.findByPlaceholderText("كل الفرق"), "فريق السلام");

        await waitFor(() => expect(screen.queryByText("أحمد بن سالم")).not.toBeInTheDocument());
        expect(screen.getByText("يوسف بن علي")).toBeInTheDocument();
        expect(screen.queryByText("سعيد بن خلفان")).not.toBeInTheDocument();
    });

    it("و«تحديد الكل» للظاهر وحده، وتغيير البحث يُسقط ما خفي من التحديد", async () => {
        h.flowsResult = { data: { myRequestFlows: [m1, m2, m3] }, loading: false };
        h.advance.mockResolvedValue({ data: { advanceRequestFlow: { ok: true } } });
        renderPage();
        const box = await screen.findByLabelText("بحث في الطلبات");

        fireEvent.change(box, { target: { value: "النهضة" } });
        fireEvent.click(await screen.findByLabelText("تحديد كل الظاهر مما يقبل قراراً جماعياً (2)"));
        expect(screen.getByText("2 محدّدة")).toBeInTheDocument();

        fireEvent.change(box, { target: { value: "أحمد" } });
        expect(await screen.findByText("1 محدّدة")).toBeInTheDocument();
        // وما سقط لا يعود بعودته إلى الظهور.
        fireEvent.change(box, { target: { value: "" } });
        expect(screen.getByText("1 محدّدة")).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "قبول مبدئي (1)" }));
        fireEvent.click(await screen.findByRole("button", { name: "تأكيد القبول" }));
        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({ id: "m1", to: "club_processing" });
    });

    it("والقبول المبدئي جماعياً بنافذة تقول العدد والمجموع، ولا يشمل الانتقالات", async () => {
        const transfer = flow({ id: "tr-1", entity_type: "transfer", entity_id: "transfer-9", request_type: "transfer", request_label: "انتقال لاعب", subject: "حمد بن راشد", team: salam });
        h.flowsResult = { data: { myRequestFlows: [m1, m2, m3, transfer] }, loading: false };
        h.advance.mockResolvedValue({ data: { advanceRequestFlow: { ok: true } } });
        renderPage();

        // الانتقال يمضي بسلسلة الناديين، فلا يُحدَّد مع غيره.
        fireEvent.click(await screen.findByLabelText("تحديد كل الظاهر مما يقبل قراراً جماعياً (3)"));
        fireEvent.click(screen.getByRole("button", { name: "قبول مبدئي (3)" }));

        expect(await screen.findByText(/يُطالَب فريق كلٍّ من 2 طلبات تلقائياً بسعر ناديك لنوعه — المجموع 8 ر.ع/)).toBeInTheDocument();
        expect(screen.getByText(/1 طلب بلا سعر في قائمة أسعارك/)).toBeInTheDocument();
        expect(h.advance).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole("button", { name: "تأكيد القبول" }));
        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(3));
        expect(h.advance.mock.calls.map((call: any) => call[0].variables)).toEqual([
            { id: "m1", to: "club_processing" }, { id: "m2", to: "club_processing" }, { id: "m3", to: "club_processing" },
        ]);
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith("قُبل 3 طلبات مبدئياً — وطولبت الفرق بمجموع 8 ر.ع"));
    });

    it("و«رجوع» في النافذة لا يقبل شيئاً", async () => {
        h.flowsResult = { data: { myRequestFlows: [m1, m2] }, loading: false };
        renderPage();
        fireEvent.click(await screen.findByLabelText("تحديد كل الظاهر مما يقبل قراراً جماعياً (2)"));
        fireEvent.click(screen.getByRole("button", { name: "قبول مبدئي (2)" }));
        fireEvent.click(await screen.findByRole("button", { name: "رجوع" }));
        await waitFor(() => expect(screen.queryByRole("button", { name: "تأكيد القبول" })).not.toBeInTheDocument());
        expect(h.advance).not.toHaveBeenCalled();
    });
});
