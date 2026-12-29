import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// البحث في «مسار الطلبات» يقول أين الطلب (موظف نادٍ، 2026-12-28/29).
//
// «طلبٌ أرسله الفريق ولا يظهر في مسار الطلبات»: الصفحة تفتح على «بانتظار قرارك» والبحث داخل التبويب
// وحده، فطلبٌ عند الفريق أو منتهٍ لا يُوجد منه. الآن يُقال في أيّ تبويبٍ هو، بزرٍّ ينقل إليه.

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

const show = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);
const flow = (id: string, subject: string, over: any = {}) => ({
    id, entity_id: `${id}-entity`, subject, team: { id: "team-1", name: "فريق" },
    request_type: "member_registration", request_label: "تسجيل عضو جديد", entity_type: "assembly",
    side: "club", stage: "submitted", label: "مقدم من الفريق", actor: "club", done: false, payment: null,
    actions: [{ to: "club_processing", label: "قبول مبدئي", needsReason: false }],
    ...over,
});
// عند الفريق (بانتظار سداده)، ومنتهٍ، وآخر ينتظر قرار النادي.
const atTeam = flow("t1", "عضو عند الفريق", { stage: "awaiting_payment", label: "بانتظار سداد الرسوم", actor: "team", actions: [] });
const finished = flow("d1", "عضو منتهٍ طلبه", { stage: "approved", label: "معتمد نهائياً", actor: null, done: true, actions: [] });
const waiting = flow("m1", "عضو بانتظار قرارك");

beforeEach(() => {
    vi.clearAllMocks();
    h.flowsResult = { data: { myRequestFlows: [atTeam, finished, waiting] }, loading: false };
});

describe("البحث في «مسار الطلبات»", () => {
    it("طلبٌ في تبويبٍ آخر: يُقال أين هو، والزرّ ينقل إليه", async () => {
        show(<Tracking />);
        fireEvent.change(await screen.findByLabelText("بحث في الطلبات"), { target: { value: "عند الفريق" } });
        expect(await screen.findByText("لا يطابق البحثَ هنا — وهو في تبويبٍ آخر:")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "عند الفريق (1)" }));
        expect(await screen.findByText("عضو عند الفريق")).toBeInTheDocument();
    });

    it("والمنتهي كذلك", async () => {
        show(<Tracking />);
        fireEvent.change(await screen.findByLabelText("بحث في الطلبات"), { target: { value: "منتهٍ" } });
        expect(await screen.findByRole("button", { name: "منتهية (1)" })).toBeInTheDocument();
    });

    it("وما يطابق هنا وفي غيره: يُعرض هنا، ويُذكر الآخر", async () => {
        show(<Tracking />);
        fireEvent.change(await screen.findByLabelText("بحث في الطلبات"), { target: { value: "عضو" } });
        expect(await screen.findByText("عضو بانتظار قرارك")).toBeInTheDocument();
        expect(screen.getByText("ويطابق البحثَ في تبويبٍ آخر:")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "عند الفريق (1)" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "منتهية (1)" })).toBeInTheDocument();
    });

    it("وبلا بحث: لا شيء", async () => {
        show(<Tracking />);
        expect(await screen.findByText("عضو بانتظار قرارك")).toBeInTheDocument();
        expect(screen.queryByText(/في تبويبٍ آخر/)).not.toBeInTheDocument();
    });
});
