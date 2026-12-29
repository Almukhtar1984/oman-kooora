import { describe, expect, it } from "vitest";

import { matchesPayment, paymentSubject } from "../../lib/helpers/paymentSearch";

// المدفوعات يُبحث فيها بالرقم المدني — «هل ممكن بالرقم المدني… في الدفعات» (العميل).

const row = {
    subject: "سالم محمد الهنائي", subject_card: "22161381", reference_number: "TR-COMP-9",
    team: { name: "فريق الطموح" }, label: "إعارة لاعب", note: null,
};

describe("البحث في المدفوعات", () => {
    it("بالرقم المدني", () => expect(matchesPayment(row, "2216")).toBe(true));
    it("وبالاسم، والهمزة والتاء لا تفرّقان", () => expect(matchesPayment(row, "سالم محمد")).toBe(true));
    it("وبالرقم المرجعي — فتُجمع مطالبات الإيصال الواحد", () => expect(matchesPayment(row, "tr-comp")).toBe(true));
    it("وبالفريق", () => expect(matchesPayment(row, "الطموح")).toBe(true));
    it("وما لا يطابق لا يظهر", () => expect(matchesPayment(row, "99999")).toBe(false));
    it("وبحثٌ فارغ يُظهر الكل", () => expect(matchesPayment(row, "  ")).toBe(true));
});

describe("صاحب المطالبة (2026-12-29)", () => {
    const member = { subject: "عضو أول ثالث الاختبار", subject_card: "70000001", subject_age: 16, subject_birth: "2010-03-01" };
    it("اسمه الكامل ورقمه المدني وعمره في سطرٍ واحد", () =>
        expect(paymentSubject(member)).toBe("عضو أول ثالث الاختبار · الرقم المدني 70000001 · العمر 16"));
    it("وتاريخ ميلاده إن لم يُحسب عمره", () =>
        expect(paymentSubject({ ...member, subject_age: null })).toBe("عضو أول ثالث الاختبار · الرقم المدني 70000001 · مواليد 2010-03-01"));
    it("وما حجبه نطاق البيانات الشخصية لا يُكتب", () =>
        expect(paymentSubject({ subject: "عضو بعيد", subject_card: null, subject_age: null, subject_birth: null })).toBe("عضو بعيد"));
    it("ومطالبةٌ بلا شخص: لا شيء", () => expect(paymentSubject({ subject: null })).toBeNull());
    it("والرقم المدني يُبحث به بالأرقام العربية أيضاً", () => expect(matchesPayment(member, "٧٠٠٠٠٠٠١")).toBe(true));
});
