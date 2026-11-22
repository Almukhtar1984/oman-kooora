import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «يطلب من الفريق تحديد منصب» (العميل، 2026-11-22): من صُنّف قبل أن تُطلب
// التفاصيل بقي «عضو» أو «جهاز فني» عامّة، فيحدّد الفريق منصبه أو صفته.

const h = vi.hoisted(() => ({ setRole: vi.fn(), notify: vi.fn() }));

vi.mock("../../graphql/hooks/members", () => ({
    useSetMemberRole: () => [h.setRole, { loading: false }],
}));
vi.mock("../../graphql/queries", () => ({
    AllMembers: { kind: "Document", definitions: [] },
    AllTechnicals: { kind: "Document", definitions: [] },
}));
vi.mock("@mantine/notifications", () => ({ showNotification: h.notify }));
vi.mock("@mantine/core", async (original) => {
    const actual: any = await original();
    return {
        ...actual,
        Select: ({ label, data, value, onChange }: any) => (
            <label>
                {label}
                <select aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
                    <option value="" />
                    {data.map((item: string) => <option key={item} value={item}>{item}</option>)}
                </select>
            </label>
        ),
    };
});

import { SetRoleModal } from "../../components/Modal/SetRoleModal";
import { roleNeedsSetting } from "../../lib/helpers/classificationDetails";

const member = { id: "m1", classification: "member", person: { first_name: "سالم", tribe: "الحارثي" } };

const renderModal = (type: "member" | "technical", onClose = vi.fn()) => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <SetRoleModal opened onClose={onClose} data={member} type={type} />
    </MantineProvider>
);

beforeEach(() => {
    vi.clearAllMocks();
    h.setRole.mockResolvedValue({ data: { setMemberRole: { status: true } } });
});

describe("تحديد المنصب لمن صُنّف بلا تفاصيل", () => {
    it("من ينتظر التحديد: «member» و«technical» والفارغ — لا مدير الفريق ولا المحدّد", () => {
        expect(["member", "technical", "", null].map(roleNeedsSetting)).toEqual([true, true, true, true]);
        expect(["manager", "نائب رئيس", "مدرب"].map(roleNeedsSetting)).toEqual([false, false, false]);
    });

    it("مجلس الإدارة: يختار المنصب ويحفظه", async () => {
        const onClose = vi.fn();
        renderModal("member", onClose);
        expect(screen.getByRole("button", { name: "حفظ" })).toBeDisabled();
        fireEvent.change(screen.getByLabelText("المنصب في مجلس الإدارة"), { target: { value: "أمين الصندوق" } });
        fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
        await waitFor(() => expect(h.setRole).toHaveBeenCalledTimes(1));
        expect(h.setRole.mock.calls[0][0].variables).toEqual({ id: "m1", type: "member", classification: "أمين الصندوق" });
        await waitFor(() => expect(onClose).toHaveBeenCalled());
    });

    it("الجهاز الفني: الصفة، ورسالة الخادم تظهر كما هي", async () => {
        h.setRole.mockRejectedValue({ graphQLErrors: [{ message: "المنصب محدد — تعديله بعد الاعتماد من صلاحية النادي" }] });
        renderModal("technical");
        fireEvent.change(screen.getByLabelText("الصفة في الجهاز الفني"), { target: { value: "مدرب" } });
        fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
        await waitFor(() => expect(h.notify).toHaveBeenCalled());
        expect(h.setRole.mock.calls[0][0].variables.type).toBe("technical");
        expect(h.notify.mock.calls[0][0].message).toBe("المنصب محدد — تعديله بعد الاعتماد من صلاحية النادي");
    });
});
