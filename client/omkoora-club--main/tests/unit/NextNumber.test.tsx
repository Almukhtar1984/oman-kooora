import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «الرقم التالي» في العضوية: ما يأخذه العضو التالي. النادي يرفعه ليتبع دفتره الورقي، ولا
// يُنزله (العميل، 2026-12-29).

const h = vi.hoisted(() => ({
    counter: { last: 10070, next: 10071 } as any,
    raise: vi.fn(),
    notyfSuccess: vi.fn(),
    notyfError: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useMembershipCounter: () => ({ data: { membershipCounter: h.counter } }),
    useRaiseMembershipCounter: () => [h.raise, { loading: false }],
}));
vi.mock("notyf", () => ({ Notyf: class { success = h.notyfSuccess; error = h.notyfError; } }));

import { NextNumber } from "../../components/Membership/NextNumber";

const renderIt = (canRaise = true) => render(<MantineProvider theme={{ dir: "rtl" }}><NextNumber canRaise={canRaise} /></MantineProvider>);

beforeEach(() => {
    vi.clearAllMocks();
    h.counter = { last: 10070, next: 10071 };
});

describe("الرقم التالي في العضوية", () => {
    it("يُظهر ما يأخذه العضو التالي", () => {
        renderIt();
        expect(screen.getByTestId("next-number")).toHaveTextContent("10071");
    });

    it("ومن لا يضيف أعضاءً يراه ولا يرفعه", () => {
        renderIt(false);
        expect(screen.getByTestId("next-number")).toHaveTextContent("10071");
        expect(screen.queryByRole("button", { name: /رفع/ })).not.toBeInTheDocument();
    });

    it("يرفعه النادي إلى رقمٍ بعده", async () => {
        h.raise.mockResolvedValue({ data: { raiseMembershipCounter: { last: 10099, next: 10100 } } });
        renderIt();
        fireEvent.click(screen.getByRole("button", { name: /رفع/ }));
        const input = await screen.findByLabelText("الرقم التالي");
        fireEvent.change(input, { target: { value: "10100" } });
        fireEvent.blur(input);
        const buttons = screen.getAllByRole("button", { name: "رفع" });
        fireEvent.click(buttons[buttons.length - 1]);
        await waitFor(() => expect(h.raise).toHaveBeenCalledWith({ variables: { next: 10100 } }));
        expect(h.notyfSuccess).toHaveBeenCalledWith("الرقم التالي صار 10100");
    });

    it("ولا يُنزله: رقمٌ قبل التالي خطأٌ ظاهر، ولا يُرسل", async () => {
        renderIt();
        fireEvent.click(screen.getByRole("button", { name: /رفع/ }));
        const input = await screen.findByLabelText("الرقم التالي");
        fireEvent.change(input, { target: { value: "10050" } });
        fireEvent.blur(input);
        expect(await screen.findByText("أكبر من 10071")).toBeInTheDocument();
        expect((input as HTMLInputElement).value).toBe("10050");
        const buttons = screen.getAllByRole("button", { name: "رفع" });
        expect(buttons[buttons.length - 1]).toBeDisabled();
        fireEvent.click(buttons[buttons.length - 1]);
        expect(h.raise).not.toHaveBeenCalled();
    });

    it("ورفض الخادم يُقال بسببه", async () => {
        h.raise.mockRejectedValue({ graphQLErrors: [{ message: "الرقم 10150 لعضوٍ في النادي — اختر رقماً بعد أرقام الأعضاء" }] });
        renderIt();
        fireEvent.click(screen.getByRole("button", { name: /رفع/ }));
        const input = await screen.findByLabelText("الرقم التالي");
        fireEvent.change(input, { target: { value: "10100" } });
        fireEvent.blur(input);
        const buttons = screen.getAllByRole("button", { name: "رفع" });
        fireEvent.click(buttons[buttons.length - 1]);
        await waitFor(() => expect(h.notyfError).toHaveBeenCalledWith("الرقم 10150 لعضوٍ في النادي — اختر رقماً بعد أرقام الأعضاء"));
    });

    it("ولا يظهر شيءٌ قبل أن يصل العدّاد", () => {
        h.counter = null;
        const { container } = renderIt();
        expect(container.textContent).toBe("");
    });
});
