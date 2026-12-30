import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// العضوية الموحّدة: رقم العضوية، والترتيب، والتصفية، واستيراد Excel بمعاينة
// (وثيقة العميل، 2026-12-13).

const h = vi.hoisted(() => ({
    load: vi.fn(), exportRows: vi.fn(), addPeople: vi.fn(), upload: vi.fn(), write: vi.fn(),
    openMembership: vi.fn(), loadFormer: vi.fn(), former: [] as any[], notifySuccess: vi.fn(), notifyError: vi.fn(),
    membership: {} as any,
    user: { person: { clubManagement: { role: "1", club: { id: "c1" } } } } as any,
}));

vi.mock("../../graphql", () => ({
    useClubMembership: () => [h.load, { data: { clubMembership: h.membership }, loading: false }],
    useClubMembershipExport: () => [h.exportRows],
    useAddClubPeopleToAssembly: () => [h.addPeople, { loading: false }],
    useUploadAssemblySheet: () => [h.upload, { loading: false }],
    useSheetImports: () => ({ data: { sheetImports: [] } }),
    useOpenTransferMembership: () => [h.openMembership, { loading: false }],
    useClubFormerMembers: () => [h.loadFormer, { data: { allAssemblyClub: h.former }, loading: false }],
    // «الرقم التالي» (NextNumber.test يختبره): هنا يظهر فقط.
    useMembershipCounter: () => ({ data: { membershipCounter: { last: 10070, next: 10071 } } }),
    useRaiseMembershipCounter: () => [vi.fn(), { loading: false }],
}));
vi.mock("../../store/useStore", () => ({ default: (pick: any) => pick({ userData: h.user }) }));
vi.mock("notyf", () => ({ Notyf: class { success = h.notifySuccess; error = h.notifyError; } }));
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

    // على قواعد ملف اللاعبين (2026-12-30): أول الصفوف كما قرأها النظام، وسؤال ترتيب التاريخ.
    it("الاستيراد: أول الصفوف باسم الشهر، وترتيب التاريخ يُسأل قبل التأكيد", async () => {
        h.upload.mockImplementation(({ variables }: any) => Promise.resolve({ data: { uploadAssemblySheet: {
            dryRun: variables.dryRun, created: 1, updated: 0, unchanged: 0, skipped: 0, totalRows: 1, message: "تم", changedFields: [],
            issues: [], issuesTotal: 0, notices: [], dateOrderNeeded: true, dateOrder: variables.dateOrder ?? null,
            dateOrderQuestion: "في عمود تاريخ الميلاد تواريخ مكتوبة شهراً ثم يوماً («3/25/1990») — اختر كيف كُتبت تواريخ الملف",
            sample: [{ line: 2, name: "عضو تجربة", civil: "73000101", birth: variables.dateOrder === "mdy" ? "25 مارس 1990" : null, birthNote: null, phone: null }],
        } } }));
        show();
        fireEvent.click(screen.getByRole("button", { name: "استيراد من إكسل" }));
        fireEvent.click(await screen.findByText("أفلت الملف"));
        await screen.findByTestId("date-order");
        expect(screen.getByRole("button", { name: "اختر ترتيب التاريخ أولاً" })).toBeDisabled();
        fireEvent.click(screen.getByLabelText("شهر/يوم/سنة (3/25/2008)"));
        await waitFor(() => expect(h.upload.mock.calls[1][0].variables).toMatchObject({ dryRun: true, dateOrder: "mdy" }));
        expect(await screen.findByText("25 مارس 1990")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "إضافة 1" }));
        await screen.findByText("تم الاستيراد");
        expect(h.upload.mock.calls[2][0].variables).toMatchObject({ dryRun: false, dateOrder: "mdy" });
    }, 15000);  // ثلاث جولات (معاينة، معاينة بالترتيب، كتابة): أبطأ من غيره حين يكون الجهاز مشغولاً

    it("من لا يملك الإضافة لا يرى الاستيراد، ويبقى له التصدير", () => {
        h.user = { person: { clubManagement: { role: "2", club: { id: "c1" } } }, permission: { assembly: "1" } };
        show();
        expect(screen.queryByRole("button", { name: "استيراد من إكسل" })).toBeNull();
        expect(screen.getByRole("button", { name: "تصدير إكسل" })).toBeInTheDocument();
    });
});

// العضوية بعد الانتقال الدائم (طلبات النادي، 2026-12-27).
describe("من انتقل إلى النادي انتقالاً دائماً، والسابقون", () => {
    it("شارة «عضويته غير مكتملة» وزرّ «فتح طلب عضوية» لمن لم يُفتح طلبه", async () => {
        h.membership = { ...h.membership, rows: [row({ id: "p1", full_name: "منتقل التجريبي", registered: false, membership_number: null, transfer_gap: "missing", transfer_in: "tr-1" })] };
        h.openMembership.mockResolvedValue({ data: { openTransferMembership: { status: true, message: "فُتح طلب العضوية — يُكمل الفريق استمارة العضوية والمستندات، ثم تراجعه" } } });
        show();
        expect(screen.getByText("عضويته غير مكتملة")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "فتح طلب عضوية" }));
        await waitFor(() => expect(h.openMembership).toHaveBeenCalledWith({ variables: { id_transfer: "tr-1" } }));
        await waitFor(() => expect(h.notifySuccess).toHaveBeenCalledWith("فُتح طلب العضوية — يُكمل الفريق استمارة العضوية والمستندات، ثم تراجعه"));
    });

    it("وبلا رقم مدني: يُكتب الرقم أولاً، ولا زرّ", () => {
        h.membership = { ...h.membership, rows: [row({ id: "p2", transfer_gap: "no_card", transfer_in: "tr-2" })] };
        show();
        expect(screen.getByText("أضف رقمه المدني في بطاقته، ثم افتح طلب عضويته")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "فتح طلب عضوية" })).toBeNull();
    });

    it("وطلبه المفتوح يُقال «قيد المراجعة»، ومن لا يملك الإضافة لا يرى الزرّ", () => {
        h.user = { person: { clubManagement: { role: "2", club: { id: "c1" } } }, permission: { assembly: "1" } };
        h.membership = { ...h.membership, rows: [
            row({ id: "p3", transfer_gap: "pending", transfer_in: "tr-3" }),
            row({ id: "p4", full_name: "آخر", transfer_gap: "missing", transfer_in: "tr-4" }),
        ] };
        show();
        expect(screen.getByText("طلب عضويته قيد المراجعة — يُكمل فريقه المستندات")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "فتح طلب عضوية" })).toBeNull();
    });

    it("و«السابقون» قائمةٌ مستقلة: سابق — انتقل إلى نادي X، وتُبحث بالاسم", async () => {
        h.former = [
            { id: "f1", first_name: "راحل", second_name: "بن", third_name: "علي", tribe: "التجريبي", card_number: "70009999", membership_number: "5", left_at: "2026-12-10", leftToClubName: "نادي الأمل" },
            { id: "f2", first_name: "مغادر", second_name: "بن", third_name: "سعيد", tribe: "التجريبي", card_number: "70007777", membership_number: "8", left_at: "2026-11-02", leftToClubName: "نادي النور" },
        ];
        show();
        fireEvent.click(screen.getByRole("button", { name: "السابقون" }));
        await waitFor(() => expect(h.loadFormer).toHaveBeenCalledWith({ variables: { idClub: "c1" } }));
        expect(screen.getByText("سابق — انتقل إلى نادي الأمل")).toBeInTheDocument();
        expect(screen.queryByText("سالم التجريبي")).toBeNull();
        fireEvent.change(screen.getByLabelText("بحث"), { target: { value: "مغادر" } });
        expect(await screen.findByText("سابق — انتقل إلى نادي النور")).toBeInTheDocument();
        expect(screen.queryByText("سابق — انتقل إلى نادي الأمل")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "الحاليون" }));
        expect((await screen.findAllByText("سالم التجريبي")).length).toBeGreaterThan(0);
    });
});
