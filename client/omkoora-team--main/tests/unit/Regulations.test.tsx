import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «اللوائح والأنظمة» عند الفريق (العميل، 2026-12-24): يطّلع على ما نشره ناديه ويحمّله —
// بلا إضافة ولا تعديل ولا حذف.

const h = vi.hoisted(() => ({ result: { data: undefined as any, loading: false, error: undefined as any } }));

vi.mock("../../graphql", () => ({ useClubRegulations: () => h.result }));

import Regulations from "../../pages/regulations";
import useStore from "../../store/useStore";

const regulation = (over: any = {}) => ({
    id: "r1", title: "لائحة الانضباط", description: "العقوبات والإنذارات", file: "s/1/sig/a.PDF", version: 3,
    status: "published", published_at: "2026-01-05 10:00:00", createdAt: "2026-01-01 10:00:00", updatedAt: "2026-01-05 10:00:00", ...over,
});

const renderPage = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <Regulations />
    </MantineProvider>,
);

beforeEach(() => {
    useStore.setState({ userData: { person: { member: { team: { id: "a1", club: { id: "club-a", name: "نادي أ" } } } } } } as any);
    h.result = { data: { clubRegulations: [regulation()] }, loading: false, error: undefined };
});

describe("اللوائح والأنظمة (الفريق)", () => {
    it("يرى ما نشره ناديه ويحمّل آخر إصدار", () => {
        renderPage();
        expect(screen.getByText(/لوائح نادي أ/)).toBeInTheDocument();
        const card = screen.getByTestId("regulation-card");
        expect(within(card).getByText("لائحة الانضباط")).toBeInTheDocument();
        expect(within(card).getByText("الإصدار 3")).toBeInTheDocument();
        expect(within(card).getByRole("link", { name: /تحميل PDF/ })).toHaveAttribute("href", expect.stringMatching(/\/images\/s\/1\/sig\/a\.PDF$/));
    });

    it("ولا يضيف ولا يعدّل ولا ينشر ولا يحذف", () => {
        renderPage();
        for (const name of [/إضافة/, /تعديل/, /نشر/, /إخفاء/, /حذف/, /إجراءات/]) expect(screen.queryByRole("button", { name })).toBeNull();
    });

    it("«جديدة» لما نُشر في الأيام الأخيرة", () => {
        h.result = { ...h.result, data: { clubRegulations: [regulation({ published_at: new Date().toISOString() })] } };
        renderPage();
        expect(screen.getByText("جديدة")).toBeInTheDocument();
    });

    it("يبحث حين تكثر", () => {
        h.result = { ...h.result, data: { clubRegulations: [
            regulation(), regulation({ id: "r2", title: "نظام العضوية", description: null }),
            regulation({ id: "r3", title: "تعليمات الملاعب" }), regulation({ id: "r4", title: "لائحة المالية" }),
        ] } };
        renderPage();
        fireEvent.change(screen.getByLabelText("بحث في اللوائح"), { target: { value: "عضويه" } });
        expect(screen.getAllByTestId("regulation-card").map((card) => within(card).getByText(/نظام|لائحة|تعليمات/).textContent)).toEqual(["نظام العضوية"]);
    });

    it("يقول ما يحدث حين لا ينشر النادي شيئاً", () => {
        h.result = { ...h.result, data: { clubRegulations: [] } };
        renderPage();
        expect(screen.getByText(/لم ينشر النادي لوائح بعد/)).toBeInTheDocument();
    });

    it("ويعرض رفض الخادم بنصّه", () => {
        h.result = { data: undefined, loading: false, error: { graphQLErrors: [{ message: "حسابك غير مرتبط بفريق" }] } };
        renderPage();
        expect(screen.getByRole("alert")).toHaveTextContent("حسابك غير مرتبط بفريق");
    });
});
