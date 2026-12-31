// حجم خط الخطاب (العميل، 2026-12-31: «إذا أمكن الخط يكون أكبر شوية، 16 أو 18»): بالنقطة كما في
// Word، 16 افتراضياً، والموضوع أكبر قليلاً؛ وخطابٌ طويل ينتقل إلى الصفحة الثانية وتوقيعه لا ينقسم
// عن خاتمته. الملف نفسه في اللوحتين.
import { beforeEach, describe, expect, it } from "vitest";

import {
    DEFAULT_LETTER_FONT_SIZE, LETTER_FONT_SIZES, letterFontSize, officialLetterHtml, readLetterFontSize, saveLetterFontSize,
} from "../../lib/helpers/officialLetter";

// بيئة الاختبار بلا localStorage (Node يحجبه بلا --localstorage-file): مخزنٌ في الذاكرة.
const memoryStorage = () => {
    const items = new Map<string, string>();
    return {
        getItem: (key: string) => (items.has(key) ? items.get(key)! : null),
        setItem: (key: string, value: string) => { items.set(key, String(value)); },
        removeItem: (key: string) => { items.delete(key); },
        clear: () => items.clear(),
        key: (index: number) => Array.from(items.keys())[index] ?? null,
        get length() { return items.size; },
    };
};
Object.defineProperty(window, "localStorage", { value: memoryStorage(), configurable: true });

const letter = { subject: "خطاب", bodyHtml: "<p>نص</p>", clubName: "نادٍ تجريبي", senderName: "اسم الحساب التجريبي", senderTitle: "رئيس النادي" };
const css = (html: string, selector: string) => html.match(new RegExp(`\\n\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))?.[1] || "";

describe("حجم الخط", () => {
    it("ثلاثة أحجام، و16 افتراضياً", () => {
        expect([...LETTER_FONT_SIZES]).toEqual([14, 16, 18]);
        expect(DEFAULT_LETTER_FONT_SIZE).toBe(16);
        expect([letterFontSize("18"), letterFontSize(14), letterFontSize(15), letterFontSize("x"), letterFontSize(undefined)]).toEqual([18, 14, 16, 16, 16]);
    });

    it("بالنقطة لا بالبكسل: النص 16pt، والموضوع أكبر بنقطتين", () => {
        const html = officialLetterHtml(letter);
        expect(css(html, "body")).toContain("font-size: 16pt");
        expect(css(html, ".subject")).toContain("font-size: 18pt");
        expect(html).not.toMatch(/font-size: \d+(\.\d+)?px/);
    });

    it("و18 لمن يختاره، وكل الأحجام منه", () => {
        const html = officialLetterHtml(letter, { fontSize: 18 });
        expect(css(html, "body")).toContain("font-size: 18pt");
        expect(css(html, ".subject")).toContain("font-size: 20pt");
        expect(css(html, ".names strong")).toContain("font-size: 22pt");
        expect(css(html, ".sign .title")).toContain("font-size: 16pt");
    });

    it("وحجمٌ غير معروف يُقرأ 16", () => {
        expect(css(officialLetterHtml(letter, { fontSize: 40 }), "body")).toContain("font-size: 16pt");
    });
});

describe("الخطاب الطويل", () => {
    const long = officialLetterHtml({ ...letter, bodyHtml: Array.from({ length: 60 }, (_, i) => `<p>فقرة ${i + 1}</p>`).join("") }, { fontSize: 18 });

    it("الخاتمة والتوقيع كتلةٌ واحدة لا تنقسم بين صفحتين", () => {
        expect(css(long, ".end")).toContain("break-inside: avoid");
        expect(css(long, ".end")).toContain("page-break-inside: avoid");
        const end = long.slice(long.indexOf('<div class="end">'));
        expect(end.indexOf('class="closing"')).toBeLessThan(end.indexOf('class="sign-row"'));
        expect(end.indexOf('<div class="name">')).toBeGreaterThan(0);
    });

    it("والموضوع لا يبقى وحده في آخر الصفحة، والفقرة لا تُترك بسطرٍ واحد", () => {
        expect(css(long, ".subject")).toContain("break-after: avoid");
        expect(css(long, ".body p")).toContain("orphans: 3");
    });
});

describe("يتذكّره المتصفح", () => {
    beforeEach(() => window.localStorage.clear());

    it("بلا اختيار: 16", () => expect(readLetterFontSize()).toBe(16));

    it("ما يُختار يُحفظ ويُقرأ، وغير المعروف لا يُحفظ", () => {
        expect(saveLetterFontSize("18")).toBe(18);
        expect(readLetterFontSize()).toBe(18);
        expect(saveLetterFontSize("99")).toBe(16);
        expect(readLetterFontSize()).toBe(16);
    });
});
