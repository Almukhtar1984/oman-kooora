import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «اللوائح والأنظمة» عند النادي (العميل، 2026-12-24): يضيف اللائحة بملف PDF، ويحفظها
// مسودةً أو ينشرها لفرقه، ويستبدل ملفها، ويخفيها، ويحذفها بتأكيد.

vi.setConfig({ testTimeout: 15_000 });

const h = vi.hoisted(() => ({
    load: vi.fn(),
    result: { data: undefined as any, loading: false },
    create: vi.fn(),
    update: vi.fn(),
    setStatus: vi.fn(),
    remove: vi.fn(),
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useClubRegulations: () => [h.load, h.result],
    useCreateClubRegulation: () => [h.create, { loading: false }],
    useUpdateClubRegulation: () => [h.update, { loading: false }],
    useSetClubRegulationStatus: () => [h.setStatus, { loading: false }],
    useDeleteClubRegulation: () => [h.remove, { loading: false }],
}));

vi.mock("notyf", () => ({
    Notyf: class { success = h.notyfSuccess; error = h.notyfError; },
}));

import Regulations from "../../pages/regulations";
import useStore from "../../store/useStore";

const regulation = (over: any = {}) => ({
    id: "r1", title: "لائحة الانضباط", description: "العقوبات", file: "s/1/sig/a.PDF", version: 2,
    status: "published", published_at: "2026-12-20 10:00:00", canEdit: true,
    versions: [{ id: "v2", version: 2, file: "s/1/sig/a.PDF", createdAt: "2026-12-20" }, { id: "v1", version: 1, file: "s/1/sig/old.PDF", createdAt: "2026-12-01" }],
    createdAt: "2026-12-01 10:00:00", updatedAt: "2026-12-20 10:00:00", ...over,
});

const asClub = ({ role = "1", forms = "" }: { role?: string | null; forms?: string } = {}) =>
    useStore.setState({ userData: { person: { clubManagement: { role, club: { id: "club-a", name: "نادي أ" } } }, permission: { forms } } } as any);

const renderPage = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <Regulations />
    </MantineProvider>,
);

const pdf = (name = "لائحة.pdf", type = "application/pdf") => new File(["%PDF-1.4"], name, { type });

beforeEach(() => {
    vi.clearAllMocks();
    asClub();
    h.result = { data: { clubRegulations: [regulation(), regulation({ id: "r2", title: "نظام العضوية", status: "draft", version: 1, versions: [{ id: "v3", version: 1, file: "s/1/sig/b.PDF" }] })] }, loading: false };
    h.create.mockResolvedValue({ data: { createClubRegulation: { id: "new" } } });
    h.update.mockResolvedValue({ data: { updateClubRegulation: { id: "r1" } } });
    h.setStatus.mockResolvedValue({ data: { setClubRegulationStatus: { id: "r2" } } });
    h.remove.mockResolvedValue({ data: { deleteClubRegulation: { status: true } } });
});

describe("اللوائح والأنظمة (النادي)", () => {
    it("تُقرأ لوائح النادي، وتُعرض حالتها وإصدارها وملفها", () => {
        renderPage();
        expect(h.load).toHaveBeenCalledWith({ variables: { idClub: "club-a" } });
        const [published, draft] = screen.getAllByTestId("regulation-card");
        expect(within(published).getByText("منشورة")).toBeInTheDocument();
        expect(within(published).getByText("الإصدار 2")).toBeInTheDocument();
        expect(within(published).getByRole("link", { name: /تحميل PDF/ })).toHaveAttribute("href", expect.stringMatching(/\/images\/s\/1\/sig\/a\.PDF$/));
        expect(within(draft).getByText("مسودة")).toBeInTheDocument();
        expect(within(draft).getByText(/لا تراها الفرق/)).toBeInTheDocument();
    });

    it("النسخ السابقة لناديها، بلا الإصدار الحالي", () => {
        renderPage();
        const [published, draft] = screen.getAllByTestId("regulation-card");
        fireEvent.click(within(published).getByRole("button", { name: /النسخ السابقة \(1\)/ }));
        expect(within(published).getByText(/الإصدار 1 —/)).toBeInTheDocument();
        expect(within(draft).queryByRole("button", { name: /النسخ السابقة/ })).toBeNull();
    });

    it("ينشر المسودة لفرقه", async () => {
        renderPage();
        const draft = screen.getAllByTestId("regulation-card")[1];
        fireEvent.click(within(draft).getByRole("button", { name: "نشر للفرق" }));
        await waitFor(() => expect(h.setStatus).toHaveBeenCalledWith({ variables: { id: "r2", status: "published" } }));
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith(expect.stringContaining("نظام العضوية")));
    });

    it("يرفض ما ليس PDF قبل الرفع، ويضيف بـ«حفظ ونشر»", async () => {
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "إضافة لائحة أو نظام" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/العنوان/), { target: { value: "  لائحة الملاعب " } });

        fireEvent.click(within(dialog).getByRole("button", { name: "حفظ ونشر" }));
        expect(await within(dialog).findByRole("alert")).toHaveTextContent("أرفق ملف اللائحة");
        expect(h.create).not.toHaveBeenCalled();

        const input = dialog.querySelector("input[type=file]") as HTMLInputElement;
        fireEvent.change(input, { target: { files: [pdf("صورة.png", "image/png")] } });
        await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("يجب أن يكون PDF"));
        expect(within(dialog).queryByText("صورة.png")).toBeNull();

        fireEvent.change(input, { target: { files: [pdf()] } });
        expect(await within(dialog).findByText("لائحة.pdf")).toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole("button", { name: "حفظ ونشر" }));
        await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
        const { content } = h.create.mock.calls[0][0].variables;
        expect([content.title, content.publish, content.id_club, content.file.name]).toEqual(["لائحة الملاعب", true, "club-a", "لائحة.pdf"]);
    });

    it("يحفظ مسودةً بلا نشر", async () => {
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "إضافة لائحة أو نظام" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/العنوان/), { target: { value: "لائحة" } });
        fireEvent.change(dialog.querySelector("input[type=file]") as HTMLInputElement, { target: { files: [pdf()] } });
        await within(dialog).findByText("لائحة.pdf");
        fireEvent.click(within(dialog).getByRole("button", { name: "حفظ كمسودة" }));
        await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
        expect(h.create.mock.calls[0][0].variables.content.publish).toBeUndefined();
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith(expect.stringContaining("مسودة")));
    });

    it("يعرض رفض الخادم بنصّه", async () => {
        h.create.mockRejectedValue({ graphQLErrors: [{ message: "الملف المرفوع ليس PDF صالحاً" }] });
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "إضافة لائحة أو نظام" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText(/العنوان/), { target: { value: "لائحة" } });
        fireEvent.change(dialog.querySelector("input[type=file]") as HTMLInputElement, { target: { files: [pdf()] } });
        await within(dialog).findByText("لائحة.pdf");
        fireEvent.click(within(dialog).getByRole("button", { name: "حفظ كمسودة" }));
        expect(await within(dialog).findByRole("alert")).toHaveTextContent("الملف المرفوع ليس PDF صالحاً");
    });

    it("يعدّل المنشورة بلا ملفٍ جديد، ولا زرّ نشر لها", async () => {
        renderPage();
        const published = screen.getAllByTestId("regulation-card")[0];
        fireEvent.click(within(published).getByRole("button", { name: /إجراءات/ }));
        fireEvent.click(await screen.findByRole("menuitem", { name: /تعديل/ }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByLabelText(/العنوان/)).toHaveValue("لائحة الانضباط");
        expect(within(dialog).getByText(/ملفٌ جديد يصبح الإصدار 3/)).toBeInTheDocument();
        expect(within(dialog).queryByRole("button", { name: "حفظ ونشر" })).toBeNull();
        fireEvent.click(within(dialog).getByRole("button", { name: "حفظ" }));
        await waitFor(() => expect(h.update).toHaveBeenCalledWith({ variables: { id: "r1", content: { title: "لائحة الانضباط", description: "العقوبات" } } }));
    });

    it("يحذف بعد التأكيد", async () => {
        renderPage();
        const published = screen.getAllByTestId("regulation-card")[0];
        fireEvent.click(within(published).getByRole("button", { name: /إجراءات/ }));
        fireEvent.click(await screen.findByRole("menuitem", { name: "حذف" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText(/من لوحات كل فرق النادي/)).toBeInTheDocument();
        expect(h.remove).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "حذف" }));
        await waitFor(() => expect(h.remove).toHaveBeenCalledWith({ variables: { id: "r1" } }));
    });

    it("الحساب الفرعي بمفاتيح «الاستمارات»: عرضٌ بلا إضافة ولا تعديل", () => {
        asClub({ role: "2", forms: "1" });
        renderPage();
        expect(screen.queryByRole("button", { name: "إضافة لائحة أو نظام" })).toBeNull();
        expect(screen.queryByRole("button", { name: /إجراءات/ })).toBeNull();
        expect(screen.queryByRole("button", { name: "نشر للفرق" })).toBeNull();
        expect(screen.getAllByRole("link", { name: /تحميل PDF/ })).toHaveLength(2);
    });

    it("وبلا مفتاح العرض لا يرى الصفحة", () => {
        asClub({ role: "2", forms: "" });
        renderPage();
        expect(screen.getByText(/ليس لديك الاذن/)).toBeInTheDocument();
        expect(screen.queryByTestId("regulation-card")).toBeNull();
    });

    it("يقول ما يحدث حين لا لائحة", () => {
        h.result = { data: { clubRegulations: [] }, loading: false };
        renderPage();
        expect(screen.getByText(/لم يُضف النادي لائحة بعد/)).toBeInTheDocument();
    });
});
