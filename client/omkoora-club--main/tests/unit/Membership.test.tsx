import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// العضوية الموحّدة: رقم العضوية، والترتيب، والتصفية، واستيراد Excel بمعاينة
// (وثيقة العميل، 2026-12-13).

const h = vi.hoisted(() => ({
    load: vi.fn(), exportRows: vi.fn(), addPeople: vi.fn(), upload: vi.fn(), write: vi.fn(),
    membership: {} as any,
    user: { person: { clubManagement: { role: "1", club: { id: "c1" } } } } as any,
}));

vi.mock("../../graphql", () => ({
    useClubMembership: () => [h.load, { data: { clubMembership: h.membership }, loading: false }],
    useClubMembershipExport: () => [h.exportRows],
    useAddClubPeopleToAssembly: () => [h.addPeople, { loading: false }],
    useUploadAssemblySheet: () => [h.upload, { loading: false }],
}));
vi.mock("../../store/useStore", () => ({ default: (pick: any) => pick({ userData: h.user }) }));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); } }));
vi.mock("../../lib/helpers/export", async (original) => ({ ...(await original<any>()), writeExcel: h.write }));
vi.mock("@mantine/dropzone", () => ({
    MS_EXCEL_MIME_TYPE: [],
    Dropzone: ({ onDrop, children }: any) => <div><button onClick={() => onDrop([new File(["x"], "أعضاء.xlsx")])}>أفلت الملف</button>{children}</div>,
}));

import Membership from "../../pages/membership";

const row = (over: any = {}) => ({
    id: "r1", full_name: "سالم التجريبي", label: "عضو أساسي", status: "accepted", registered: true,
    membership_number: "57", membership_date: "2020-01-01", subscription: "active", ...over,
});
const show = () => render(<MantineProvider theme={{ dir: "rtl" }}><Membership /></MantineProvider>);
const lastVariables = () => h.load.mock.calls[h.load.mock.calls.length - 1][0].variables;

beforeEach(() => {
    vi.clearAllMocks();
    h.user = { person: { clubManagement: { role: "1", club: { id: "c1" } } } };
    h.membership = { total: 2, unregistered: 0, unregisteredWithoutCard: 0, counts: [], rows: [row(), row({ id: "r2", membership_number: null, registered: false, subscription: null })] };
    h.exportRows.mockResolvedValue({ data: { clubMembershipExport: [row()] } });
});

describe("العضوية الموحّدة", () => {
    it("تبدأ برقم العضوية تصاعدياً، والضغط على العنوان يعكسه", async () => {
        show();
        await waitFor(() => expect(lastVariables()).toMatchObject({ sort: "number", direction: "asc", page: 1 }));
        fireEvent.click(within(screen.getByRole("columnheader", { name: /رقم العضوية/ })).getByRole("button"));
        await waitFor(() => expect(lastVariables()).toMatchObject({ sort: "number", direction: "desc" }));
        fireEvent.click(within(screen.getByRole("columnheader", { name: /تاريخ الانتساب/ })).getByRole("button"));
        await waitFor(() => expect(lastVariables()).toMatchObject({ sort: "joined", direction: "desc" }));
    });

    it("يقول لماذا لا رقم لمن لا رقم له", () => {
        show();
        expect(screen.getByText("57")).toBeInTheDocument();
        expect(screen.getByText("ليس في السجلّ")).toBeInTheDocument();
    });

    it("التصدير يأخذ المرشّحات نفسها كاملةً بلا صفحات", async () => {
        show();
        fireEvent.click(screen.getByRole("button", { name: "تصدير إكسل" }));
        await waitFor(() => expect(h.write).toHaveBeenCalled());
        expect(h.exportRows.mock.calls[0][0].variables).toEqual({ kind: null, status: null, subscription: null, search: null, sort: "number", direction: "asc" });
    });

    it("من هم في الفرق خارج السجلّ يُضافون بعد تأكيد", async () => {
        h.membership = { ...h.membership, unregistered: 12, unregisteredWithoutCard: 3 };
        h.addPeople.mockResolvedValue({ data: { addClubPeopleToAssembly: { added: 12 } } });
        show();
        expect(screen.getByText(/3 بلا رقم مدني/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "أضفهم وأعطهم أرقاماً" }));
        expect(h.addPeople).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole("button", { name: "إضافة 12" }));
        await waitFor(() => expect(h.addPeople).toHaveBeenCalledWith({ variables: { idClub: "c1" } }));
    });

    it("الاستيراد: معاينة أولاً، ولا يُكتب شيء قبل التأكيد", async () => {
        h.upload.mockImplementation(({ variables }: any) => Promise.resolve({ data: { uploadAssemblySheet: {
            dryRun: variables.dryRun, created: 2, updated: 5, unchanged: 1, skipped: 1, totalRows: 9, message: "تم",
            changedFields: [{ label: "رقم الهاتف", count: 5 }],
            issues: [{ line: 4, name: "خالد", message: "رقم العضوية 57 مسجَّل لعضوٍ باسمٍ آخر", skipped: true }], issuesTotal: 1,
        } } }));
        show();
        fireEvent.click(screen.getByRole("button", { name: "استيراد من إكسل" }));
        fireEvent.click(await screen.findByText("أفلت الملف"));
        await screen.findByText("معاينة — لم يُحفظ شيء بعد");
        expect(h.upload).toHaveBeenCalledTimes(1);
        expect(h.upload.mock.calls[0][0].variables).toMatchObject({ idClub: "c1", dryRun: true });
        expect(screen.getByText(/رقم الهاتف \(5\)/)).toBeInTheDocument();
        expect(screen.getByText(/مسجَّل لعضوٍ باسمٍ آخر/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "إضافة 2 وتحديث 5" }));
        await screen.findByText("تم الاستيراد");
        expect(h.upload.mock.calls[1][0].variables.dryRun).toBe(false);
    });

    it("من لا يملك الإضافة لا يرى الاستيراد، ويبقى له التصدير", () => {
        h.user = { person: { clubManagement: { role: "2", club: { id: "c1" } } }, permission: { assembly: "1" } };
        show();
        expect(screen.queryByRole("button", { name: "استيراد من إكسل" })).toBeNull();
        expect(screen.getByRole("button", { name: "تصدير إكسل" })).toBeInTheDocument();
    });
});
