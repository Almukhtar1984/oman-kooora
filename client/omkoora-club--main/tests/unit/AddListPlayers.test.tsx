import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «إضافة لاعبين من إكسل» في خطوتين (2026-12-30): يُختار الملف فتُعرض معاينته — كم سيُضاف، وأول
// الصفوف كما قرأها النظام (التاريخ باسم الشهر)، والصفوف التي فيها مشكلة برقمها وسببها — ولا يُكتب
// شيءٌ حتى «تأكيد». وحين تدلّ تواريخ الملف على شهر/يوم يُسأل عن الترتيب.

const h = vi.hoisted(() => ({ upload: vi.fn(), open: vi.fn(), success: vi.fn(), history: [] as any[] }));

vi.mock("../../graphql", () => ({
    useUploadPlayersSheet: () => [h.upload, { loading: false }],
    useAllTeams: () => [vi.fn(), { data: { allTeam: [{ id: "t-2", name: "الثاني" }] }, loading: false }],
    useSheetImports: () => ({ data: { sheetImports: h.history } }),
}));
vi.mock("../../store/useStore", () => ({ default: (pick: any) => pick({ userData: { person: { clubManagement: { club: { id: "c1" } } } } }) }));
vi.mock("@apollo/client", () => ({ useApolloClient: () => ({ cache: { evict: vi.fn(), gc: vi.fn() } }) }));
vi.mock("notyf", () => ({ Notyf: class { success = h.success; error = vi.fn(); open = h.open; } }));

import { AddListPlayers } from "../../components/Modal/AddListPlayers";
import { UploadPlayerBySheetModal } from "../../components/Modal/UploadPlayerBySheetModal";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const PREVIEW = {
    dryRun: true, created: 0, toCreate: 3, duplicates: 2, rejected: 1, warnings: 1, total: 6, birthUpdated: 1, birthUnread: 0,
    sheetName: "اللاعبون", notices: ["قُرئت الورقة «اللاعبون» وحدها، وفي الملف ورقةٌ أخرى فيها بيانات لم تُقرأ: «ملاحظات»"],
    dateOrderNeeded: false, dateOrderQuestion: null, dateOrder: null,
    sample: [{ line: 2, name: "لاعب تجربة أول", civil: "70000101", birth: "25 مارس 2008", birthNote: null, phone: null }],
    issues: [
        { line: 4, name: "لاعب بحروف", kind: "rejected", message: "الرقم المدني «70A00103» فيه حروف أو رموز — صحّحه في الملف ثم ارفعه" },
        { line: 5, name: "في فريق آخر", kind: "duplicate", message: "مسجّل في فريق «الثاني» من النادي" },
        { line: 6, name: "لاعب مستقبلي", kind: "warning", message: "تاريخ الميلاد 1 يناير 2030 في المستقبل — لم يُحفظ التاريخ" },
    ],
    issuesTotal: 3,
};
const WRITTEN = { ...PREVIEW, dryRun: false, created: 3, membersBirthUpdated: 1, importId: "imp-1" };

const answer = (over: any = {}) => h.upload.mockImplementation(({ variables }: any) => Promise.resolve({
    data: { uploadPlayersSheet: variables.dryRun ? { ...PREVIEW, ...over.preview, dateOrder: variables.dateOrder ?? null } : { ...WRITTEN, ...over.written } },
}));

const open = () => render(<MantineProvider theme={{ dir: "rtl" }}><AddListPlayers title="" opened data="team-1" onClose={vi.fn()} /></MantineProvider>);
const drop = (file = new File(["x"], "players.xlsx", { type: XLSX })) =>
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [file] } });

beforeEach(() => vi.clearAllMocks());

describe("AddListPlayers — المعاينة قبل الحفظ", () => {
    it("previews the file and writes nothing until confirmed", async () => {
        answer();
        open();
        drop();
        await screen.findByText("معاينة — لم يُحفظ شيء بعد");
        expect(h.upload).toHaveBeenCalledTimes(1);
        expect(h.upload.mock.calls[0][0].variables).toMatchObject({ teamId: "team-1", dryRun: true, dateOrder: null });
        // أول الصفوف كما قرأها النظام — التاريخ باسم الشهر.
        const sample = screen.getByTestId("sheet-sample");
        expect(within(sample).getByText("25 مارس 2008")).toBeInTheDocument();
        expect(within(sample).getByText("70000101")).toBeInTheDocument();
        // والصفوف التي فيها مشكلة برقمها ونوعها وسببها.
        const issues = screen.getByTestId("sheet-issues");
        expect(within(issues).getByText("مرفوض")).toBeInTheDocument();
        expect(within(issues).getByText(/فيه حروف أو رموز/)).toBeInTheDocument();
        expect(within(issues).getByText(/مسجّل في فريق «الثاني» من النادي/)).toBeInTheDocument();
        expect(screen.getByTestId("sheet-notices").textContent).toContain("«ملاحظات»");
        expect(screen.getByText(/سيُكمَل تاريخ ميلاد/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: "تأكيد: إضافة 3 لاعب وإكمال 1 تاريخ" }));
        await screen.findByText("تمّ الاستيراد");
        expect(h.upload).toHaveBeenCalledTimes(2);
        expect(h.upload.mock.calls[1][0].variables).toMatchObject({ teamId: "team-1", dryRun: false });
        expect(screen.getByText(/حُدّث تاريخ الميلاد/).textContent).toContain("1");
        expect(screen.getByText(/وفي سجلّ العضوية/).textContent).toContain("1");
        expect(h.success).toHaveBeenCalledWith("تمت إضافة 3 لاعب");
    });

    it("asks for the date order when the file's dates read month first, and sends the choice", async () => {
        answer({ preview: { dateOrderNeeded: true, dateOrderQuestion: "في عمود تاريخ الميلاد تواريخ مكتوبة شهراً ثم يوماً («3/25/2008») — اختر كيف كُتبت تواريخ الملف" } });
        open();
        drop();
        await screen.findByTestId("date-order");
        const go = screen.getByRole("button", { name: "اختر ترتيب التاريخ أولاً" });
        expect(go).toBeDisabled();
        fireEvent.click(screen.getByLabelText("شهر/يوم/سنة (3/25/2008)"));
        await waitFor(() => expect(h.upload).toHaveBeenCalledTimes(2));
        expect(h.upload.mock.calls[1][0].variables).toMatchObject({ dryRun: true, dateOrder: "mdy" });
        const confirm = await screen.findByRole("button", { name: /^تأكيد:/ });
        await waitFor(() => expect(confirm).not.toBeDisabled());
        fireEvent.click(confirm);
        await screen.findByText("تمّ الاستيراد");
        expect(h.upload.mock.calls[2][0].variables).toMatchObject({ dryRun: false, dateOrder: "mdy" });
    }, 15000);

    it("sends one write when confirm is pressed twice quickly", async () => {
        answer();
        open();
        drop();
        await screen.findByText("معاينة — لم يُحفظ شيء بعد");
        const confirm = screen.getByRole("button", { name: /^تأكيد:/ });
        fireEvent.click(confirm);
        fireEvent.click(confirm);
        await screen.findByText("تمّ الاستيراد");
        expect(h.upload.mock.calls.filter(([{ variables }]: any) => variables.dryRun === false)).toHaveLength(1);
    });

    it("says there is nothing new when the file adds and completes nothing", async () => {
        answer({ preview: { toCreate: 0, birthUpdated: 0 } });
        open();
        drop();
        await screen.findByText("لا جديد في هذا الملف");
        expect(screen.getByRole("button", { name: "لا جديد للاستيراد" })).toBeDisabled();
    });

    it("shows the server's refusal in Arabic", async () => {
        h.upload.mockRejectedValue({ graphQLErrors: [{ message: "تعذّر قراءة حروف الملف — احفظه من Excel بصيغة ‎.xlsx أو «CSV UTF-8» ثم ارفعه" }] });
        open();
        drop();
        expect(await screen.findByText(/تعذّر قراءة حروف الملف/)).toBeInTheDocument();
    });

    // كان حدّ الملف هنا 20 ميجا والخادم يسقط عند 10 (2026-12-29)، وما تجاوز الحدّ يُترك بصمت.
    it("refuses a file over the server's limit when it is dropped, and says why", async () => {
        open();
        const big = new File(["x"], "players.xlsx", { type: XLSX });
        Object.defineProperty(big, "size", { value: 12_400_000 });
        drop(big);
        await waitFor(() => expect(h.open).toHaveBeenCalledWith(expect.objectContaining({
            type: "error", message: "الملف «players.xlsx» حجمه 12.4 ميجابايت، والحدّ 10 ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه",
        })));
        expect(screen.getByRole("button", { name: "تأكيد الاستيراد" })).toBeDisabled();
        expect(h.upload).not.toHaveBeenCalled();
    });
});

describe("UploadPlayerBySheetModal — الفريق ثم الملف ثم المعاينة", () => {
    it("asks for the team before a file can be chosen", async () => {
        answer();
        render(<MantineProvider theme={{ dir: "rtl" }}><UploadPlayerBySheetModal title="" opened onClose={vi.fn()} /></MantineProvider>);
        expect(screen.getByRole("button", { name: "اختر الفريق أولاً" })).toBeDisabled();
    });
});

describe("ImportHistory — الملف الأصلي برابطٍ موقّع", () => {
    it("lists the team's last imports with a link to the original file, or says it was removed", () => {
        h.history = [
            { id: "i1", kind: "players", createdAt: "2026-12-30 10:00", uploaded_by: "مدير التجربة", team_name: "الأول", file_name: "لاعبون.xlsx", file: "s/123/sig/import-1.xlsx", rows_total: 5, created: 3, updated: 1 },
            { id: "i0", kind: "players", createdAt: "2025-11-01 10:00", uploaded_by: "مدير التجربة", team_name: "الأول", file_name: "قديم.xlsx", file: null, file_removed_at: "2026-11-02 00:00", rows_total: 2, created: 2, updated: 0 },
        ];
        open();
        const history = screen.getByTestId("import-history");
        expect(within(history).getByRole("link", { name: "لاعبون.xlsx" }).getAttribute("href")).toMatch(/\/images\/s\/123\/sig\/import-1\.xlsx$/);
        expect(within(history).getByText("حُذف الملف بعد 12 شهراً")).toBeInTheDocument();
        h.history = [];
    });
});
