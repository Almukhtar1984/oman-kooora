import { describe, expect, it } from "vitest";

import {
    MAX_PDF_BYTES, formProblem, isPdfName, isRecent, muscatInstant, pdfProblem, searchRegulations, serverMessage, statusLabel,
} from "../../lib/helpers/regulations";

// اللوائح والأنظمة (العميل، 2026-12-24): PDF وحده، والعنوان مطلوب، والبحث بلا تشكيل.

describe("ملف اللائحة", () => {
    it("PDF بامتداده، بحروفٍ كبيرة أو صغيرة", () => {
        expect(["a.pdf", "A.PDF", " لائحة.Pdf "].map(isPdfName)).toEqual([true, true, true]);
        expect(["a.docx", "a.pdf.exe", "pdf", "", null].map(isPdfName)).toEqual([false, false, false, false, false]);
    });
    it("يُقال ما فيه قبل الرفع", () => {
        expect(pdfProblem(null)).toMatch(/أرفق/);
        expect(pdfProblem({ name: "a.docx", size: 10 })).toMatch(/PDF/);
        expect(pdfProblem({ name: "a.pdf", size: MAX_PDF_BYTES + 1 })).toMatch(/10 ميغابايت/);
        expect(pdfProblem({ name: "a.pdf", size: 1000 })).toBeNull();
    });
});

describe("النموذج", () => {
    it("العنوان أولاً", () => {
        expect(formProblem({ title: "  ", file: { name: "a.pdf", size: 1 } }, { requireFile: true })).toMatch(/عنوان/);
    });
    it("والملف مطلوبٌ عند الإضافة وحدها", () => {
        expect(formProblem({ title: "ل", file: null }, { requireFile: true })).toMatch(/أرفق/);
        expect(formProblem({ title: "ل", file: null }, { requireFile: false })).toBeNull();
    });
    it("وملفٌ اختير في التعديل يُفحص", () => {
        expect(formProblem({ title: "ل", file: { name: "a.png", size: 1 } }, { requireFile: false })).toMatch(/PDF/);
    });
});

describe("العرض", () => {
    it("الحالة بالعربية، والمجهولة مسودة", () => {
        expect([statusLabel("published"), statusLabel("draft"), statusLabel(null)]).toEqual(["منشورة", "مسودة", "مسودة"]);
    });
    it("البحث في العنوان والوصف، بلا فرق بين الهمزات والتاء المربوطة", () => {
        const rows = [
            { title: "لائحة الانضباط", description: "العقوبات والإنذارات" },
            { title: "نظام العضوية", description: null },
        ];
        expect(searchRegulations(rows, "الانذارات").map((r) => r.title)).toEqual(["لائحة الانضباط"]);
        expect(searchRegulations(rows, "لائحه").map((r) => r.title)).toEqual(["لائحة الانضباط"]);
        expect(searchRegulations(rows, "نظام عضوية").map((r) => r.title)).toEqual(["نظام العضوية"]);
        expect(searchRegulations(rows, "  ")).toHaveLength(2);
    });
    it("«جديدة» في الأيام الأخيرة وحدها", () => {
        const now = new Date("2026-12-27T06:00:00Z"); // العاشرة صباحاً في مسقط
        expect(isRecent("2026-12-20 09:00:00", now)).toBe(true);
        expect(isRecent("2026-11-01 09:00:00", now)).toBe(false);
        expect(isRecent(null, now)).toBe(false);
        expect(isRecent("ليس تاريخاً", now)).toBe(false);
    });
    it("ووقت الخادم بتوقيت مسقط، أيّاً كان توقيت المتصفح", () => {
        // نُشرت الساعة 03:26 في مسقط، والمتصفح في أوروبا الساعة 00:26 — اللحظة نفسها.
        const now = new Date("2026-12-26T23:26:48Z");
        expect(muscatInstant("2026-12-27 03:26:25")).toBe(Date.parse("2026-12-26T23:26:25Z"));
        expect(isRecent("2026-12-27 03:26:25", now)).toBe(true);
        expect(isRecent("2026-12-27 03:30:00", now)).toBe(true);   // فرق دقائق في الساعة
        expect(isRecent("2026-12-27 09:00:00", now)).toBe(false);  // في المستقبل فعلاً
    });
    it("رفض الخادم بنصّه", () => {
        expect(serverMessage({ graphQLErrors: [{ message: "ملف اللائحة يجب أن يكون PDF" }] })).toBe("ملف اللائحة يجب أن يكون PDF");
        expect(serverMessage({})).toMatch(/تعذّر/);
    });
});
