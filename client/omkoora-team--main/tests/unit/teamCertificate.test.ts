import { describe, expect, it } from "vitest";

import {
    certificateDate, certificateWatermark, claimYearOptions, defaultClaimYear, showsCertificateSignature,
    showsCertificateStamp, teamCertificateHtml,
} from "../../lib/helpers/teamCertificate";

// شهادة انتساب الفريق (العميل، 2026-12-20): صفحة A4 أفقية، والترويسة الإنجليزية لنادٍ له
// اسمٌ إنجليزي وحده، والتوقيع والختم لشهادةٍ صدرت وتوقيعها على نصّها.

const SIG = "data:image/png;base64,iVBORw0KGgo=";
const STAMP = "data:image/png;base64,c3RhbXA=";
const issued = (over: any = {}) => ({
    status: "issued",
    title: "شهادة انتساب فريق النجوم",
    body: "استناداً إلى القرار الوزاري رقم 218 / 2022م بإشهار نادي الاختبار…",
    serial: "AFF-2027-0001",
    clubName: "نادي الاختبار الرياضي",
    clubNameEn: "Test Sports Club",
    clubLogo: "club.png",
    directorateAr: "إدارة الثقافة والرياضة والشباب بمحافظة شمال الباطنة",
    directorateEn: "Directorate of Culture, Sports and Youth – North Al Batinah Governorate",
    signerName: "موقّع الاختبار",
    signerTitle: "رئيس نادي الاختبار الرياضي",
    issuedOn: "2026-12-20",
    signatureValid: true,
    withStamp: true,
    signatureImage: SIG,
    stampImage: STAMP,
    ...over,
});

describe("شهادة الانتساب — الصفحة", () => {
    it("A4 أفقية، بالترويسة العربية والإنجليزية والشعار", () => {
        const html = teamCertificateHtml(issued(), { logoUrl: (name) => `https://api.test/images/${name}` });
        expect(html).toContain("size: A4 landscape");
        expect(html).toContain("سلطنة عمان");
        expect(html).toContain("وزارة الثقافة والرياضة والشباب");
        expect(html).toContain("Sultanate of Oman");
        expect(html).toContain("Ministry of Culture, Sports and Youth");
        expect(html).toContain("Directorate of Culture, Sports and Youth – North Al Batinah Governorate");
        expect(html).toContain('src="https://api.test/images/club.png"');
        expect(html).toContain("شهادة انتساب فريق النجوم");
        expect(html).toContain("AFF-2027-0001");
        expect(html).toContain("صدر بتاريخ <b><bdi>2026/12/20م</bdi></b>");
    });

    it("وبلا اسمٍ إنجليزي: الترويسة العربية وحدها", () => {
        const html = teamCertificateHtml(issued({ clubNameEn: null }));
        expect(html).not.toContain("Sultanate of Oman");
        expect(html).toContain("سلطنة عمان");
    });

    it("الختم ثم التوقيع ثم الاسم ثم الصفة", () => {
        const html = teamCertificateHtml(issued());
        const order = ["ختم النادي", 'alt="التوقيع"', "موقّع الاختبار", "رئيس نادي الاختبار الرياضي"].map((part) => html.indexOf(part));
        expect(order.every((at) => at > 0)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
    });

    it("والتوقيع لا يُطبع لشهادةٍ لم تصدر أو تغيّر نصّها، والختم يتبعه", () => {
        expect(showsCertificateSignature(issued())).toBe(true);
        expect(showsCertificateStamp(issued())).toBe(true);
        expect(showsCertificateSignature(issued({ signatureValid: false }))).toBe(false);
        expect(showsCertificateSignature(issued({ status: "pending" }))).toBe(false);
        expect(showsCertificateStamp(issued({ withStamp: false }))).toBe(false);
        expect(showsCertificateSignature(issued({ signatureImage: "javascript:alert(1)" }))).toBe(false);
        const html = teamCertificateHtml(issued({ signatureValid: false }));
        expect(html).not.toContain(SIG);
        expect(html).not.toContain(STAMP);
    });

    it("والمنتظرة معاينة، والملغاة عليها «ملغاة»", () => {
        expect(certificateWatermark(issued())).toBeNull();
        expect(certificateWatermark(issued({ status: "pending" }))).toBe("معاينة — بانتظار التوقيع");
        expect(certificateWatermark(issued({ status: "cancelled" }))).toBe("ملغاة");
        expect(teamCertificateHtml(issued({ status: "cancelled" }))).toContain(">ملغاة<");
    });

    it("والنص يُهرَّب", () => {
        const html = teamCertificateHtml(issued({ title: "<script>x</script>", clubName: '"><img src=x>' }));
        expect(html).not.toContain("<script>x</script>");
        expect(html).toContain("&lt;script&gt;");
        expect(html).not.toContain('"><img src=x>');
    });
});

describe("سنة المطالبة", () => {
    it("القادمة في نوفمبر وديسمبر، وإلا الحالية", () => {
        expect(defaultClaimYear(new Date(2026, 10, 1))).toBe(2027);
        expect(defaultClaimYear(new Date(2026, 11, 20))).toBe(2027);
        expect(defaultClaimYear(new Date(2026, 9, 31))).toBe(2026);
    });
    it("الخيارات: السابقة والحالية والقادمتان", () => {
        expect(claimYearOptions(new Date(2026, 11, 20)).map((o) => o.label)).toEqual(["2025م", "2026م", "2027م", "2028م"]);
    });
    it("والتاريخ كما يُكتب", () => {
        expect(certificateDate("2026-12-20")).toBe("2026/12/20م");
        expect(certificateDate(null)).toBe("");
    });
});
