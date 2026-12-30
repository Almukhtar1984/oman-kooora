import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «الصورة الشخصية» في درج الطلب (2026-12-30): الطلب يعرف رقم اللاعب (entity_id)، وكانت النافذة
// تُرسله إلى addPersonImage الذي يريد رقم الشخص — فيرفضه الخادم، والنافذة تكتب الرفض في console وحده.

const h = vi.hoisted(() => ({ add: vi.fn(), getPlayer: vi.fn(), player: null as any, success: vi.fn(), error: vi.fn() }));

vi.mock("../../graphql", () => ({
    AllPlayers: { kind: "Document", definitions: [] },
    AllTechnicals: { kind: "Document", definitions: [] },
    AllMembers: { kind: "Document", definitions: [] },
    useAddUserImage: () => [h.add],
    useAssembly: () => [vi.fn(), { data: null }],
    usePlayer: () => [h.getPlayer, { data: h.player }],
}));
vi.mock("notyf", () => ({ Notyf: class { success = h.success; error = h.error; open = vi.fn(); } }));
vi.mock("../../components/Modal/UpdateAssemblyModal", () => ({ UpdateAssemblyModal: () => null }));
vi.mock("../../components/Modal/UpdatePlayersModal", () => ({ UpdatePlayersModal: () => null }));
vi.mock("../../components/Modal/AddAttachmentPlayerModal", () => ({ AddAttachmentPlayerModal: () => null }));

import { RequestEdit } from "../../components/RequestTrack/RequestEdit";

URL.createObjectURL = vi.fn(() => "blob:face");
URL.revokeObjectURL = vi.fn();

const flow = { id: "flow-1", side: "team", entity_type: "player", entity_id: "player-7", stage: "rejected_initial", done: false };
const openPhoto = () => {
    render(<MantineProvider theme={{ dir: "rtl" }}><RequestEdit flow={flow} onSaved={vi.fn()} /></MantineProvider>);
    fireEvent.click(screen.getByRole("button", { name: "الصورة الشخصية" }));
};
const choose = () => fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement,
    { target: { files: [new File(["png"], "face.png", { type: "image/png" })] } });

beforeEach(() => { vi.clearAllMocks(); h.player = null; });

describe("«الصورة الشخصية» في درج الطلب", () => {
    it("saves the picture of the player's person, not the player id", async () => {
        h.player = { player: { id: "player-7", person: { id: "person-7" } } };
        h.add.mockResolvedValue({ data: { addPersonImage: { url: "x.PNG" } } });
        openPhoto();
        expect(h.getPlayer).toHaveBeenCalledWith({ variables: { id: "player-7" }, fetchPolicy: "network-only" });
        choose();
        const confirm = screen.getByRole("button", { name: "تأكيد" });
        await waitFor(() => expect(confirm).not.toBeDisabled());
        fireEvent.click(confirm);
        await waitFor(() => expect(h.add).toHaveBeenCalled());
        expect(h.add.mock.calls[0][0].variables.id).toBe("person-7");
        await waitFor(() => expect(h.success).toHaveBeenCalledWith("تم حفظ الصورة"));
    });

    it("sends nothing until it knows whose picture it is", async () => {
        openPhoto();
        choose();
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(screen.getByRole("button", { name: "تأكيد" })).toBeDisabled();
        expect(h.add).not.toHaveBeenCalled();
    });
});
