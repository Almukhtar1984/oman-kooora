import React from "react";
import { MantineProvider } from "@mantine/core";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// «المصروفات» (2026-12-29): زرّ «Test Payment» القديم (ثواني، منذ 2026-05-01) أُزيل. كان ظاهراً لكل من يرى
// الصفحة، وكل ضغطةٍ تُنشئ مصروفاً حقيقياً بـ 22 وملاحظة "note" في حساب الفريق ثم تطلب جلسة دفعٍ تجريبية.

// نتائج ثابتة: الصفحة تعيد ضبط حالها كلما تغيّر كائن البيانات، فكائنٌ جديد في كل رسمٍ يدور بلا نهاية.
const h = vi.hoisted(() => ({
    createExpense: vi.fn(),
    all: [() => {}, { loading: false, error: undefined, data: { allExpensesTeam: [] } }],
    summary: [() => {}, { data: { expenseSummary: { profits: 0, expenses: 0, members: 0, net: 0 } } }],
    add: [] as any[],
    update: [() => {}],
}));
h.add = [h.createExpense, { data: undefined }];

vi.mock("next/router", () => ({ useRouter: () => ({ query: {}, push: vi.fn(), pathname: "/expenses" }) }));
vi.mock("../../store/useStore", () => {
    const state = {
        userData: { person: { member: { classification: "رئيس", team: { id: "team-1", name: "الأول" } } }, permission: { expenses: "1,2,3" } },
    };
    const useStore: any = (selector: any) => selector(state);
    useStore.setState = vi.fn();
    return { default: useStore };
});
vi.mock("../../graphql", () => ({
    useAllExpense: () => h.all,
    useExpenseSummary: () => h.summary,
    // ما كان الزرّ يستعمله — ليُرسم الكود القديم فيسقط الاختبار على وجود الزرّ لا على نقصٍ هنا.
    useAddExpense: () => h.add,
    useUpdateExpenseSessionid: () => h.update,
}));
vi.mock("../../components/Tables", () => ({ ExpenseTable: () => null }));
vi.mock("../../components/Modal", () => ({
    UpdateExpenseModal: () => null, AddExpenseModal: () => null, DeleteExpenseModal: () => null, MemberAccountsModal: () => null,
}));
vi.mock("notyf", () => ({ Notyf: class { success = vi.fn(); error = vi.fn(); } }));

import Expenses from "../../pages/expenses";

describe("صفحة المصروفات (الفريق)", () => {
    it("لا زرّ «Test Payment»، والصفحة نفسها تُرسم", () => {
        render(<MantineProvider theme={{ dir: "rtl" }}><Expenses /></MantineProvider>);
        expect(screen.getByText("تنزيل")).toBeTruthy();
        expect(screen.queryByText(/Test Payment/)).toBeNull();
        expect(h.createExpense).not.toHaveBeenCalled();
    });
});
