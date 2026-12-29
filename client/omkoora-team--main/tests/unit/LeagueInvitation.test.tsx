import React from "react";
import { MantineProvider } from "@mantine/core";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// ردّ الفريق على دعوة المسابقة، ظاهراً: «المسابقة توصل للفريق، لكن ما يظهر له أيقونات
// مشارك أو غير مشارك» (العميل، 2026-12-29). كان الردّ داخل ⋮ باسم «المشاركة».
// ويُرسل معرّف سطر مشاركة الفريق لا معرّف الدورة (العميل، 2026-12-27، be0750e).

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

const LEAGUE = "league-1";
const ENTRY = "entry-mine";
const NAME = "بطولة الشباب";
const league = (mine: any = {}, over: any = {}) => ({
    id: LEAGUE,
    name: NAME,
    description: "",
    numberTeams: 8,
    numberGroups: 2,
    inscriptionExpiryDate: "2020-01-01",   // التسجيل انتهى، والدورة لم تنتهِ: الخادم يقبل الردّ
    startDate: "2026-01-01",
    expiryDate: "2999-12-31",
    matchs: [],
    participatingTeams: [
        { id: "entry-other", status: "waiting", team: { id: "other" } },
        { id: ENTRY, status: "waiting", team: { id: "mine" }, ...mine },
    ],
    ...over,
});

const noop = () => {};
const renderPage = (data = [league()]) => render(
    <MantineProvider theme={{ dir: "rtl" }}>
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
        />
    </MantineProvider>
);

const yes = () => screen.getByRole("button", { name: `مشارك في ${NAME}` });
const no = () => screen.getByRole("button", { name: `غير مشارك في ${NAME}` });
const CONFIRM = "تأكيد: غير مشارك";

beforeEach(() => {
    vi.clearAllMocks();
    h.mobile = true;
    h.accepting = false;
    Object.assign(window, { innerWidth: 375 });
});

describe.each([["الجوال (375)", true], ["الحاسوب", false]])("دعوةٌ تنتظر — %s", (_label, mobile) => {
    beforeEach(() => { h.mobile = mobile as boolean; });

    it("«مشارك» و«غير مشارك» ظاهران بلا فتح قائمة", () => {
        renderPage();
        expect(yes()).toBeVisible();
        expect(no()).toBeVisible();
    });

    it("«مشارك» يرسل معرّف سطر مشاركة الفريق لا الدورة", () => {
        h.accept.mockImplementation((options: any) => options.onCompleted({ accepteParticipatingTeams: { status: true } }));
        renderPage();
        fireEvent.click(yes());
        expect(h.accept).toHaveBeenCalledTimes(1);
        expect(h.accept.mock.calls[0][0].variables).toEqual({ id: ENTRY });
        expect(h.accept.mock.calls[0][0].variables.id).not.toBe(LEAGUE);
        expect(h.notyfSuccess).toHaveBeenCalledWith("سُجّلت مشاركة فريقك");
    });

    it("«غير مشارك» يسأل قبل أن يرفض، و«رجوع» لا يرسل شيئاً", async () => {
        renderPage();
        fireEvent.click(no());
        expect(await screen.findByText("فريقك غير مشارك؟")).toBeInTheDocument();
        expect(h.reject).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: "رجوع" }));
        await waitFor(() => expect(screen.queryByText("فريقك غير مشارك؟")).not.toBeInTheDocument());
        expect(h.reject).not.toHaveBeenCalled();
    });

    it("وبالتأكيد يُرسل الرفض بسطر المشاركة نفسه", async () => {
        h.reject.mockImplementation((options: any) => options.onCompleted({ rejecteParticipatingTeams: { status: true } }));
        renderPage();
        fireEvent.click(no());
        fireEvent.click(await screen.findByRole("button", { name: CONFIRM }));
        expect(h.reject.mock.calls[0][0].variables).toEqual({ id: ENTRY });
        expect(h.notyfSuccess).toHaveBeenCalledWith("سُجّل أن فريقك غير مشارك");
    });
});

describe("بعد الردّ وما يحيط به", () => {
    it("ولا «المشاركة» داخل ⋮ بعد اليوم: الردّ واحدٌ ظاهر", async () => {
        renderPage();
        fireEvent.click(document.querySelector('[aria-haspopup="menu"]') as Element);
        await screen.findByText("طباعة لاعبين");
        expect(screen.queryByText("المشاركة")).not.toBeInTheDocument();
    });

    it("سبب الخادم يُعرض بدل النص العام", () => {
        h.accept.mockImplementation((options: any) => options.onError({ graphQLErrors: [{ message: "انتهت الدورة" }] }));
        renderPage();
        fireEvent.click(yes());
        expect(h.notyfError).toHaveBeenCalledWith("انتهت الدورة");
        expect(h.notyfSuccess).not.toHaveBeenCalled();
    });

    it("و{status:false} فشلٌ لا نجاح", () => {
        h.accept.mockImplementation((options: any) => options.onCompleted({ accepteParticipatingTeams: { status: false } }));
        renderPage();
        fireEvent.click(yes());
        expect(h.notyfError).toHaveBeenCalledWith("تعذّر تسجيل المشاركة");
        expect(h.notyfSuccess).not.toHaveBeenCalled();
    });

    it("والزرّان معطّلان أثناء الإرسال", async () => {
        h.accepting = true;
        renderPage();
        expect(no()).toBeDisabled();
        await act(async () => { fireEvent.click(no()); });
        expect(screen.queryByText("فريقك غير مشارك؟")).not.toBeInTheDocument();
    });

    it("بعد القبول: «مشارك» حالةً لا زرّاً", () => {
        renderPage([league({ status: "accepted" })]);
        expect(screen.getByText("مشارك")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: `مشارك في ${NAME}` })).not.toBeInTheDocument();
    });

    it("وبعد الرفض: «غير مشارك» حالةً لا زرّاً", () => {
        h.mobile = false;
        renderPage([league({ status: "rejected" })]);
        expect(screen.getByText("غير مشارك")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: `غير مشارك في ${NAME}` })).not.toBeInTheDocument();
    });

    it("ودعوةٌ في دورةٍ انتهت لا تُعرض لها أزرار: الخادم لا يقبل الردّ فيها", () => {
        renderPage([league({}, { expiryDate: "2020-02-01" })]);
        expect(screen.getByText("انتهت الدورة دون ردّ")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: `مشارك في ${NAME}` })).not.toBeInTheDocument();
    });
});
