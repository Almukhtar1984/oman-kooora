import { describe, expect, it } from "vitest";

import {
    MAX_ATTACHMENTS, buildAttachments, cleanRequirements, missingRequired, otherProblem, otherSlots, requirementsChanged,
} from "../../lib/helpers/memberRequirements";

// المرفقات بأسمائها، والنادي يكتب ما يطلبه (العميل، 2026-12-06).
const file = (name: string) => new File(["x"], name);

describe("مرفقات تسجيل العضو", () => {
    it("بنود النادي نظيفة، بلا فارغ ولا تكرار، خمسة على الأكثر", () => {
        expect(cleanRequirements(["  شهادة   لياقة ", "", "شهادة لياقة", "عقد"])).toEqual(["شهادة لياقة", "عقد"]);
        expect(cleanRequirements(["1", "2", "3", "4", "5", "6"])).toHaveLength(5);
    });

    it("لا يُعدّ تغييراً ما يُنظَّف إلى الشيء نفسه", () => {
        expect(requirementsChanged(["عقد"], [" عقد ", ""])).toBe(false);
        expect(requirementsChanged(["عقد"], ["عقد", "شهادة"])).toBe(true);
    });

    it("يبقى للفريق ما بعد بنود النادي من السبعة", () => {
        expect(MAX_ATTACHMENTS).toBe(7);
        expect(otherSlots(0)).toBe(7);
        expect(otherSlots(5)).toBe(2);
    });

    it("بند النادي بلا ملف ناقص", () => {
        expect(missingRequired(["أ", "ب"], { أ: file("a.pdf"), ب: null })).toEqual(["ب"]);
    });

    it("المرفق الآخر: ملفٌ واسمٌ معاً", () => {
        expect(otherProblem({ label: "", file: file("a.pdf") })).toBe("اكتب اسم المرفق");
        expect(otherProblem({ label: "عقد", file: null })).toBe("أرفق الملف");
        expect(otherProblem({ label: "", file: null })).toBeNull();
        expect(otherProblem({ label: "عقد", file: file("a.pdf") })).toBeNull();
    });

    it("يُرسل بنود النادي أولاً ثم المرفقات الأخرى، والأسماء بالترتيب نفسه", () => {
        const sent = buildAttachments(
            ["جواز", "لياقة"],
            { جواز: file("p.pdf"), لياقة: file("f.pdf") },
            [{ label: "  عقد ", file: file("c.pdf") }, { label: "", file: null }],
        );
        expect(sent.files.map((f) => f.name)).toEqual(["p.pdf", "f.pdf", "c.pdf"]);
        expect(sent.labels).toEqual(["جواز", "لياقة", "عقد"]);
    });
});
