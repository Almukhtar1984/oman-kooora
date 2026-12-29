import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// التواريخ الفارغة في نوافذ الإضافة والتعديل (2026-12-29) — لوحة الفريق.
//
// كانت النوافذ تكتب للفارغ عند أي حفظ: new Date(null) يوم 1970-01-01، وdayjs(null) «Invalid Date».
// القاعدة: فتحٌ ثم حفظٌ دون لمس التاريخ لا يغيّر الفارغ ولا الموجود.

const h = vi.hoisted(() => ({
    data: {} as Record<string, any>,
    calls: {} as Record<string, any[]>,
}));

vi.mock("../../graphql", () => {
    const DOC = { kind: "Document", definitions: [] };
    const lazy = (name: string) => () => [vi.fn(), { loading: false, error: undefined, data: h.data[name] }];
    const mutation = (name: string) => () => [
        (options: any) => { (h.calls[name] ||= []).push(options); return Promise.resolve({ data: {} }); },
        { loading: false },
    ];
    return {
        AllTechnicals: DOC, AllMembers: DOC, AllTeams: DOC,
        useMember: lazy("member"), useTechnical: lazy("technical"),
        useUpdateMember: mutation("updateMember"), useUpdateTechnical: mutation("updateTechnical"),
        useAddTechnical: mutation("addTechnical"), useAddMember: mutation("addMember"), useAddTeam: mutation("addTeam"),
    };
});
vi.mock("../../store/useStore", () => ({
    default: (pick: any) => pick({ userData: { person: { member: { team: { id: "team-1" } } }, permission: null } }),
}));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); open = vi.fn(); } }));

import { UpdateMembersModal } from "../../components/Modal/UpdateMembersModal";
import { UpdateTechnicalModal } from "../../components/Modal/UpdateTechnicalModal";
import { AddTechnicalModal } from "../../components/Modal/AddTechnicalModal";
import { AddMembersModal } from "../../components/Modal/AddMembersModal";

const person = (date_birth: string | null) => ({
    id: "p-1", first_name: "سالم", second_name: "بن", third_name: "علي", tribe: "التجريبي", phone: "90001111",
    card_number: "1234567", date_birth, personal_picture: null,
});
const EMPTY = { membership_date: null as string | null, membership_date_end: null as string | null, date_birth: "" };
const FILLED = { membership_date: "2024-03-01", membership_date_end: "2027-12-31", date_birth: "15/03/2008" };
// تاريخ البداية إلزامي للأعضاء والجهاز الفني (العمود NOT NULL)، والنهاية والميلاد قد يفرغان.
const START_ONLY = { membership_date: "2024-03-01", membership_date_end: null as string | null, date_birth: "" };
type Dates = typeof START_ONLY | typeof FILLED;

const show = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);
const submit = async (formId: string) => {
    await waitFor(() => expect(document.getElementById(formId)).toBeTruthy());
    fireEvent.submit(document.getElementById(formId)!);
};
const sent = async (name: string) => {
    await waitFor(() => expect(h.calls[name]?.length).toBeGreaterThan(0));
    return h.calls[name][0].variables.content;
};
const birthBack = (dates: Dates) => (dates.date_birth ? dates.date_birth : null);

beforeEach(() => {
    h.data = {};
    h.calls = {};
});

/** لم يُرسَل شيء، والرسالة ظاهرة. */
const blocked = async (name: string, message: string) => {
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(h.calls[name]).toBeUndefined();
};

describe("نوافذ التعديل في الفريق: فتحٌ ثم حفظٌ دون لمس التواريخ لا يغيّرها", () => {
    for (const [label, dates] of [["بتاريخ بدايةٍ وحده", START_ONLY], ["سجلٌّ له تواريخ", FILLED]] as const) {
        it(`عضو مجلس الإدارة — ${label}`, async () => {
            h.data.member = { member: { id: "m-1", classification: "عضو", paid: false, occupation: "عضو", membership_date: dates.membership_date, membership_date_end: dates.membership_date_end, person: person(dates.date_birth) } };
            show(<UpdateMembersModal title="" opened onClose={() => {}} id="m-1" />);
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
});

describe("تاريخ بداية العضوية إلزامي في الفريق: بدونه لا يُرسل شيء، وتظهر الرسالة", () => {
    it("تعديل عضو مجلس الإدارة", async () => {
        h.data.member = { member: { id: "m-1", classification: "عضو", paid: false, occupation: "عضو", ...EMPTY, person: person("") } };
        show(<UpdateMembersModal title="" opened onClose={() => {}} id="m-1" />);
        await submit("submit_form");
        await blocked("updateMember", "اختر تاريخ بداية العضوية");
    });

    it("تعديل الجهاز الفني", async () => {
        h.data.technical = { technicalApparatus: { id: "t-1", classification: "مدرب", paid: false, occupation: "مدرب", ...EMPTY, person: person("") } };
        show(<UpdateTechnicalModal title="" opened onClose={() => {}} id="t-1" />);
        await submit("submit_form");
        await blocked("updateTechnical", "اختر تاريخ بداية العضوية");
    });

    it("إضافة الجهاز الفني", async () => {
        show(<AddTechnicalModal title="" opened onClose={() => {}} />);
        await submit("submit_form");
        await blocked("addTechnical", "اختر تاريخ بداية العضوية");
    });

    it("إضافة عضو مجلس الإدارة", async () => {
        show(<AddMembersModal title="" opened onClose={() => {}} />);
        await submit("submit_form");
        await blocked("addMember", "اختر تاريخ بداية العضوية");
    });
});
