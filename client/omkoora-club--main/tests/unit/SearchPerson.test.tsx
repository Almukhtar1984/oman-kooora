import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
    getPerson: vi.fn(),
    personResult: { data: undefined as any, error: undefined },
    getAllTeam: vi.fn(),
    teamsResult: { data: { allTeam: [] as any[] } },
    associatePlayer: vi.fn(),
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
    searchPersons: vi.fn(),
    personsResult: { data: undefined as any, loading: false },
    searchMembers: vi.fn(),
    membersResult: { data: undefined as any, loading: false, refetch: vi.fn() },
    attachMember: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useGetPerson: () => [h.getPerson, h.personResult],
    useAllTeams: () => [h.getAllTeam, h.teamsResult],
    useAssociatePlayer: () => [h.associatePlayer],
    useSearchPersons: () => [h.searchPersons, h.personsResult],
    useSearchClubMembers: () => [h.searchMembers, h.membersResult],
    useAttachMemberToTeam: () => [h.attachMember, { loading: false }],
}));

vi.mock("../../store/useStore", () => ({
    default: (selector: any) => selector({ userData: { person: { clubManagement: { club: { id: "club-1" } } } } }),
}));

vi.mock("notyf", () => ({
    Notyf: class { success = h.notyfSuccess; error = h.notyfError; },
}));

import { SearchPerson } from "../../components/Modal/SearchPerson";

const TEAMS = [
    { id: "team-1", name: "فريق الناشئين" },
    { id: "team-2", name: "الفريق الأول" },
];

const person = (over: any = {}) => ({
    id: "person-1",
    first_name: "أحمد", second_name: "بن", third_name: "محمد", tribe: "التجريبي",
    phone: "90001111", card_number: "1535903", date_birth: "1995-01-01",
    member: null, technicalApparatus: null,
    player: { id: "player-1", activity: "كرة القدم", status: "accepted", team: null },
    ...over,
});

const renderModal = () =>
    render(
        <MantineProvider theme={{ dir: "rtl" }}>
            <SearchPerson title="بحث بالرقم المدني" opened onClose={() => {}} data={null} />
        </MantineProvider>
    );

const attachButton = () => screen.getByRole("button", { name: /ضمّ اللاعب/ });

beforeEach(() => {
    vi.clearAllMocks();
    h.teamsResult = { data: { allTeam: TEAMS } };
    h.personResult = { data: { person: person() }, error: undefined };
    h.personsResult = { data: undefined, loading: false };
    h.membersResult = { data: undefined, loading: false, refetch: vi.fn() };
});

// The club searched a civil number, saw "مسجّل سابقاً" and had nowhere to go:
// the result was read-only even when the player belonged to no team at all.
describe("<SearchPerson /> (club) — ضمّ لاعب غير منضم", () => {
    it("fetches the club's teams to choose from", () => {
        renderModal();
        expect(h.getAllTeam).toHaveBeenCalledWith(expect.objectContaining({ variables: { idClub: "club-1" } }));
    });

    it("offers the team picker when the player is on no team", async () => {
        renderModal();
        expect(await screen.findByText(/غير منضم لأي فريق/)).toBeInTheDocument();
        expect(screen.getByPlaceholderText("اختر الفريق")).toBeInTheDocument();
    });

    it("attaches the player to the team the club picks", async () => {
        h.associatePlayer.mockImplementation((opts: any) => opts.onCompleted());
        renderModal();

        userEvent.click(await screen.findByPlaceholderText("اختر الفريق"));
        fireEvent.mouseDown(await screen.findByRole("option", { name: "الفريق الأول", hidden: true }));
        await waitFor(() => expect(attachButton()).not.toBeDisabled());
        fireEvent.click(attachButton());

        await waitFor(() => expect(h.associatePlayer).toHaveBeenCalledTimes(1));
        expect(h.associatePlayer.mock.calls[0][0].variables).toEqual({
            id_player: "player-1",
            id_team: "team-2",
        });
        expect(h.notyfSuccess).toHaveBeenCalledWith("تم ضمّ اللاعب إلى الفريق");
    });

    it("will not attach before a team is chosen", async () => {
        renderModal();
        await screen.findByText(/غير منضم لأي فريق/);
        expect(attachButton()).toBeDisabled();
        expect(h.associatePlayer).not.toHaveBeenCalled();
    });

    it("reports a failed attach instead of closing silently", async () => {
        h.associatePlayer.mockImplementation((opts: any) => opts.onError(new Error("boom")));
        renderModal();

        userEvent.click(await screen.findByPlaceholderText("اختر الفريق"));
        fireEvent.mouseDown(await screen.findByRole("option", { name: "فريق الناشئين", hidden: true }));
        await waitFor(() => expect(attachButton()).not.toBeDisabled());
        fireEvent.click(attachButton());

        await waitFor(() => expect(h.notyfError).toHaveBeenCalledWith("تعذّر ضمّ اللاعب"));
    });

    it("says transfers are a different flow when the player already has a team", async () => {
        h.personResult = {
            data: { person: person({ player: { id: "player-1", team: { id: "t-9", name: "فريق آخر" } } }) },
            error: undefined,
        };
        renderModal();

        expect(await screen.findByText(/منضم بالفعل إلى فريق/)).toBeInTheDocument();
        expect(screen.queryByPlaceholderText("اختر الفريق")).not.toBeInTheDocument();
    });

    it("offers nothing to attach for a person who is not a player", async () => {
        h.personResult = { data: { person: person({ player: null }) }, error: undefined };
        renderModal();

        await waitFor(() => expect(screen.getByText("1535903")).toBeInTheDocument());
        expect(screen.queryByPlaceholderText("اختر الفريق")).not.toBeInTheDocument();
        expect(screen.queryByText(/منضم بالفعل/)).not.toBeInTheDocument();
    });
});

// Team names repeat across clubs — فريق الجزيرة exists in three of them — so a
// player registered into the wrong same-named team looks perfectly normal until
// the club behind that team is read out loud.
describe("<SearchPerson /> (club) — فريق يحمل نفس الاسم في نادٍ آخر", () => {
    const inClub = (clubId: string, clubName: string) => ({
        player: {
            id: "player-1",
            status: "waiting",
            team: { id: "team-9", name: "فريق الجزيرة", club: { id: clubId, name: clubName } },
        },
    });

    it("يحذّر بوضوح عندما يكون الفريق تابعاً لنادٍ آخر", async () => {
        h.personResult = { data: { person: person(inClub("club-9", "نادي بهلاء")) }, error: undefined };
        renderModal();

        const warning = await screen.findByText(/مسجَّل في نادٍ آخر/);
        expect(warning).toHaveTextContent("نادي بهلاء");
        expect(screen.getByText("نادٍ آخر")).toBeInTheDocument();   // الشارة بجانب اسم النادي
        expect(screen.queryByPlaceholderText("اختر الفريق")).not.toBeInTheDocument();
    });

    it("يذكر حالة التسجيل حتى يعرف النادي أنه ما زال قيد الاعتماد", async () => {
        h.personResult = { data: { person: person(inClub("club-9", "نادي بهلاء")) }, error: undefined };
        renderModal();

        expect(await screen.findByText(/بانتظار اعتماد الفريق/)).toBeInTheDocument();
    });

    it("لا يحذّر عندما يكون الفريق من نادي المستخدم نفسه", async () => {
        h.personResult = { data: { person: person(inClub("club-1", "نادي الرستاق")) }, error: undefined };
        renderModal();

        expect(await screen.findByText(/منضم بالفعل إلى/)).toBeInTheDocument();
        expect(screen.queryByText(/مسجَّل في نادٍ آخر/)).not.toBeInTheDocument();
    });

    it("يعرض اسم الفريق مقروناً بناديه", async () => {
        h.personResult = { data: { person: person(inClub("club-9", "نادي بهلاء")) }, error: undefined };
        renderModal();

        expect(await screen.findByText("فريق الجزيرة — نادي بهلاء")).toBeInTheDocument();
    });
});

// «من هنا يعمل بحث ولا ينجح… خليه ريال تايم» (العميل، 2026-12-05): بحث الشريط
// العلوي كان يطلب الرقم المدني كاملاً من سجلّ الأشخاص وحده، فعضو الجمعية الذي
// حُذف سجلّه من اللاعبين لا يظهر أبداً.
describe("<SearchPerson /> (club) — البحث وهو يكتب", () => {
    const member = (over: any = {}) => ({
        id: "asm-1",
        first_name: "سالم", second_name: "بن", third_name: "خالد", tribe: "التجريبي",
        card_number: "99000301", membership_number: "M-7", status: null,
        team: null, affiliations: [],
        ...over,
    });

    beforeEach(() => {
        // لا بطاقة مفتوحة: النافذة تبدأ بالبحث.
        h.personResult = { data: undefined, error: undefined };
    });

    const typeQuery = (text: string) =>
        fireEvent.change(screen.getByPlaceholderText(/اكتب الاسم أو الرقم المدني/), { target: { value: text } });

    it("يبحث بعد التوقّف عن الكتابة، في الجمعية وفي الأشخاص معاً", async () => {
        renderModal();
        typeQuery("سالم");
        await waitFor(() => expect(h.searchMembers).toHaveBeenCalledWith({ variables: { query: "سالم" } }));
        expect(h.searchPersons).toHaveBeenCalledWith({ variables: { query: "سالم" } });
    });

    it("يحوّل الأرقام العربية في الرقم المدني قبل البحث", async () => {
        renderModal();
        typeQuery("٩٩٠٠٠٣٠١");
        await waitFor(() => expect(h.searchMembers).toHaveBeenCalledWith({ variables: { query: "99000301" } }));
    });

    it("لا يبحث بحرف واحد", async () => {
        renderModal();
        typeQuery("س");
        await new Promise((r) => setTimeout(r, 500));
        expect(h.searchMembers).not.toHaveBeenCalled();
        expect(h.searchPersons).not.toHaveBeenCalled();
    });

    it("يُظهر عضو الجمعية الذي لا فريق له، ويضمّه إلى الفريق المختار", async () => {
        h.membersResult = { data: { searchClubMembers: [member()] }, loading: false, refetch: vi.fn() };
        h.personsResult = { data: { searchPersons: [] }, loading: false };
        h.attachMember.mockResolvedValue({ data: { attachMemberToTeam: { status: true, message: "أُضيف" } } });
        renderModal();
        typeQuery("99000301");

        expect(await screen.findByText("في الجمعية العمومية لناديك")).toBeInTheDocument();
        expect(screen.getByText("غير مسجّل في فريق")).toBeInTheDocument();

        userEvent.click(screen.getByPlaceholderText("اختر الفريق"));
        fireEvent.mouseDown(await screen.findByRole("option", { name: "الفريق الأول", hidden: true }));
        const attach = screen.getByRole("button", { name: /ضمّه إلى الفريق/ });
        await waitFor(() => expect(attach).not.toBeDisabled());
        fireEvent.click(attach);

        await waitFor(() => expect(h.attachMember).toHaveBeenCalledWith({ variables: { idAssembly: "asm-1", idTeam: "team-2" } }));
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalledWith("أُضيف"));
    });

    it("يذكر فريق العضو المسجّل في فريق، بلا زر ضمّ", async () => {
        h.membersResult = {
            data: { searchClubMembers: [member({ affiliations: [{ role: "player", team: { id: "team-1", name: "فريق الناشئين" } }] })] },
            loading: false, refetch: vi.fn(),
        };
        renderModal();
        typeQuery("سالم");

        expect(await screen.findByText("لاعب في فريق الناشئين")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /ضمّه/ })).not.toBeInTheDocument();
    });

    it("يقول «لا توجد نتائج» بدل أن يبقى صامتاً", async () => {
        h.membersResult = { data: { searchClubMembers: [] }, loading: false, refetch: vi.fn() };
        h.personsResult = { data: { searchPersons: [] }, loading: false };
        renderModal();
        typeQuery("زززز");

        expect(await screen.findByText(/لا توجد نتائج مطابقة/)).toBeInTheDocument();
    });

    it("اختيار شخص من النتائج يفتح بطاقته برقمه المدني", async () => {
        h.personsResult = { data: { searchPersons: [person({ player: { team: null } })] }, loading: false };
        h.getPerson.mockImplementation((opts: any) => opts.onCompleted({ person: person() }));
        renderModal();
        typeQuery("أحمد");

        fireEvent.click(await screen.findByText("أحمد بن محمد التجريبي"));
        await waitFor(() => expect(h.getPerson).toHaveBeenCalledWith(expect.objectContaining({ variables: { cardNumber: "1535903" } })));
        expect(await screen.findByText(/غير منضم لأي فريق/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /رجوع إلى النتائج/ })).toBeInTheDocument();
    });
});
