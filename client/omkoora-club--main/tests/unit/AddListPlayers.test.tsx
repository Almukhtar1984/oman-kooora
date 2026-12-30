import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// نتيجة «إضافة لاعبين من إكسل» تقول ما فعله الملف بتواريخ الميلاد: ما أصلحه لاعبي
// الفريق (كان فارغاً أو مقلوب اليوم والشهر)، وما لم يُقرأ فحُفظ فارغاً.

const h = vi.hoisted(() => ({ upload: vi.fn(), open: vi.fn() }));

vi.mock("../../graphql", () => ({ useUploadPlayersSheet: () => [h.upload, { loading: false }] }));
vi.mock("@apollo/client", () => ({ useApolloClient: () => ({ cache: { evict: vi.fn(), gc: vi.fn() } }) }));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); open = h.open; } }));

import { AddListPlayers } from "../../components/Modal/AddListPlayers";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const importWith = async (result: any) => {
    h.upload.mockResolvedValue({ data: { uploadPlayersSheet: result } });
    render(<MantineProvider theme={{ dir: "rtl" }}><AddListPlayers title="" opened data="team-1" onClose={vi.fn()} /></MantineProvider>);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "players.xlsx", { type: XLSX })] } });
    const go = screen.getByRole("button", { name: /استيراد/ });
    await waitFor(() => expect(go).not.toBeDisabled());
    fireEvent.click(go);
    await screen.findByText("تمّ الاستيراد");
};

beforeEach(() => vi.clearAllMocks());

describe("AddListPlayers — تواريخ الميلاد في النتيجة", () => {
    it("says how many birth dates the file repaired and how many it could not read", async () => {
        await importWith({ created: 3, duplicates: 4, failed: 0, total: 7, birthUpdated: 2, birthUnread: 1 });
        expect(h.upload).toHaveBeenCalledWith({ variables: { teamId: "team-1", file: expect.any(File) } });
        expect(screen.getByText(/حُدّث تاريخ الميلاد/).textContent).toContain("2");
        expect(screen.getByText(/تاريخ ميلاد لم يُقرأ/).textContent).toContain("1");
    });

    // كان الملف يقصّ الاسم إلى 20 حرفاً بصمت (2026-12-30): الصفّ لا يُضاف، ويُذكر رقمه وسببه.
    it("lists the rows left out because a name is longer than its field", async () => {
        await importWith({
            created: 1, duplicates: 0, failed: 0, total: 2, tooLong: 1,
            tooLongRows: ["الصف 3: «القبيلة» في الملف 26 حرفاً، وخانته 20 حرفاً على الأكثر — لم يُضف"],
        });
        expect(screen.getByText(/لم يُضف لأن اسمه أطول من خانته/).textContent).toContain("1");
        expect(screen.getByText("الصف 3: «القبيلة» في الملف 26 حرفاً، وخانته 20 حرفاً على الأكثر — لم يُضف")).toBeInTheDocument();
    });

    // كان حدّ الملف هنا 20 ميجا والخادم يسقط عند 10 (2026-12-29)، وما تجاوز الحدّ يُترك بصمت.
    it("refuses a file over the server's limit when it is dropped, and says why", async () => {
        render(<MantineProvider theme={{ dir: "rtl" }}><AddListPlayers title="" opened data="team-1" onClose={vi.fn()} /></MantineProvider>);
        const big = new File(["x"], "players.xlsx", { type: XLSX });
        Object.defineProperty(big, "size", { value: 12_400_000 });
        fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, { target: { files: [big] } });
        await waitFor(() => expect(h.open).toHaveBeenCalledWith(expect.objectContaining({
            type: "error", message: "الملف «players.xlsx» حجمه 12.4 ميجابايت، والحدّ 10 ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه",
        })));
        expect(screen.getByRole("button", { name: /استيراد/ })).toBeDisabled();
        expect(h.upload).not.toHaveBeenCalled();
    });

    it("stays silent about birth dates when nothing happened to them", async () => {
        await importWith({ created: 3, duplicates: 0, failed: 0, total: 3, birthUpdated: 0, birthUnread: 0 });
        expect(screen.queryByText(/حُدّث تاريخ الميلاد/)).not.toBeInTheDocument();
        expect(screen.queryByText(/تاريخ ميلاد لم يُقرأ/)).not.toBeInTheDocument();
    });
});
