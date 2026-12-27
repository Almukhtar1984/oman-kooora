import React, { useState } from "react";
import { MantineProvider } from "@mantine/core";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «المشاركة» ← «الانضمام» من الجوال كانت تقول «فشل قبول الانضمام» (العميل، 2026-12-27):
// البطاقة ترسل معرّف الدورة بدل معرّف سطر مشاركة الفريق، فيرفضه الخادم. والجدول على
// الكمبيوتر كان يرسل السطر الصحيح. هنا يُضغط كما يضغط الفريق بمقاس جوال 375.

const h = vi.hoisted(() => ({
    mobile: true,
    accept: vi.fn(),
    reject: vi.fn(),
    accepting: false,
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
}));

vi.mock("@mantine/hooks", async (original) => ({ ...(await original<any>()), useMediaQuery: () => h.mobile }));
vi.mock("../../lib/helpers/openPrint", () => ({ openPrint: vi.fn() }));
vi.mock("notyf", () => ({ Notyf: class { success = h.notyfSuccess; error = h.notyfError; } }));
vi.mock("../../graphql", async (original) => ({
    ...(await original<any>()),
    useAccepteParticipatingTeams: () => [h.accept, { loading: h.accepting }],
    useRejecteParticipatingTeams: () => [h.reject, { loading: false }],
}));

import { LeaguesTabel } from "../../components/Tables";
import { TeamParticipationAccptedModal } from "../../components/Modal/TeamParticipationAccpted";

const LEAGUE = "league-1";
const ENTRY = "entry-mine";
const league = (over: any = {}) => ({
    id: LEAGUE,
    name: "بطولة الشباب",
    description: "",
    numberTeams: 8,
    numberGroups: 2,
    inscriptionExpiryDate: "2020-01-01",   // التسجيل انتهى، والدورة لم تنتهِ: الخادم يقبل الردّ
    startDate: "2026-01-01",
    expiryDate: "2999-12-31",
    matchs: [],
    participatingTeams: [
        { id: "entry-other", status: "waiting", team: { id: "other" } },
        { id: ENTRY, status: "waiting", team: { id: "mine" } },
    ],
    ...over,
});

const noop = () => {};
// كما تربطهما صفحة «المسابقات» (pages/leagues.tsx).
const Page = ({ data }: { data: any[] }) => {
    const [opened, setOpened] = useState<any>(false);
    const [selected, setSelected] = useState<any>([]);
    return (
        <>
            <LeaguesTabel
                data={data}
                idTeam={"mine" as any}
                setSelectedData={noop}
                setOpenShowGroupsModal={noop}
                setOpenShowMatchsModal={noop}
                setOpenEditModal={noop}
                setOpenDeleteModal={noop}
                setOpenAddParticipatingModal={noop}
                setOpenEditParticipatingModal={noop}
                setOpenAddMatchModal={noop}
                setOpenAddParticipatingPlayersModal={noop}
                setOpenAddParticipatingTechnicalStaffModal={noop}
                setOpenTeamParticipationAccptedModal={setOpened}
                setSelectedParticipationTeam={setSelected}
            />
            <TeamParticipationAccptedModal
                title="المشاركة في البطولة"
                opened={Boolean(opened)}
                SelectedParticipationTeam={selected}
                onClose={() => setOpened(false)}
            />
        </>
    );
};

const renderPage = (data = [league()]) => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <Page data={data} />
    </MantineProvider>
);

// ⋮ الدورة: زرّ القائمة (Mantine يعلّمه aria-haspopup).
const openMenu = () => fireEvent.click(document.querySelector('[aria-haspopup="menu"]') as Element);

const openInvitation = async () => {
    openMenu();
    fireEvent.click(await screen.findByText("المشاركة"));
    expect(await screen.findByText("هل تريد الانضمام الى البطولة ؟")).toBeInTheDocument();
};

beforeEach(() => {
    vi.clearAllMocks();
    h.mobile = true;
    h.accepting = false;
    Object.assign(window, { innerWidth: 375 });
});

describe("المشاركة في دورة من الجوال (375)", () => {
    it("«الانضمام» يرسل معرّف سطر مشاركة الفريق لا الدورة", async () => {
        h.accept.mockImplementation((options: any) => options.onCompleted({ accepteParticipatingTeams: { status: true } }));
        renderPage();
        await openInvitation();
        fireEvent.click(screen.getByRole("button", { name: "الانضمام" }));

        expect(h.accept).toHaveBeenCalledTimes(1);
        expect(h.accept.mock.calls[0][0].variables).toEqual({ id: ENTRY });
        expect(h.accept.mock.calls[0][0].variables.id).not.toBe(LEAGUE);
        expect(h.notyfSuccess).toHaveBeenCalledWith("تم قبول الانضمام");
        await waitFor(() => expect(screen.queryByText("هل تريد الانضمام الى البطولة ؟")).not.toBeInTheDocument());
    });

    it("و«الرفض» كذلك", async () => {
        h.reject.mockImplementation((options: any) => options.onCompleted({ rejecteParticipatingTeams: { status: true } }));
        renderPage();
        await openInvitation();
        fireEvent.click(screen.getByRole("button", { name: "الرفض" }));

        expect(h.reject.mock.calls[0][0].variables).toEqual({ id: ENTRY });
        expect(h.notyfSuccess).toHaveBeenCalledWith("تم رفض الانضمام");
    });

    it("وسبب الخادم يُعرض بدل النص العام", async () => {
        h.accept.mockImplementation((options: any) => options.onError({ graphQLErrors: [{ message: "انتهت الدورة" }] }));
        renderPage();
        await openInvitation();
        fireEvent.click(screen.getByRole("button", { name: "الانضمام" }));

        expect(h.notyfError).toHaveBeenCalledWith("انتهت الدورة");
        expect(h.notyfSuccess).not.toHaveBeenCalled();
    });

    it("و{status:false} فشلٌ لا نجاح، والنافذة تبقى", async () => {
        h.accept.mockImplementation((options: any) => options.onCompleted({ accepteParticipatingTeams: { status: false } }));
        renderPage();
        await openInvitation();
        fireEvent.click(screen.getByRole("button", { name: "الانضمام" }));

        expect(h.notyfError).toHaveBeenCalledWith("فشل قبول الانضمام");
        expect(h.notyfSuccess).not.toHaveBeenCalled();
        expect(screen.getByText("هل تريد الانضمام الى البطولة ؟")).toBeInTheDocument();
    });

    it("والأزرار معطّلة أثناء الإرسال", async () => {
        h.accepting = true;
        renderPage();
        await openInvitation();
        expect(screen.getByRole("button", { name: "الرفض" })).toBeDisabled();
        await act(async () => { fireEvent.click(screen.getByRole("button", { name: "الرفض" })); });
        expect(h.reject).not.toHaveBeenCalled();
    });

    it("ولا «المشاركة» بعد انتهاء الدورة: الخادم لا يقبل الردّ فيها", async () => {
        renderPage([league({ expiryDate: "2020-02-01" })]);
        openMenu();
        await screen.findByText("عرض المباريات");
        expect(screen.queryByText("المشاركة")).not.toBeInTheDocument();
    });

    it("والجدول على الكمبيوتر يرسل السطر نفسه", async () => {
        h.mobile = false;
        h.accept.mockImplementation((options: any) => options.onCompleted({ accepteParticipatingTeams: { status: true } }));
        renderPage();
        await openInvitation();
        fireEvent.click(screen.getByRole("button", { name: "الانضمام" }));
        expect(h.accept.mock.calls[0][0].variables).toEqual({ id: ENTRY });
    });
});
