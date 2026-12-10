// الخطاب الرسمي ورمز التوقيع (العميل، 2026-12-08): الشعاران ورقم المعاملة
// وتاريخها حين توجد، والتوقيع والختم لرسالةٍ وُقّعت برمزها وحدها.
import { describe, expect, it } from "vitest";

import {
    letterDate, officialLetterHtml, OfficialLetterData, sanitizeLetterHtml, showsSignature, showsStamp,
} from "../../lib/helpers/officialLetter";
import { assetFileProblem, normalizePin, pinProblem } from "../../lib/helpers/signaturePin";

const SIG = "data:image/png;base64,iVBORw0KGgoSIG=";
const STAMP = "data:image/png;base64,iVBORw0KGgoSTAMP=";

const base: OfficialLetterData = {
    id: "m-1",
    subject: "طلب اعتماد قائمة اللاعبين",
    bodyHtml: "<p>نرفق لكم القائمة.</p>",
    clubName: "نادي التجربة",
    clubLogo: "club.png",
    teamName: "فريق الأمل",
    teamLogo: "team.png",
    senderParty: "فريق الأمل",
    recipientLine: "الفاضل/ رئيس نادي التجربة المحترم",
    recipientTo: "الفاضل/ رئيس نادي التجربة",
    recipientCourtesy: "المحترم",
    senderName: "سالم العامري",
    senderTitle: "رئيس الفريق",
};
const logoUrl = (name: string) => `https://api.example/images/${name}`;

describe("officialLetterHtml", () => {
    it("draws the club logo, the team logo and both names", () => {
        const html = officialLetterHtml(base, { logoUrl });
        expect(html).toContain('src="https://api.example/images/club.png"');
        expect(html).toContain('src="https://api.example/images/team.png"');
        expect(html).toContain("نادي التجربة");
        expect(html).toContain("فريق الأمل");
        // «الفاضل/» و«المحترم» بمسافةٍ بينهما (العميل، 2026-12-10).
        expect(html).toContain('<p class="to"><span>الفاضل/ رئيس نادي التجربة</span><span class="courtesy">المحترم</span></p>');
        expect(html).toContain("الموضوع: طلب اعتماد قائمة اللاعبين");
        expect(html).toContain("سالم العامري");
        expect(html).toContain("رئيس الفريق");
    });

    it("shows the transaction number and date only when present", () => {
        const withRef = officialLetterHtml({ ...base, reference: "MSG-2026-000015", date: "2026-12-08" });
        expect(withRef).toContain("رقم المعاملة: <b><bdi>MSG-2026-000015</bdi></b>");
        expect(withRef).toContain("التاريخ: <b><bdi>2026/12/08</bdi></b>");

        const bare = officialLetterHtml(base);
        expect(bare).not.toContain("رقم المعاملة");
        expect(bare).not.toContain("التاريخ:");
    });

    it("prints an unsigned letter with a blank signature line and no images", () => {
        const html = officialLetterHtml({ ...base, signed: false, signatureImage: SIG, stampImage: STAMP, withStamp: true });
        expect(html).not.toContain('class="signature"');
        expect(html).not.toContain('class="stamp"');
        expect(html).not.toContain(SIG);
        expect(html).toContain('class="line"');
    });

    it("prints a signed letter with its signature and stamp", () => {
        const signed = { ...base, signed: true, signatureValid: true, withStamp: true, signatureImage: SIG, stampImage: STAMP };
        const html = officialLetterHtml(signed);
        expect(showsSignature(signed)).toBe(true);
        expect(showsStamp(signed)).toBe(true);
        expect(html).toContain(`<img class="signature" src="${SIG}"`);
        expect(html).toContain(`<img class="stamp" src="${STAMP}"`);
        expect(html).not.toContain('class="line"');
    });

    it("stacks the stamp, then the signature, then the name (client, 2026-12-10)", () => {
        const html = officialLetterHtml({ ...base, signed: true, signatureValid: true, withStamp: true, signatureImage: SIG, stampImage: STAMP });
        const stamp = html.indexOf('<img class="stamp"');
        const signature = html.indexOf('<img class="signature"');
        const name = html.indexOf('<div class="name">');
        expect(stamp).toBeGreaterThan(-1);
        expect(stamp).toBeLessThan(signature);
        expect(signature).toBeLessThan(name);
    });

    it("falls back to the whole recipient line from an older server", () => {
        const html = officialLetterHtml({ ...base, recipientTo: null, recipientCourtesy: null });
        expect(html).toContain('<p class="to">الفاضل/ رئيس نادي التجربة المحترم</p>');
    });

    it("leaves the stamp off a letter signed without it", () => {
        const html = officialLetterHtml({ ...base, signed: true, signatureValid: true, withStamp: false, signatureImage: SIG, stampImage: STAMP });
        expect(html).toContain('class="signature"');
        expect(html).not.toContain('class="stamp"');
    });

    it("drops the signature from a letter edited after signing", () => {
        const html = officialLetterHtml({ ...base, signed: true, signatureValid: false, signatureImage: SIG, withStamp: true, stampImage: STAMP });
        expect(html).not.toContain(SIG);
        expect(html).not.toContain(STAMP);
    });

    it("accepts only raster data URLs as the signature", () => {
        const html = officialLetterHtml({ ...base, signed: true, signatureValid: true, signatureImage: "https://evil.example/sig.png" });
        expect(html).not.toContain("evil.example");
        expect(html).not.toContain('class="signature"');
    });

    it("appends scanned attachments as pages after the letter", () => {
        const html = officialLetterHtml(base, { attachments: ["https://api.example/images/a.png", "https://api.example/images/b.jpg"] });
        expect(html).toContain("مرفق 1 من 2");
        expect(html).toContain("https://api.example/images/b.jpg");
    });

    it("escapes the subject and names", () => {
        const html = officialLetterHtml({ ...base, subject: '<img src=x onerror="alert(1)">' });
        expect(html).not.toContain("<img src=x");
        expect(html).toContain("&lt;img");
    });
});

describe("sanitizeLetterHtml", () => {
    it("removes scripts, frames, handlers and javascript links", () => {
        const dirty = '<p onclick="steal()">نص</p><script>alert(1)</script><iframe src="https://x"></iframe>'
            + '<a href="javascript:alert(1)">رابط</a><img src="x" onerror="alert(1)">';
        const clean = sanitizeLetterHtml(dirty);
        expect(clean).not.toMatch(/script|iframe|onclick|onerror|javascript:/i);
        expect(clean).toContain("<p>نص</p>");
        expect(clean).toContain("رابط");
    });

    it("keeps the editor's alignment but drops styles that fetch from outside", () => {
        expect(sanitizeLetterHtml('<p style="text-align: center">وسط</p>')).toContain('style="text-align: center"');
        expect(sanitizeLetterHtml('<p style="background:url(https://x/t.png)">ت</p>')).not.toContain("url(");
    });
});

describe("letterDate and PIN rules", () => {
    it("writes dates the way letters do", () => {
        expect(letterDate("2026-12-08")).toBe("2026/12/08");
        expect(letterDate("2026-12-08 10:00")).toBe("2026/12/08");
        expect(letterDate(null)).toBe("");
    });

    it("mirrors the server's PIN rules", () => {
        expect(normalizePin("٣٨٢ ٩١٧")).toBe("382917");
        expect(pinProblem("382917")).toBeNull();
        expect(pinProblem("٣٨٢٩١٧")).toBeNull();
        expect(pinProblem("12345")).toMatch(/6/);
        expect(pinProblem("444444")).toBeTruthy();
        expect(pinProblem("123456")).toBeTruthy();
        expect(pinProblem("654321")).toBeTruthy();
    });

    it("checks a signature image before it is uploaded", () => {
        expect(assetFileProblem({ name: "sig.png", size: 1000 })).toBeNull();
        expect(assetFileProblem({ name: "sig.JPG", size: 1000 })).toBeNull();
        expect(assetFileProblem({ name: "sig.pdf", size: 1000 })).toBeTruthy();
        expect(assetFileProblem({ name: "sig.png", size: 3 * 1024 * 1024 })).toBeTruthy();
    });
});
