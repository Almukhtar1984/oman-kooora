import React, { useState } from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// «نطاق الاجتماعات» تحت رموز الاجتماعات في نافذة الصلاحيات (القسم 16، 2026-12-28).

const h = vi.hoisted(() => ({
    types: [{ id: "t1", name: "مجلس الإدارة", code: "board" }, { id: "tc", name: "اجتماع لجنة", code: "committee" }],
    committees: [{ id: "c1", name: "اللجنة المالية" }],
}));
vi.mock("../../graphql", () => ({
    useMeetingTypes: () => ({ data: { meetingTypes: h.types } }),
    useMeetingCommittees: () => ({ data: { meetingCommittees: h.committees } }),
}));

import { MeetingScopeField } from "../../components/Permissions/MeetingScopeField";

const Harness = ({ initial, team = false, onValue }: { initial: string[]; team?: boolean; onValue?: (v: string[]) => void }) => {
    const [value, setValue] = useState(initial);
    return (
        <MantineProvider theme={{ dir: "rtl" }}>
            <MeetingScopeField value={value} onChange={(next) => { setValue(next); onValue?.(next); }} team={team} showError />
        </MantineProvider>
    );
};

const open = () => userEvent.click(screen.getByRole("searchbox", { name: "نطاق الاجتماعات" }));
const option = (label: string) => screen.queryByRole("option", { name: label, hidden: true });

describe("خانة نطاق الاجتماعات", () => {
    it("تشرح القاعدة، وتعرض الأنواع واللجان بلا نوع «اجتماع لجنة»", async () => {
        render(<Harness initial={["type:t1"]} />);
        expect(screen.getByText(/اجتماع اللجنة يُطابق بلجنته/)).toBeInTheDocument();
        await open();
        expect(option("كل اللجان")).toBeInTheDocument();
        expect(option("اللجنة المالية")).toBeInTheDocument();
        expect(option("اجتماع لجنة")).toBeNull();
    });

    it("و«كل الاجتماعات» تمسح ما سواها", async () => {
        const onValue = vi.fn();
        render(<Harness initial={["type:t1"]} onValue={onValue} />);
        await open();
        fireEvent.mouseDown(option("كل الاجتماعات")!);
        expect(onValue).toHaveBeenLastCalledWith(["all"]);
    });

    it("وتقول إن القائمة الفارغة لا تُحفظ", () => {
        render(<Harness initial={[]} />);
        expect(screen.getByText(/اختر نطاق الاجتماعات/)).toBeInTheDocument();
    });

    it("وحساب الفريق أنواعٌ وحدها", async () => {
        render(<Harness initial={["all"]} team />);
        await open();
        expect(option("مجلس الإدارة")).toBeInTheDocument();
        expect(option("كل اللجان")).toBeNull();
        expect(option("اللجنة المالية")).toBeNull();
    });
});
