// المحضر: مسودة المحرّر، وخطوات الاعتماد، والورقة الرسمية للطباعة. الملف نفسه في اللوحتين.
import { describe, expect, it } from "vitest";
import {
    draftFrom, isBlankHtml, isDirty, isMinutesTab, isStaleError, signaturesSummary, stepIndex, submitProblemOf, toMinutesInput, waitingMinutesText,
} from "../../lib/helpers/minutes";
import { minutesFileTitle, minutesHtml, showsMinutesStamp } from "../../lib/helpers/minutesPrint";

const PNG = "data:image/png;base64,iVBORw0KGgo=";
const doc = (extra: Record<string, unknown> = {}) => ({
    idVersion: "v1", reference: "MIN-2026-0003", version: 1, status: "approved", isCurrent: true, meetingReference: "MTG-2026-0009",
    title: "مجلس الإدارة", typeName: "اجتماع مجلس الإدارة", clubName: "نادي الواحة", clubLogo: "logo.png", date: "2026-12-10", weekday: "الخميس",
    startTime: "18:00", endedAt: "20:10", mode: "in_person", place: "المقر", chair: { name: "سالم" }, secretary: { name: "ناصر" },
    attendance: [
        { name: "سالم", title: "مدير النادي", role: "chair", roleLabel: "رئيس الاجتماع", attendance: "present", attendanceLabel: "حاضر" },
        { name: "خالد", title: null, role: "member", roleLabel: "عضو", attendance: "absent", attendanceLabel: "غائب" },
    ],
    agenda: [{ number: 1, title: "الميزانية", description: "سطر\nآخر", discussion: "نوقشت", files: [{ id: "f", label: "كشف.pdf" }] }, { number: 2, title: "ما يستجد", files: [] }],
    bodyHtml: "<p>افتُتح الاجتماع</p>", closingNotes: "شكر", files: [],
    signers: [{ roleLabel: "رئيس الاجتماع", name: "سالم", signed: true, signedAt: "2026-12-11 09:00", signatureImage: PNG }, { roleLabel: "مقرر الاجتماع", name: "ناصر", signed: false }],
    approverName: "سالم", approvedAt: "2026-12-11 08:00", ...extra,
});
const occurrences = (html: string, part: string) => html.split(part).length - 1;

describe("مسودة المحرّر", () => {
    const saved = draftFrom({ bodyHtml: '<p>نص <a href="https://a.om" target="_blank" rel="noopener noreferrer">رابط</a></p>', closingNotes: null, endedAt: "20:00" });
    it("ما يختلف في صيغة HTML وحدها ليس تعديلاً", () => {
        expect(isDirty({ ...saved, bodyHtml: '<p>نص <a target="_blank" rel="noopener noreferrer nofollow" href="https://a.om">رابط</a></p><p></p>' }, saved)).toBe(false);
    });
    it("وتغيير النص أو الملاحظات أو الوقت تعديل", () => {
        expect(isDirty({ ...saved, bodyHtml: "<p>غيره</p>" }, saved)).toBe(true);
        expect(isDirty({ ...saved, closingNotes: "شكر" }, saved)).toBe(true);
        expect(isDirty({ ...saved, endedAt: "21:00" }, saved)).toBe(true);
    });
    it("لا يُرسل بلا نصٍّ ولا وقت انتهاء", () => {
        expect(isBlankHtml("<p>&nbsp;</p><p></p>")).toBe(true);
        expect(submitProblemOf({ bodyHtml: "<p></p>", closingNotes: "", endedAt: "20:00" })).toMatch(/نص المحضر/);
        expect(submitProblemOf({ bodyHtml: "<p>أ</p>", closingNotes: "", endedAt: "" })).toMatch(/انتهاء/);
        expect(submitProblemOf({ bodyHtml: "<p>أ</p>", closingNotes: "", endedAt: "20:00" })).toBeNull();
    });
    it("الفارغ يُرسل null", () => expect(toMinutesInput({ bodyHtml: "<p>أ</p>", closingNotes: "  ", endedAt: "" })).toEqual({ bodyHtml: "<p>أ</p>", closingNotes: null, endedAt: null }));
    it("حفظ غيره قبله يُعرف من رمز الخطأ", () => {
        expect(isStaleError({ graphQLErrors: [{ extensions: { code: "STALE" } }] })).toBe(true);
        expect(isStaleError(new Error("x"))).toBe(false);
    });
});

describe("الحالات", () => {
    it("خطوات الاعتماد الأربع، والمعتمد اكتمل", () => expect(["draft", "review", "approval", "approved", null].map(stepIndex)).toEqual([0, 1, 2, 4, 0]));
    it("التبويب المعروف وحده", () => expect([isMinutesTab("mine"), isMinutesTab("x"), isMinutesTab(undefined)]).toEqual([true, false, false]));
    it("العدد بصيغته العربية", () => {
        expect([1, 2, 5, 12].map(waitingMinutesText)).toEqual([
            "لديك محضرٌ ينتظر إجراءً منك", "لديك محضران ينتظران إجراءً منك", "لديك 5 محاضر تنتظر إجراءً منك", "لديك 12 محضراً تنتظر إجراءً منك",
        ]);
    });
    it("وقّع 1 من 2", () => expect(signaturesSummary(doc().signers)).toBe("وقّع 1 من 2"));
});

describe("الورقة الرسمية", () => {
    const html = minutesHtml(doc(), { logoUrl: (name) => `https://api/images/${name}` });
    it("تحمل ما طلبته الوثيقة", () => {
        for (const part of ["نادي الواحة", "https://api/images/logo.png", "MIN-2026-0003", "MTG-2026-0009", "الخميس، 10 ديسمبر 2026", "المقر", "حاضر", "غائب",
            "جدول الأعمال", "سطر<br>آخر", "نوقشت", "الملاحظات الختامية", "كشف.pdf", "انتهى الاجتماع الساعة 8:10 م", "اعتمد هذا المحضر داخل المنصة", "2026-12-11 08:00"]) {
            expect(html).toContain(part);
        }
    });
    it("وترقيم الصفحات", () => expect(html).toContain('counter(page) " من " counter(pages)'));
    it("البند بلا مناقشة لا يظهر في المناقشات", () => expect(html).not.toContain("البند 2:"));
    it("التوقيع لمن وقّع وحده، وغيره سطرٌ للقلم", () => {
        expect(occurrences(html, 'class="signature"')).toBe(1);
        expect(occurrences(html, 'class="line"')).toBe(1);
    });
    it("من وقّع بلا صورة يُكتب توقيعه نصّاً", () =>
        expect(minutesHtml(doc({ signers: [{ name: "ناصر", signed: true, signedAt: "x" }] }))).toContain("وُقّع داخل المنصة"));
    it("المسودة عليها علامتها، بلا اعتماد ولا توقيع ولو وصلت صورته", () => {
        const draft = minutesHtml(doc({ status: "review", idVersion: null }));
        expect(draft).toContain("مسودة — غير معتمد");
        expect(draft).not.toContain(PNG);
        expect(draft).not.toContain("اعتمد هذا المحضر");
    });
    it("والنسخة التي صدر بعدها غيرها يُكتب عليها ذلك", () => expect(minutesHtml(doc({ isCurrent: false }))).toContain("صدرت بعدها نسخة معدّلة"));
    it("لا سكربت ولا وسم من البيانات", () => {
        const evil = minutesHtml(doc({
            title: "<img src=x onerror=alert(1)>", bodyHtml: "<script>alert(1)</script><p onclick=alert(1)>أ</p>", closingNotes: "<b>x</b>",
            signers: [{ name: "<i>x</i>", signed: true, signatureImage: 'x" onerror="alert(1)' }],
        }));
        expect(evil).not.toMatch(/<script|onclick=|<img src=x|<b>x<\/b>|<i>x<\/i>|onerror="alert/);
    });
    it("اسم الملف برقم المحضر ونسخته", () => {
        expect(minutesFileTitle(doc())).toBe("محضر MIN-2026-0003 - مجلس الإدارة");
        expect(minutesFileTitle(doc({ version: 2 }))).toBe("محضر MIN-2026-0003 - نسخة 2 - مجلس الإدارة");
    });
});

describe("الختم الرسمي بجانب توقيع رئيس الاجتماع (2026-12-20)", () => {
    const STAMP = "data:image/png;base64,c3RhbXA=";
    const chair = { role: "chair", roleLabel: "رئيس الاجتماع", name: "سالم", title: "مدير النادي", signed: true, signedAt: "2026-12-20 09:00", signatureImage: PNG, stamped: true, stampImage: STAMP };
    const secretary = { role: "secretary", roleLabel: "مقرر الاجتماع", name: "ناصر", signed: true, signedAt: "2026-12-20 09:05", signatureImage: PNG };
    const html = minutesHtml(doc({ signers: [chair, secretary] }));
    it("ختمٌ واحد، في خانة الرئيس", () => {
        expect(occurrences(html, 'class="stamp"')).toBe(1);
        expect(occurrences(html, `src="${STAMP}"`)).toBe(1);
        const boxes = html.split('<div class="sign">').slice(1);
        expect(boxes.map((box) => box.includes(STAMP))).toEqual([true, false]);
    });
    it("من الأعلى: الختم، ثم التوقيع، ثم الاسم، ثم الصفة", () => {
        const box = html.split('<div class="sign">')[1];
        const at = [`src="${STAMP}"`, `src="${PNG}"`, '<div class="name">سالم', '<div class="title">مدير النادي'].map((part) => box.indexOf(part));
        expect(at.every((index) => index >= 0)).toBe(true);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
    });
    it("ولا ختم على مسودة، ولا لمن لم يوقّع، ولا بصورةٍ غير صالحة، ولا بلا علامة الخادم", () => {
        expect(showsMinutesStamp(chair, false)).toBe(false);
        expect(showsMinutesStamp({ ...chair, signed: false }, true)).toBe(false);
        expect(showsMinutesStamp({ ...chair, stampImage: 'x" onerror="alert(1)' }, true)).toBe(false);
        expect(showsMinutesStamp({ ...chair, stamped: false }, true)).toBe(false);
        expect(showsMinutesStamp(chair, true)).toBe(true);
        expect(minutesHtml(doc({ status: "review", idVersion: null, signers: [chair] }))).not.toContain(STAMP);
    });
    it("والتنبيه القانوني باقٍ كما هو", () =>
        expect(html).toContain("الاعتماد والتوقيع داخل المنصة إجراءٌ إداري داخلي، وليسا توقيعاً إلكترونياً صادراً عن جهةٍ معتمدة."));
});
