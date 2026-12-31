import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// تجديد انتساب الفريق بمهلةٍ وقفل (العميل، 2026-12-31): الشريط الأحمر في كل صفحة، وبعد الموعد
// صفحة «تجديد شهادة الانتساب» وحدها — يدفع إلكترونياً أو يرفع الإيصال.

const h = vi.hoisted(() => ({
    renewal: { data: undefined as any, loading: false },
    refetch: vi.fn(),
    submit: vi.fn(),
    logOut: vi.fn(),
    store: { userData: {} as any },
    pathname: "/",
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
}));

vi.mock("next/router", () => ({ useRouter: () => ({ pathname: h.pathname, query: {}, isReady: true, push: vi.fn() }) }));
// passHref كما في Next: الرابط يصل إلى الزرّ.
vi.mock("next/link", () => ({ default: ({ children, href }: any) => (React.isValidElement(children) ? React.cloneElement(children as any, { href }) : children) }));
vi.mock("notyf", () => ({ Notyf: class { success = h.notyfSuccess; error = h.notyfError; } }));
vi.mock("../../graphql", () => ({
    useTeamRenewal: () => ({ ...h.renewal, refetch: h.refetch }),
    useSubmitPaymentReceipt: () => [h.submit, { loading: false }],
    useLogout: () => [h.logOut, { loading: false }],
    useOnlinePaymentAvailable: () => ({ data: undefined }),
    useStartOnlinePayment: () => [vi.fn(), { loading: false }],
}));
vi.mock("../../store/useStore", () => {
    const useStore: any = (selector: any) => selector(h.store);
    useStore.setState = (patch: any) => { Object.assign(h.store, patch); };
    useStore.getState = () => h.store;
    return { default: useStore };
});
// اللوحة الكاملة لا تُرسم هنا: يكفي أن نعرف أيّهما رُسم.
vi.mock("../../components/Layout/Header", () => ({ default: () => <div>الرأس الكامل</div> }));
vi.mock("../../components/Layout/HorizontalNavbar", () => ({ default: () => <div>القائمة الكاملة</div> }));
vi.mock("../../components/Layout/ModuleGate", () => ({ ModuleGate: ({ children }: any) => children }));

import Layout from "../../components/Layout/Layout";
import { RenewalBanner } from "../../components/Renewal/RenewalBanner";
import { bannerOf, daysLeftText, isLockExempt, lockCardState } from "../../lib/helpers/renewal";

const claim = (over: any = {}) => ({
    id: "ren-1", fee_type: "team_registration", label: "انتساب فريق للنادي", amount: 50, year: 2027,
    note: "الرجاء تجديد شهادة الانتساب لعام 2027", status: "waiting", due_date: "2027-01-30", days_left: 12,
    lock_after_due: true, renewal_stage: "due", decision_note: null, reference_number: null, receipt: null,
    payment_method: null, online_payable: true, online_test: false, ...over,
});
const answer = (teamRenewal: any) => { h.renewal = { data: { teamRenewal }, loading: false }; };
const locked = (claims: any[], canPay = true) => answer({
    locked: true, canPay, message: "انتهت مهلة تجديد انتساب الفريق لعام 2027 — لوحة الفريق مقفلة حتى التجديد", claims,
});

const renderLayout = () => render(
    <MantineProvider theme={{ dir: "rtl" }}><Layout><div>محتوى الصفحة</div></Layout></MantineProvider>,
);

beforeEach(() => {
    vi.clearAllMocks();
    h.pathname = "/";
    h.store = { userData: { renewal_locked: false, person: { member: { team: { name: "فريق الأمل" } } } } };
    answer({ locked: false, canPay: true, message: null, claims: [] });
});

describe("قواعد الشريط والقفل", () => {
    it("ما يقوله الشريط", () => {
        expect(bannerOf([])).toBeNull();
        expect(bannerOf([claim()])?.text).toBe("الرجاء تجديد شهادة الانتساب لعام 2027: 50 ر.ع — بقي 12 يوماً — آخر موعد \u20662027\u201101\u201130\u2069 — وبعده تُقفل لوحة الفريق حتى التجديد");
        expect(bannerOf([claim({ days_left: 0, lock_after_due: false })])?.text).toContain("اليوم آخر يوم");
        expect(bannerOf([claim({ status: "submitted" })])).toMatchObject({ tone: "review", text: "إيصال تجديد الانتساب لعام 2027 عند النادي للمراجعة" });
        expect(bannerOf([claim({ status: "submitted", payment_method: "online_test" })])?.text).toContain("تجريبية بلا مال");
        expect([daysLeftText(1), daysLeftText(-3)]).toEqual(["بقي يوم واحد", "مضى 3 أيام"]);
    });

    it("ما تعرضه صفحة القفل لكل مطالبة", () => {
        expect(lockCardState(claim(), true)).toBe("pay");
        expect(lockCardState(claim(), false)).toBe("ask");
        expect(lockCardState(claim({ status: "submitted" }), true)).toBe("review");
        expect(lockCardState(claim({ status: "submitted", payment_method: "online_test" }), true)).toBe("test");
        expect([isLockExempt("/payment/result/[[...ref]]"), isLockExempt("/payments"), isLockExempt("/")]).toEqual([true, false, false]);
    });
});

describe("الشريط الأحمر", () => {
    it("في كل صفحة، بالأيام الباقية وزرّ «جدّد الآن»", () => {
        answer({ locked: false, canPay: true, message: null, claims: [claim()] });
        renderLayout();
        const banner = screen.getByRole("alert", { name: "تجديد شهادة الانتساب" });
        expect(within(banner).getByText(/بقي 12 يوماً — آخر موعد \u20662027\u201101\u201130\u2069/)).toBeInTheDocument();
        expect(within(banner).getByText("جدّد الآن").closest("a")).toHaveAttribute("href", "/payments?pay=ren-1");
        expect(screen.getByText("محتوى الصفحة")).toBeInTheDocument();
        expect(screen.getByText("القائمة الكاملة")).toBeInTheDocument();
    });

    it("بعد الموعد والإيصال المرفوع في الموعد عند النادي: شريط المراجعة يقول القاعدة، واللوحة مفتوحة", () => {
        answer({ locked: false, canPay: true, message: null, claims: [claim({ status: "submitted", days_left: -3, renewal_stage: "review", reference_number: "TR-1" })] });
        renderLayout();
        expect(screen.getByRole("status")).toHaveTextContent(
            "مضى موعد تجديد الانتساب لعام 2027 وإيصالك عند النادي للمراجعة — رفعته في الموعد فلا تُقفل لوحتك ما دام عنده، وإن رُفض أُقفلت حتى ترفع إيصالاً جديداً أو تدفع");
        expect(screen.getByText("محتوى الصفحة")).toBeInTheDocument();
        expect(screen.queryByRole("heading", { name: "تجديد شهادة الانتساب" })).toBeNull();
    });

    it("ولا شريط بلا تذكير", () => {
        render(<MantineProvider><RenewalBanner /></MantineProvider>);
        expect(screen.queryByRole("alert")).toBeNull();
    });
});

describe("صفحة القفل", () => {
    it("بعد الموعد: صفحة التجديد وحدها — لا قائمة ولا قسم", () => {
        h.store.userData.renewal_locked = true;
        locked([claim({ renewal_stage: "locked", days_left: -1, due_date: "2027-01-30" })]);
        renderLayout();
        expect(screen.getByRole("heading", { name: "تجديد شهادة الانتساب" })).toBeInTheDocument();
        expect(screen.getByText("انتهت مهلة تجديد انتساب الفريق لعام 2027 في \u20662027\u201101\u201130\u2069 — لوحة الفريق مقفلة حتى التجديد: ادفع إلكترونياً أو ارفع الإيصال")).toBeInTheDocument();
        expect(screen.queryByText("محتوى الصفحة")).toBeNull();
        expect(screen.queryByText("القائمة الكاملة")).toBeNull();
        expect(screen.queryByText("الرأس الكامل")).toBeNull();
        expect(screen.getByText("انتهت المهلة في \u20662027\u201101\u201130\u2069")).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "ادفع إلكترونياً" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /إرسال الإيصال/ })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /تسجيل الخروج/ })).toBeInTheDocument();
    });

    it("بلا دفعٍ إلكتروني مفعّل لا زرّ له، ويبقى الإيصال", () => {
        h.store.userData.renewal_locked = true;
        locked([claim({ renewal_stage: "locked", online_payable: false })]);
        renderLayout();
        expect(screen.queryByRole("button", { name: /ادفع إلكترونياً/ })).toBeNull();
        expect(screen.getByRole("button", { name: /إرسال الإيصال/ })).toBeInTheDocument();
    });

    it("يرفع الإيصال برقمه المرجعي، ثم يعيد قراءة الحال", async () => {
        h.store.userData.renewal_locked = true;
        locked([claim({ renewal_stage: "locked" })]);
        h.submit.mockImplementation((options: any) => options.onCompleted());
        renderLayout();
        fireEvent.click(screen.getByRole("button", { name: /إرسال الإيصال/ }));
        expect(h.submit).not.toHaveBeenCalled();
        expect(h.notyfError).toHaveBeenCalledWith("أدخل الرقم المرجعي للتحويل");
        fireEvent.change(screen.getByLabelText(/الرقم المرجعي للتحويل/), { target: { value: "TR-55" } });
        const file = new File(["x"], "receipt.png", { type: "image/png" });
        const input = document.querySelector("input[type=file]") as HTMLInputElement;
        fireEvent.change(input, { target: { files: [file] } });
        fireEvent.click(screen.getByRole("button", { name: /إرسال الإيصال/ }));
        await waitFor(() => expect(h.submit).toHaveBeenCalledTimes(1));
        expect(h.submit.mock.calls[0][0].variables).toMatchObject({ id: "ren-1", reference_number: "TR-55" });
        expect(h.refetch).toHaveBeenCalled();
    });

    it("الإيصال المرفوع: «إيصالك عند النادي للمراجعة»، بلا نموذج", () => {
        h.store.userData.renewal_locked = true;
        locked([claim({ renewal_stage: "locked", status: "submitted", reference_number: "TR-9", receipt: "s/1/x/r.png" })]);
        renderLayout();
        expect(screen.getByText("إيصالك عند النادي للمراجعة")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /إرسال الإيصال/ })).toBeNull();
    });

    it("المرفوض يظهر سببه ويُعاد رفعه", () => {
        h.store.userData.renewal_locked = true;
        locked([claim({ renewal_stage: "locked", decision_note: "الصورة غير واضحة" })]);
        renderLayout();
        expect(screen.getByText("رفض النادي الإيصال")).toBeInTheDocument();
        expect(screen.getByText(/الصورة غير واضحة/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /إرسال الإيصال/ })).toBeInTheDocument();
    });

    it("الحساب الفرعي بلا المالية يرى الصفحة ولا يدفع ولا يرفع", () => {
        h.store.userData.renewal_locked = true;
        locked([claim({ renewal_stage: "locked" })], false);
        renderLayout();
        expect(screen.getByText(/لرئيس الفريق أو لمن له صلاحية المالية/)).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /ادفع إلكترونياً/ })).toBeNull();
        expect(screen.queryByRole("button", { name: /إرسال الإيصال/ })).toBeNull();
    });

    it("فُتح القفل (اعتماد أو تمديد أو دفع): تعود اللوحة", async () => {
        h.store.userData.renewal_locked = true;
        answer({ locked: false, canPay: true, message: null, claims: [] });
        renderLayout();
        await waitFor(() => expect(h.store.userData.renewal_locked).toBe(false));
    });

    it("ونتيجة الدفع الإلكتروني تعمل والقفل قائم، بلا قوائم", () => {
        h.store.userData.renewal_locked = true;
        h.pathname = "/payment/result/[[...ref]]";
        locked([claim({ renewal_stage: "locked" })]);
        renderLayout();
        expect(screen.getByText("محتوى الصفحة")).toBeInTheDocument();
        expect(screen.queryByText("القائمة الكاملة")).toBeNull();
    });
});
