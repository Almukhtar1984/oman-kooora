import React from "react";
import { MantineProvider } from "@mantine/core";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// «نتيجة الدفع»: تعرض ما يقوله الخادم. ورابط العودة يُكتب باليد، فـsuccess=true فيه
// لا تعني شيئاً.

const h = vi.hoisted(() => ({
    query: {} as Record<string, any>,
    result: { data: undefined as any, loading: false, error: undefined as any },
    asked: [] as any[],
    refetch: vi.fn(),
    stopPolling: vi.fn(),
    refresh: vi.fn(),
}));

vi.mock("next/router", () => ({ useRouter: () => ({ query: h.query, isReady: true, push: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ children }: any) => <>{children}</> }));
vi.mock("../../graphql", () => ({
    useOnlinePayment: (ref: any, poll: any) => { h.asked.push([ref, poll]); return { ...h.result, refetch: h.refetch, stopPolling: h.stopPolling }; },
    useRefreshOnlinePayment: () => [h.refresh, { loading: false }],
}));

import PaymentResult, { paymentRef } from "../../pages/payment/result/[[...ref]]";

const payment = (over: any = {}) => ({
    id: "tx-1", status: "pending", amount: 25.5, label: "رسوم إعارة لاعب", gateway_txn_id: null, paid_at: null,
    test: false, unapplied: false, ...over,
});
const show = (over: any) => { h.result = { data: { onlinePayment: over && payment(over) }, loading: false, error: undefined }; };
const renderPage = () => render(<MantineProvider theme={{ dir: "rtl" }}><PaymentResult /></MantineProvider>);

beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); h.query = { ref: ["tx-1"] }; h.asked = []; });
afterEach(() => vi.useRealTimers());

describe("نتيجة الدفع", () => {
    it("رقم الدفعة من المسار، أو مما تلحقه Paymob بالرابط", () => {
        expect(paymentRef({ ref: ["tx-1"], order: "9" })).toBe("tx-1");
        expect(paymentRef({ merchant_order_id: "omk-5", order: "9" })).toBe("omk-5");
        expect(paymentRef({ order: "9" })).toBe("9");
        expect(paymentRef({})).toBeNull();
    });

    it("success=true في الرابط لا تُظهر نجاحاً، ولا تطلب من الخادم تغييراً", () => {
        h.query = { ref: ["tx-1"], success: "true", id: "777", hmac: "abc" };
        show({});
        renderPage();

        expect(screen.getByText("ننتظر تأكيد الدفع")).toBeInTheDocument();
        expect(screen.queryByText("تم الدفع")).not.toBeInTheDocument();
        expect(h.refresh).not.toHaveBeenCalled();
    });

    it("تنتظر، ثم تسأل الخادم مرةً برقم الدفعة وحده، ثم تعرض «تحقّق الآن»", () => {
        show({});
        renderPage();
        expect(h.asked.slice(-1)[0]).toEqual(["tx-1", 3000]);

        act(() => { vi.advanceTimersByTime(6000); });
        expect(h.refresh).toHaveBeenCalledTimes(1);
        expect(h.refresh.mock.calls[0][0].variables).toEqual({ ref: "tx-1" });

        act(() => { vi.advanceTimersByTime(60000); });
        expect(h.refresh).toHaveBeenCalledTimes(1);
        expect(h.asked.slice(-1)[0]).toEqual(["tx-1", 0]);
        expect(screen.getByText("لم يصل تأكيد الدفع بعد")).toBeInTheDocument();
        fireEvent.click(screen.getByText("تحقّق الآن"));
        expect(h.refresh).toHaveBeenCalledTimes(2);
    });

    it("المدفوعة: المبلغ ورقم العملية وانتظار النادي", () => {
        show({ status: "paid", gateway_txn_id: "192036465", paid_at: "2026-12-21 14:05" });
        renderPage();

        expect(screen.getByText("تم الدفع")).toBeInTheDocument();
        expect(screen.getByText("بانتظار اعتماد النادي.")).toBeInTheDocument();
        expect(screen.getByText("رسوم إعارة لاعب: 25.5 ر.ع")).toBeInTheDocument();
        expect(screen.getByText("192036465")).toBeInTheDocument();
        expect(h.stopPolling).toHaveBeenCalled();
    });

    it("ودفعةٌ لم تُحتسب تقول ذلك، والتجريبية كذلك", () => {
        show({ status: "paid", gateway_txn_id: "5", unapplied: true, test: true });
        renderPage();
        expect(screen.getByText("وصلت دفعتك ولم تُحتسب على المطالبة")).toBeInTheDocument();
        expect(screen.getByText("دفع تجريبي — لم يُخصم مال.")).toBeInTheDocument();
    });

    it("والفاشلة لا تنتظر", () => {
        show({ status: "failed" });
        renderPage();
        expect(screen.getByText("لم تتم عملية الدفع")).toBeInTheDocument();
        act(() => { vi.advanceTimersByTime(10000); });
        expect(h.refresh).not.toHaveBeenCalled();
    });

    it("ورقمٌ ليس لهذا الفريق لا يُعرض", () => {
        show(null);
        renderPage();
        expect(screen.getByText("لا توجد عملية دفع بهذا الرقم")).toBeInTheDocument();
    });
});
