import { describe, expect, it } from "vitest";

import { isSearchable, normalizeSearchQuery } from "../../lib/helpers/searchQuery";

// الرقم المدني يُكتب بأرقام عربية من لوحة المفاتيح العربية، والمخزَّن لاتيني.
describe("نص البحث", () => {
    it("يحوّل الأرقام العربية والفارسية إلى لاتينية", () => {
        expect(normalizeSearchQuery("٩٩٠٠٠٣٠١")).toBe("99000301");
        expect(normalizeSearchQuery("۹۹۰۰")).toBe("9900");
    });

    it("يزيل المسافات الزائدة", () => {
        expect(normalizeSearchQuery("  سالم   بن  ")).toBe("سالم بن");
        expect(normalizeSearchQuery(undefined)).toBe("");
    });

    it("لا يبحث بأقل من حرفين", () => {
        expect(isSearchable("س")).toBe(false);
        expect(isSearchable("سا")).toBe(true);
    });
});
