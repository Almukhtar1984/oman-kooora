import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «خلي النادي هو يكتب ايش المرفقات» (العميل، 2026-12-06): النادي يكتب ما يطلبه
// من مرفقات عند «تسجيل عضو جديد»، فيظهر للفرق في نافذة التسجيل.

const h = vi.hoisted(() => ({
    saved: [] as string[],
    save: vi.fn(),
    eform: false,
    saveEForm: vi.fn(),
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useMemberAttachmentRequirements: () => ({ data: { memberAttachmentRequirements: h.saved }, loading: false }),
    useSetMemberAttachmentRequirements: () => [h.save, { loading: false }],
    useMemberEFormAccepted: () => ({ data: { memberEFormAccepted: h.eform }, loading: false }),
    useSetMemberEFormAccepted: () => [h.saveEForm, { loading: false }],
}));

vi.mock("notyf", () => ({
    Notyf: class { success = h.notyfSuccess; error = h.notyfError; },
}));

vi.mock("next/link", () => ({ default: ({ children }: any) => children }));

import MemberRequirements from "../../pages/member_requirements";

const renderPage = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <MemberRequirements />
    </MantineProvider>
);

beforeEach(() => {
    vi.clearAllMocks();
    h.saved = [];
    h.eform = false;
    h.save.mockResolvedValue({ data: { setMemberAttachmentRequirements: [] } });
    h.saveEForm.mockResolvedValue({ data: { setMemberEFormAccepted: true } });
});

describe("الاستمارة الإلكترونية بدل الورقة (2026-12-29)", () => {
    it("لا افتراضاً: الورقة مطلوبة، والخيار يُحفظ حين يُختار", async () => {
        renderPage();
        const toggle = screen.getByRole("switch", { name: /يقبل النادي «استمارة طلب العضوية» الإلكترونية/ });
        expect(toggle).not.toBeChecked();
        expect(screen.getByText(/وتبقى الورقة المرفوعة مطلوبة من الفريق/)).toBeInTheDocument();
        fireEvent.click(toggle);
        await waitFor(() => expect(h.saveEForm).toHaveBeenCalledWith({ variables: { accepted: true } }));
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalled());
    });

    it("وحين يقبلها النادي يقال للفريق إن الورقة اختيارية", () => {
        h.eform = true;
        renderPage();
        expect(screen.getByRole("switch", { name: /يقبل النادي/ })).toBeChecked();
        expect(screen.getByText(/والورقة اختيارية للفريق/)).toBeInTheDocument();
    });
});

describe("مرفقات تسجيل العضو (النادي)", () => {
    it("يقول ما يحدث حين لا يطلب النادي شيئاً", () => {
        renderPage();
        expect(screen.getByText(/لم تطلب أي مرفقات بعد/)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "حفظ" })).toBeDisabled();
    });

    it("يكتب النادي بنوده ويحفظها نظيفة", async () => {
        renderPage();
        fireEvent.click(screen.getByRole("button", { name: "إضافة مرفق مطلوب" }));
        fireEvent.change(screen.getByLabelText("المرفق المطلوب 1"), { target: { value: "  صورة   جواز السفر " } });
        fireEvent.click(screen.getByRole("button", { name: "إضافة مرفق مطلوب" }));
        fireEvent.change(screen.getByLabelText("المرفق المطلوب 2"), { target: { value: "شهادة لياقة" } });
        fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

        await waitFor(() => expect(h.save).toHaveBeenCalledWith({ variables: { items: ["صورة جواز السفر", "شهادة لياقة"] } }));
        await waitFor(() => expect(h.notyfSuccess).toHaveBeenCalled());
    });

    it("يعرض ما حُفظ، ويحذف بنداً", async () => {
        h.saved = ["صورة جواز السفر", "شهادة لياقة"];
        renderPage();
        expect(screen.getByLabelText("المرفق المطلوب 1")).toHaveValue("صورة جواز السفر");
        fireEvent.click(screen.getByLabelText("حذف المرفق 1"));
        fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
        await waitFor(() => expect(h.save).toHaveBeenCalledWith({ variables: { items: ["شهادة لياقة"] } }));
    });

    it("خمسة على الأكثر", () => {
        h.saved = ["1", "2", "3", "4", "5"];
        renderPage();
        expect(screen.getByRole("button", { name: "إضافة مرفق مطلوب" })).toBeDisabled();
    });

    it("يعرض رفض الخادم بنصّه", async () => {
        h.save.mockRejectedValue({ graphQLErrors: [{ message: "بندٌ مكرّر في المرفقات المطلوبة" }] });
        h.saved = ["أ"];
        renderPage();
        fireEvent.change(screen.getByLabelText("المرفق المطلوب 1"), { target: { value: "ب" } });
        fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
        await waitFor(() => expect(h.notyfError).toHaveBeenCalledWith(
            expect.objectContaining({ message: "بندٌ مكرّر في المرفقات المطلوبة" })));
    });
});
