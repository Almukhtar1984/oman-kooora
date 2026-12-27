import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { filterForms, filterNews, newsAgo, newsCounts, newsDay, newsSource } from "../../lib/helpers/news";

// «الأخبار» و«الاستمارات» بتصميم «المراسلات» و«الاجتماعات»: تبويبات بحالة الخبر وأعدادها،
// وبحثٌ في العنوان والوصف والفريق (كان يبحث في حقل «name» غير الموجود فلا يجد شيئاً)،
// وحالات التحميل والخطأ والفراغ، ومحرّر «تعديل الخبر» يُفتح بنصّه. وأخبار الفريق صارت تحمل
// حالتها (الخادم يكتبها «قيد الانتظار» حتى يقبلها النادي، ولم تكن تُطلب).

vi.setConfig({ testTimeout: 15_000 });

const BLOGS = [
    { id: "b1", subject: "افتتاح الموسم", short_description: "انطلقت التدريبات", status: "accepted", club: { id: "c1", name: "نادي تجريبي" }, team: null, createdAt: "2026-12-20 10:00:00", attachment: [] },
    { id: "b2", subject: "فوز في الدوري", short_description: "هدفان في الجولة الخامسة", status: "waiting", club: null, team: { id: "t1", name: "فريق الناشئين", club: { logo: "l.png" } }, createdAt: "2026-12-26 10:00:00", attachment: [{ id: "a1", content: "cover.png" }] },
    { id: "b3", subject: "تغيير موعد التدريب", short_description: "مساء الخميس", status: "rejected", club: null, team: { id: "t2", name: "الفريق الأول", club: { logo: null } }, createdAt: "2026-12-10 10:00:00", attachment: [] },
    { id: "b4", subject: "ورشة الحكام", short_description: "قوانين اللعبة", status: "accepted", club: { id: "c1", name: "نادي تجريبي" }, team: null, createdAt: "2026-12-24 10:00:00", attachment: [] },
];

describe("lib/helpers/news", () => {
    it("puts the newest first and filters by the tab's status", () => {
        expect(filterNews(BLOGS).map((b) => b.id)).toEqual(["b2", "b4", "b1", "b3"]);
        expect(filterNews(BLOGS, { tab: "accepted" }).map((b) => b.id)).toEqual(["b4", "b1"]);
        expect(filterNews(BLOGS, { tab: "waiting" }).map((b) => b.id)).toEqual(["b2"]);
        expect(filterNews(BLOGS, { tab: "rejected" }).map((b) => b.id)).toEqual(["b3"]);
    });

    it("searches the title, the short description and the team's name — not a missing «name» field", () => {
        expect(filterNews(BLOGS, { search: "الدوري" }).map((b) => b.id)).toEqual(["b2"]);
        expect(filterNews(BLOGS, { search: "الخميس" }).map((b) => b.id)).toEqual(["b3"]);
        expect(filterNews(BLOGS, { search: "الناشئين" }).map((b) => b.id)).toEqual(["b2"]);
        expect(filterNews(BLOGS, { search: "التدريب" }).map((b) => b.id)).toEqual(["b1", "b3"]);
        expect(filterNews(BLOGS, { tab: "accepted", search: "التدريب" }).map((b) => b.id)).toEqual(["b1"]);
        expect(filterNews(BLOGS, { search: "لا يوجد" })).toEqual([]);
    });

    it("counts every tab", () => {
        expect(newsCounts(BLOGS)).toEqual({ all: 4, accepted: 2, waiting: 1, rejected: 1 });
        expect(newsCounts([])).toEqual({ all: 0, accepted: 0, waiting: 0, rejected: 0 });
    });

    it("names the team for a team's news and the club otherwise", () => {
        expect(newsSource(BLOGS[1])).toEqual({ kind: "team", name: "فريق الناشئين", logo: "l.png" });
        expect(newsSource(BLOGS[0])).toEqual({ kind: "club", name: "نادي تجريبي", logo: null });
    });

    it("writes dates in Arabic, and nothing for a missing or broken date (no «Invalid Date»)", () => {
        expect(newsDay("2026-12-27 10:00:00")).toBe("27 ديسمبر 2026");
        expect(newsAgo(new Date(Date.now() - 3 * 86400000).toISOString())).toBe("منذ 3 أيام");
        expect([newsAgo(null), newsAgo(""), newsAgo("غير تاريخ"), newsDay(undefined), newsDay("??")]).toEqual(["", "", "", "", ""]);
    });

    it("searches forms by title, newest first", () => {
        const forms = [
            { id: "f1", subject: "استمارة تسجيل لاعب", createdAt: "2026-12-01 10:00:00" },
            { id: "f2", subject: "إقرار ولي الأمر", createdAt: "2026-12-05 10:00:00" },
            { id: "f3", subject: "استمارة انتقال لاعب", createdAt: "2026-11-01 10:00:00" },
        ];
        expect(filterForms(forms).map((f) => f.id)).toEqual(["f2", "f1", "f3"]);
        expect(filterForms(forms, "لاعب").map((f) => f.id)).toEqual(["f1", "f3"]);
        expect(filterForms(forms, "  ")).toHaveLength(3);
    });
});

// ——— الصفحة ———

const h = vi.hoisted(() => ({
    query: { loading: false, error: null as any, data: null as any },
    fetchBlogs: vi.fn(),
    refetch: vi.fn(),
    user: {} as any,
}));

vi.mock("../../graphql", () => ({
    useAllBlog: () => [h.fetchBlogs, { ...h.query, refetch: h.refetch }],
    AllBlog: {},
    useUpdateBlog: () => [vi.fn()],
}));
vi.mock("../../store/useStore", () => {
    const useStore: any = (selector: any) => selector({ userData: h.user });
    useStore.setState = vi.fn();
    return { default: useStore };
});
vi.mock("next/head", () => ({ default: ({ children }: any) => <>{children}</> }));
// النوافذ تُختبر وحدها: الصفحة تُختبر بما تعرضه.
vi.mock("../../components/Modal", () => ({
    AddBlog: () => null, DeleteBlog: () => null, GenerateMatchNewsModal: () => null,
    ShowBlog: ({ opened, data }: any) => (opened ? <div data-testid="show-blog">{data?.subject}</div> : null),
    UpdateBlog: ({ opened, data }: any) => (opened ? <div data-testid="edit-blog">{data?.subject}</div> : null),
}));

import Blog from "../../pages/blog";
import { AllBlog as AllBlogQuery } from "../../graphql/queries/bloges/AllBlog";

// أخبار الفريق كلها أخباره: ما أرسله وينتظر قبول النادي، وما قُبل، وما رُفض.
const TEAM_BLOGS = BLOGS.map((blog) => ({ ...blog, club: null, team: { id: "t1", name: "فريق الناشئين", logo: null } }));

const teamUser = (blogs = "1,2,3,4", classification = "مدرب") => ({
    person: { member: { classification, team: { id: "t1", club: { id: "c1" } } } },
    permission: { blogs },
});

const renderPage = () => render(<MantineProvider theme={{ dir: "rtl" }}><Blog /></MantineProvider>);

beforeEach(() => {
    vi.clearAllMocks();
    h.query = { loading: false, error: null, data: { allBlogsTeam: TEAM_BLOGS } };
    h.user = teamUser();
});

describe("صفحة الأخبار (الفريق)", () => {
    it("asks the server for each news status — the team could not see that its news was pending or rejected", () => {
        const body = AllBlogQuery.loc?.source.body || "";
        expect(body).toMatch(/allBlogsTeam[\s\S]*\bstatus\b/);
    });

    it("loads the team's news, and its news now carry their status (pending until the club accepts)", () => {
        renderPage();
        expect(h.fetchBlogs).toHaveBeenCalledWith({ variables: { idTeam: "t1" } });
        expect(screen.getByRole("heading", { name: "الأخبار" })).toBeInTheDocument();
        expect(screen.getAllByText(/افتتاح الموسم|فوز في الدوري|تغيير موعد التدريب|ورشة الحكام/)).toHaveLength(4);
        expect(screen.getAllByText("قيد الانتظار").length).toBeGreaterThanOrEqual(2); // التبويب والشارة
        expect(screen.getByText("مرفوض")).toBeInTheDocument();
        expect(within(screen.getByRole("tab", { name: /الكل/ })).getByText("4")).toBeInTheDocument();
    });

    it("the «مرفوضة» tab shows only what the club rejected", () => {
        renderPage();
        fireEvent.click(screen.getByRole("tab", { name: /مرفوضة/ }));
        expect(screen.getByText("تغيير موعد التدريب")).toBeInTheDocument();
        expect(screen.queryByText("فوز في الدوري")).not.toBeInTheDocument();
    });

    it("searches as you type, and says so when nothing matches", () => {
        renderPage();
        fireEvent.change(screen.getByLabelText("بحث في الأخبار"), { target: { value: "الدوري" } });
        expect(screen.getByText("فوز في الدوري")).toBeInTheDocument();
        expect(screen.queryByText("ورشة الحكام")).not.toBeInTheDocument();
        fireEvent.change(screen.getByLabelText("بحث في الأخبار"), { target: { value: "لا شيء هنا" } });
        expect(screen.getByText("لا أخبار تطابق البحث")).toBeInTheDocument();
    });

    it("opens the news from its title, and edits it from the menu with code 3", async () => {
        renderPage();
        fireEvent.click(screen.getByText("ورشة الحكام"));
        expect(screen.getByTestId("show-blog")).toHaveTextContent("ورشة الحكام");

        fireEvent.click(screen.getByLabelText("خيارات الخبر فوز في الدوري"));
        fireEvent.click(await screen.findByText("تعديل"));
        expect(screen.getByTestId("edit-blog")).toHaveTextContent("فوز في الدوري");
        expect(screen.queryByText("قبول")).not.toBeInTheDocument();
    });

    it("without codes 3 and 4 the menu only views", async () => {
        h.user = teamUser("1,2");
        renderPage();
        fireEvent.click(screen.getByLabelText("خيارات الخبر فوز في الدوري"));
        expect(await screen.findByText("عرض")).toBeInTheDocument();
        expect(screen.queryByText("تعديل")).not.toBeInTheDocument();
        expect(screen.queryByText("حذف")).not.toBeInTheDocument();
    });

    it("the team head sees everything; others need code 1", () => {
        h.user = teamUser("", "رئيس");
        const { unmount } = renderPage();
        expect(screen.getAllByRole("button", { name: /إضافة خبر/ }).length).toBeGreaterThan(0);
        unmount();

        h.user = teamUser("");
        renderPage();
        expect(screen.getByText("ليس لديك الاذن بإكتشاف محتوى الصفحة")).toBeInTheDocument();
    });

    it("shows a loader while loading, and an error with a retry instead of an empty page", () => {
        h.query = { loading: true, error: null, data: null };
        const { unmount } = renderPage();
        expect(document.querySelector('[aria-busy="true"]')).toBeInTheDocument();
        expect(screen.queryByText("لا أخبار بعد")).not.toBeInTheDocument();
        unmount();

        h.query = { loading: false, error: new Error("network"), data: null };
        renderPage();
        expect(screen.getByText("تعذّر تحميل البيانات")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "إعادة المحاولة" }));
        expect(h.refetch).toHaveBeenCalled();
    });

    it("an empty team gets an empty state with an add button", () => {
        h.query = { loading: false, error: null, data: { allBlogsTeam: [] } };
        renderPage();
        expect(screen.getByText("لا أخبار بعد")).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: /إضافة خبر/ })).toHaveLength(2);
    });
});

// ——— «تعديل الخبر»: المحرّر يُفتح بنصّ الخبر ———

describe("UpdateBlog", () => {
    it("opens with the news text in the editor, not an empty editor", async () => {
        const { UpdateBlog } = await import("../../components/Modal/UpdateBlog");
        const data = { id: "b1", subject: "افتتاح الموسم", short_description: "انطلقت التدريبات", description: "<p>نصّ الخبر كاملاً</p>" };
        // كما في الصفحة: النافذة مركّبة من البداية بلا خبر، ثم يُختار الخبر وتُفتح.
        const view = (opened: boolean, item: any) => (
            <MantineProvider theme={{ dir: "rtl" }}><UpdateBlog title="تعديل الخبر" opened={opened} data={item} onClose={vi.fn()} /></MantineProvider>
        );
        const { rerender } = render(view(false, null));
        rerender(view(true, data));
        expect(await screen.findByDisplayValue("افتتاح الموسم")).toBeInTheDocument();
        await waitFor(() => expect(screen.getByText("نصّ الخبر كاملاً")).toBeInTheDocument());
    });
});
