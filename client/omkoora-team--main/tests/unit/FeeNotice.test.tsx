import React from "react";
import { MantineProvider } from "@mantine/core";
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FeeNoticeCard } from "../../components/TeamDetails/FeeNoticeCard";
import { claimLine, owedClaims, owedHeadline, owedTotal, payHref } from "../../lib/helpers/feeNotice";

// «الرجاء سداد الرسوم» في رئيسية الفريق (العميل، 2026-12-20): ما لم يُدفع بارزٌ أعلى
// الرئيسية، ويختفي حين يُرفع الإيصال.

const claim = (over: any = {}) => ({
    id: "c1",
    fee_type: "team_registration",
    label: "انتساب فريق للنادي",
    note: "رسوم انتساب الفريق للنادي لعام 2027م",
    amount: 100,
    status: "waiting",
    decision_note: null,
    ...over,
});

const renderCard = (claims: any[]) =>
    render(
        <MantineProvider theme={{ dir: "rtl" }}>
            <FeeNoticeCard claims={claims} />
        </MantineProvider>
    );

describe("تنبيه الرسوم — القرارات", () => {
    it("سطر المطالبة: الرسوم، ثم البيان، ثم المبلغ", () => {
        expect(claimLine(claim())).toBe("رسوم انتساب فريق للنادي — رسوم انتساب الفريق للنادي لعام 2027م — 100 ر.ع");
    });
    it("وبلا بيان تُذكر السنة إن وُجدت", () => {
        expect(claimLine(claim({ note: " ", year: 2027 }))).toBe("رسوم انتساب فريق للنادي — لعام 2027م — 100 ر.ع");
    });
    it("وبلا بيان ولا سنة: الرسوم والمبلغ", () => {
        expect(claimLine(claim({ note: null, label: "تسجيل لاعب", subject: "سالم", amount: 15 }))).toBe("رسوم تسجيل لاعب — سالم — 15 ر.ع");
    });
    it("المطلوب: ما ينتظر الدفع وحده — والمرفوع إيصاله والمعتمد ليسا ديناً", () => {
        const rows = [claim(), claim({ id: "c2", status: "submitted" }), claim({ id: "c3", status: "accepted" }), claim({ id: "c4", amount: 25.5 })];
        expect(owedClaims(rows).map((row) => row.id)).toEqual(["c1", "c4"]);
        expect(owedTotal(rows)).toBe(125.5);
    });
    it("الزر يفتح صفحة المدفوعات على مطالبته", () => {
        expect(payHref(claim({ id: "a b" }))).toBe("/payments?pay=a%20b");
    });
});

describe("بطاقة الرسوم في الرئيسية", () => {
    it("لا تظهر حين لا شيء مطلوب", () => {
        const { container } = renderCard([claim({ status: "submitted" })]);
        expect(container.textContent).toBe("");
    });

    it("مطالبة واحدة: «الرجاء سداد الرسوم» وزر «ادفع الآن» على مطالبتها", () => {
        renderCard([claim()]);
        const card = screen.getByRole("region", { name: "رسوم مطلوبة من فريقك" });
        expect(within(card).getByText("الرجاء سداد الرسوم")).toBeInTheDocument();
        expect(card.textContent).toContain("رسوم انتساب فريق للنادي — رسوم انتساب الفريق للنادي لعام 2027م — 100 ر.ع");
        expect(within(card).getByRole("link", { name: "ادفع الآن" })).toHaveAttribute("href", "/payments?pay=c1");
    });

    it("عدّة مطالبات: قائمةٌ في بطاقة واحدة بمجموعها، ولكلٍّ زرّها", () => {
        renderCard([claim(), claim({ id: "c2", label: "تسجيل لاعب", note: null, amount: 15 })]);
        expect(screen.getByText("على فريقك 2 مطالبات بالرسوم — 115 ر.ع")).toBeInTheDocument();
        const links = screen.getAllByRole("link", { name: "ادفع الآن" });
        expect(links.map((link) => link.getAttribute("href"))).toEqual(["/payments?pay=c1", "/payments?pay=c2"]);
        expect(screen.getByRole("link", { name: "صفحة المدفوعات" })).toHaveAttribute("href", "/payments");
    });

    it("الغرامة غرامةٌ بسببها، لا رسوم", () => {
        const fine = claim({ id: "f1", fee_type: "fine", label: "غرامة", note: "التأخر عن المباراة", amount: 40 });
        renderCard([fine]);
        expect(screen.getByText("الرجاء سداد الغرامة")).toBeInTheDocument();
        expect(screen.getByRole("region").textContent).toContain("غرامة — السبب: التأخر عن المباراة — 40 ر.ع");
        expect(screen.getByRole("link", { name: "ادفع الآن" })).toHaveAttribute("href", "/payments?pay=f1");
        expect(owedHeadline([fine, claim()])).toBe("على فريقك 2 مطالبات بالرسوم والغرامات — 140 ر.ع");
        expect(owedHeadline([fine, { ...fine, id: "f2" }])).toBe("على فريقك 2 مطالبات بالغرامات — 80 ر.ع");
    });

    it("والإيصال المرفوض يعيدها مع سبب الرفض", () => {
        renderCard([claim({ decision_note: "الإيصال غير واضح" })]);
        expect(screen.getByText("رُفض الإيصال السابق: الإيصال غير واضح")).toBeInTheDocument();
    });
});
