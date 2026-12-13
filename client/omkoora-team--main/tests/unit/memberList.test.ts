import { describe, expect, it } from "vitest";
import { matchesMember, sortMembers } from "../../lib/helpers/memberList";

// بحث الفريق في أعضائه كان على «person»، وبطاقة العضوية بلا person: لا يجد أحداً.
const member = (over: any = {}) => ({ first_name: "سالم", second_name: "خالد", tribe: "التجريبي", card_number: "11111111", membership_number: "12", ...over });

describe("أعضاء الفريق", () => {
    it("يُبحث عنهم بالرقم وبالاسم", () => {
        expect(matchesMember(member(), "١٢")).toBe(true);
        expect(matchesMember(member(), "سالم التجريبي")).toBe(true);
        expect(matchesMember(member(), "ناصر")).toBe(false);
    });

    it("ويُرتَّبون برقم العضوية عدداً، ومن لا رقم له آخراً", () => {
        const list = ["112", null, "9"].map((membership_number) => member({ membership_number }));
        expect(sortMembers(list, "number", "asc").map((m) => m.membership_number)).toEqual(["9", "112", null]);
        expect(sortMembers(list, "number", "desc").map((m) => m.membership_number)).toEqual(["112", "9", null]);
    });
});
