// محضر الفريق إلى ناديه (طلب العميل 2026-12-13): زر الإرسال ومتابعته في الفريق، وقائمة
// النادي وتصفيتها، وفتح المحضر ومراجعته واعتماده وإعادته. الملف نفسه في اللوحتين.
import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const h = vi.hoisted(() => ({
    push: vi.fn(), query: {} as Record<string, unknown>, list: null as any, listError: null as any, filter: null as any, minutes: null as any,
    send: vi.fn(), receive: vi.fn(), review: vi.fn(), approve: vi.fn(), giveBack: vi.fn(), link: vi.fn(), error: vi.fn(), dash: null as any,
}));
vi.mock("next/router", () => ({ useRouter: () => ({ query: h.query, push: h.push }) }));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = h.error; } }));
vi.mock("../../graphql", () => {
    const mutation = (fn: any) => () => [fn, { loading: false }];
    return {
        useMeetingDashboard: () => ({ data: { meetingDashboard: h.dash } }),
        useTeamMinutesList: (filter: any) => { h.filter = filter; return { data: h.list ? { teamMinutesList: h.list } : undefined, loading: false, error: h.listError }; },
        useTeamMinutes: () => ({ data: h.minutes ? { teamMinutes: h.minutes } : undefined, loading: false, error: null }),
        useTeamMinutesFileLink: () => [h.link],
        useSendMinutesToClub: mutation(h.send), useReceiveTeamMinutes: mutation(h.receive), useReviewTeamMinutes: mutation(h.review),
        useApproveTeamMinutes: mutation(h.approve), useReturnTeamMinutes: mutation(h.giveBack),
    };
});

import { ClubSubmission } from "../../components/Meetings/ClubSubmission";
import { SectionNav } from "../../components/Meetings/SectionNav";
import { TeamMinutesHome } from "../../components/Meetings/TeamMinutesHome";
import { TeamMinutesView } from "../../components/Meetings/TeamMinutesView";
import { documentFiles, teamTitle, trackIndex, trackSteps, unsignedNames } from "../../lib/helpers/teamMinutes";

const wrap = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);
const button = (name: string | RegExp) => screen.queryByRole("button", { name });
const submission = (extra: Record<string, unknown> = {}) => ({
    id: "s1", reference: "MIN-2026-0001", version: 1, idTeam: "T1", teamName: "الشباب", subject: "اجتماع الفريق", typeName: "اجتماع إداري",
    meetingDate: "2026-12-10", weekday: "الخميس", status: "received", statusLabel: "استلمه النادي", isOpen: true, sentAt: "2026-12-11 10:00", senderName: "خالد",
    receivedAt: "2026-12-11 12:00", receiverName: "سالم", reviewedAt: null, reviewerName: null, decidedAt: null, deciderName: null, returnNote: null, ...extra,
});
const doc = (extra: Record<string, unknown> = {}) => ({ idVersion: "v1", reference: "MIN-2026-0001", version: 1, status: "approved", title: "اجتماع الفريق", attendance: [], agenda: [], decisions: [], files: [], signers: [], bodyHtml: "<p>أ</p>", ...extra });
const teamSide = (extra: Record<string, unknown> = {}) => ({ id: "n1", version: 1, status: "approved", canSendToClub: false, clubSubmissions: [], document: doc(), ...extra });
const clubSide = (sub: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
    id: "s1", beingRevised: false, others: [], permissions: { canReview: true, canApprove: true, canReturn: true }, document: doc(), submission: submission(sub), ...extra,
});

beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(h, { query: {}, list: null, listError: null, minutes: null, dash: { receivesTeamMinutes: true, teamMinutesWaiting: 2 } });
    for (const fn of [h.send, h.receive, h.review, h.approve, h.giveBack]) fn.mockResolvedValue({ data: {} });
});

describe("الفريق", () => {
    it("لا شيء لمحضر النادي، ولا قبل الاعتماد", () => {
        wrap(<ClubSubmission minutes={teamSide()} />);
        expect(screen.queryByText("المحضر عند النادي")).toBeNull();
    });
    it("يرسل النسخة التي أمامه بعد التأكيد، ويعرف من لم يوقّع", async () => {
        wrap(<ClubSubmission minutes={teamSide({ canSendToClub: true, document: doc({ signers: [{ name: "راشد", hasAccount: true, signed: false }, { name: "بلا حساب", hasAccount: false, signed: false }] }) })} />);
        fireEvent.click(button("إرسال إلى النادي")!);
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText(/لم يوقّعه بعد: راشد\./)).toBeTruthy();
        expect(h.send).not.toHaveBeenCalled();
        fireEvent.click(within(dialog).getByRole("button", { name: "إرسال" }));
        await waitFor(() => expect(h.send).toHaveBeenCalledWith({ variables: { id: "n1", idVersion: "v1" } }));
    });
    it("يتابع: من استلم ومتى، ولا زر إرسالٍ ثانٍ", () => {
        wrap(<ClubSubmission minutes={teamSide({ clubSubmissions: [submission()] })} />);
        expect(screen.getAllByText("استلمه النادي").length).toBeGreaterThan(0);
        expect(screen.getByText("سالم")).toBeTruthy();
        expect(screen.getByText("2026-12-11 12:00")).toBeTruthy();
        expect(button(/إرسال/)).toBeNull();
    });
    it("والمُعاد بملاحظاته، وما ينتظر بعده", () => {
        wrap(<ClubSubmission minutes={teamSide({ status: "draft", version: 2, clubSubmissions: [submission({ status: "returned", statusLabel: "أعاده النادي للتعديل", returnNote: "أضيفوا الحضور" })] })} />);
        expect(screen.getByText("أضيفوا الحضور")).toBeTruthy();
        expect(screen.getByText(/النسخة 2 قيد الإعداد/)).toBeTruthy();
    });
    it("والنسخة المعدّلة تُرسل باسمها، وتحلّ محلّ ما لم يُقرَّر فيه", async () => {
        wrap(<ClubSubmission minutes={teamSide({ version: 2, canSendToClub: true, clubSubmissions: [submission()] })} />);
        fireEvent.click(button("إرسال النسخة 2 إلى النادي")!);
        expect(await screen.findByText(/وتحلّ محلّ النسخة 1/)).toBeTruthy();
    });
});

describe("قائمة النادي", () => {
    const list = { total: 2, counts: { total: 2, open: 1, unread: 1, approved: 1, returned: 0 }, teams: [{ id: "T1", name: "الشباب", total: 1, open: 1 }, { id: "T2", name: "فريق النهضة", total: 1, open: 0 }],
        items: [submission({ status: "sent" }), submission({ id: "s2", idTeam: "T2", teamName: "فريق النهضة", status: "approved" })] };
    it("اسم الفريق على كل محضر، والمتطابقان رقماً لا يختلطان", () => {
        h.list = list;
        wrap(<TeamMinutesHome />);
        fireEvent.click(button("فتح محضر فريق النهضة MIN-2026-0001")!);
        expect(h.push).toHaveBeenCalledWith("/meetings/team-minutes/s2");
        expect(button("فتح محضر فريق الشباب MIN-2026-0001")).toBeTruthy();
    });
    it("التصفية بالفريق والحالة من العنوان، فيعيدها الرجوع", () => {
        h.list = list; h.query = { team: "T1", status: "open" };
        wrap(<TeamMinutesHome />);
        expect(h.filter).toMatchObject({ idTeam: "T1", status: "open" });
    });
    it("والمؤشر يصفّي ويُبقي الفريق المختار", () => {
        h.list = list; h.query = { team: "T1" };
        wrap(<TeamMinutesHome />);
        fireEvent.click(button("معتمدة: 1")!);
        expect(h.push).toHaveBeenCalledWith({ query: { status: "approved", team: "T1" } }, undefined, { shallow: true });
    });
    it("والتصفية تُحمل إلى المحضر وتعود منه", () => {
        h.list = list; h.query = { team: "T1", status: "open" };
        const { unmount } = wrap(<TeamMinutesHome />);
        fireEvent.click(button("فتح محضر فريق الشباب MIN-2026-0001")!);
        expect(h.push).toHaveBeenLastCalledWith("/meetings/team-minutes/s1?status=open&team=T1");
        unmount();
        h.minutes = clubSide();
        wrap(<TeamMinutesView id="s1" />);
        fireEvent.click(button("محاضر الفرق")!);
        expect(h.push).toHaveBeenLastCalledWith("/meetings/team-minutes?status=open&team=T1");
    });
    it("حالةٌ غير معروفة في العنوان تُهمل", () => {
        h.list = list; h.query = { status: "x" };
        wrap(<TeamMinutesHome />);
        expect(h.filter.status).toBeNull();
    });
    it("ورفض الخادم يُقرأ، لا قائمةٌ فارغة", () => {
        h.listError = { graphQLErrors: [{ message: "لحسابات النادي" }] };
        wrap(<TeamMinutesHome />);
        expect(screen.getByText("لحسابات النادي")).toBeTruthy();
    });
    it("القسم لمن يستلم وحده، وعليه ما ينتظر", () => {
        const { unmount } = wrap(<SectionNav active="meetings" dash={h.dash} />);
        expect(button(/محاضر الفرق\s*2/)).toBeTruthy();
        unmount();
        wrap(<SectionNav active="meetings" dash={{ receivesTeamMinutes: false }} />);
        expect(button(/محاضر الفرق/)).toBeNull();
    });
});

describe("المحضر عند النادي", () => {
    it("فتحه أول مرة يُسجَّل استلاماً، مرةً واحدة", async () => {
        h.minutes = clubSide({ status: "sent" });
        const { rerender } = wrap(<TeamMinutesView id="s1" />);
        rerender(<MantineProvider><TeamMinutesView id="s1" /></MantineProvider>);
        await waitFor(() => expect(h.receive).toHaveBeenCalledWith({ variables: { id: "s1" } }));
        expect(h.receive).toHaveBeenCalledTimes(1);
    });
    it("والمفتوح من قبل لا يُستلم ثانيةً", () => {
        h.minutes = clubSide();
        wrap(<TeamMinutesView id="s1" />);
        expect(screen.getByText("فريق الشباب")).toBeTruthy();
        expect(h.receive).not.toHaveBeenCalled();
    });
    it("العارض يقرأ ويطبع، ولا يقرّر", () => {
        h.minutes = clubSide({}, { permissions: { canReview: false, canApprove: false, canReturn: false } });
        wrap(<TeamMinutesView id="s1" />);
        expect(button(/طباعة/)).toBeTruthy();
        for (const name of ["اعتماد المحضر", "إعادة للفريق بملاحظات", "تمت المراجعة"]) expect(button(name)).toBeNull();
    });
    it("الاعتماد بعد التأكيد", async () => {
        h.minutes = clubSide();
        wrap(<TeamMinutesView id="s1" />);
        fireEvent.click(button("اعتماد المحضر")!);
        fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "اعتماد" }));
        await waitFor(() => expect(h.approve).toHaveBeenCalledWith({ variables: { id: "s1" } }));
    });
    it("والإعادة لا تُرسل بلا ملاحظات", async () => {
        h.minutes = clubSide();
        wrap(<TeamMinutesView id="s1" />);
        fireEvent.click(button("إعادة للفريق بملاحظات")!);
        const dialog = await screen.findByRole("dialog");
        const confirm = within(dialog).getByRole("button", { name: "إعادة للفريق" }) as HTMLButtonElement;
        expect(confirm.disabled).toBe(true);
        fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: " صحّحوا التاريخ " } });
        fireEvent.click(confirm);
        await waitFor(() => expect(h.giveBack).toHaveBeenCalledWith({ variables: { id: "s1", note: "صحّحوا التاريخ" } }));
    });
    it("ومن حلّت محلّه نسخةٌ أحدث يدلّ عليها", () => {
        h.minutes = clubSide({ status: "superseded" }, { others: [submission({ id: "s9", version: 2, status: "sent" })], permissions: {} });
        wrap(<TeamMinutesView id="s1" />);
        fireEvent.click(button("فتح النسخة 2")!);
        expect(h.push).toHaveBeenCalledWith("/meetings/team-minutes/s9");
    });
    it("ومحضرٌ ليس للنادي يُقال إنه غير موجود", () => {
        wrap(<TeamMinutesView id="s1" />);
        expect(screen.getByText(/غير موجود/)).toBeTruthy();
    });
});

describe("قرارات الواجهة", () => {
    it("اسم الفريق بلا تكرار", () => expect(["الشباب", "فريق النهضة", "الفريق الأول", ""].map(teamTitle)).toEqual(["فريق الشباب", "فريق النهضة", "الفريق الأول", "فريق"]));
    it("الخطوات بحسب الحالة", () => {
        expect(["sent", "received", "reviewed", "approved", "returned"].map(trackIndex)).toEqual([1, 2, 3, 4, 4]);
        expect([undefined, "approved", "returned"].map((status) => trackSteps({ status })[3].label)).toEqual(["قرار النادي", "اعتمده النادي", "أعاده للتعديل"]);
    });
    it("وما لم يحدث بعد لا يُكتب كأنه حدث", () => {
        expect(trackSteps(submission()).map((step) => step.label)).toEqual(["أُرسل إلى النادي", "استلمه النادي", "مراجعة النادي", "قرار النادي"]);
        expect(trackSteps({ status: "sent", sentAt: "x" })[1].label).toBe("استلام النادي");
    });
    it("غير الموقّعين ممن لهم حساب", () => expect(unsignedNames([{ name: "أ", hasAccount: true }, { name: "ب" }, { name: "ج", hasAccount: true, signed: true }])).toEqual(["أ"]));
    it("كل مرفقات المحضر بمواضعها", () => expect(documentFiles(doc({ files: [{ id: "1", label: "أ" }], agenda: [{ number: 2, files: [{ id: "2", label: "ب" }] }], decisions: [{ number: 1, files: [{ id: "3" }] }] }))).toEqual([
        { id: "1", label: "أ", place: null }, { id: "2", label: "ب", place: "البند 2" }, { id: "3", label: "ملف", place: "القرار 1" },
    ]));
});
