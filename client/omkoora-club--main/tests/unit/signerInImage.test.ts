// «الصورة فيها الاسم والصفة، لا تكتبهما تحتها» (العميل، 2026-12-31): صورة توقيعٍ فيها اسم الموقّع
// وصفته لا يُكتبان تحتها — في الخطاب والشهادة والمحضر والاستمارة. وبلا صورة توقيعٍ ظاهرة
// يُكتبان دائماً. الملف نفسه في اللوحتين.
import { describe, expect, it } from "vitest";

import { officialLetterHtml, showsSignerNames } from "../../lib/helpers/officialLetter";
import { showsCertificateSignerNames, teamCertificateHtml } from "../../lib/helpers/teamCertificate";
import { minutesHtml } from "../../lib/helpers/minutesPrint";
import { buildSavedEForm, eFormHtml } from "../../lib/helpers/eForms";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const NAME = "اسم الحساب التجريبي";
const TITLE = "رئيس النادي";

describe("الخطاب الرسمي", () => {
    const letter = (over: Record<string, unknown> = {}) => ({
        subject: "خطاب", bodyHtml: "<p>نص</p>", clubName: "نادٍ تجريبي", senderName: NAME, senderTitle: TITLE,
        signed: true, signatureValid: true, signatureImage: PNG, ...over,
    });

    it("الخيار مطفأ: الاسم والصفة تحت التوقيع", () => {
        const html = officialLetterHtml(letter({ signerInImage: false }));
        expect(html).toContain(`<div class="name">${NAME}</div>`);
        expect(html).toContain(`<div class="title">${TITLE}</div>`);
    });

    it("الصورة فيها الاسم والصفة: الصورة وحدها", () => {
        const html = officialLetterHtml(letter({ signerInImage: true }));
        expect(html).toContain('<img class="signature"');
        expect(html).not.toContain(NAME);
        expect(html).not.toContain(`<div class="title">`);
    });

    it("وبلا صورةٍ ظاهرة يُكتبان دائماً", () => {
        expect(showsSignerNames(letter({ signerInImage: true, signatureImage: null }))).toBe(true);
        expect(showsSignerNames(letter({ signerInImage: true, signatureValid: false }))).toBe(true);
        expect(officialLetterHtml(letter({ signerInImage: true, signed: false, signatureImage: null }))).toContain(NAME);
    });
});

describe("شهادة الانتساب", () => {
    const certificate = (over: Record<string, unknown> = {}) => ({
        status: "issued", title: "شهادة", body: "نص", clubName: "نادٍ تجريبي", signerName: NAME, signerTitle: TITLE,
        signatureValid: true, signatureImage: PNG, ...over,
    });

    it("الخيار مطفأ: الاسم والصفة تحت التوقيع", () => {
        const html = teamCertificateHtml(certificate());
        expect(html).toContain(`<div class="name">${NAME}</div>`);
        expect(html).toContain(`<div class="role">${TITLE}</div>`);
    });

    it("الصورة فيها الاسم والصفة: لا يُكتبان", () => {
        const html = teamCertificateHtml(certificate({ signerInImage: true }));
        expect(html).not.toContain(`<div class="name">`);
        expect(html).not.toContain(`<div class="role">`);
    });

    it("وشهادةٌ بلا صورة توقيعٍ ظاهرة تكتبهما", () => {
        expect(showsCertificateSignerNames(certificate({ signerInImage: true, signatureValid: false }))).toBe(true);
        expect(teamCertificateHtml(certificate({ signerInImage: true, status: "pending", signatureImage: null }))).toContain(NAME);
    });
});

describe("المحضر", () => {
    const doc = (signer: Record<string, unknown>) => ({
        idVersion: "v1", reference: "MIN-2026-0001", version: 1, status: "approved", isCurrent: true, title: "اجتماع",
        clubName: "نادٍ تجريبي", date: "2026-12-31", attendance: [], agenda: [], bodyHtml: "<p>نص</p>", files: [],
        signers: [{ roleLabel: "رئيس الاجتماع", name: NAME, title: TITLE, signed: true, signedAt: "2026-12-31 09:00", signatureImage: PNG, ...signer }],
    });

    it("صورةٌ فيها الاسم والصفة: لا يُكتبان، والصفة في الاجتماع تبقى", () => {
        const html = minutesHtml(doc({ signerInImage: true }));
        expect(html).toContain('<img class="signature"');
        expect(html).not.toContain(`<div class="name">${NAME}</div>`);
        expect(html).not.toContain(`<div class="title">${TITLE}</div>`);
        expect(html).toContain("رئيس الاجتماع");
    });

    it("وبلا الخيار، أو بلا صورة، يُكتبان", () => {
        expect(minutesHtml(doc({ signerInImage: false }))).toContain(`<div class="name">${NAME}</div>`);
        expect(minutesHtml(doc({ signerInImage: true, signatureImage: null }))).toContain(`<div class="name">${NAME}</div>`);
    });
});

describe("الاستمارة", () => {
    const saved = buildSavedEForm("v1", "resignation", JSON.stringify({ player: { person: { first_name: "لاعب", tribe: "التجريبي" } }, club: { name: "نادٍ تجريبي" }, team: { name: "فريق تجريبي" }, reason: "الدراسة" }));
    const html = (slot: Record<string, unknown>) => eFormHtml(saved.form, saved.data, {}, {
        slots: [{ key: "team_from", signed: true, valid: true, signerName: NAME, signerTitle: TITLE, party: "فريق تجريبي", signatureImage: PNG, ...slot }],
    });

    it("الخيار مطفأ: الاسم والصفة والجهة", () => {
        const page = html({ signerInImage: false });
        expect(page).toContain(`<b>${NAME}</b>`);
        expect(page).toContain(`${TITLE} — فريق تجريبي`);
    });

    it("الصورة فيها الاسم والصفة: الجهة وحدها", () => {
        const page = html({ signerInImage: true });
        expect(page).not.toContain(NAME);
        expect(page).not.toContain(`${TITLE} —`);
        expect(page).toContain("<small>فريق تجريبي</small>");
    });

    it("وخانةٌ بلا صورة لا تتأثّر", () => {
        expect(html({ signerInImage: true, signatureImage: null })).not.toContain('<img class="signature"');
    });
});
