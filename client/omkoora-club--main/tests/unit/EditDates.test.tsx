import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// التواريخ الفارغة في نوافذ الإضافة والتعديل (2026-12-29).
//
// كانت النوافذ تكتب للفارغ عند أي حفظ: new Date(null) يوم 1970-01-01، وdayjs(null) «Invalid Date»،
// وdayjs(undefined) تاريخ اليوم. القاعدة: فتحٌ ثم حفظٌ دون لمس التاريخ لا يغيّر الفارغ ولا الموجود.
// لكل نافذةٍ سجلٌّ فارغ وسجلٌّ له تواريخ (ومنها تاريخ ميلادٍ بصيغةٍ قديمة يقرؤها parseDate).

const h = vi.hoisted(() => ({
    data: {} as Record<string, any>,
    calls: {} as Record<string, any[]>,
    errors: [] as string[],
}));

vi.mock("../../graphql", () => {
    const DOC = { kind: "Document", definitions: [] };
    const lazy = (name: string) => () => [vi.fn(), { loading: false, error: undefined, data: h.data[name] }];
    const mutation = (name: string) => () => [
        (options: any) => { (h.calls[name] ||= []).push(options); return Promise.resolve({ data: {} }); },
        { loading: false },
    ];
    return {
        AllTechnicals: DOC, AllClubManagement: DOC, AllMembers: DOC, AllAssembly: DOC, AllPlayers: DOC,
        AllPlayersClubLoan: DOC, AllPlayersClubTransferred: DOC,
        useMember: lazy("member"), useClubManagement: lazy("clubManagement"), useTechnical: lazy("technical"), usePlayer: lazy("player"),
        useAllTeams: lazy("allTeams"), useAllClub: lazy("allClub"), usePermission: lazy("permission"),
        useChangeStatusMember: mutation("changeStatus"), useUpdateMember: mutation("updateMember"),
        useAdminUpdateMember: mutation("adminUpdateMember"), useUpdatePermission: mutation("updatePermission"),
        useUpdateClubManagement: mutation("updateClubManagement"), useUpdateTechnical: mutation("updateTechnical"),
        useAddAssembly: mutation("addAssembly"), useUpdateAssembly: mutation("updateAssembly"), useAddTechnical: mutation("addTechnical"),
        useAddPlayer: mutation("addPlayer"), useCreateMember: mutation("createMember"), useAddClubManagement: mutation("addClubManagement"),
        useAddMember: mutation("addMember"), useAddPermission: mutation("addPermission"), useCreateTransfer: mutation("createTransfer"),
        useMeetingTypes: () => ({ data: { meetingTypes: [] } }), useMeetingCommittees: () => ({ data: { meetingCommittees: [] } }),
        useClubFees: () => ({ data: { myClubFees: [] } }),
    };
});
vi.mock("../../store/useStore", () => ({
    default: (pick: any) => pick({ userData: { person: { clubManagement: { club: { id: "club-1" } } }, permission: null } }),
}));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = (message: any) => { h.errors.push(String(message?.message ?? message)); }; open = vi.fn(); } }));

import { UpdatePowerModal } from "../../components/Modal/UpdatePowerModal";
import { UpdateAdminMemberModal } from "../../components/Modal/UpdateAdminMemberModal";
import { UpdateMemberModal } from "../../components/Modal/UpdateMemberModal";
import { UpdateTechnicalModal } from "../../components/Modal/UpdateTechnicalModal";
import { UpdateAssemblyModal } from "../../components/Modal/UpdateAssemblyModal";
import { AddTechnicalModal } from "../../components/Modal/AddTechnicalModal";
import { AddPlayerModal } from "../../components/Modal/AddPlayerModal";
import { AddMembersModal } from "../../components/Modal/AddMembersModal";
import { AddPowerModal } from "../../components/Modal/AddPowerModal";
import { PlayersLoanModal } from "../../components/Modal/PlayersLoanModal";

const person = (date_birth: string | null) => ({
    id: "p-1", first_name: "سالم", second_name: "بن", third_name: "علي", tribe: "التجريبي", phone: "90001111",
    card_number: "1234567", date_birth, personal_picture: null, user: { id: "u-1", email: "x@example.com", permission: null },
});
const EMPTY = { membership_date: null as string | null, membership_date_end: null as string | null, date_birth: "" };
const FILLED = { membership_date: "2024-03-01", membership_date_end: "2027-12-31", date_birth: "15/03/2008" };
// للأعضاء والجهاز الفني: تاريخ البداية إلزامي (العمود NOT NULL)، والنهاية والميلاد قد يفرغان.
const START_ONLY = { membership_date: "2024-03-01", membership_date_end: null as string | null, date_birth: "" };
type Dates = typeof EMPTY | typeof FILLED;

const show = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);
const submit = async (formId: string) => {
    await waitFor(() => expect(document.getElementById(formId)).toBeTruthy());
    fireEvent.submit(document.getElementById(formId)!);
};
const sent = async (name: string) => {
    await waitFor(() => expect(h.calls[name]?.length).toBeGreaterThan(0));
    return h.calls[name][0].variables.content;
};
// ما يُرسَل لتاريخ ميلادٍ لم يُلمس: المحفوظ كما هو، والفارغ null.
const birthBack = (dates: Dates) => (dates.date_birth ? dates.date_birth : null);

beforeEach(() => {
    h.data = {};
    h.calls = {};
    h.errors = [];
});

/** لم يُرسَل شيء، والرسالة ظاهرة. */
const blocked = async (name: string, message: string) => {
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(h.calls[name]).toBeUndefined();
};

describe("نوافذ التعديل: فتحٌ ثم حفظٌ دون لمس التواريخ لا يغيّرها", () => {
    for (const [label, dates] of [["سجلٌّ بلا تواريخ", EMPTY], ["سجلٌّ له تواريخ", FILLED]] as const) {
        it(`حساب إدارة النادي — ${label}`, async () => {
            h.data.clubManagement = { clubManagement: { id: "cm-1", role: "2", membership_date: dates.membership_date, membership_date_end: dates.membership_date_end, person: person(dates.date_birth) } };
            show(<UpdatePowerModal title="" opened onClose={() => {}} id="cm-1" />);
            await submit("submit_form");
            const content = await sent("updateClubManagement");
            expect([content.membership_date, content.membership_date_end, content.user.person.date_birth])
                .toEqual([dates.membership_date, dates.membership_date_end, birthBack(dates)]);
        });
    }

    for (const [label, dates] of [["بتاريخ بدايةٍ وحده", START_ONLY], ["سجلٌّ له تواريخ", FILLED]] as const) {
        it(`عضو مجلس الإدارة (السوبر أدمن) — ${label}`, async () => {
            h.data.member = { member: { id: "m-1", classification: "عضو", paid: false, occupation: "عضو", membership_date: dates.membership_date, membership_date_end: dates.membership_date_end, person: person(dates.date_birth) } };
            show(<UpdateAdminMemberModal title="" opened onClose={() => {}} id="m-1" />);
            await submit("submit_form");
            const content = await sent("adminUpdateMember");
            expect([content.membership_date, content.membership_date_end, content.user.person.date_birth])
                .toEqual([dates.membership_date, dates.membership_date_end, birthBack(dates)]);
        });

        it(`عضو مجلس الإدارة — ${label}`, async () => {
            h.data.member = { member: { id: "m-1", classification: "عضو", paid: false, occupation: "عضو", membership_date: dates.membership_date, membership_date_end: dates.membership_date_end, person: person(dates.date_birth) } };
            show(<UpdateMemberModal title="" opened onClose={() => {}} id="m-1" />);
            await submit("submit_form");
            const content = await sent("updateMember");
            expect([content.membership_date, content.membership_date_end, content.person.date_birth])
                .toEqual([dates.membership_date, dates.membership_date_end, birthBack(dates)]);
        });

        it(`الجهاز الفني — ${label}`, async () => {
            h.data.technical = { technicalApparatus: { id: "t-1", classification: "مدرب", paid: false, occupation: "مدرب", membership_date: dates.membership_date, membership_date_end: dates.membership_date_end, person: person(dates.date_birth) } };
            show(<UpdateTechnicalModal title="" opened onClose={() => {}} id="t-1" />);
            await submit("submit_form");
            const content = await sent("updateTechnical");
            expect([content.membership_date, content.membership_date_end, content.person.date_birth])
                .toEqual([dates.membership_date, dates.membership_date_end, birthBack(dates)]);
        });
    }

    // تاريخ بداية العضوية إلزامي للأعضاء والجهاز الفني: بدونه لا يُرسل شيء، وتظهر الرسالة.
    it("عضو مجلس الإدارة (السوبر أدمن) بلا تاريخ بداية: لا يُرسل", async () => {
        h.data.member = { member: { id: "m-1", classification: "عضو", paid: false, occupation: "عضو", ...EMPTY, person: person("") } };
        show(<UpdateAdminMemberModal title="" opened onClose={() => {}} id="m-1" />);
        await submit("submit_form");
        await blocked("adminUpdateMember", "اختر تاريخ بداية العضوية");
    });

    it("عضو مجلس الإدارة بلا تاريخ بداية: لا يُرسل", async () => {
        h.data.member = { member: { id: "m-1", classification: "عضو", paid: false, occupation: "عضو", ...EMPTY, person: person("") } };
        show(<UpdateMemberModal title="" opened onClose={() => {}} id="m-1" />);
        await submit("submit_form");
        await blocked("updateMember", "اختر تاريخ بداية العضوية");
    });

    it("الجهاز الفني بلا تاريخ بداية: لا يُرسل", async () => {
        h.data.technical = { technicalApparatus: { id: "t-1", classification: "مدرب", paid: false, occupation: "مدرب", ...EMPTY, person: person("") } };
        show(<UpdateTechnicalModal title="" opened onClose={() => {}} id="t-1" />);
        await submit("submit_form");
        await blocked("updateTechnical", "اختر تاريخ بداية العضوية");
    });

    it("عضو الجمعية العمومية: تاريخ ميلادٍ فارغ يبقى فارغاً، والموجود كما هو", async () => {
        for (const birth of [null, "2001-02-03"]) {
            h.calls = {};
            const { unmount } = show(<UpdateAssemblyModal title="" opened onClose={() => {}} data={{
                id: "a-1", first_name: "سالم", second_name: "بن", third_name: "علي", tribe: "التجريبي", card_number: "1234567", phone: "90001111",
                date_birth: birth, membership_date: null, gender: "male", subscription_date: null,
            }} />);
            await submit("submit_form");
            const content = await sent("updateAssembly");
            expect(content.date_birth).toBe(birth);
            unmount();
        }
    });
});

describe("نوافذ الإضافة: التاريخ المتروك فارغاً يُرسَل null — لا «Invalid Date» ولا تاريخ اليوم", () => {
    it("الجهاز الفني: بلا تاريخ بداية لا يُرسل (العمود NOT NULL)", async () => {
        show(<AddTechnicalModal title="" opened onClose={() => {}} id="team-1" />);
        await submit("add_technical_form");
        await blocked("addTechnical", "اختر تاريخ بداية العضوية");
    });

    it("اللاعب", async () => {
        show(<AddPlayerModal title="" opened onClose={() => {}} id="team-1" />);
        await submit("add_player_form");
        const content = await sent("addPlayer");
        expect(content.person.date_birth).toBeNull();
    });

    it("عضو مجلس الإدارة: بلا تاريخ بداية لا يُرسل (العمود NOT NULL)", async () => {
        show(<AddMembersModal title="" opened onClose={() => {}} id="team-1" />);
        await submit("submit_form");
        await blocked("createMember", "اختر تاريخ بداية العضوية");
    });

    it("حساب إدارة النادي", async () => {
        show(<AddPowerModal title="" opened onClose={() => {}} id="club-1" />);
        await submit("submit_form");
        const content = await sent("addClubManagement");
        expect([content.membership_date, content.membership_date_end, content.user.person.date_birth]).toEqual([null, null, null]);
    });

    // إعارةٌ بلا نهاية لا يعيد الخادم لاعبها أبداً، وكانت تُكتب بتاريخ اليوم: كنسخة الفريق، لا تُرسل.
    it("الإعارة: بلا تاريخَي بداية ونهاية لا تُرسل، برسالة نسخة الفريق", async () => {
        h.data.player = { player: { id: "pl-1", team: { id: "t-1", club: { id: "club-1" } }, person: person("2001-02-03") } };
        show(<PlayersLoanModal title="" opened onClose={() => {}} data={{ id: "pl-1" }} />);
        await submit("submit_form");
        await waitFor(() => expect(h.errors).toContain("حدد تاريخ بداية ونهاية الإعارة"));
        expect(h.calls.createTransfer).toBeUndefined();
    });
});
