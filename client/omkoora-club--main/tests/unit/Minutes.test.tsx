// محضر الاجتماع في صفحته: ما يظهر لكلٍّ بحسب ما يقوله الخادم (permissions)، والإعادة
// بملاحظة، والاعتماد، والتوقيع، وقائمة المحاضر. الملف نفسه في لوحتي النادي والفريق.
import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 20_000 });

const h = vi.hoisted(() => ({
    push: vi.fn(), query: {} as Record<string, unknown>, minutes: null as any, dashboard: null as any, list: [] as any[], filter: null as any,
    create: vi.fn(), save: vi.fn(), submit: vi.fn(), forward: vi.fn(), approve: vi.fn(), giveBack: vi.fn(), reopen: vi.fn(), note: vi.fn(), sign: vi.fn(),
    error: vi.fn(), settings: { pin: { hasPin: true } } as any,
}));
vi.mock("next/router", () => ({ useRouter: () => ({ query: h.query, push: h.push }) }));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = h.error; } }));
vi.mock("../../graphql", () => {
    const mutation = (fn: any) => () => [fn, { loading: false }];
    const none = mutation(vi.fn());
    return {
        useMeetingMinutes: () => ({ data: { meetingMinutes: h.minutes }, loading: false }),
        useMeetingMinutesVersion: () => [vi.fn()],
        useMeetingMinutesList: (filter: any) => { h.filter = filter; return { data: { meetingMinutesList: { total: h.list.length, items: h.list } }, loading: false }; },
        useMeetingDashboard: () => ({ data: { meetingDashboard: h.dashboard }, loading: false }),
        useMeetingTypes: () => ({ data: { meetingTypes: [] } }),
        useCreateMeetingMinutes: mutation(h.create), useSaveMeetingMinutes: mutation(h.save), useSubmitMeetingMinutes: mutation(h.submit),
        useForwardMeetingMinutes: mutation(h.forward), useApproveMeetingMinutes: mutation(h.approve), useReturnMeetingMinutes: mutation(h.giveBack),
        useReopenMeetingMinutes: mutation(h.reopen), useDeleteMeetingMinutes: none, useAddMeetingMinutesNote: mutation(h.note),
        useSendMinutesToClub: none, useSignMeetingMinutes: mutation(h.sign), useSignatureSettings: () => [vi.fn(), { data: { signatureSettings: h.settings } }],
        useUploadSignatureAsset: none, useRemoveSignatureAsset: none, useSetSignatureGrant: none, useSetSignaturePin: none,
    };
});

import { MinutesPanel } from "../../components/Meetings/MinutesPanel";
import { MinutesHome } from "../../components/Meetings/MinutesHome";

const wrap = (node: React.ReactNode) => render(<MantineProvider theme={{ dir: "rtl" }}>{node}</MantineProvider>);
const NO = { canWrite: false, canReturn: false, canForward: false, canApprove: false, canReopen: false, canDelete: false, canComment: false, canSign: false };
const document_ = { idVersion: null, reference: "MIN-2026-0001", version: 1, status: "review", title: "مجلس الإدارة", attendance: [], agenda: [], files: [], signers: [], bodyHtml: "<p>أ</p>" };
const minutes = (extra: Record<string, unknown> = {}, can: Record<string, boolean> = {}) => ({
    id: "n1", idMeeting: "m1", reference: "MIN-2026-0001", status: "review", statusLabel: "بانتظار المراجعة", version: 1, revision: 4, canSeeWorking: true,
    bodyHtml: "<p>نص المحضر</p>", closingNotes: "", endedAt: "20:00", notes: [], versions: [], document: document_, permissions: { ...NO, ...can }, ...extra,
});
const meeting = (permissions: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({ id: "m1", permissions, minutes: null, ...extra });
const button = (name: string | RegExp) => screen.queryByRole("button", { name });

beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(h, { query: {}, minutes: null, list: [], settings: { pin: { hasPin: true } } });
    h.dashboard = { canView: true, minutesMine: 0, minutesDraft: 1, minutesPending: 2, minutesApproved: 3 };
    for (const fn of [h.create, h.save, h.submit, h.forward, h.approve, h.giveBack, h.reopen, h.note, h.sign]) fn.mockResolvedValue({ data: {} });
});

describe("قبل إعداد المحضر", () => {
    it("زر الإعداد لمن يحقّ له", async () => {
        wrap(<MinutesPanel meeting={meeting({ canCreateMinutes: true })} />);
        fireEvent.click(button("إعداد المحضر")!);
        await waitFor(() => expect(h.create).toHaveBeenCalledWith({ variables: { idMeeting: "m1" } }));
    });
    it("وسبب المنع مكانه قبل تسجيل الحضور", () => {
        wrap(<MinutesPanel meeting={meeting({ canCreateMinutes: false, minutesBlocker: "سجّل الحضور أولاً" })} />);
        expect(screen.getByText("سجّل الحضور أولاً")).toBeTruthy();
        expect(button("إعداد المحضر")).toBeNull();
    });
    it("ومن لا يرى المسودة يُقال له متى تظهر", () => {
        wrap(<MinutesPanel meeting={meeting({}, { minutes: { reference: "MIN-2026-0001", statusLabel: "مسودة" } })} />);
        expect(screen.getByText(/يظهر هنا بعد اعتماده/)).toBeTruthy();
    });
});

describe("دورة الاعتماد", () => {
    it("العارض يقرأ ويطبع، ولا زر غير ذلك", () => {
        h.minutes = minutes();
        wrap(<MinutesPanel meeting={meeting()} />);
        expect(button(/طباعة/)).toBeTruthy();
        for (const name of [/تمت المراجعة/, "اعتماد المحضر", "إعادة للمقرر", "توقيع المحضر", "إجراءات المحضر", "حفظ المسودة"]) expect(button(name)).toBeNull();
    });
    it("المراجع يمرّره بالنسخة التي رآها", async () => {
        h.minutes = minutes({}, { canForward: true, canReturn: true });
        wrap(<MinutesPanel meeting={meeting()} />);
        fireEvent.click(button(/تمت المراجعة/)!);
        await waitFor(() => expect(h.forward).toHaveBeenCalledWith({ variables: { id: "n1", revision: 4 } }));
    });
    it("والإعادة لا تُرسل بلا ملاحظة", async () => {
        h.minutes = minutes({}, { canReturn: true });
        wrap(<MinutesPanel meeting={meeting()} />);
        fireEvent.click(button("إعادة للمقرر")!);
        const dialog = await screen.findByRole("dialog");
        const confirm = within(dialog).getByRole("button", { name: "إعادة للمقرر" });
        expect((confirm as HTMLButtonElement).disabled).toBe(true);
        fireEvent.change(within(dialog).getByLabelText(/ملاحظاتك/), { target: { value: " صحّح البند الأول " } });
        fireEvent.click(confirm);
        await waitFor(() => expect(h.giveBack).toHaveBeenCalledWith({ variables: { id: "n1", revision: 4, note: "صحّح البند الأول" } }));
    });
    it("والاعتماد بتأكيد، ورفض الخادم يُعرض بنصّه", async () => {
        h.minutes = minutes({ status: "approval", statusLabel: "بانتظار الاعتماد" }, { canApprove: true });
        h.approve.mockRejectedValue({ graphQLErrors: [{ message: "تغيّر المحضر بعد أن فتحته" }] });
        wrap(<MinutesPanel meeting={meeting()} />);
        fireEvent.click(button("اعتماد المحضر")!);
        expect(h.approve).not.toHaveBeenCalled();
        fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "اعتماد" }));
        await waitFor(() => expect(h.error).toHaveBeenCalledWith("تغيّر المحضر بعد أن فتحته"));
    });
    it("ملاحظة الإعادة أول ما يراه المقرر", () => {
        h.minutes = minutes({ status: "draft", notes: [{ id: "x", kind: "return", version: 1, body: "وضّح المبلغ", userName: "سالم" }] }, { canWrite: true });
        wrap(<MinutesPanel meeting={meeting()} />);
        expect(screen.getByText("أُعيد المحضر للتعديل")).toBeTruthy();
        expect(screen.getAllByText("وضّح المبلغ").length).toBeGreaterThan(0);
    });
});

describe("المحرّر", () => {
    it("يحفظ بالنسخة المفتوحة، وإن حفظ غيره قبله بقي ما كُتب", async () => {
        h.minutes = minutes({ status: "draft" }, { canWrite: true });
        h.save.mockRejectedValue({ graphQLErrors: [{ message: "حُفظ المحضر من شخصٍ آخر", extensions: { code: "STALE" } }] });
        wrap(<MinutesPanel meeting={meeting()} />);
        expect((button("حفظ المسودة") as HTMLButtonElement).disabled).toBe(true);
        fireEvent.change(screen.getByLabelText("الملاحظات الختامية"), { target: { value: "شكر" } });
        fireEvent.click(button("حفظ المسودة")!);
        await waitFor(() => expect(h.save).toHaveBeenCalled());
        expect(h.save.mock.calls[0][0].variables).toMatchObject({ id: "n1", revision: 4, input: { closingNotes: "شكر", endedAt: "20:00" } });
        expect(await screen.findByText("حُفظت نسخةٌ أحدث من هذا المحضر")).toBeTruthy();
        expect((screen.getByLabelText("الملاحظات الختامية") as HTMLTextAreaElement).value).toBe("شكر");
        expect((button("إرسال للمراجعة") as HTMLButtonElement).disabled).toBe(true);
    });
    it("والإرسال يحفظ التعديل أولاً ثم يرسل نسخته", async () => {
        h.minutes = minutes({ status: "draft" }, { canWrite: true });
        h.save.mockResolvedValue({ data: { saveMeetingMinutes: minutes({ status: "draft", revision: 5, closingNotes: "شكر" }) } });
        wrap(<MinutesPanel meeting={meeting()} />);
        fireEvent.change(screen.getByLabelText("الملاحظات الختامية"), { target: { value: "شكر" } });
        fireEvent.click(button("إرسال للمراجعة")!);
        await waitFor(() => expect(h.submit).toHaveBeenCalledWith({ variables: { id: "n1", revision: 5 } }));
    });
});

describe("المعتمد", () => {
    const approved = (can: Record<string, boolean> = {}) => minutes({
        status: "approved", statusLabel: "معتمد",
        versions: [{ id: "v2", version: 2, approverName: "سالم", approvedAt: "2026-12-12", changes: ["نص المحضر"], changeReason: "تصحيح" }, { id: "v1", version: 1, approverName: "سالم", approvedAt: "2026-12-10", changes: [] }],
        document: { ...document_, idVersion: "v2", version: 2, status: "approved", signers: [{ role: "chair", roleLabel: "رئيس الاجتماع", name: "سالم", hasAccount: true, signed: true, signedAt: "2026-12-12" }, { role: "member", roleLabel: "عضو", name: "راشد", hasAccount: false, signed: false }] },
    }, can);
    it("حال كل توقيع، ومن لا حساب له يوقّع على الورق، والنسخة السابقة باقية", () => {
        h.minutes = approved();
        wrap(<MinutesPanel meeting={meeting()} />);
        expect(screen.getByText("وقّع 1 من 2")).toBeTruthy();
        expect(screen.getByText("بلا حساب: يوقّع على الورق")).toBeTruthy();
        expect(screen.getByText(/النسخة 1/)).toBeTruthy();
        expect(screen.getByText(/تغيّر في هذه النسخة: نص المحضر — السبب: تصحيح/)).toBeTruthy();
    });
    it("من لا رمز له يُدلّ على إعداداته قبل الخانات", async () => {
        h.settings = { pin: { hasPin: false } };
        h.minutes = approved({ canSign: true });
        wrap(<MinutesPanel meeting={meeting()} />);
        fireEvent.click(button("توقيع المحضر")!);
        expect(await screen.findByText(/لم تعيّن رمز التوقيع بعد/)).toBeTruthy();
    });
    it("ورمزٌ ناقص لا يُرسل", async () => {
        h.minutes = approved({ canSign: true });
        wrap(<MinutesPanel meeting={meeting()} />);
        fireEvent.click(button("توقيع المحضر")!);
        fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "توقيع" }));
        expect(await screen.findByText(/أدخل رمز التوقيع كاملاً/)).toBeTruthy();
        expect(h.sign).not.toHaveBeenCalled();
    });
});

describe("قائمة المحاضر", () => {
    const row = { id: "n1", reference: "MIN-2026-0001", status: "review", statusLabel: "بانتظار المراجعة", version: 1, pendingAction: "review", meeting: { id: "m1", subject: "مجلس الإدارة", chairName: "سالم" } };
    it("تبدأ بما ينتظره إن وُجد، وتفتح المحضر في صفحة اجتماعه", () => {
        h.dashboard.minutesMine = 1;
        h.list = [row];
        wrap(<MinutesHome />);
        expect(h.filter.tab).toBe("mine");
        expect(screen.getByText("بانتظار مراجعتك")).toBeTruthy();
        fireEvent.click(button("فتح المحضر MIN-2026-0001")!);
        expect(h.push).toHaveBeenCalledWith("/meetings/m1?tab=minutes");
    });
    it("وإلا كل المحاضر، والمؤشر يفتح سجلاته", () => {
        wrap(<MinutesHome />);
        expect(h.filter.tab).toBe("all");
        fireEvent.click(button("معتمدة: 3")!);
        expect(h.push).toHaveBeenCalledWith({ query: { tab: "approved" } }, undefined, { shallow: true });
    });
});
