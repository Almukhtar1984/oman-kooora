import React from "react";
import { MantineProvider } from "@mantine/core";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «كشف الدفع الإلكتروني» من جانب النادي (2026-12-25).
//
// رسوم الأندية تصل مبدئياً إلى حساب المنصة، ثم تحوّل إدارة المنصة لكل نادٍ ما تحصّل له. النادي
// يرى الحساب كله ولا يكتب فيه: التحويل تسجّله إدارة المنصة.

const h = vi.hoisted(() => ({
    getStatement: vi.fn(),
    result: { data: undefined as any, loading: false, error: undefined as any },
}));

vi.mock("../../graphql", () => ({
    usePaymentStatement: () => [h.getStatement, h.result],
}));

vi.mock("next/link", () => ({ default: ({ children }: any) => <>{children}</> }));

import PaymentStatementPage from "../../pages/payment_statement";
import { claimStatusOf, formatOmr, showsTestSwitch } from "../../lib/helpers/paymentStatement";

const statement = (over: any = {}) => ({
    id_club: "club-1",
    club_name: "نادي الاتفاق",
    mode: "live",
    has_test: false,
    ledger: {
        collected: 150,
        payments: 3,
        transferred: 100,
        fees: 2.5,
        balance: 47.5,
        review: 1,
        last_payment_at: "2026-12-24 10:15",
        last_payout_at: "2026-12-25",
    },
    payments: [
        {
            id: "tx-1", paid_at: "2026-12-24 10:15", amount: 50, team_name: "فريق الشباب", label: "غرامة",
            note: "التأخر عن المباراة", gateway_txn_id: "PMB-778899", claim_status: "accepted", counted: true,
            attention: null, attention_label: null,
        },
        {
            id: "tx-2", paid_at: "2026-12-23 09:00", amount: 20, team_name: "فريق النجوم", label: "رسوم إعارة لاعب",
            note: null, gateway_txn_id: "PMB-112233", claim_status: "rejected", counted: false,
            attention: "claim_not_waiting", attention_label: "وصل المال والمطالبة لم تعد تنتظر الدفع",
        },
    ],
    payouts: [
        {
            id: "po-1", amount: 100, fees: 2.5, transferred_at: "2026-12-25", bank_reference: "BM-445566",
            note: "مستحقات ديسمبر", attachment: "s/123/abc/slip.pdf", status: "recorded",
            cancel_reason: null, cancelled_at: null, created_by: "إدارة المنصة",
        },
        {
            id: "po-2", amount: 30, fees: 0, transferred_at: "2026-12-20", bank_reference: null, note: null,
            attachment: null, status: "cancelled", cancel_reason: "سُجّل مرتين", cancelled_at: "2026-12-21 08:00",
            created_by: "إدارة المنصة",
        },
    ],
    ...over,
});

const renderPage = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <PaymentStatementPage />
    </MantineProvider>,
);

beforeEach(() => {
    vi.clearAllMocks();
    h.result = { data: { clubStatement: statement() }, loading: false, error: undefined };
});

describe("كشف الدفع الإلكتروني", () => {
    it("يطلب كشف المال الحقيقي أولاً، بلا نادٍ: الخادم يأخذه من الحساب", () => {
        renderPage();
        expect(h.getStatement).toHaveBeenCalledWith({ variables: { mode: "live" }, fetchPolicy: "network-only" });
    });

    it("يعرض الأرقام الأربعة", () => {
        renderPage();
        expect(screen.getByText("المحصّل لناديك")).toBeInTheDocument();
        expect(screen.getByText("150.000 ر.ع")).toBeInTheDocument();
        expect(screen.getByText("3 دفعة")).toBeInTheDocument();
        expect(screen.getByText("حوّلته المنصة إليك")).toBeInTheDocument();
        expect(screen.getAllByText("100.000 ر.ع").length).toBeGreaterThan(0);
        expect(screen.getAllByText("المخصوم").length).toBeGreaterThan(0);
        expect(screen.getAllByText("2.500 ر.ع").length).toBeGreaterThan(0);
        expect(screen.getByText("المتبقي لك")).toBeInTheDocument();
        expect(screen.getByText("47.500 ر.ع")).toBeInTheDocument();
    });

    it("المدفوعات: حال المطالبة، وما لم يُحتسب بسببه", () => {
        renderPage();
        const rejected = screen.getByText("PMB-112233").closest("tr") as HTMLElement;
        expect(within(rejected).getByText("لم تُحتسب لناديك")).toBeInTheDocument();
        expect(within(rejected).getByText("وصل المال والمطالبة لم تعد تنتظر الدفع")).toBeInTheDocument();
        const accepted = screen.getByText("PMB-778899").closest("tr") as HTMLElement;
        expect(within(accepted).getByText("معتمدة")).toBeInTheDocument();
        expect(within(accepted).queryByText("لم تُحتسب لناديك")).not.toBeInTheDocument();
        expect(screen.getByText(/1 دفعة عليها ملاحظة من إدارة المنصة/)).toBeInTheDocument();
    });

    it("التحويلات للقراءة فقط: المرفق رابطٌ موقّع، والمُلغى بسببه، ولا زرّ إلغاء", async () => {
        renderPage();
        await userEvent.click(screen.getByRole("tab", { name: /تحويلات المنصة/ }));
        const recorded = screen.getByText("BM-445566").closest("tr") as HTMLElement;
        expect(within(recorded).getByText("حُوّل")).toBeInTheDocument();
        expect(within(recorded).getByRole("link", { name: /فتح/ }).getAttribute("href")).toContain("/images/s/123/abc/slip.pdf");
        expect(screen.getByText("أُلغي")).toBeInTheDocument();
        expect(screen.getByText("سُجّل مرتين")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /إلغاء/ })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /تسجيل تحويل/ })).not.toBeInTheDocument();
    });

    it("مفتاح «التجريبي» لا يظهر لنادٍ بلا تجريبي", () => {
        renderPage();
        expect(screen.queryByText("التجريبي")).not.toBeInTheDocument();
    });

    it("ويظهر حين has_test، وبه يُطلب كشف التجريبي", async () => {
        h.result = { data: { clubStatement: statement({ has_test: true }) }, loading: false, error: undefined };
        renderPage();
        await userEvent.click(screen.getByText("التجريبي"));
        expect(h.getStatement).toHaveBeenLastCalledWith({ variables: { mode: "test" }, fetchPolicy: "network-only" });
    });

    it("خطأ الخادم يُقال بنصّه", () => {
        h.result = { data: undefined, loading: false, error: { message: "كشف الدفع الإلكتروني للنادي ولإدارة المنصة" } };
        renderPage();
        expect(screen.getByText("كشف الدفع الإلكتروني للنادي ولإدارة المنصة")).toBeInTheDocument();
    });
});

describe("مساعدات الكشف", () => {
    it("المبلغ بثلاث خانات وفواصل آلاف", () => {
        expect(formatOmr(1234.5)).toBe("1,234.500 ر.ع");
        expect(formatOmr(null)).toBe("0.000 ر.ع");
    });

    it("حال المطالبة كما يقرؤها النادي", () => {
        expect(claimStatusOf("submitted").label).toBe("بانتظار اعتمادك");
        expect(claimStatusOf("accepted").label).toBe("معتمدة");
        expect(claimStatusOf(null).label).toBe("—");
    });

    it("مفتاح التجريبي: لمن له تجريبي، ولمن فتحه ليعود", () => {
        expect(showsTestSwitch({ has_test: false }, "live")).toBe(false);
        expect(showsTestSwitch({ has_test: true }, "live")).toBe(true);
        expect(showsTestSwitch(null, "test")).toBe(true);
    });
});
