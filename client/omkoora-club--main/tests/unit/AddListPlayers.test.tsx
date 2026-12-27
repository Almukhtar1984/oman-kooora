import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// نتيجة «إضافة لاعبين من إكسل» تقول ما فعله الملف بتواريخ الميلاد: ما أصلحه لاعبي
// الفريق (كان فارغاً أو مقلوب اليوم والشهر)، وما لم يُقرأ فحُفظ فارغاً.

const h = vi.hoisted(() => ({ upload: vi.fn() }));

vi.mock("../../graphql", () => ({ useUploadPlayersSheet: () => [h.upload, { loading: false }] }));
vi.mock("@apollo/client", () => ({ useApolloClient: () => ({ cache: { evict: vi.fn(), gc: vi.fn() } }) }));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); } }));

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

    it("stays silent about birth dates when nothing happened to them", async () => {
        await importWith({ created: 3, duplicates: 0, failed: 0, total: 3, birthUpdated: 0, birthUnread: 0 });
        expect(screen.queryByText(/حُدّث تاريخ الميلاد/)).not.toBeInTheDocument();
        expect(screen.queryByText(/تاريخ ميلاد لم يُقرأ/)).not.toBeInTheDocument();
    });
});
