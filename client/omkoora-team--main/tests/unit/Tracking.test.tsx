import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// تتبّع الطلبات من جانب الفريق.
//
// الصفحة تفتح على ما ينتظر الفريق نفسه، والدرج يقرأ الخط ويُكمل ما بقي —
// والأزرار من صلاحية الخادم لا من تخمين الواجهة.

const h = vi.hoisted(() => ({
    getFlows: vi.fn(),
    flowsResult: { data: undefined as any, loading: false },
    getFlow: vi.fn(),
    flowResult: { data: undefined as any, loading: false },
    advance: vi.fn(),
    deleteAttachment: vi.fn(),
    removeDocument: vi.fn(),
    submitReceipt: vi.fn(),
    online: undefined as any,
    startOnline: vi.fn(),
    push: vi.fn(),
    notyfError: vi.fn(),
    notyfSuccess: vi.fn(),
    getAssembly: vi.fn(),
    assemblyResult: { data: undefined as any },
}));

const STAGES = [
    { stage: "draft", label: "مسودة", also: null, actor: "team", done: false },
    { stage: "submitted", label: "مقدم من الفريق", also: "بانتظار المراجعة المبدئية من النادي", actor: "club", done: false },
    { stage: "rejected_initial", label: "مرفوض مبدئياً — يتطلب المعالجة", also: null, actor: "team", done: false },
    { stage: "club_processing", label: "مقبول مبدئياً", also: "قيد استكمال إجراءات النادي", actor: "club", done: false },
    { stage: "awaiting_payment", label: "بانتظار سداد الرسوم", also: null, actor: "team", done: false },
    { stage: "paid_review", label: "تم السداد — بانتظار مراجعة النادي", also: "بانتظار الاعتماد النهائي", actor: "club", done: false },
    { stage: "approved", label: "معتمد نهائياً", also: null, actor: null, done: true },
    { stage: "rejected_final", label: "مرفوض نهائياً", also: null, actor: null, done: true },
    { stage: "cancelled", label: "ملغي", also: null, actor: null, done: true },
];

vi.mock("../../graphql", () => ({
    // استمارة الطلب الموقّعة في الدرج: بلا استمارة هنا، فلا تظهر (EForms.test.tsx يختبرها).
    useRequestEForms: () => [vi.fn(), { data: undefined }],
    useMyRequestFlows: () => [h.getFlows, h.flowsResult],
    useRequestFlow: () => [h.getFlow, h.flowResult],
    useRequestFlowStages: () => ({ data: { requestFlowStages: STAGES }, loading: false }),
    useAdvanceRequestFlow: () => [h.advance, { loading: false }],
    useDeleteMemberAttachment: () => [h.deleteAttachment, { loading: false }],
    useRemoveMemberDocument: () => [h.removeDocument, { loading: false }],
    useSubmitPaymentReceipt: () => [h.submitReceipt, { loading: false }],
    useOnlinePaymentAvailable: () => ({ data: h.online }),
    useStartOnlinePayment: () => [h.startOnline, { loading: false }],
    // نافذة تعديل العضو، تُركَّب حين يُضغط «تعديل» في الدرج.
    useAssembly: () => [h.getAssembly, h.assemblyResult],
    useUpdateAssembly: () => [vi.fn()],
    useAddAssembly: () => [vi.fn()],
    useMemberAttachmentRequirements: () => ({ data: { memberAttachmentRequirements: [] } }),
    AllAssembly: {},
}));

vi.mock("next/router", () => ({ useRouter: () => ({ push: h.push }) }));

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
    side: "team",
    stage: "awaiting_payment",
    label: "بانتظار سداد الرسوم",
    also: null,
    actor: "team",
    done: false,
    reason: null,
    createdAt: "2026-10-28",
    payment: { id: "pay-1", label: "تسجيل لاعب", amount: 15, status: "waiting" },
    actions: [{ to: "cancelled", label: "إلغاء الطلب", needsReason: false }],
    ...over,
});

const atClub = flow({
    id: "flow-2", entity_id: "player-2", subject: "خالد بن سيف",
    stage: "submitted", label: "مقدم من الفريق",
    also: "بانتظار المراجعة المبدئية من النادي", actor: "club", payment: null,
});

const closed = flow({
    id: "flow-3", entity_id: "player-3", subject: "ناصر بن علي",
    stage: "approved", label: "معتمد نهائياً", actor: null, done: true, payment: null, actions: [],
});

const renderPage = () =>
    render(
        <MantineProvider theme={{ dir: "rtl" }}>
            <Tracking />
        </MantineProvider>
    );

beforeEach(() => {
    vi.clearAllMocks();
    h.flowsResult = { data: { myRequestFlows: [flow(), atClub, closed] }, loading: false };
    h.flowResult = { data: undefined, loading: false };
    h.assemblyResult = { data: undefined };
});

describe("صفحة تتبّع الطلبات (الفريق)", () => {
    it("تفتح على ما ينتظر الفريق وحده", async () => {
        renderPage();

        expect(await screen.findByText("1 بانتظارك")).toBeInTheDocument();
        expect(screen.getByText("سالم بن محمد الهنائي")).toBeInTheDocument();
        // ما هو عند النادي وما انتهى ليسا عمل الفريق الآن.
        expect(screen.queryByText("خالد بن سيف")).not.toBeInTheDocument();
        expect(screen.queryByText("ناصر بن علي")).not.toBeInTheDocument();
    });

    it("وتُظهر ما عند النادي حين يُطلب", async () => {
        renderPage();
        fireEvent.click(await screen.findByText("عند النادي"));

        expect(await screen.findByText("خالد بن سيف")).toBeInTheDocument();
        expect(screen.getByText("بانتظار المراجعة المبدئية من النادي")).toBeInTheDocument();
    });

    it("وتعرض سبب الرفض في السطر لا في الدرج وحده", async () => {
        h.flowsResult = {
            data: {
                myRequestFlows: [flow({
                    stage: "rejected_initial",
                    label: "مرفوض مبدئياً — يتطلب المعالجة",
                    reason: "صورة البطاقة غير واضحة",
                    payment: null,
                })],
            },
            loading: false,
        };
        renderPage();

        expect(await screen.findByText("السبب: صورة البطاقة غير واضحة")).toBeInTheDocument();
    });

    it("و«سدّد الرسوم» يفتح الطلب نفسه، والإيصال يُرفع فيه", async () => {
        // «ليش ما سوّيت المدفوعات في نفس مسار الطلب؟» (العميل).
        h.flowResult = {
            data: { requestFlow: flow({ events: [{ id: "e1", stage: "awaiting_payment", label: "بانتظار سداد الرسوم", note: null, actor: "club", createdAt: "2026-10-28 11:00" }] }) },
            loading: false,
        };
        h.submitReceipt.mockImplementation((opts: any) => opts.onCompleted({ submitPaymentReceipt: { status: true } }));
        renderPage();

        expect(await screen.findByText(/رسوم تسجيل لاعب: 15 ر.ع/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: /سدّد الرسوم/ }));
        expect(h.push).not.toHaveBeenCalled();

        expect(await screen.findByText("سداد رسوم تسجيل لاعب")).toBeInTheDocument();
        const send = screen.getByRole("button", { name: "رفع الإيصال" });
        expect(send).toBeDisabled();

        fireEvent.change(screen.getByLabelText(/الرقم المرجعي للتحويل/), { target: { value: "TR-778" } });
        const file = new File(["receipt"], "receipt.png", { type: "image/png" });
        const input = document.querySelector('input[type="file"]') as HTMLInputElement;
        fireEvent.change(input, { target: { files: [file] } });

        await waitFor(() => expect(send).not.toBeDisabled());
        fireEvent.click(send);

        await waitFor(() => expect(h.submitReceipt).toHaveBeenCalledTimes(1));
        expect(h.submitReceipt.mock.calls[0][0].variables).toMatchObject({ id: "pay-1", reference_number: "TR-778" });
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith("رُفع الإيصال — الطلب بانتظار مراجعة النادي"));
    });

    it("و«ادفع إلكترونياً» في الدرج نفسه حين يُفعَّل", async () => {
        h.online = { onlinePaymentAvailable: true };
        h.flowResult = { data: { requestFlow: flow({ events: [] }) }, loading: false };
        h.startOnline.mockImplementation((opts: any) => opts.onCompleted({
            startOnlinePayment: { id: "tx-1", checkout_url: "https://om.checkout.paymob.com/?x=1" },
        }));
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: /سدّد الرسوم/ }));
        fireEvent.click(await screen.findByRole("button", { name: "ادفع إلكترونياً" }));

        expect(h.startOnline.mock.calls[0][0].variables).toEqual({ idPayment: "pay-1" });
        expect(h.push).toHaveBeenCalledWith("https://om.checkout.paymob.com/?x=1");
        h.online = undefined;
    });

    it("والدرج يقرأ الخط بترتيبه ثم يُكمل ما بقي", async () => {
        h.flowResult = {
            data: {
                requestFlow: flow({
                    stage: "club_processing",
                    label: "مقبول مبدئياً",
                    also: "قيد استكمال إجراءات النادي",
                    actor: "club",
                    payment: null,
                    events: [
                        { id: "e1", stage: "submitted", label: "مقدم من الفريق", note: null, actor: "team", createdAt: "2026-10-28 09:10" },
                        { id: "e2", stage: "rejected_initial", label: "مرفوض مبدئياً — يتطلب المعالجة", note: "صورة البطاقة غير واضحة", actor: "club", createdAt: "2026-10-28 09:30" },
                        { id: "e3", stage: "submitted", label: "مقدم من الفريق", note: null, actor: "team", createdAt: "2026-10-28 10:00" },
                        { id: "e4", stage: "club_processing", label: "مقبول مبدئياً", note: null, actor: "club", createdAt: "2026-10-28 10:20" },
                    ],
                    actions: [],
                }),
            },
            loading: false,
        };
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "تتبّع الطلب" }));

        expect(await screen.findByText("صورة البطاقة غير واضحة")).toBeInTheDocument();

        const line = document.body.textContent || "";
        // ما مرّ بترتيبه: قُدّم، فرُفض، فأُعيد، فقُبل — ثم ما بقي بعده.
        expect(line.indexOf("09:10")).toBeLessThan(line.indexOf("09:30"));
        expect(line.indexOf("09:30")).toBeLessThan(line.indexOf("10:20"));
        expect(line.indexOf("10:20")).toBeLessThan(line.indexOf("معتمد نهائياً"));
        // والسداد من الطريق دائماً: يُرى ما بقي منه قبل الاعتماد (آخر ذكرٍ له
        // هو بقية الخط في الدرج؛ ما قبله سطر القائمة خلفه).
        const fee = line.lastIndexOf("بانتظار سداد الرسوم");
        expect(line.indexOf("10:20")).toBeLessThan(fee);
        expect(fee).toBeLessThan(line.lastIndexOf("معتمد نهائياً"));
    });

    it("ولا يرسم الدرج زراً لم يأذن به الخادم", async () => {
        h.flowResult = {
            data: {
                requestFlow: flow({
                    events: [{ id: "e1", stage: "awaiting_payment", label: "بانتظار سداد الرسوم", note: null, actor: "club", createdAt: "2026-10-28 11:00" }],
                    // الخادم لم يأذن للفريق بإعلان سداده: السداد يُسجَّل بالإيصال.
                    actions: [{ to: "cancelled", label: "إلغاء الطلب", needsReason: false }],
                }),
            },
            loading: false,
        };
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "تتبّع الطلب" }));

        expect(await screen.findByRole("button", { name: "إلغاء الطلب" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /تأكيد السداد/ })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /اعتماد نهائي/ })).not.toBeInTheDocument();
    });

    it("والإلغاء لا يمرّ بضغطة واحدة", async () => {
        h.flowResult = {
            data: {
                requestFlow: flow({
                    events: [{ id: "e1", stage: "submitted", label: "مقدم من الفريق", note: null, actor: "team", createdAt: "2026-10-28 09:10" }],
                    actions: [{ to: "cancelled", label: "إلغاء الطلب", needsReason: false }],
                }),
            },
            loading: false,
        };
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "تتبّع الطلب" }));
        fireEvent.click(await screen.findByRole("button", { name: "إلغاء الطلب" }));

        // إغلاق الطلب قرار، فيُراجَع قبل أن يُنفَّذ.
        expect(h.advance).not.toHaveBeenCalled();
        const confirm = await screen.findByRole("button", { name: /تأكيد إلغاء الطلب/ });

        fireEvent.change(screen.getByLabelText(/سبب الإلغاء/), {
            target: { value: "اللاعب سافر" },
        });
        fireEvent.click(confirm);

        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({
            id: "flow-1", to: "cancelled", reason: "اللاعب سافر",
        });
    });

    describe("«تعديل» لمقدّم الطلب في الدرج نفسه", () => {
        // «يكون هنا مقدّم الطلب… أيقونة التعديل تكون واضحة… إذا اعتُمد نهائياً
        // خلاص، التعديل يختفي» (العميل، 2026-12-01).
        const memberFlow = (over: any = {}) => flow({
            request_type: "member_registration",
            request_label: "تسجيل عضو جديد",
            entity_type: "assembly",
            entity_id: "assembly-1",
            subject: "عضو بن تجربة التجريبي",
            stage: "rejected_initial",
            label: "مرفوض مبدئياً — يتطلب المعالجة",
            reason: "الرجاء إرفاق المستندات",
            actor: "team",
            payment: null,
            events: [],
            actions: [
                { to: "submitted", label: "إعادة إرسال الطلب", needsReason: false },
                { to: "cancelled", label: "إلغاء الطلب", needsReason: false },
            ],
            ...over,
        });

        const openDrawer = async () => {
            renderPage();
            fireEvent.click((await screen.findAllByRole("button", { name: "تتبّع الطلب" }))[0]);
        };

        it("الطلب المردود يقول ما يُفعل، وزرّ التعديل بجانبه", async () => {
            h.flowsResult = { data: { myRequestFlows: [memberFlow()] }, loading: false };
            h.flowResult = { data: { requestFlow: memberFlow() }, loading: false };
            await openDrawer();

            expect(await screen.findByRole("button", { name: "تعديل البيانات والمرفقات" })).toBeInTheDocument();
            expect(screen.getByText(/ثم اضغط «إعادة إرسال الطلب»/)).toBeInTheDocument();
        });

        // ما عند النادي في تبويبه.
        const openAtClub = async () => {
            renderPage();
            fireEvent.click(await screen.findByText("عند النادي"));
            fireEvent.click((await screen.findAllByRole("button", { name: "تتبّع الطلب" }))[0]);
        };

        // طلب العضوية الذي فتحه انتقالٌ دائم بالبيانات الأساسية وحدها (2026-12-27).
        it("وما نقص من الملف يُقال «أكمل المستندات» ومن أين", async () => {
            const opened = memberFlow({
                stage: "submitted", label: "مقدم من الفريق", reason: null, actor: "club",
                actions: [{ to: "cancelled", label: "إلغاء الطلب", needsReason: false }],
                file: { photo: "p.png", fields: [], documents: [], missing: ["استمارة طلب العضوية"] },
            });
            h.flowsResult = { data: { myRequestFlows: [opened] }, loading: false };
            h.flowResult = { data: { requestFlow: opened }, loading: false };
            await openAtClub();

            expect(await screen.findByText("أكمل المستندات")).toBeInTheDocument();
            expect(screen.getByText("استمارة طلب العضوية — أرفقها من «تعديل البيانات والمرفقات»، ثم يراجع النادي الطلب.")).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "تعديل البيانات والمرفقات" })).toBeInTheDocument();
        });

        it("والملف المكتمل لا يُنبَّه عليه", async () => {
            const complete = memberFlow({ stage: "submitted", reason: null, actor: "club", file: { photo: "p.png", fields: [], documents: [], missing: [] } });
            h.flowsResult = { data: { myRequestFlows: [complete] }, loading: false };
            h.flowResult = { data: { requestFlow: complete }, loading: false };
            await openAtClub();
            expect(await screen.findByRole("button", { name: "تعديل البيانات والمرفقات" })).toBeInTheDocument();
            expect(screen.queryByText("أكمل المستندات")).toBeNull();
        });

        it("والزرّ يفتح نافذة العضو بسجلّه", async () => {
            h.flowsResult = { data: { myRequestFlows: [memberFlow()] }, loading: false };
            h.flowResult = { data: { requestFlow: memberFlow() }, loading: false };
            h.assemblyResult = {
                data: { assembly: { id: "assembly-1", first_name: "عضو", second_name: "تجربة", third_name: "أول", tribe: "التجريبي", card_number: "99000201" } },
            };
            await openDrawer();
            fireEvent.click(await screen.findByRole("button", { name: "تعديل البيانات والمرفقات" }));

            await waitFor(() => expect(h.getAssembly).toHaveBeenCalledWith(
                expect.objectContaining({ variables: { id: "assembly-1" } }),
            ));
            expect(await screen.findByText("تعديل بيانات العضو ومرفقاته")).toBeInTheDocument();
        });

        it("وللاعب: البيانات والبطاقة، والصورة، والمرفقات", async () => {
            h.flowResult = { data: { requestFlow: flow({ events: [], stage: "submitted", actor: "club" }) }, loading: false };
            await openDrawer();

            expect(await screen.findByRole("button", { name: "تعديل البيانات والبطاقة" })).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "الصورة الشخصية" })).toBeInTheDocument();
            expect(screen.getByRole("button", { name: "إضافة مرفقات" })).toBeInTheDocument();
        });

        it("ويختفي حين يُعتمد الطلب نهائياً", async () => {
            h.flowResult = {
                data: { requestFlow: memberFlow({ stage: "approved", label: "معتمد نهائياً", actor: null, done: true, reason: null, actions: [] }) },
                loading: false,
            };
            await openDrawer();

            expect(await screen.findAllByText("معتمد نهائياً")).not.toHaveLength(0);
            expect(screen.queryByRole("button", { name: "تعديل البيانات والمرفقات" })).not.toBeInTheDocument();
        });

        it("ولا يظهر لمن ليس مقدّم الطلب", async () => {
            h.flowResult = { data: { requestFlow: memberFlow({ side: "observer" }) }, loading: false };
            await openDrawer();

            expect(await screen.findByText("تتابع هذا الطلب — والقرار فيه لغيرك")).toBeInTheDocument();
            expect(screen.queryByRole("button", { name: "تعديل البيانات والمرفقات" })).not.toBeInTheDocument();
        });

        // «واجدات مرفقات معه واريد امسح منهن بس ما يرضى يمتسح» (العميل، 2026-12-09).
        const withFiles = (over: any = {}) => memberFlow({
            file: {
                photo: null, fields: [], missing: [],
                documents: [
                    { label: "استمارة طلب العضوية", file: "form.pdf", kind: "file", id: null },
                    { label: "شهادة الميلاد", file: "birth-1.jpg", kind: "image", id: "att-1" },
                    { label: "شهادة الميلاد", file: "birth-2.jpg", kind: "image", id: "att-2" },
                ],
            },
            ...over,
        });

        it("المرفق المكرّر يُحذف من الملف نفسه بعد التأكيد", async () => {
            h.flowResult = { data: { requestFlow: withFiles() }, loading: false };
            const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
            await openDrawer();

            const buttons = await screen.findAllByRole("button", { name: "حذف شهادة الميلاد" });
            // الاستمارة نفسها لا تُحذف من هنا — المرفقات الأخرى وحدها.
            expect(buttons).toHaveLength(2);
            fireEvent.click(buttons[1]);

            expect(confirm).toHaveBeenCalled();
            expect(h.deleteAttachment).toHaveBeenCalledWith(expect.objectContaining({ variables: { id: "att-2" } }));
            confirm.mockRestore();
        });

        it("وصورة البطاقة المدنية القديمة تُحذف من سجلّ العضو (2026-12-10)", async () => {
            h.flowResult = {
                data: { requestFlow: withFiles({ file: { photo: null, fields: [], missing: [], documents: [
                    { label: "البطاقة المدنية — الوجه الأمامي", file: "front.jpg", kind: "image", id: null, field: "nationalID" },
                    { label: "الصورة الشخصية", file: "p.jpg", kind: "image", id: null, field: null },
                ] } }) },
                loading: false,
            };
            const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
            await openDrawer();

            fireEvent.click(await screen.findByRole("button", { name: "حذف البطاقة المدنية — الوجه الأمامي" }));
            expect(h.removeDocument).toHaveBeenCalledWith(expect.objectContaining({
                variables: { idAssembly: "assembly-1", field: "nationalID" },
            }));
            // الصورة الشخصية من شروط الطلب: لا تُحذف من هنا.
            expect(screen.queryByRole("button", { name: "حذف الصورة الشخصية" })).not.toBeInTheDocument();
            confirm.mockRestore();
        });

        it("ولا حذف بعد الاعتماد النهائي، ولا لغير مقدّم الطلب", async () => {
            h.flowResult = {
                data: { requestFlow: withFiles({ stage: "approved", label: "معتمد نهائياً", actor: null, done: true, reason: null, actions: [] }) },
                loading: false,
            };
            await openDrawer();
            expect(await screen.findAllByText("شهادة الميلاد")).toHaveLength(2);
            expect(screen.queryByRole("button", { name: "حذف شهادة الميلاد" })).not.toBeInTheDocument();
        });
    });

    it("ويُعرض رفض الخادم بنصّه", async () => {
        h.flowResult = {
            data: {
                requestFlow: flow({
                    events: [{ id: "e1", stage: "submitted", label: "مقدم من الفريق", note: null, actor: "team", createdAt: "2026-10-28 09:10" }],
                    actions: [{ to: "cancelled", label: "إلغاء الطلب", needsReason: false }],
                }),
            },
            loading: false,
        };
        h.advance.mockImplementation((opts: any) => opts.onCompleted({
            advanceRequestFlow: { ok: false, code: "FLOW_CLOSED", message: "الطلب معتمد نهائياً ولا يقبل إجراءً جديداً" },
        }));
        renderPage();
        fireEvent.click(await screen.findByRole("button", { name: "تتبّع الطلب" }));
        fireEvent.click(await screen.findByRole("button", { name: "إلغاء الطلب" }));
        fireEvent.click(await screen.findByRole("button", { name: /تأكيد إلغاء الطلب/ }));

        await waitFor(() => expect(h.notyfError)
            .toHaveBeenCalledWith("الطلب معتمد نهائياً ولا يقبل إجراءً جديداً"));
    });
});
