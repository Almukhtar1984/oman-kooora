// رقم العضوية التلقائي وملف Excel الذي يضيف ويحدّث (العميل، 2026-12-13).
//
//   node tests/test-membership-numbers.mjs
//
// الأسماء والأرقام هنا مصطنعة.

import xlsx from "xlsx";
import { allocateMembershipNumbers, earnsNumber, parseMembershipNumber } from "../src/Helpers/membershipNumber.mjs";
import { looksSamePerson, planMemberSheet, readMemberSheet, splitArabicName, toDateOnly } from "../src/Helpers/memberSheet.mjs";
import { assemblyUpdateFields } from "../src/Helpers/memberRegistration.mjs";
import { membershipOrder, normalizeMembershipFilters, searchPatterns } from "../src/Helpers/membership.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

// ── الرقم ────────────────────────────────────────────────────────────────
check("رقمٌ يُقرأ كما هو", parseMembershipNumber("10021"), "10021");
check("بأرقام عربية", parseMembershipNumber("١٠٠٢١"), "10021");
check("الأصفار البادئة لا تصنع رقماً آخر", parseMembershipNumber("007"), "7");
check("خانة فارغة أو شَرطة = لا رقم", [parseMembershipNumber(""), parseMembershipNumber("-"), parseMembershipNumber(null)], [null, null, null]);
check("حروف، أو صفر، أو رقمٌ مدني في خانة العضوية — مردود",
    [parseMembershipNumber("A-12"), parseMembershipNumber("0"), parseMembershipNumber("12345678")], [false, false, false]);
check("من ينتظر أو رُفض لا رقم له", ["accepted", null, "waiting_club", "rejected"].map(earnsNumber), [true, true, false, false]);
check("الرقم خارج معاملةٍ مرفوض",
    await allocateMembershipNumbers({}, "club", 1, null).catch((e) => e.message), "membership numbers must be allocated inside a transaction");
check("التعديل لا يكتب رقم العضوية", assemblyUpdateFields({ first_name: "سالم", membership_number: "5" }), { first_name: "سالم" });

// ── الأسماء والتواريخ ────────────────────────────────────────────────────
check("أربعة أسماء", splitArabicName("سالم خالد ناصر التجريبي"), ["سالم", "خالد", "ناصر", "التجريبي"]);
check("«بن» مع ما بعدها", splitArabicName("سالم بن خالد بن ناصر التجريبي"), ["سالم", "بن خالد", "بن ناصر", "التجريبي"]);
check("«عبد الله» اسمٌ واحد", splitArabicName("عبد الله بن سالم بن علي التجريبي"), ["عبد الله", "بن سالم", "بن علي", "التجريبي"]);
check("و«آل» مع قبيلتها", splitArabicName("سالم خالد آل تجريب"), ["سالم", "خالد", "", "آل تجريب"]);
check("اللقب يُسقط", splitArabicName("الشيخ سالم التجريبي"), ["سالم", "", "", "التجريبي"]);
check("يوم/شهر/سنة", toDateOnly("15/1/1990"), "1990-01-15");
check("سنة-شهر-يوم", toDateOnly("1990-01-15"), "1990-01-15");
check("السنة وحدها", toDateOnly("1990"), "1990-01-01");
check("31 فبراير ليس تاريخاً", toDateOnly("31/2/1990"), null);
check("شهرٌ خامس عشر ليس تاريخاً", toDateOnly("1/15/1990"), null);

check("تصحيح حرفٍ في القبيلة: هو نفسه", looksSamePerson("سالم خالد التجريبى", "سالم خالد التجريبي"), true);
check("الهمزة و«بن» لا تفرّقان", looksSamePerson("أحمد بن سالم التجريبي", "احمد سالم ناصر التجريبي"), true);
check("اسمٌ أول آخر: ليس هو", looksSamePerson("خالد سالم التجريبي", "سالم خالد التجريبي"), false);

// ── قراءة الملف ──────────────────────────────────────────────────────────
const sheetOf = (rows, formats = {}) => {
    const sheet = xlsx.utils.aoa_to_sheet(rows);
    Object.entries(formats).forEach(([cell, z]) => { sheet[cell].z = z; });
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, sheet, "S");
    return xlsx.write(book, { type: "buffer", bookType: "xlsx" });
};
const read = readMemberSheet(sheetOf([
    ["كشف الأعضاء"],
    ["م", "الاسم", "رقم العضوية", "الرقم المدني", "تاريخ الميلاد", "رقم الهاتف", "تاريخ العضوية"],
    [1, "سالم خالد التجريبي", 7, 11111111, 32888, 96891234567, "-"],
    [2, "", "", "", "", "", ""],
    [3, "ناصر علي النموذجي", "", "-", "", "", "2020"],
], { E3: "m/d/yy", F3: "0.0E+00" }));
check("صفّ العناوين يوجد تحت عنوان الكشف، والصف الفارغ يُترك", read.map((r) => r.line), [3, 5]);
check("خانة تاريخ Excel تُقرأ من قيمتها لا من عرضها", toDateOnly(read[0].birth), "1990-01-15");
check("رقم هاتفٍ يُعرض أسّياً يُقرأ كاملاً", read[0].phone, "96891234567");
check("«-» تعني لا شيء", [read[0].joined, read[1].card], ["", ""]);
check("«تاريخ العضوية» هو تاريخ الانتساب", read[1].joined, "2020");
let refusal = null;
try { readMemberSheet(sheetOf([["رقم", "هاتف"], [1, 2]])); } catch (e) { refusal = e.message; }
check("ملفٌّ بلا عمود الاسم يُردّ بسببه", refusal, "لم يُعثر على صفّ العناوين — يجب أن يكون في الملف عمود «الاسم»");

// ── الخطة ────────────────────────────────────────────────────────────────
const member = (over) => ({
    id: "m1", first_name: "سالم", second_name: "خالد", third_name: "ناصر", tribe: "التجريبي",
    card_number: "11111111", membership_number: "57", phone: "91111111", date_birth: "1990-01-15", type: "عامل",
    membership_date: "2015-03-01", subscription_date: null, gender: "male", status: null, deleted: false, ...over,
});
const row = (over) => ({ line: 2, name: "", number: "", card: "", birth: "", phone: "", type: "", joined: "", subscribed: "", gender: "", ...over });
const plan = (rows, members = [member()]) => planMemberSheet({ rows: [].concat(rows).map(row), members });
const reason = (p) => p.issues.map((i) => i.message);

let p = plan({ name: "سالم خالد ناصر التجريبي", number: "57", card: "11111111", phone: "91111111" });
check("صفٌّ كما هو: بلا تغيير", [p.create.length, p.update.length, p.unchanged, p.issues.length], [0, 0, 1, 0]);

p = plan({ name: "سالم خالد ناصر التجريبي", card: "11111111", phone: "92222222", birth: "", joined: "" });
check("هاتفٌ جديد يُحدَّث وحده، والخانات الفارغة لا تمحو", p.update.map((u) => u.changes), [{ phone: "92222222" }]);
check("ويُقال ما الذي سيتغيّر", p.changedFields, [{ label: "رقم الهاتف", count: 1 }]);

p = plan({ name: "سالم خالد ناصر التجريبي", card: "11111111", number: "900", phone: "92222222" });
check("رقمٌ آخر في الملف لا يغيّر رقم العضو", [p.update[0].assignNumber, "membership_number" in p.update[0].changes], [false, false]);
check("ويُنبَّه عليه", reason(p), ["رقم عضويته 57 ولا يتغيّر — لم يُؤخذ بالرقم 900"]);

p = plan({ name: "سالم خالد ناصر التجريبى", number: "57" });
check("تصحيح الاسم برقم العضوية", p.update.map((u) => u.changes.tribe), ["التجريبى"]);
p = plan({ name: "خالد فهد النموذجي", number: "57", phone: "93333333" });
check("الرقم نفسه باسمٍ آخر لا يُكتب فوق صاحبه", [p.update.length, p.create.length, reason(p)], [0, 0, ["رقم العضوية 57 مسجَّل لعضوٍ باسمٍ آخر"]]);
p = plan({ name: "سالم خالد ناصر التجريبي", number: "57", card: "22222222" });
check("ولا برقمٍ مدني آخر", reason(p), ["رقم العضوية 57 مسجَّل لعضوٍ برقم مدني آخر"]);
p = plan({ name: "سالم خالد ناصر التجريبي", number: "57", card: "22222222" }, [member({ card_number: null })]);
check("ومن لا رقم مدني له يُكمَّل من الملف", p.update.map((u) => u.changes), [{ card_number: "22222222" }]);

p = plan({ name: "سالم خالد ناصر التجريبي", card: "11111111", birth: "1990" });
check("سنةٌ وحدها لا تستبدل تاريخاً كاملاً من سنته", p.unchanged, 1);
p = plan({ name: "سالم خالد ناصر التجريبي", card: "11111111", birth: "31/2/1990" });
check("تاريخٌ لا يُقرأ يُنبَّه عليه ولا يُكتب", [p.unchanged, reason(p)], [1, ["لم يُقرأ: تاريخ الميلاد — بقي كما هو"]]);

const abd = member({ first_name: "عبد الله", second_name: "سالم", third_name: "علي" });
p = plan({ name: "عبد الله سالم علي النموذجي", card: "11111111" }, [abd]);
check("اسمٌ صُحّحت قبيلته يبقى على تقسيمه", p.update[0].changes, { first_name: "عبد الله", second_name: "سالم", third_name: "علي", tribe: "النموذجي" });

p = plan({ name: "ناصر علي النموذجي", card: "33333333", joined: "2020-05-01" });
check("عضوٌ جديد بلا رقم: رقمه تلقائي", [p.create.length, p.create[0].number], [1, null]);
check("وحقوله", p.create[0].fields, {
    first_name: "ناصر", second_name: "علي", third_name: "", tribe: "النموذجي", card_number: "33333333",
    phone: null, date_birth: null, type: null, membership_date: "2020-05-01", subscription_date: "2020-05-01", gender: "male",
});
p = plan({ name: "ناصر علي النموذجي", card: "33333333", number: "٩٠٠" });
check("عضوٌ جديد برقمٍ حرّ من سجلّ النادي: يبقى رقمه", p.create[0].number, "900");
p = plan({ name: "ناصر علي النموذجي", card: "33333333", number: "57" }, [member({ deleted: true })]);
check("رقم عضوٍ محذوف لا يُعاد لغيره", [p.create.length, reason(p)],
    [0, ["رقم العضوية 57 لعضوٍ محذوف، ولا يُعاد استخدامه — اترك الخانة فارغة ليأخذ رقماً جديداً"]]);
p = plan({ name: "سالم خالد ناصر التجريبي", card: "11111111" }, [member({ deleted: true })]);
check("والمحذوف لا يعود خلسةً من ملف قديم", [p.create.length, p.update.length, p.issues[0].skipped], [0, 0, true]);
p = plan({ name: "سالم خالد ناصر التجريبي", card: "11111111" }, [member({ status: "waiting_club", membership_number: null })]);
check("من ينتظر الاعتماد لا يُعتمد بملف", reason(p), ["له طلب تسجيل لم يُعتمد بعد — يُقرَّر من «الطلبات»"]);
p = plan({ name: "سالم خالد ناصر التجريبي", card: "11111111" }, [member({ membership_number: null })]);
check("عضوٌ قديم بلا رقم يأخذ رقمه مع التحديث", [p.update[0].assignNumber, p.update[0].number], [true, null]);

p = plan([{ line: 2, name: "ناصر علي النموذجي", card: "33333333" }, { line: 3, name: "ناصر علي النموذجي", card: "33333333" }]);
check("المكرّر في الملف يُؤخذ مرة", [p.create.length, reason(p)], [1, ["مكرّر في الملف مع الصف 2"]]);
p = plan({ name: "سالم خالد ناصر التجريبي" });
check("اسمٌ مسجَّل بلا رقمٍ يُعرف به: لا يُضاف ثانيةً", [p.create.length, reason(p)],
    [0, ["عضوٌ بالاسم نفسه مسجَّل (رقم عضويته 57) — اكتب رقم عضويته في الصف ليُحدَّث"]]);
p = plan({ name: "سالم خالد ناصر التجريبي", card: "44444444" });
check("سميُّه برقمٍ مدني آخر شخصٌ آخر", p.create.length, 1);
p = plan({ name: "سالم خالد ناصر التجريبي", card: "11111111", number: "58" }, [member(), member({ id: "m2", card_number: "55555555", membership_number: "58" })]);
check("رقمان لعضوين في صفٍّ واحد: لا يُطبَّق", reason(p), ["الرقم المدني لعضو ورقم العضوية 58 لعضوٍ آخر — صحّح أحدهما"]);

// ── الترتيب والتصفية ─────────────────────────────────────────────────────
check("ترتيبٌ مجهول يعود إلى الأحدث تسجيلاً", [normalizeMembershipFilters({ sort: "x; DROP" }).sort, normalizeMembershipFilters({}).direction], ["registered", "desc"]);
check("رقم العضوية تصاعدي ما لم يُطلب غيره", normalizeMembershipFilters({ sort: "number" }).direction, "asc");
check("بانتظار النادي = قيد الانتظار", normalizeMembershipFilters({ status: "waiting_club" }).status, "waiting");
check("البحث بأرقام عربية", normalizeMembershipFilters({ search: "٥٧" }).search, "57");
check("كل كلمة نمط، و% حرفٌ لا رمز", searchPatterns("سالم  50%"), ["%سالم%", "%50\\%%"]);
check("الرقم يُرتَّب عدداً ومن لا رقم له آخراً",
    membershipOrder({ sort: "number", direction: "desc" }).startsWith("(person.membership_number IS NULL), CAST(person.membership_number AS UNSIGNED) DESC"), true);
check("ومن طابق رقمه البحث أولاً", membershipOrder({ sort: "name", search: "57" }).startsWith("(COALESCE(person.membership_number, '') = :search) DESC"), true);

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
