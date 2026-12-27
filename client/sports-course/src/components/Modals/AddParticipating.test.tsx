import { MockedProvider } from "@apollo/client/testing";
import { DirectionProvider, MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeAll, describe, expect, test, vi } from "vitest";

import { AddParticipatingTeams, AllTeams } from "../../graphql";
import { AddParticipating } from "./AddParticipating";

// «إضافة فرق»: دورة النادي تختار من فرقه أولاً، وفرق الأندية الأخرى في «فرق خارجية»
// (العميل، 2026-12-27: القائمة كانت مختلطة من كل الأندية).

const notyfError = vi.fn();
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = notyfError; } }));

beforeAll(() => {
    Object.defineProperty(window, "matchMedia", {
        writable: true,
        value: (query: string) => ({
            matches: false, media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(),
            addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
        }),
    });
    window.HTMLElement.prototype.scrollIntoView = vi.fn();
});

const team = (id: string, name: string, club: { id: string; name: string }) => ({
    id, name, category: null, logo: null, phone: null, manager_name: null, activities: null, account_status: true,
    code: null, createdAt: null, updatedAt: null, club: { ...club, logo: null },
});
const A = { id: "club-a", name: "نادي الرستاق" };
const B = { id: "club-b", name: "نادي بهلاء" };
const teamsMock = {
    request: { query: AllTeams },
    result: { data: { allTeams: [team("a1", "الشباب", A), team("a2", "النجوم", A), team("b1", "الأمل", B)] } },
};

const league = (club: any) => ({ id: "league-1", name: "دوري الناشئين", numberTeams: 1, numberGroups: 2, club, participatingTeams: [] });

const renderModal = (data: any, more: any[] = []) => render(
    <MockedProvider mocks={[teamsMock, ...more]} addTypename={false}>
        <DirectionProvider initialDirection="rtl">
            <MantineProvider>
                <AddParticipating title="إضافة فرق" data={data} opened={true} onClose={() => {}} />
            </MantineProvider>
        </DirectionProvider>
    </MockedProvider>
);

const shownTeams = async () => {
    fireEvent.click(screen.getByPlaceholderText("اختر الفريق"));
    const list = await screen.findByRole("listbox");
    return within(list).queryAllByRole("option").map((option) => option.textContent);
};

describe("إضافة فرق إلى الدورة", () => {
    test("دورة النادي تفتح على فرقه، و«فرق خارجية» على الأندية الأخرى", async () => {
        renderModal(league(A));

        await waitFor(() => expect(screen.getByText("فرق النادي (داخلية) — 2")).toBeInTheDocument());
        expect(screen.getByText("فرق خارجية — 1")).toBeInTheDocument();
        expect(await shownTeams()).toEqual(["الشباب (نادي الرستاق)", "النجوم (نادي الرستاق)"]);

        fireEvent.click(screen.getByText("فرق خارجية — 1"));
        await waitFor(async () => expect(await shownTeams()).toEqual(["الأمل (نادي بهلاء)"]));
    });

    test("ودورةٌ بلا نادٍ قائمةٌ واحدة بلا تبويبين", async () => {
        renderModal(league(null));

        await waitFor(async () => expect(await shownTeams()).toHaveLength(3));
        expect(screen.queryByText(/فرق خارجية/)).not.toBeInTheDocument();
    });

    test("«تحديد كل فرق النادي» يملأ الصفوف ويُرسلها بمجموعةٍ صالحة", async () => {
        let sent: any = null;
        const create = {
            request: { query: AddParticipatingTeams },
            variableMatcher: (variables: any) => { sent = variables; return true; },
            result: { data: { createParticipatingTeams: [{ id: "e1" }, { id: "e2" }] } },
        };
        renderModal({ ...league(A), numberTeams: 2 }, [create]);
        await waitFor(() => expect(screen.getByText("فرق النادي (داخلية) — 2")).toBeInTheDocument());

        fireEvent.click(screen.getByRole("button", { name: "تحديد كل فرق النادي" }));
        fireEvent.click(screen.getByRole("button", { name: "تأكيد" }));
        await waitFor(() => expect(sent).not.toBeNull());
        expect(sent.content).toEqual([
            { group: "A", id_team: "a1", id_league: "league-1" },
            { group: "B", id_team: "a2", id_league: "league-1" },
        ]);
    });

    test("وزرّ التحديد لدورة النادي وحدها", async () => {
        renderModal(league(null));
        await waitFor(async () => expect(await shownTeams()).toHaveLength(3));
        expect(screen.queryByRole("button", { name: "تحديد كل فرق النادي" })).not.toBeInTheDocument();
    });
});
