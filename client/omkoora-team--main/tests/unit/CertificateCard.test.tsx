import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «شهادة الانتساب {السنة}» في رئيسية الفريق (العميل، 2026-12-20): أحدث شهادةٍ صدرت ولم تُلغَ،
// بعرضها وطباعتها.

const h = vi.hoisted(() => ({
    getOne: vi.fn(),
    print: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useTeamCertificate: () => [h.getOne, { data: undefined, loading: false }],
}));
vi.mock("../../lib/helpers/officialLetter", async (importOriginal) => ({
    ...(await importOriginal<any>()),
    printHtmlDocument: h.print,
}));
vi.mock("next/link", () => ({ default: ({ children, href }: any) => <a href={href}>{children}</a> }));

import { CertificateCard, currentCertificate } from "../../components/TeamDetails/CertificateCard";

const row = (over: any = {}) => ({
    id: "c1", year: 2027, status: "issued", serial: "AFF-2027-0001", clubName: "نادي الاختبار", issuedOn: "2026-12-20", ...over,
});

const renderCard = (rows: any[]) => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <CertificateCard certificates={rows} />
    </MantineProvider>,
);

beforeEach(() => vi.clearAllMocks());

describe("بطاقة شهادة الانتساب", () => {
    it("أحدث سنةٍ صادرة، والملغاة لا تُعدّ", () => {
        expect(currentCertificate([row({ id: "a", year: 2026 }), row({ id: "b", year: 2028, status: "cancelled" }), row({ id: "c", year: 2027 })])?.id).toBe("c");
        expect(currentCertificate([row({ status: "cancelled" })])).toBeNull();
    });

    it("لا تظهر بلا شهادة صادرة", () => {
        const { container } = renderCard([row({ status: "cancelled" })]);
        expect(container.textContent).toBe("");
    });

    it("تعرض السنة والرقم وتاريخ الصدور، وتطبع الشهادة كاملةً من الخادم", async () => {
        h.getOne.mockResolvedValue({
            data: {
                teamCertificate: {
                    ...row(), title: "شهادة انتساب فريق النجوم", body: "نص", signatureValid: true, withStamp: false,
                    signatureImage: "data:image/png;base64,iVBORw0KGgo=", stampImage: null,
                },
            },
        });
        renderCard([row()]);
        const card = screen.getByRole("region", { name: "شهادة الانتساب 2027" });
        expect(card.textContent).toContain("معتمدٌ حتى 31 ديسمبر 2027م");
        expect(card.textContent).toContain("AFF-2027-0001");
        expect(card.textContent).toContain("صدرت 2026/12/20م");
        expect(within(card).getByRole("link", { name: "كل السنوات" })).toHaveAttribute("href", "/certificates");

        fireEvent.click(within(card).getByRole("button", { name: "طباعة" }));
        await waitFor(() => expect(h.print).toHaveBeenCalledTimes(1));
        expect(h.getOne).toHaveBeenCalledWith({ variables: { id: "c1" } });
        expect(h.print.mock.calls[0][0]).toContain("شهادة انتساب فريق النجوم");
    });
});
