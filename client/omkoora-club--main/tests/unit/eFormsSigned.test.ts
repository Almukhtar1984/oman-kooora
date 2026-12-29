import { describe, expect, it } from "vitest";

import { buildEForm, buildSavedEForm, byFormOrder, eFormHtml, savedWatermark, showsSlotSignature } from "../../lib/helpers/eForms";
import { MEMBERSHIP_FORM_TEXT } from "../../lib/helpers/membershipFormText";

// الاستمارة المحفوظة الموقّعة (العميل، 2026-12-20): القالب منفصلٌ عن التوقيع — الخانة تُعرف
// بمفتاحها، فيُطبع توقيع كل جهةٍ في خانتها، وما لم يُوقَّع خطٌّ فارغ يُوقَّع باليد.

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const player = { person: { first_name: "لاعب", tribe: "التجريبي", card_number: "c-1" } };
const club = { name: "نادي أ" };

describe("خانات القالب", () => {
    it("لكل خانةٍ مفتاحها، واليدوية «hand»", () => {
        expect(buildEForm("transfer", { player, club }).slots.map((slot) => slot.key)).toEqual(["hand", "team_from", "team_to", "club"]);
        expect(buildEForm("resignation", { player, club }).slots.map((slot) => slot.key)).toEqual(["hand", "team_from", "club"]);
    });
    it("وبين ناديين خانة النادي المُرسِل", () => {
        expect(buildEForm("loan", { player, club, toClub: "نادي ب" }).slots.map((slot) => slot.key)).toEqual(["hand", "team_from", "team_to", "club_from", "club"]);
    });
    it("وأسماء الخانات كما كانت", () => {
        expect(buildEForm("guardian", { player, club }).signatures).toEqual(["توقيع ولي الأمر", "رئيس الفريق", "اعتماد النادي والختم"]);
    });
});

describe("الطباعة الموقّعة", () => {
    const saved = buildSavedEForm("v1", "resignation", JSON.stringify({ player, club, team: { name: "الأول" }, reason: "الدراسة", date: "2026-12-27" }));

    it("تُقرأ اللقطة بقالبها، وقالبٌ لا يُعرف يُقرأ بـ v1", () => {
        expect(saved.form.paragraphs[0]).toContain("الدراسة");
        expect(buildSavedEForm("v9", "resignation", "{}").form.title).toBe("استمارة استقالة");
        expect(buildSavedEForm("v1", "resignation", "ليس JSON").form.title).toBe("استمارة استقالة");
    });

    it("توقيع الخانة باسم موقّعها وصفته وختمه، ورقم الاستمارة وإصدارها", () => {
        const html = eFormHtml(saved.form, saved.data, {}, {
            serial: "EF-2026-0007", version: 2,
            slots: [{ key: "team_from", signed: true, valid: true, signerName: "مدير أ1", signerTitle: "رئيس الفريق", party: "الأول", withStamp: true, signatureImage: PNG, stampImage: PNG, signedAt: "2026-12-27 10:00" }],
        });
        expect(html).toContain("EF-2026-0007 — الإصدار 2");
        expect(html).toContain('class="signature"');
        expect(html).toContain('class="stamp"');
        expect(html).toContain("مدير أ1");
        expect(html).toContain("رئيس الفريق — الأول");
        // وخانة النادي لم تُوقَّع: خطٌّ فارغ.
        expect(html.match(/class="line"/g)?.length).toBe(2);
    });

    it("ولا يُطبع توقيعٌ على غير نصّه، ولا صورةٌ ليست صورة", () => {
        expect(showsSlotSignature({ key: "club", signed: true, valid: false, signatureImage: PNG })).toBe(false);
        expect(showsSlotSignature({ key: "club", signed: true, valid: true, signatureImage: 'data:image/png;base64,AAA" onerror="x' })).toBe(false);
        expect(showsSlotSignature({ key: "club", signed: true, valid: true, signatureImage: PNG })).toBe(true);
        const html = eFormHtml(saved.form, saved.data, {}, { slots: [{ key: "club", signed: true, valid: true, signatureImage: 'data:image/png;base64,A" onerror="alert(1)' }] });
        expect(html).not.toContain("onerror");
    });

    it("والملغاة تُكتب «ملغاة» فوقها", () => {
        expect(savedWatermark("cancelled")).toBe("ملغاة");
        expect(savedWatermark("active")).toBeNull();
        expect(eFormHtml(saved.form, saved.data, {}, { watermark: "ملغاة" })).toContain('class="watermark">ملغاة');
    });
});

// «استمارة طلب العضوية» (المالك، 2026-12-29): تُملأ من الطلب، ونصّها في مكانٍ واحد بإصداره.
describe("استمارة طلب العضوية", () => {
    const snapshot = JSON.stringify({
        player: { person: { first_name: "أ", second_name: "ب", third_name: "ج", tribe: "د", card_number: "c-1", phone: "9", date_birth: "2001-02-03" } },
        member: { gender: "female" }, club: { name: "النادي" }, team: { name: "الفريق" }, date: "2026-12-29",
    });

    it("تُقرأ بقالبها v1: الاسم مفصّلاً والجنس، وخانتا الفريق والنادي بعد توقيع مقدّم الطلب", () => {
        const { form } = buildSavedEForm("v1", "membership", snapshot);
        expect(form.title).toBe(MEMBERSHIP_FORM_TEXT.v1.title);
        const rows = Object.fromEntries(form.sections[0].rows);
        expect([rows["الاسم الأول"], rows["الاسم الثاني"], rows["القبيلة"], rows["الجنس"], rows["تاريخ الميلاد"]])
            .toEqual(["أ", "ب", "د", "أنثى", "2001/02/03"]);
        expect(form.slots.map((slot) => slot.key)).toEqual(["hand", "team_from", "club"]);
        expect(form.paragraphs[0]).toContain("النادي");
    });

    it("ونصٌّ آخر يُمرَّر قالباً جديداً دون أن يمسّ غيرها", () => {
        const v2 = { ...MEMBERSHIP_FORM_TEXT.v1, title: "نصٌّ معتمد" };
        expect(buildEForm("membership", JSON.parse(snapshot), { membership: v2 }).title).toBe("نصٌّ معتمد");
        expect(buildEForm("guardian", JSON.parse(snapshot), { membership: v2 }).title).toBe("موافقة ولي الأمر");
    });

    it("واستمارات الطلب الواحد: العضوية أولاً ثم ولي الأمر", () => {
        expect(["guardian", "membership"].sort(byFormOrder)).toEqual(["membership", "guardian"]);
    });
});
