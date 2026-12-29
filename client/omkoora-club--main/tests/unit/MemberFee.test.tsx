import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// رسوم العضوية تحت 18 والسعر البديل (موظف نادٍ، 2026-12-28/29).
//
// «قبول مبدئي ومطالبة بـ 5 ر.ع» لعضوٍ عمره 16 والمفروض 2: النادي سعّر «تسجيل لاعب — تحت 18» بـ2 ولم
// يسعّر «رسوم العضوية السنوية — تحت 18»، فأُخذ سعر العضوية العام بصمت. فـ:
//   أ) «أسعار الرسوم» تقول للسطر غير المسعّر بأي سعرٍ يُطالَب الآن، وتفصل طلبات اللاعبين عن العضوية.
//   ب) درج الطلب: المبلغ يُعدَّل قبل «قبول مبدئي ومطالبة»، ويُقال إن المقترح سعرٌ بديل.
//   ج) القبول الجماعي: العدد والمبلغ بحسب السعر، وما أخذ السعر البديل — قبل التأكيد.

const h = vi.hoisted(() => ({
    getFlows: vi.fn(),
    flowsResult: { data: undefined as any, loading: false },
    getFlow: vi.fn(),
    flowResult: { data: undefined as any, loading: false },
    advance: vi.fn(),
    fees: [] as any[],
}));

vi.mock("next/router", () => ({ useRouter: () => ({ query: {}, pathname: "/tracking", replace: vi.fn() }) }));
vi.mock("../../graphql", () => ({
    useUpdateRequestPaymentAmount: () => [vi.fn(), { loading: false }],
    useRequestEForms: () => [vi.fn(), { data: undefined }],
    useMyRequestFlows: () => [h.getFlows, h.flowsResult],
    useRequestFlow: () => [h.getFlow, h.flowResult],
    useRequestFlowStages: () => ({ data: { requestFlowStages: [] }, loading: false }),
    useAdvanceRequestFlow: () => [h.advance, { loading: false }],
    useRequestFlowsByCard: () => [vi.fn(), { data: undefined }],
    useDeleteMemberAttachment: () => [vi.fn(), { loading: false }],
    useRemoveMemberDocument: () => [vi.fn(), { loading: false }],
    useAllTeams: () => [vi.fn(), { data: { allTeam: [] } }],
    useUpdateTransfer: () => [vi.fn(), { loading: false }],
    useClubFees: () => [vi.fn(), { data: { clubFees: h.fees }, loading: false }],
    useSaveClubFee: () => [vi.fn(), { loading: false }],
}));
vi.mock("../../store/useStore", () => ({
    default: (selector: any) => selector({ userData: { person: { clubManagement: { club: { id: "club-1" } } } } }),
}));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); open = vi.fn(); } }));

import Tracking from "../../pages/tracking";
import Fees from "../../pages/fees";
import { RequestTrackDrawer } from "../../components/RequestTrack/RequestTrackDrawer";
import { acceptAmountNote, acceptSummary } from "../../lib/helpers/requestFlow";
import { feeLine, groupsOf } from "../../lib/helpers/feeList";

const show = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);

const UNDER18 = "رسوم العضوية السنوية — تحت 18 سنة";
const GENERAL = "رسوم العضوية السنوية";
const member = (id: string, over: any = {}) => ({
    id, entity_id: `${id}-entity`, subject: `عضو ${id}`, team: { id: "team-1", name: "فريق" },
    request_type: "member_registration", request_label: "تسجيل عضو جديد", entity_type: "assembly",
    side: "club", stage: "submitted", label: "مقدم من الفريق", actor: "club", done: false, payment: null,
    suggestedAmount: 5, suggestedFeeLabel: GENERAL, suggestedFallback: null,
    actions: [
        { to: "club_processing", label: "قبول مبدئي ومطالبة بـ 5 ر.ع", needsReason: false },
        { to: "rejected_initial", label: "رفض مبدئي (مع السبب)", needsReason: true },
    ],
    ...over,
});
// قاصرٌ في نادٍ لم يسعّر «تحت 18»: المقترح 5 من سعر العضوية العام.
const minor = (id: string) => member(id, { suggestedAmount: 5, suggestedFeeLabel: UNDER18, suggestedFallback: GENERAL });
// قاصرٌ في نادٍ سعّر «تحت 18» بـ2.
const pricedMinor = (id: string) => member(id, { suggestedAmount: 2, suggestedFeeLabel: UNDER18, suggestedFallback: null });

beforeEach(() => {
    vi.clearAllMocks();
    h.fees = [];
    h.flowsResult = { data: { myRequestFlows: [] }, loading: false };
    h.flowResult = { data: undefined, loading: false };
});

describe("أ) أسعار الرسوم", () => {
    const FEES = [
        { id: "f1", fee_type: "player_registration_under18", label: "تسجيل لاعب — تحت 18 سنة", amount: 2, active: true, fallbackLabel: null, fallbackAmount: null },
        { id: "f2", fee_type: "member_registration", label: GENERAL, amount: 5, active: true, fallbackLabel: null, fallbackAmount: null },
        { id: null, fee_type: "member_registration_under18", label: UNDER18, amount: 0, active: false, fallbackLabel: GENERAL, fallbackAmount: 5 },
        { id: null, fee_type: "team_registration", label: "انتساب فريق للنادي", amount: 0, active: false, fallbackLabel: null, fallbackAmount: null },
    ];

    it("السطر غير المسعّر يقول إنه غير مسعّر وبأي سعرٍ يُطالَب الآن — لا «لا رسوم»", () => {
        expect(feeLine(FEES[2], { amount: 0, active: false }, false)).toEqual({
            warn: true, text: `غير مسعّر — طلباته تُطالَب الآن بسعر «${GENERAL}»: 5 ر.ع. حدّد سعره هنا إن كان مختلفاً.`,
        });
        expect(feeLine({ ...FEES[2], fallbackAmount: null }, { amount: 0, active: false }, false).text)
            .toBe(`غير مسعّر — ولا سعر مفعّل لـ«${GENERAL}» أيضاً: لا مطالبة تلقائية، ويكتب ناديك المبلغ عند كل طلب.`);
        // وحين يكتب النادي سعره يعود السطر إلى ما سيُحفظ.
        expect(feeLine(FEES[2], { amount: 2, active: true }, true)).toEqual({ warn: false, text: "يُطالب الفريق بـ 2 ر.ع عند هذا الطلب" });
        expect(feeLine(FEES[3], { amount: 0, active: false }, false)).toEqual({ warn: false, text: "لا رسوم على هذا الطلب" });
    });

    it("وطلبات اللاعبين في مجموعة، والعضوية في أخرى", () => {
        expect(groupsOf(FEES).map((group) => [group.title, group.fees.map((fee: any) => fee.fee_type)])).toEqual([
            ["طلبات اللاعبين", ["player_registration_under18"]],
            ["العضوية في النادي", ["member_registration", "member_registration_under18"]],
            ["الفريق", ["team_registration"]],
        ]);
    });

    it("والصفحة تقولها", async () => {
        h.fees = FEES;
        show(<Fees />);
        expect(await screen.findByText(`غير مسعّر — طلباته تُطالَب الآن بسعر «${GENERAL}»: 5 ر.ع. حدّد سعره هنا إن كان مختلفاً.`)).toBeInTheDocument();
        expect(screen.getByText("العضوية في النادي")).toBeInTheDocument();
        expect(screen.getByText("طلبات اللاعبين")).toBeInTheDocument();
        expect(screen.getByText("عند تسجيل لاعبٍ دون 18 سنة في فريق — لا تُطلب مع العضوية.")).toBeInTheDocument();
        expect(screen.getByText("اشتراك العضوية السنوي لمن دون 18 سنة — يُطلب مع «تسجيل عضو جديد».")).toBeInTheDocument();
        // «لا رسوم» يبقى للانتساب غير المسعّر وحده، لا للعضوية تحت 18.
        expect(screen.getAllByText("لا رسوم على هذا الطلب")).toHaveLength(1);
    });
});

describe("ب) درج الطلب: المبلغ قبل «قبول مبدئي ومطالبة»", () => {
    const open = (flow: any) => {
        h.flowResult = { data: { requestFlow: { ...flow, events: [] } }, loading: false };
        show(<RequestTrackDrawer opened target={{ entity_type: "assembly", entity_id: flow.entity_id }} onClose={() => {}} />);
    };

    it("ما يُقال بجانب المبلغ", () => {
        expect(acceptAmountNote(minor("x"))).toEqual({
            warn: true,
            text: `«${UNDER18}» غير مسعّرة في ناديك — المقترح سعر «${GENERAL}» (5 ر.ع). عدّله إن شئت، أو حدّد سعرها من «أسعار الرسوم»`,
        });
        expect(acceptAmountNote(pricedMinor("x"))).toEqual({ warn: false, text: `سعر ناديك لـ«${UNDER18}»: 2 ر.ع — عدّله إن شئت` });
        expect(acceptAmountNote(member("x", { suggestedAmount: null }))?.text).toMatch(/^لم تسعّر/);
        expect(acceptAmountNote(member("x", { suggestedFeeLabel: null }))).toBeNull();
    });

    it("المقترح يملأ الحقل ويُقال إنه بديل، والمكتوب يُرسل مع القبول", async () => {
        open(minor("m1"));
        const input = await screen.findByLabelText("المبلغ المطلوب مع القبول");
        expect(Number((input as HTMLInputElement).value)).toBe(5);
        expect(screen.getByText(/غير مسعّرة في ناديك — المقترح سعر «رسوم العضوية السنوية» \(5 ر.ع\)/)).toBeInTheDocument();

        fireEvent.change(input, { target: { value: "2" } });
        fireEvent.click(await screen.findByRole("button", { name: "قبول مبدئي ومطالبة بـ 2 ر.ع" }));
        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({ id: "m1", to: "club_processing", reason: null, amount: 2 });
    });

    it("وطلبٌ مسعّر لا يُقبل بمبلغٍ فارغ: كان الخادم يطالب حينها بالمقترح", async () => {
        open(minor("m1"));
        fireEvent.change(await screen.findByLabelText("المبلغ المطلوب مع القبول"), { target: { value: "" } });
        expect(await screen.findByRole("button", { name: "قبول مبدئي" })).toBeDisabled();
    });

    it("وبلا سعرٍ أصلاً: فارغاً يُقبل بلا مطالبة كما كان", async () => {
        open(member("m3", { suggestedAmount: null, actions: [{ to: "club_processing", label: "قبول مبدئي", needsReason: false }] }));
        const button = await screen.findByRole("button", { name: "قبول مبدئي" });
        expect(button).not.toBeDisabled();
        fireEvent.click(button);
        await waitFor(() => expect(h.advance).toHaveBeenCalledTimes(1));
        expect(h.advance.mock.calls[0][0].variables).toEqual({ id: "m3", to: "club_processing", reason: null });
    });
});

describe("ج) القبول الجماعي: بحسب السعر، والسعر البديل قبل التأكيد", () => {
    it("الملخّص", () => {
        const summary = acceptSummary([minor("a"), minor("b"), pricedMinor("c"), member("d"), member("e", { suggestedAmount: null })]);
        expect(summary).toEqual({
            count: 5, billed: 4, unbilled: 1, total: 17,
            groups: [{ amount: 2, count: 1, fallback: 0 }, { amount: 5, count: 3, fallback: 2 }],
            fallback: [{ feeLabel: UNDER18, fallbackLabel: GENERAL, count: 2 }],
        });
    });

    it("والنافذة تقوله قبل الضغط", async () => {
        h.flowsResult = { data: { myRequestFlows: [minor("a"), minor("b"), pricedMinor("c"), member("d")] }, loading: false };
        h.advance.mockResolvedValue({ data: { advanceRequestFlow: { ok: true } } });
        show(<Tracking />);
        fireEvent.click(await screen.findByLabelText("تحديد كل الظاهر مما يقبل قراراً جماعياً (4)"));
        fireEvent.click(screen.getByRole("button", { name: "قبول مبدئي (4)" }));

        expect(await screen.findByText("1 طلب بـ 2 ر.ع")).toBeInTheDocument();
        expect(screen.getByText("3 طلبات بـ 5 ر.ع (منها 2 بالسعر البديل)")).toBeInTheDocument();
        expect(screen.getByText(/2 طلبات بسعر «رسوم العضوية السنوية» لأن «رسوم العضوية السنوية — تحت 18 سنة» غير مسعّرة في ناديك/)).toBeInTheDocument();
        expect(screen.getByRole("link", { name: "أسعار الرسوم" })).toHaveAttribute("href", "/fees");
        expect(h.advance).not.toHaveBeenCalled();
    });
});
