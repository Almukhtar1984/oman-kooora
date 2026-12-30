import React from "react";
import { MantineProvider, TextInput } from "@mantine/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// حدود الخانات كما في أعمدة القاعدة (سجل الإنتاج 2026-12-30: «Data too long for column 'first_name'»).
import { charCount, fieldLengthErrors, letters, limitFor } from "../../lib/helpers/fieldLimits";
import { useForm } from "../../lib/form";

describe("fieldLengthErrors", () => {
    it("names the field and its limit, at its Mantine path", () => {
        expect(fieldLengthErrors({
            first_name: "عبدالرحمن بن سالم بن علي",
            person: { tribe: "آل بو سعيدي من ولاية الرستاق", phone: "+968 9123 4567 89" },
        })).toEqual({
            first_name: "الاسم الأول 20 حرفاً على الأكثر، والمكتوب 24 حرفاً — اختصره",
            "person.tribe": "القبيلة 20 حرفاً على الأكثر، والمكتوب 28 حرفاً — اختصره",
            "person.phone": "رقم الهاتف 15 حرفاً على الأكثر، والمكتوب 17 حرفاً — اختصره",
        });
    });

    it("lets through what fits — 20 letters exactly, trailing spaces, other fields", () => {
        expect(fieldLengthErrors({
            first_name: "ابتسام".padEnd(20, "ة"), second_name: "خالد   ".padEnd(26, " "),
            phone: "+968 9123 4567 89", note: "x".repeat(300), date_birth: new Date(), list: [{ first_name: "x".repeat(30) }],
        })).toEqual({});
    });

    it("counts letters the way the database does", () => {
        expect([charCount("😀😀"), letters(5), letters(20), letters(100)]).toEqual([2, "5 أحرف", "20 حرفاً", "100 حرف"]);
        expect([limitFor("manager.first_name")?.max, limitFor("person.phone")?.max, limitFor("phone")]).toEqual([20, 15, null]);
    });
});

const Form = ({ onSend, onInvalid }: { onSend: (values: any) => void; onInvalid?: () => void }) => {
    const form = useForm({
        initialValues: { person: { first_name: "", second_name: "" } },
        validate: { person: { second_name: (v: string) => (v ? null : "مطلوب") } },
    });
    return (
        <form onSubmit={form.onSubmit(onSend, onInvalid)}>
            <TextInput label="الاسم الأول" {...form.getInputProps("person.first_name")} />
            <TextInput label="الاسم الثاني" {...form.getInputProps("person.second_name")} />
            <button type="submit">حفظ</button>
        </form>
    );
};

describe("useForm مع حدود الخانات", () => {
    it("shows the length error together with the form's own rules, and sends nothing", async () => {
        const onSend = vi.fn();
        const onInvalid = vi.fn();
        render(<MantineProvider><Form onSend={onSend} onInvalid={onInvalid} /></MantineProvider>);
        fireEvent.change(screen.getByLabelText("الاسم الأول"), { target: { value: "عبدالرحمن بن سالم بن علي" } });
        fireEvent.click(screen.getByRole("button", { name: "حفظ" }));

        expect(await screen.findByText("الاسم الأول 20 حرفاً على الأكثر، والمكتوب 24 حرفاً — اختصره")).toBeInTheDocument();
        expect(screen.getByText("مطلوب")).toBeInTheDocument();
        expect(onSend).not.toHaveBeenCalled();
        expect(onInvalid).toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText("الاسم الثاني"), { target: { value: "خالد" } });
        fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
        await waitFor(() => expect(onInvalid).toHaveBeenCalledTimes(2));
        expect(onSend).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText("الاسم الأول"), { target: { value: "عبدالرحمن" } });
        fireEvent.click(screen.getByRole("button", { name: "حفظ" }));
        await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1));
        expect(onSend.mock.calls[0][0]).toEqual({ person: { first_name: "عبدالرحمن", second_name: "خالد" } });
    });
});
