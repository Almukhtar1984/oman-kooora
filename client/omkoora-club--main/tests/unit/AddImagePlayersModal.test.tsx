import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «إضافة صورة» (2026-12-30): بطاقة اللاعب في «اللاعبين» كان بندها بلا نافذة، ولو كانت لأرسل رقم
// اللاعب حيث يريد addPersonImage رقم الشخص؛ والنافذة كانت تكتب رفض الخادم في console وحده.

const h = vi.hoisted(() => ({ add: vi.fn(), success: vi.fn(), error: vi.fn() }));

vi.mock("../../graphql", () => ({
    AllPlayers: { kind: "Document", definitions: [] },
    AllTechnicals: { kind: "Document", definitions: [] },
    AllMembers: { kind: "Document", definitions: [] },
    useAddUserImage: () => [h.add],
}));
vi.mock("notyf", () => ({ Notyf: class { success = h.success; error = h.error; open = vi.fn(); } }));
vi.mock("../../store/useStore", () => ({ default: (selector: any) => selector({ userData: {} }) }));
vi.mock("../../lib/helpers/openPrint", () => ({ openPrint: vi.fn() }));

import { AddImagePlayersModal } from "../../components/Modal/AddImagePlayersModal";
import { PlayerCard1 } from "../../components/Card/PlayerCard";

const wrap = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);
const choose = () => fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement,
    { target: { files: [new File(["png"], "face.png", { type: "image/png" })] } });
const confirm = () => screen.getByRole("button", { name: "تأكيد" });

// المعاينة تصنع رابطاً للصورة المختارة؛ jsdom بلا URL.createObjectURL.
URL.createObjectURL = vi.fn(() => "blob:face");
URL.revokeObjectURL = vi.fn();

beforeEach(() => vi.clearAllMocks());

describe("نافذة «إضافة صورة»", () => {
    it("saves the picture of the person it was opened for, and says so", async () => {
        h.add.mockResolvedValue({ data: { addPersonImage: { url: "x.PNG" } } });
        const onClose = vi.fn();
        wrap(<AddImagePlayersModal title="إضافة صورة" id="person-1" opened onClose={onClose} />);
        choose();
        await waitFor(() => expect(confirm()).not.toBeDisabled());
        fireEvent.click(confirm());
        await waitFor(() => expect(onClose).toHaveBeenCalled());
        expect(h.add.mock.calls[0][0].variables).toEqual({ id: "person-1", image: expect.any(File) });
        expect(h.success).toHaveBeenCalledWith("تم حفظ الصورة");
    });

    it("shows the server's refusal instead of closing silently", async () => {
        h.add.mockRejectedValue({ graphQLErrors: [{ message: "هذا الشخص ليس مسجّلاً في ناديك أو فريقك" }] });
        const onClose = vi.fn();
        wrap(<AddImagePlayersModal title="إضافة صورة" id="person-1" opened onClose={onClose} />);
        choose();
        await waitFor(() => expect(confirm()).not.toBeDisabled());
        fireEvent.click(confirm());
        await waitFor(() => expect(h.error).toHaveBeenCalledWith("هذا الشخص ليس مسجّلاً في ناديك أو فريقك"));
        expect(onClose).not.toHaveBeenCalled();
    });

    it("sends nothing while it does not know whose picture it is", async () => {
        wrap(<AddImagePlayersModal title="إضافة صورة" id="" opened onClose={vi.fn()} />);
        choose();
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(confirm()).toBeDisabled();
        fireEvent.click(confirm());
        expect(h.add).not.toHaveBeenCalled();
    });
});

describe("بطاقة اللاعب في «اللاعبين»", () => {
    const player = { id: "player-9", status: "accepted", person: { id: "person-9", first_name: "لاعب", second_name: "تجربة", third_name: "", tribe: "الاختبار" } };
    const openMenu = () => fireEvent.click(screen.getByTitle("الخيارات"));

    it("passes the person's id, not the player's", async () => {
        const onAddImage = vi.fn();
        wrap(<PlayerCard1 data={player as any} onAddImage={onAddImage} />);
        openMenu();
        fireEvent.click(await screen.findByRole("menuitem", { name: "إضافة صورة" }));
        expect(onAddImage).toHaveBeenCalledWith("person-9");
    });

    it("does not offer «إضافة صورة» where no window opens for it", async () => {
        wrap(<PlayerCard1 data={player as any} onEdit={vi.fn()} />);
        openMenu();
        await screen.findByRole("menuitem", { name: "تعديل المعلومات" });
        expect(screen.queryByRole("menuitem", { name: "إضافة صورة" })).not.toBeInTheDocument();
    });
});
