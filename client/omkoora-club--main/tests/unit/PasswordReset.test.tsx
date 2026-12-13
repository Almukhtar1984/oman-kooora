import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";

const forget = vi.fn();
const change = vi.fn();
const push = vi.fn();
vi.mock("../../graphql", () => ({
    useForgetPassword: () => [forget, { loading: false }],
    useChangePassword: () => [change, { loading: false }],
}));
vi.mock("next/router", () => ({ useRouter: () => ({ query: { token: "T" }, push }) }));
vi.mock("next/head", () => ({ default: () => null }));

import ForGotPassword from "../../pages/login/forGotPassword";
import ChangePassword from "../../pages/login/changePassword/[token]";
import { newPasswordProblem, resetErrorMessage } from "../../lib/helpers/passwordReset";

const show = (node: React.ReactNode) => render(<MantineProvider>{node}</MantineProvider>);
const refused = (code: string, message: string) => ({ graphQLErrors: [{ message, extensions: { code } }] });

beforeEach(() => { forget.mockReset(); change.mockReset(); push.mockReset(); });

describe("نسيت كلمة المرور", () => {
    const ask = (email: string) => {
        show(<ForGotPassword />);
        fireEvent.change(screen.getByLabelText("البريد الإلكتروني"), { target: { value: email } });
        fireEvent.click(screen.getByRole("button", { name: "إرسال الرابط" }));
    };

    it("says the link was sent only when the server says so", async () => {
        forget.mockResolvedValue({ data: { forgetPassword: { status: true } } });
        ask("Person@Gmail.com");
        expect((await screen.findByRole("alert")).textContent).toContain("أرسلنا رابط تغيير كلمة المرور إلى person@gmail.com");
        expect(forget).toHaveBeenCalledWith({ variables: { email: "person@gmail.com" } });
    });

    it("shows why a made-up address gets nothing, in the server's words", async () => {
        forget.mockRejectedValue(refused("MAIL_ADDRESS_NOT_REAL", "هذا الحساب مسجّل ببريد لا نستطيع الإرسال إليه."));
        ask("manager@team.com");
        const alert = await screen.findByRole("alert");
        expect(alert.textContent).toContain("لا نستطيع الإرسال إليه");
        expect(alert.textContent).not.toContain("أرسلنا");
    });

    it("does not stay silent when the connection fails", async () => {
        forget.mockRejectedValue(new Error("network"));
        ask("a@gmail.com");
        expect((await screen.findByRole("alert")).textContent).toContain("تعذّر تنفيذ الطلب");
    });
});

describe("تغيير كلمة المرور", () => {
    const write = (password: string, confirm: string) => {
        show(<ChangePassword />);
        fireEvent.change(screen.getByLabelText("كلمة المرور الجديدة"), { target: { value: password } });
        fireEvent.change(screen.getByLabelText("تأكيد كلمة المرور الجديدة"), { target: { value: confirm } });
        fireEvent.click(screen.getByRole("button", { name: "حفظ كلمة المرور" }));
    };

    it("refuses two different passwords, and says so", async () => {
        write("secret-1", "secret-2");
        expect((await screen.findByRole("alert")).textContent).toContain("غير متطابقتين");
        expect(change).not.toHaveBeenCalled();
    });

    it("confirms the change, then leads to the login", async () => {
        change.mockResolvedValue({ data: { changePassword: { status: true } } });
        write("secret-1", "secret-1");
        expect((await screen.findByRole("alert")).textContent).toContain("تغيّرت كلمة المرور");
        expect(change).toHaveBeenCalledWith({ variables: { content: { token: "T", password: "secret-1", confirmPassword: "secret-1" } } });
        fireEvent.click(screen.getByRole("button", { name: "تسجيل الدخول" }));
        await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
    });

    it("explains a used or expired link", async () => {
        change.mockRejectedValue(refused("RESET_LINK_USED", "Token invalid or expired"));
        write("secret-1", "secret-1");
        expect((await screen.findByRole("alert")).textContent).toContain("انتهت صلاحية هذا الرابط");
    });
});

describe("نصوص الأخطاء", () => {
    it("never shows an English server message", () => {
        expect(resetErrorMessage(refused("INTERNAL_SERVER_ERROR", "Cannot read properties"))).toMatch(/^تعذّر/);
        expect(resetErrorMessage({ graphQLErrors: [{ message: "Token invalid or expired" }] })).toContain("رابطاً جديداً");
        expect(resetErrorMessage(refused("USER_NOT_EXIST", "User not found"))).toContain("لا يوجد حساب");
    });

    it("asks for six characters, as the account page does", () => {
        expect(newPasswordProblem("12345", "12345")).toContain("ستة");
        expect(newPasswordProblem("123456", "123456")).toBeNull();
    });
});
