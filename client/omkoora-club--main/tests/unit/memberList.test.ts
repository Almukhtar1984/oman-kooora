import { describe, expect, it } from "vitest";
import { matchesMember, memberState, sortMembers, subscriptionState } from "../../lib/helpers/memberList";
import { registerRow, unifiedRow } from "../../lib/helpers/export";

// الترتيب والتصفية والتصدير (وثيقة العميل، 2026-12-13). الأسماء مصطنعة.

const member = (over: any = {}) => ({
    first_name: "سالم", second_name: "خالد", third_name: "", tribe: "التجريبي",
    card_number: "11111111", membership_number: "12", membership_date: "2020-01-01", createdAt: "2026-01-01 10:00:00", ...over,
});
const numbers = (list: any[]) => list.map((m) => m.membership_number);

describe("ترتيب الأعضاء", () => {
    const list = ["112", "9", null, "12", "1203"].map((membership_number) => member({ membership_number }));

    it("رقم العضوية يُرتَّب عدداً لا نصّاً، ومن لا رقم له آخراً في الاتجاهين", () => {
        expect(numbers(sortMembers(list, "number", "asc"))).toEqual(["9", "12", "112", "1203", null]);
        expect(numbers(sortMembers(list, "number", "desc"))).toEqual(["1203", "112", "12", "9", null]);
    });

    it("من طابق رقمه البحث أولاً", () => {
        expect(numbers(sortMembers(list, "number", "desc", "١٢"))[0]).toBe("12");
    });

    it("بالاسم وبتاريخ الانتساب", () => {
        const people = [member({ first_name: "ناصر", membership_date: "2019-05-05" }), member({ first_name: "أحمد", membership_date: "2024-05-05" })];
        expect(sortMembers(people, "name", "asc").map((m) => m.first_name)).toEqual(["أحمد", "ناصر"]);
        expect(sortMembers(people, "joined", "asc").map((m) => m.first_name)).toEqual(["ناصر", "أحمد"]);
    });
});

describe("البحث والحالة", () => {
    it("بالرقم وبأرقام عربية وبكلمتين من الاسم", () => {
        expect(matchesMember(member(), "١٢")).toBe(true);
        expect(matchesMember(member(), "سالم التجريبي")).toBe(true);
        expect(matchesMember(member(), "سالم النموذجي")).toBe(false);
    });

    it("الاشتراك سنوي، وغيابه ليس انتهاءً", () => {
        const today = new Date("2026-12-13");
        expect(subscriptionState("2026-02-01", today)).toBe("active");
        expect(subscriptionState("2025-12-31", today)).toBe("expired");
        expect(subscriptionState(null, today)).toBe("none");
    });

    it("طلبٌ لم يُعتمد يسبق حال الاشتراك", () => {
        expect(memberState(member({ status: "waiting_club", subscription_date: "2026-01-01" }))).toBe("waiting");
        expect(memberState(member({ status: "rejected" }))).toBe("rejected");
    });
});

describe("التصدير يُقرأ عند إعادة رفعه", () => {
    const importHeaders = ["الاسم", "رقم العضوية", "الرقم المدني", "رقم الهاتف", "تاريخ الميلاد", "نوع العضوية", "تاريخ الانتساب", "تاريخ الاشتراك"];

    it("بعناوين الاستيراد نفسها، ورقم العضوية عددٌ، والفارغ فارغ", () => {
        for (const row of [registerRow(member()), unifiedRow({ full_name: "سالم", membership_number: "12" })]) {
            expect(Object.keys(row)).toEqual(expect.arrayContaining(importHeaders));
            expect(row["رقم العضوية"]).toBe(12);
            expect(row["تاريخ الاشتراك"]).toBe("");
        }
    });
});
