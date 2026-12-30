// قرارات scripts/fix-birth-dates.mjs (src/Helpers/birthDateFix.mjs) بلا قاعدة:
// ما يُصحَّح بلا تخمين، ومتى تشهد دفعةٌ أنها مقلوبة كلها، وملء سجل العضوية.

import { analyseBatches, analyseImportBug, followReason, planFormatFixes, planMemberFill, planMemberFollow, REASONS } from "../src/Helpers/birthDateFix.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

const today = { y: 2026, m: 12, d: 27 };
const pad = (v) => String(v).padStart(2, "0");

// ——— (أ) و(ب) ———
const { fixes, counts } = planFormatFixes([
    { id: "p1", date_birth: "2008-13-05" },
    { id: "p2", date_birth: "39522" },
    { id: "p3", date_birth: "2008-05-13" },
    { id: "p4", date_birth: "15/03/2008" },
    { id: "p5", date_birth: "Invalid Date" },
    { id: "p6", date_birth: "" },
    { id: "p7", date_birth: "2030-15-01" },
    { id: "p8", date_birth: "2008-31-02" },
    { id: "p9", date_birth: null },
], today);
check("يُصحَّح المقلوب الصريح ورقم Excel وحدهما", fixes, [
    { id: "p1", old: "2008-13-05", new: "2008-05-13", reason: REASONS.swapped },
    { id: "p2", old: "39522", new: "2008-03-15", reason: REASONS.excel },
]);
check("ويُعدّ ما سواهما ولا يُلمس", [counts.checked, counts.swapped, counts.excel, counts.future, counts.byKind],
    [9, 1, 1, 1, { swapped: 2, excel: 1, iso: 1, dmy: 1, invalid_date_text: 1, empty: 2, invalid: 1 }]);

// ——— (ج) الدفعات ———
// مولّد ثابت: الاختبار نفسه في كل تشغيل.
let seed = 7;
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const randomDate = () => {
    const m = 1 + Math.floor(rand() * 12);
    return { y: 2005 + Math.floor(rand() * 10), m, d: 1 + Math.floor(rand() * DAYS[m - 1]) };
};
const T0 = "2026-05-14 09:00:00";
const batch = (prefix, size, { swapped, day = "2026-05-14", team = "t1", edited = [] }) => Array.from({ length: size }, (_, i) => {
    const date = randomDate();
    const text = swapped ? `${date.y}-${pad(date.d)}-${pad(date.m)}` : `${date.y}-${pad(date.m)}-${pad(date.d)}`;
    return {
        id: `${prefix}${i}`, date_birth: text, truth: `${date.y}-${pad(date.m)}-${pad(date.d)}`, day, team, teamName: `فريق ${team}`,
        createdAt: T0, updatedAt: edited.includes(i) ? "2026-06-01 10:00:00" : T0,
    };
});

const flippedBatch = batch("s", 200, { swapped: true, edited: [] });
const [bad] = analyseBatches(flippedBatch);
check("دفعةٌ مقلوبة كلها: المقلوب الصريح نحو 61%، ولا ما يناقض القلب", [bad.ratio > 0.5 && bad.ratio < 0.72, bad.contradict, bad.qualifies], [true, 0, true]);
const truth = new Map(flippedBatch.map((r) => [r.id, r.truth]));
check("ويُقترح قلب «سليم الشكل» فيها، فيعود كل تاريخ إلى حقيقته",
    bad.candidates.every((c) => c.new === truth.get(c.id) && c.reason === REASONS.ambiguous), true);
check("ولا يُقترح ما خانتاه متساويتان (قلبه لا يغيّره)", bad.candidates.length, bad.ambiguous);

const [good] = analyseBatches(batch("g", 200, { swapped: false }));
check("دفعةٌ سليمة: لا مقلوب صريح، وفيها ما خانته الأخيرة فوق 12، فلا تُمسّ",
    [good.swapped, good.contradict > 50, good.qualifies, good.fails, good.candidates.length], [0, true, false, { small: false, contradictions: true, ratio: true }, 0]);

const [small] = analyseBatches(batch("m", 12, { swapped: true }));
check("ودفعةٌ صغيرة لا يُحكم عليها", [small.qualifies, small.fails.small], [false, true]);

// دفعةٌ مقلوبة أُضيف إليها تاريخٌ سليمٌ خانته الأخيرة فوق 12: لم تعد كلها مقلوبة.
const mixed = [...batch("x", 100, { swapped: true }), { id: "x-ok", date_birth: "2010-04-25", day: "2026-05-14", team: "t1", createdAt: T0, updatedAt: T0 }];
const [contra] = analyseBatches(mixed);
check("وما يناقض القلب يُسقطها", [contra.qualifies, contra.fails.contradictions, contra.contradict], [false, true, 1]);

// يومٌ فوق 12 في سجلٍّ صحّحه صاحبه بيده بعد الاستيراد ليس شاهداً على الملف: لا يُسقط الدفعة.
const handFixed = (rows, id, date) => rows.map((r) => (r.id === id ? { ...r, date_birth: date, updatedAt: "2026-12-01 10:00:00" } : r));
const firstSafe = flippedBatch.find((r) => !/^\d{4}-(1[3-9]|2\d|3[01])-/.test(r.date_birth));
const [editedC] = analyseBatches(handFixed(flippedBatch, firstSafe.id, "2009-04-25"));
check("(ج) صحّح أحدهم تاريخه بيده (يومه فوق 12): لا يُحسب تناقضاً، والدفعة مؤهلة",
    [editedC.contradict, editedC.editedContradict, editedC.qualifies], [0, 1, true]);
const [notEditedC] = analyseBatches(flippedBatch.map((r) => (r.id === firstSafe.id ? { ...r, date_birth: "2009-04-25" } : r)));
check("(ج) والتاريخ نفسه بلا تعديلٍ بعد الإنشاء تناقضٌ يُسقطها", [notEditedC.contradict, notEditedC.qualifies], [1, false]);

// غياب التناقض هو الدليل الأقوى: النسبة تُطلب فوق حدٍّ أدنى (30%) فقط، بلا حدٍّ أعلى.
const fixedBatch = (prefix, explicit, quiet) => [
    ...Array.from({ length: explicit }, (_, i) => ({ id: `${prefix}e${i}`, date_birth: `2009-${20 + (i % 9)}-0${1 + (i % 9)}`, day: "2026-02-02", team: prefix, createdAt: T0, updatedAt: T0 })),
    ...Array.from({ length: quiet }, (_, i) => ({ id: `${prefix}q${i}`, date_birth: `2009-0${1 + (i % 9)}-1${i % 3}`, day: "2026-02-02", team: prefix, createdAt: T0, updatedAt: T0 })),
];
const [forty] = analyseBatches(fixedBatch("r40", 20, 30));
check("دفعةٌ بلا تناقض ونسبتها 40% تُقبل الآن", [forty.ratio, forty.qualifies], [0.4, true]);
const [seventyFive] = analyseBatches(fixedBatch("r75", 30, 10));
check("وكذلك 75%", [seventyFive.ratio, seventyFive.qualifies], [0.75, true]);
const [few] = analyseBatches(fixedBatch("r07", 3, 42));
check("وما دون 30% مرفوضٌ ولو بلا تناقض", [Math.round(few.ratio * 1000) / 1000, few.fails, few.qualifies],
    [0.067, { small: false, contradictions: false, ratio: true }, false]);

const editedRows = batch("e", 200, { swapped: true });
const ambiguousIds = analyseBatches(editedRows)[0].candidates.map((c) => c.id);
editedRows.forEach((r) => { if (r.id === ambiguousIds[0]) r.updatedAt = "2026-06-01 10:00:00"; });
const [withEdit] = analyseBatches(editedRows);
check("والسجل المعدَّل بعد الاستيراد لا يُقلب، ويبقى غير محسوم",
    [withEdit.edited, withEdit.candidates.some((c) => c.id === ambiguousIds[0]), withEdit.undecided.includes(ambiguousIds[0])], [1, false, true]);

// بعد (أ): المقلوب الصريح صار سليماً، فالدفعة تُقرأ بقيمها كما استُوردت (من سجل الإصلاحات).
const afterA = flippedBatch.map((r) => {
    const fixed = planFormatFixes([r], today).fixes[0];
    return fixed ? { ...r, date_birth: fixed.new, original: r.date_birth } : r;
});
const [stillBad] = analyseBatches(afterA);
check("وتبقى الدفعة مقلوبة بعد إصلاح (أ)، ويُقترح الشيء نفسه", [stillBad.qualifies, stillBad.candidates.length], [true, bad.candidates.length]);
const [done] = analyseBatches(afterA.map((r) => (ambiguousIds.length && bad.candidates.some((c) => c.id === r.id) ? { ...r, flipped: true } : r)));
check("وما قُلب من قبل لا يُقلب ثانية", [done.candidates.length, done.alreadyFlipped], [0, bad.candidates.length]);

const two = analyseBatches([...batch("a", 30, { swapped: true, team: "t1" }), ...batch("b", 30, { swapped: false, team: "t2" })]);
check("والدفعة دفعة فريقٍ في يوم: فريقان في يومٍ واحد دفعتان", two.map((b) => [b.team, b.qualifies]), [["t1", true], ["t2", false]]);

// ——— (هـ) خلل الاستيراد ———
// ملفٌّ بتواريخ m/d/yy قُرئت يوماً/شهراً: يومه 12 أو أقل حُفظ مقلوباً، وفوق 12 حُفظ فارغاً.
const bugBatch = (prefix, size, { day = "2026-09-10", team = "tb", start = "2026-09-10 10:00:00" } = {}) => Array.from({ length: size }, (_, i) => {
    const date = randomDate();
    const at = new Date(Date.parse(start.replace(" ", "T")) + i * 1000).toISOString();
    return {
        id: `${prefix}${i}`, day, team, teamName: `فريق ${team}`, clubName: "نادٍ", at, createdAt: at, updatedAt: at,
        truth: `${date.y}-${pad(date.m)}-${pad(date.d)}`,
        date_birth: date.d > 12 ? "" : `${date.y}-${pad(date.d)}-${pad(date.m)}`,
    };
});
const bugRows = bugBatch("ib", 120);
// إضافةٌ يدوية في اليوم نفسه بعد ساعات: تاريخها صحيح ويومها 12 أو أقل.
bugRows.push({ id: "ib-manual", day: "2026-09-10", team: "tb", at: "2026-09-10T18:00:00.000Z", createdAt: "2026-09-10T18:00:00.000Z", updatedAt: "2026-09-10T18:00:00.000Z", date_birth: "2010-03-07", truth: "2010-03-07" });
const [bug] = analyseImportBug(bugRows);
check("دفعة الخلل: لا مقلوب صريح، ولا يومٌ فوق 12، وفارغٌ كثير", [bug.swapped, bug.contradict, bug.emptyShare > 0.45 && bug.emptyShare < 0.75, bug.qualifies], [0, 0, true, true]);
const bugTruth = new Map(bugRows.map((r) => [r.id, r.truth]));
check("ويُقلب المحفوظ فيها فيعود إلى حقيقته", bug.candidates.every((c) => c.new === bugTruth.get(c.id) && c.reason === REASONS.importBug), true);
check("والإضافة اليدوية المنفردة لا تُقلب ولا تُسقط الدفعة", [bug.isolated, bug.candidates.some((c) => c.id === "ib-manual")], [1, false]);
check("والفارغ لا يُخمَّن", bug.candidates.some((c) => bugTruth.get(c.id) && !c.old), false);

// «فريق وبل» 2026-09-13: لاعبٌ صحّح تاريخه بيده بعد الاستيراد فأسقط 103 تواريخ.
const bugDated = bugRows.find((r) => r.date_birth && r.id !== "ib-manual");
const [editedE] = analyseImportBug(handFixed(bugRows, bugDated.id, "2009-04-25"));
check("(هـ) يومٌ فوق 12 في سجلٍّ عُدّل بعد إنشائه لا يُسقط الدفعة", [editedE.contradict, editedE.editedContradict, editedE.qualifies], [0, 1, true]);
const [notEditedE] = analyseImportBug(bugRows.map((r) => (r.id === bugDated.id ? { ...r, date_birth: "2009-04-25" } : r)));
check("(هـ) وبلا تعديلٍ بعد الإنشاء — خانةٌ نصّية قُرئت صحيحة — يُسقطها، ولا يُليَّن الشرط", [notEditedE.contradict, notEditedE.qualifies], [1, false]);

const [early] = analyseImportBug(bugBatch("ie", 60, { day: "2026-01-27", start: "2026-01-27 10:00:00" }));
check("ودفعةٌ قبل يوم الخلل ليست منه", early, undefined);
const textRows = bugBatch("it", 60).map((r) => ({ ...r, date_birth: r.truth }));
const [text] = analyseImportBug(textRows);
check("وملفٌّ بتواريخ نصّية سليمة فيه يومٌ فوق 12 ولا فارغ: لا يُقلب", [text.fails.contradictions, text.fails.empty, text.qualifies], [true, true, false]);
const [noEmpty] = analyseImportBug(bugBatch("in", 60).filter((r) => r.date_birth));
check("ودفعةٌ بلا فارغ لا تُعدّ من الخلل", [noEmpty.fails.empty, noEmpty.qualifies], [true, false]);
const [again] = analyseImportBug(bugRows.map((r) => (bug.candidates.some((c) => c.id === r.id) ? { ...r, flipped: true } : r)));
check("وما قُلب من قبل لا يُقلب ثانية", [again.candidates.length, again.alreadyFlipped], [0, bug.candidates.length]);

// ——— سجل العضوية يتبع القلب ———
const follow = planMemberFollow(
    [{ id: "p1", old: "2008-05-03", new: "2008-03-05", reason: REASONS.importBug }, { id: "p2", old: "2009-01-02", new: "2009-02-01", reason: REASONS.ambiguous }],
    new Map([["p1", "111"], ["p2", "٢٢٢"]]),
    [
        { id: "m1", card_number: "111", date_birth: "2008-05-03" },
        { id: "m2", card_number: "111", date_birth: "2008-03-05" },
        { id: "m3", card_number: " 222", date_birth: "2009-01-02" },
        { id: "m4", card_number: "333", date_birth: "2008-05-03" },
        { id: "m5", card_number: "111", date_birth: null },
    ],
);
check("يُقلب سجل العضوية لمن يحمل الرقم نفسه وقيمته القديمة بعينها، بسببٍ مستقل",
    follow.map((f) => [f.id, f.old, f.new, f.reason, f.source]),
    [["m1", "2008-05-03", "2008-03-05", followReason(REASONS.importBug), "p1"], ["m3", "2009-01-02", "2009-02-01", followReason(REASONS.ambiguous), "p2"]]);

// ——— (د) سجل العضوية ———
const people = [
    { card_number: "111", date_birth: "2008-05-13" },
    { card_number: "222", date_birth: "2008-13-05" },     // مقلوب صريح: يُقرأ صحيحاً
    { card_number: "333", date_birth: "39522" },          // Excel
    { card_number: "444", date_birth: "2008-05-13" },
    { card_number: "444", date_birth: "2009-05-13" },     // تعارض
    { card_number: "555", date_birth: "Invalid Date" },
    { card_number: "666", date_birth: "2008-03-04", blocked: true },
    { card_number: "٧٧٧", date_birth: "2001-01-02" },     // أرقام عربية
    { card_number: "888", date_birth: "2031-01-01" },     // في المستقبل
];
const members = [
    { id: "a1", card_number: "111" }, { id: "a2", card_number: " 222 " }, { id: "a3", card_number: "333" },
    { id: "a4", card_number: "444" }, { id: "a5", card_number: "555" }, { id: "a6", card_number: "666" },
    { id: "a7", card_number: "777" }, { id: "a8", card_number: "" }, { id: "a9", card_number: "999" }, { id: "a10", card_number: "888" },
];
const fill = planMemberFill(members, people, today);
check("يُملأ العضو من شخصٍ برقمه وتاريخٍ يُقرأ بلا تخمين", fill.fixes.map((f) => [f.id, f.new]),
    [["a1", "2008-05-13"], ["a2", "2008-05-13"], ["a3", "2008-03-15"], ["a7", "2001-01-02"]]);
check("ولا يُملأ متعارضٌ ولا غير محسوم ولا مجهول", fill.counts,
    { empty: 10, noCard: 1, noPerson: 1, noDate: 2, conflict: 1, blocked: 1, filled: 4 });
check("والقديم فارغ، والسبب مكتوب", [fill.fixes[0].old, fill.fixes[0].reason], [null, REASONS.member]);

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
