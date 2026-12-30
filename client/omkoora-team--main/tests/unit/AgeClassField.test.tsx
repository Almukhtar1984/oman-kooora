import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AgeClassField, ageClassToSend } from "../../components/Input/AgeClassField";
import { birthCell } from "../../components/Tables/PlayersTable";

// «الفئة العمرية» في نافذتي الإضافة والتعديل (العميل، 2026-11-22): تُحسب من تاريخ الميلاد،
// والقائمة لمن لا تاريخ له. ومن بقيت له فئةٌ قديمة يراها كما هي، لا حقلاً فارغاً.

vi.mock("@mantine/core", async (original) => {
    const actual: any = await original();
    return {
        ...actual,
        Select: ({ label, data, value, onChange, placeholder }: any) => (
            <label>
                {label}
                <select aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
                    <option value="">{placeholder}</option>
                    {data.map((item: any) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
            </label>
        ),
    };
});

const renderField = (props: any) => render(<MantineProvider><AgeClassField {...props} /></MantineProvider>);

describe("AgeClassField", () => {
    it("بتاريخ ميلاد: الفئة محسوبة ولا تُختار", () => {
        const year = new Date().getFullYear() - 15;
        renderField({ birth: `${year}-01-01`, value: "young" });
        expect(screen.getByDisplayValue("الناشئون")).toHaveAttribute("readonly");
        expect(screen.queryByRole("combobox")).toBeNull();
    });

    it("بلا تاريخ وفئته قديمة: تظهر «تحت 18 سنة» مختارة، ومعها الست", () => {
        renderField({ birth: "", value: "young" });
        const select = screen.getByLabelText("الفئة العمرية") as HTMLSelectElement;
        expect(select.value).toBe("young");
        expect(screen.getByRole("option", { name: "تحت 18 سنة" })).toBeInTheDocument();
        expect(screen.getByRole("option", { name: "البراعم" })).toBeInTheDocument();
        // والقديمة الأخرى لا تُعرض: لا يُختار إليها أحد.
        expect(screen.queryByRole("option", { name: "تحت 16 سنة" })).toBeNull();
    });

    it("بلا تاريخ وبلا فئة: القائمة فارغة، والاختيار يُرسل", () => {
        const onChange = vi.fn();
        renderField({ birth: "غير معروف", value: null, onChange });
        const select = screen.getByLabelText("الفئة العمرية") as HTMLSelectElement;
        expect(select.value).toBe("");
        fireEvent.change(select, { target: { value: "cubs" } });
        expect(onChange).toHaveBeenCalledWith("cubs");
    });

    it("ما يُرسل: فئة العمر إن عُرف، وإلا المختارة (والقديمة تبقى إن لم تُغيَّر)", () => {
        const year = new Date().getFullYear() - 30;
        expect([ageClassToSend(`${year}-01-01`, "young"), ageClassToSend("", "young"), ageClassToSend("", null)])
            .toEqual(["firstDegree", "young", undefined]);
    });
});

describe("عمود تاريخ الميلاد في جدول اللاعبين", () => {
    it("بلا تاريخ «—»، وما لا يُقرأ كما كُتب بلا «NaN»", () => {
        const year = new Date().getFullYear() - 20;
        expect(birthCell("")).toBe("—");
        expect(birthCell(null)).toBe("—");
        expect(birthCell("غير معروف")).toBe("غير معروف");
        expect(birthCell(`${year}-01-01`)).toBe(`${year}-01-01 (20 سنة)`);
    });
});
