import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «شهادات الانتساب» عند النادي (العميل، 2026-12-20): المفوَّض يحدّد كل المنتظرة ويوقّعها برمزٍ
// واحد، والصادرة تُلغى بسببٍ مكتوب، وبيانات الإشهار الناقصة تُقال قبل التوقيع.

vi.setConfig({ testTimeout: 15_000 });

const h = vi.hoisted(() => ({
    getCertificates: vi.fn(),
    certificatesResult: { data: undefined as any, loading: false },
    getSigning: vi.fn(),
    signingResult: { data: undefined as any },
    sign: vi.fn(),
    cancel: vi.fn(),
    getOne: vi.fn(),
    getCandidates: vi.fn(),
    candidatesResult: { data: undefined as any },
    issue: vi.fn(),
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useTeamCertificates: () => [h.getCertificates, h.certificatesResult],
    useCertificateSigning: () => [h.getSigning, h.signingResult],
    useSignTeamCertificates: () => [h.sign, { loading: false }],
    useCancelTeamCertificate: () => [h.cancel, { loading: false }],
    useTeamCertificate: () => [h.getOne, { data: undefined, loading: false }],
    useClubCertificateInfo: () => [vi.fn(), { data: undefined, loading: false }],
    useCertificateCandidates: () => [h.getCandidates, h.candidatesResult],
    useIssueTeamCertificate: () => [h.issue, { loading: false }],
    useSaveClubCertificateInfo: () => [vi.fn(), { loading: false }],
}));

vi.mock("notyf", () => ({
    Notyf: class { success = h.notyfSuccess; error = h.notyfError; open = vi.fn(); },
}));

import Certificates from "../../pages/certificates";

const certificate = (over: any = {}) => ({
    id: "c1", year: 2027, status: "pending", statusLabel: "بانتظار التوقيع", serial: null, source: "payment",
    fee_waived: false, id_team: "t1", title: "شهادة انتساب فريق النجوم", teamName: "فريق النجوم",
    signerName: null, signerTitle: null, issuedOn: null, issuedAt: null, cancelledAt: null, cancelReason: null,
    createdAt: "2026-12-20", ...over,
});

const renderPage = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <Certificates />
    </MantineProvider>,
);

beforeEach(() => {
    vi.clearAllMocks();
    h.certificatesResult = {
        data: {
            teamCertificates: [
                certificate(),
                certificate({ id: "c2", id_team: "t2", title: "شهادة انتساب فريق الأمل", teamName: "فريق الأمل" }),
            ],
        },
        loading: false,
    };
    h.signingResult = { data: { certificateSigning: { canSign: true, withStamp: true, blocker: null, dataProblem: null } } };
    h.candidatesResult = { data: { certificateCandidates: [] } };
});

describe("شهادات الانتساب (النادي)", () => {
    it("تفتح على المنتظرة", () => {
        renderPage();
        expect(h.getCertificates).toHaveBeenCalledWith({ variables: { status: "pending" } });
        expect(screen.getByText("شهادة انتساب فريق النجوم")).toBeInTheDocument();
    });

    it("«تحديد كل المنتظرة» ثم رمزٌ واحد يوقّعها كلها", async () => {
        h.sign.mockResolvedValue({ data: { signTeamCertificates: { signed: 2, skipped: 0, message: "صدرت شهادتان — وأُبلغت فرقها", certificates: [] } } });
        renderPage();

        fireEvent.click(screen.getByRole("checkbox", { name: "تحديد كل المنتظرة (2)" }));
        fireEvent.click(await screen.findByRole("button", { name: "توقيع المحدّد برمزٍ واحد" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText("تصدر شهادتان موقّعةً ومختومةً بختم النادي برمزك، ويُبلَّغ كل فريقٍ بشهادته.")).toBeInTheDocument();

        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع شهادتان" }));
        expect(await within(dialog).findByText("أدخل رمز التوقيع (6 أرقام)")).toBeInTheDocument();
        expect(h.sign).not.toHaveBeenCalled();

        fireEvent.change(within(dialog).getByLabelText("رمز التوقيع"), { target: { value: "382917" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع شهادتان" }));
        await waitFor(() => expect(h.sign).toHaveBeenCalledWith({ variables: { ids: ["c1", "c2"], pin: "382917" } }));
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith(expect.objectContaining({ message: "صدرت شهادتان — وأُبلغت فرقها" })));
    });

    it("والرمز الخاطئ يُقال ويُمحى", async () => {
        h.sign.mockRejectedValue({ graphQLErrors: [{ message: "رمز التوقيع غير صحيح — بقيت 4 محاولات قبل القفل" }] });
        renderPage();

        fireEvent.click(screen.getAllByRole("button", { name: "توقيع" })[0]);
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("رمز التوقيع"), { target: { value: "111222" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع الشهادة" }));
        expect(await within(dialog).findByText("رمز التوقيع غير صحيح — بقيت 4 محاولات قبل القفل")).toBeInTheDocument();
        expect(h.sign).toHaveBeenCalledWith({ variables: { ids: ["c1"], pin: "111222" } });
        expect((within(dialog).getByLabelText("رمز التوقيع") as HTMLInputElement).value).toBe("");
    });

    it("وبيانات الإشهار الناقصة تُقال، ولا يُوقَّع", async () => {
        h.signingResult = { data: { certificateSigning: { canSign: false, withStamp: false, blocker: null, dataProblem: "أكمل بيانات الإشهار — رقم القرار الوزاري وسنته — من «بيانات الشهادة» قبل التوقيع" } } };
        renderPage();

        expect(screen.getByRole("button", { name: "أكمل بيانات الإشهار" })).toBeInTheDocument();
        fireEvent.click(screen.getAllByRole("button", { name: "توقيع" })[0]);
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByLabelText("رمز التوقيع")).toBeDisabled();
        expect(within(dialog).getByRole("button", { name: "توقيع الشهادة" })).toBeDisabled();
    });

    it("الإلغاء بسببٍ مكتوب", async () => {
        h.certificatesResult = {
            data: { teamCertificates: [certificate({ status: "issued", statusLabel: "صادرة", serial: "AFF-2027-0001", issuedOn: "2026-12-20", signerName: "موقّع" })] },
            loading: false,
        };
        h.cancel.mockResolvedValue({ data: { cancelTeamCertificate: { id: "c1", status: "cancelled" } } });
        renderPage();

        expect(screen.getByText(/الرقم: AFF-2027-0001 — صدرت 2026\/12\/20م — وقّعها موقّع/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "إلغاء" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("button", { name: "تأكيد الإلغاء" }));
        expect(h.cancel).not.toHaveBeenCalled();
        expect(h.notyfError).toHaveBeenCalledWith("اكتب سبب الإلغاء — يصل إلى الفريق");

        fireEvent.change(within(dialog).getByLabelText(/سبب الإلغاء/), { target: { value: "اعتُمد الإيصال خطأً" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "تأكيد الإلغاء" }));
        await waitFor(() => expect(h.cancel).toHaveBeenCalledWith({ variables: { id: "c1", reason: "اعتُمد الإيصال خطأً" } }));
    });

    it("«إصدار شهادة» لفريقٍ اعتُمد إيصاله قبل الشهادات أو أُلغيت شهادته", async () => {
        h.candidatesResult = {
            data: { certificateCandidates: [{ id_team: "t3", teamName: "فريق الشروق", year: 2027, source: "payment", fee_waived: false }] },
        };
        h.issue.mockResolvedValue({ data: { issueTeamCertificate: { id: "c9", year: 2027, status: "pending", statusLabel: "بانتظار التوقيع" } } });
        renderPage();

        expect(screen.getByText("فرقٌ تستحق شهادة انتساب ولا شهادة لها (1)")).toBeInTheDocument();
        expect(screen.getByText("فريق الشروق")).toBeInTheDocument();
        expect(screen.getByText("إيصالٌ معتمد")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "إصدار شهادة" }));
        await waitFor(() => expect(h.issue).toHaveBeenCalledWith({ variables: { idTeam: "t3", year: 2027 } }));
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith("أُنشئت شهادة انتساب فريق الشروق لعام 2027 — بانتظار التوقيع"));
        // وتُعاد القراءة: المرشّحون، والمنتظرة.
        expect(h.getCandidates).toHaveBeenCalledTimes(2);
    });

    it("ولا شيء حين لا فريق يستحق", () => {
        renderPage();
        expect(screen.queryByRole("button", { name: "إصدار شهادة" })).not.toBeInTheDocument();
    });
});
