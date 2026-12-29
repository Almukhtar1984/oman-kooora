import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// شريط الصفحات العلوي وسهماه.
//
// الشريط أطول من الشاشة، وتمريره بإصبعين على لوحة اللمس ممّا لا يُهتدى إليه:
// جاءت الشكوى أن «الصلاحيات ما موجودة» وهي تبويبان خارج النظر. فصار للشريط
// سهمان، وشرطهما أن يَخمد السهم حين لا يكون خلفه ولا أمامه شيء.

const h = vi.hoisted(() => ({ pathname: "/", linking: false }));

vi.mock("next/router", () => ({ useRouter: () => ({ pathname: h.pathname }) }));
vi.mock("../../store/useStore", () => ({
    default: (selector: any) => selector({ userData: { person: { member: { classification: "رئيس" } } } }),
}));
// رقما «الطلبات» و«طلباتي» يُقرآن من الخادم: ما ينتظر الفريق، ودوره على مسار طلباته.
vi.mock("../../graphql", () => ({
    useMyRequestFlows: () => [vi.fn(), { data: { myRequestFlows: [] } }],
    useMeetingAccess: () => ({ data: undefined }),
    useTeamPendingRequests: () => ({ data: { teamPendingRequests: { total: 0, groups: [] } } }),
    useEntityPaymentAccountsEnabled: () => h.linking,
}));
import HorizontalNavbar from "../../components/Layout/HorizontalNavbar";

const NEXT = "الصفحات التالية";
const BACK = "الصفحات السابقة";

/** شريطٌ بعرضٍ معلوم في شاشةٍ بعرضٍ معلوم — jsdom لا يقيس من تلقائه. */
const measure = (scrollWidth: number, clientWidth: number, scrollLeft = 0) => {
    Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, value: scrollWidth });
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: clientWidth });
    Object.defineProperty(HTMLElement.prototype, "scrollLeft", { configurable: true, writable: true, value: scrollLeft });
};

const scrollBy = vi.fn();

beforeEach(() => {
    scrollBy.mockReset();
    Element.prototype.scrollBy = scrollBy;
});

afterEach(() => {
    ["scrollWidth", "clientWidth", "scrollLeft"].forEach((prop) =>
        Reflect.deleteProperty(HTMLElement.prototype, prop));
});

const bar = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <HorizontalNavbar />
    </MantineProvider>
);

describe("سهما شريط الصفحات", () => {
    it("لا سهمَ لشريطٍ يتّسع لصفحاته", () => {
        // الشاشة أوسع من الشريط، فالزرّان زحامٌ بلا فائدة.
        measure(900, 1200);
        bar();
        expect(screen.queryByLabelText(NEXT)).toBeNull();
        expect(screen.queryByLabelText(BACK)).toBeNull();
    });

    it("وأوّل الشريط: سهم المتابعة يعمل وسهم العودة خامد", () => {
        measure(2400, 1000);
        bar();
        expect(screen.getByLabelText(NEXT)).toBeEnabled();
        expect(screen.getByLabelText(BACK)).toBeDisabled();
        // والصفحة التي شُكي من غيابها موجودة في الشريط.
        expect(screen.getByText("الصلاحيات")).toBeInTheDocument();
    });

    it("ووسطه: السهمان يعملان", () => {
        measure(2400, 1000, -700);
        bar();
        expect(screen.getByLabelText(NEXT)).toBeEnabled();
        expect(screen.getByLabelText(BACK)).toBeEnabled();
    });

    it("وآخره: سهم المتابعة يخمد", () => {
        measure(2400, 1000, -1400);
        bar();
        expect(screen.getByLabelText(NEXT)).toBeDisabled();
        expect(screen.getByLabelText(BACK)).toBeEnabled();
    });

    it("والنقرة تُمرّر الشريط نحو بقيّة الصفحات", () => {
        measure(2400, 1000);
        bar();
        fireEvent.click(screen.getByLabelText(NEXT));

        // اللوحة من اليمين لليسار، فالتقدّم نحو آخر القائمة نقصانٌ في scrollLeft.
        expect(scrollBy).toHaveBeenCalledTimes(1);
        expect(scrollBy.mock.calls[0][0].left).toBe(-800);
        expect(scrollBy.mock.calls[0][0].behavior).toBe("smooth");
    });
});

describe("الصفحة التي أنت فيها", () => {
    const rect = (left: number, width: number) =>
        ({ left, right: left + width, width, top: 0, bottom: 40, height: 40, x: left, y: 0, toJSON: () => ({}) }) as DOMRect;
    // الشريط من 0 إلى 1000، والصفحة النشطة حيث يقول الاختبار.
    const place = (left: number, width = 129) => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect")
        .mockImplementation(function (this: HTMLElement) { return this.hasAttribute("data-active") ? rect(left, width) : rect(0, 1000); });

    afterEach(() => { vi.restoreAllMocks(); h.pathname = "/"; });

    it("لا تبقى تحت السهم: تُجلب إلى الوسط ولو وقعت داخل الشريط", () => {
        // «اللوائح والأنظمة» ظهرت «اللوائح والأ»: من 7 إلى 136، والسهم من 16 إلى 52.
        measure(2400, 1000, -700);
        h.pathname = "/regulations";
        place(7);
        bar();
        // والمقاس هنا ثابتٌ لا يتبع التمرير، فقد يُسأل الشريط مرّتين — والجواب واحد: إلى الوسط.
        expect(scrollBy).toHaveBeenCalled();
        expect(scrollBy.mock.calls.every(([arg]) => arg.left === 7 + 129 / 2 - 500)).toBe(true);
    });

    it("والظاهرة كلها لا يتحرّك الشريط من أجلها", () => {
        measure(2400, 1000, -700);
        h.pathname = "/regulations";
        place(300);
        bar();
        expect(scrollBy).not.toHaveBeenCalled();
    });
});

// «الدفع الإلكتروني» (ربط حساب الجهة في Paymob) وراء مفتاح «ربط حسابات الفرق» (2026-12-29).
describe("صفحة ربط حساب الدفع في الشريط", () => {
    afterEach(() => { h.linking = false; h.pathname = "/"; });

    it("«ربط حسابات الفرق» مطفأ (الافتراضي): لا تظهر — لا تحصيلات إلكترونية", () => {
        h.pathname = "/collections";
        measure(900, 1200);
        bar();
        expect(screen.queryByText("الدفع الإلكتروني")).toBeNull();
    });

    it("ومفعّلاً: تظهر لصاحب الحساب", () => {
        h.pathname = "/collections";
        h.linking = true;
        measure(900, 1200);
        bar();
        expect(screen.getByText("الدفع الإلكتروني")).toBeInTheDocument();
    });
});
