// الفئة العمرية من تاريخ الميلاد (العميل، 2026-11-22):
//   البراعم 5–10 · الأشبال 11–13 · الناشئون 14–16 · الشباب 17–20
//   الفريق الأولمبي 21–23 · الفريق الأول فوق 23
// واللاعب ينتقل إلى الفئة التالية يوم يكمل سنته.
//
//   node tests/test-age-class.mjs

import {
    AGE_CLASSES, ageClassFromBirth, ageFromBirth, parseBirthDate, todayInOman,
    ageClassLabel, ageCategoryRows, AGE_CLASS_BY_LABEL,
} from "../src/Helpers/ageClass.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

const today = { y: 2026, m: 11, d: 22 };
const born = (age, m = 1, d = 1) => `${today.y - age}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const classAt = (age) => ageClassFromBirth(born(age), today);

// ─── حدود الفئات كما كتبها العميل ───
check("5 و10 براعم", [classAt(5), classAt(10)], ["buds", "buds"]);
check("11 و13 أشبال", [classAt(11), classAt(13)], ["cubs", "cubs"]);
check("14 و16 ناشئون", [classAt(14), classAt(16)], ["juniors", "juniors"]);
check("17 و20 شباب", [classAt(17), classAt(20)], ["youth", "youth"]);
check("21 و23 أولمبي", [classAt(21), classAt(23)], ["olympic", "olympic"]);
check("24 فما فوق الفريق الأول", [classAt(24), classAt(40)], ["firstDegree", "firstDegree"]);
check("الأسماء بالعربية", AGE_CLASSES.map((c) => c.label), ["البراعم", "الأشبال", "الناشئون", "الشباب", "الفريق الأولمبي", "الفريق الأول"]);

// ─── مثال العميل: 16 هذا العام، ويوم ميلاده يصير 17 فينتقل ───
const birth = "2010-03-15";
check("قبل يوم ميلاده بيوم: 16 ناشئ", [ageFromBirth(birth, { y: 2027, m: 3, d: 14 }), ageClassFromBirth(birth, { y: 2027, m: 3, d: 14 })], [16, "juniors"]);
check("يوم ميلاده: 17 شاب", [ageFromBirth(birth, { y: 2027, m: 3, d: 15 }), ageClassFromBirth(birth, { y: 2027, m: 3, d: 15 })], [17, "youth"]);
check("وكل عام بعده", ageClassFromBirth(birth, { y: 2031, m: 3, d: 15 }), "olympic");
check("مولود 29 فبراير يكمل سنته في الأول من مارس", [ageFromBirth("2012-02-29", { y: 2027, m: 2, d: 28 }), ageFromBirth("2012-02-29", { y: 2027, m: 3, d: 1 })], [14, 15]);

// ─── صيغ التواريخ في القاعدة ───
check("YYYY-MM-DD", parseBirthDate("2010-03-15"), { y: 2010, m: 3, d: 15 });
check("ومعه وقت", parseBirthDate("2010-03-15T00:00:00.000Z"), { y: 2010, m: 3, d: 15 });
check("D/M/YYYY (اليوم أولاً)", parseBirthDate("15/3/2010"), { y: 2010, m: 3, d: 15 });
check("رقم يوم Excel", parseBirthDate("40252"), { y: 2010, m: 3, d: 15 });
// القارئ الواحد (Helpers/birthDate.mjs): دفعات الاستيراد القديمة كتبت YYYY-DD-MM.
check("المقلوب YYYY-DD-MM حين تكون الخانة الوسطى فوق 12", parseBirthDate("2010-15-03"), { y: 2010, m: 3, d: 15 });
check("فيُعطى فئته كغيره", [ageClassFromBirth("2010-15-03", { y: 2026, m: 11, d: 22 }), ageClassFromBirth("40252", { y: 2026, m: 11, d: 22 })], ["juniors", "juniors"]);
check("فارغ", parseBirthDate(""), null);
check("Invalid Date", parseBirthDate("Invalid Date"), null);
check("تاريخ لا وجود له", parseBirthDate("2010-02-30"), null);
check("عمرٌ مستحيل لا فئة له", [ageClassFromBirth("0021-01-01", today), ageClassFromBirth("3419-01-01", today), ageClassFromBirth("2025-01-01", today)], [null, null, null]);

// ─── اليوم في عُمان لا في ساعة الخادم ───
check("الساعة 21:30 بتوقيت غرينتش = اليوم التالي في مسقط", todayInOman(new Date("2026-11-22T21:30:00Z")), { y: 2026, m: 11, d: 23 });

// ─── العرض والإحصاء ───
check("الاسم من القيمة، والقديمة كما كانت", [ageClassLabel("olympic"), ageClassLabel("secondDegree"), ageClassLabel("nope")], ["الفريق الأولمبي", "تحت 23 سنة", ""]);
check("الإحصاء: الست دائماً، والقديمة إن بقي فيها أحد",
    ageCategoryRows({ "الأشبال": 3, "تحت 18 سنة": 2 }).map((r) => `${r.name}:${r.count}`),
    ["البراعم:0", "الأشبال:3", "الناشئون:0", "الشباب:0", "الفريق الأولمبي:0", "الفريق الأول:0", "تحت 18 سنة:2"]);
check("فلتر الإحصاء بالاسم القديم المكتوب بلا همزة", AGE_CLASS_BY_LABEL["الفريق الاول"], "firstDegree");

// الاجتماعات (main بعد 2026-11-22) تعرض صفة من حُوِّل من لاعبٍ إلى الجهاز الفني بفئته:
// باسمها العربي لا بمفتاحها.
const { roleTitle } = await import("../src/Helpers/meetings.mjs");
check("صفة الاجتماع بالفئات الجديدة باسمها", ["buds", "cubs", "juniors", "youth", "olympic", "firstDegree"].map(roleTitle),
    ["البراعم", "الأشبال", "الناشئون", "الشباب", "الفريق الأولمبي", "الفريق الأول"]);
check("والقديمة كما كانت", ["member", "manager", "young", "أمين السر"].map(roleTitle), ["عضو", "مدير الفريق", "تحت 18 سنة", "أمين السر"]);

// ─── الحارس: لا كتابة قبل الترحيل ونسخة الرجوع (Helpers/ageClassSchema.mjs) ───
const { ageClassSchema, AGE_CLASS_SNAPSHOT_TABLE } = await import("../src/Helpers/ageClassSchema.mjs");
const fakeDb = (answers) => {
    const db = { calls: 0, sql: [], query: async (sql, opts) => {
        db.calls++; db.sql.push([sql, opts]);
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return [next];
    } };
    return db;
};
{
    const db = fakeDb([{ enum_ready: 0, snapshot_ready: 0 }]);
    check("قبل الترحيل: لا ENUM ولا نسخة", await ageClassSchema(db), { enum: false, snapshot: false });
    check("ويسأل عن نسخة 2026_12_30 وعن olympic في الـENUM",
        [db.sql[0][1].replacements.snapshot, /olympic/.test(db.sql[0][0])], ["players_class_before_age_2026_12_30", true]);
    check("ولا يعيد السؤال في كل إنشاء لاعب", [await ageClassSchema(db), db.calls], [{ enum: false, snapshot: false }, 1]);
}
{
    const db = fakeDb([{ enum_ready: 0, snapshot_ready: 0 }, { enum_ready: 1, snapshot_ready: 1 }]);
    await ageClassSchema(db);
    check("fresh يسأل الآن (المهمة الليلية)", await ageClassSchema(db, { fresh: true }), { enum: true, snapshot: true });
    check("وما اكتمل لا يُسأل عنه بعدها", [await ageClassSchema(db, { fresh: true }), db.calls], [{ enum: true, snapshot: true }, 2]);
}
{
    const db = fakeDb([{ enum_ready: "1", snapshot_ready: "0" }]);
    check("الـENUM وحده (قاعدة sync محلية بلا نسخة): الـhooks تكتب، والمهمة لا", await ageClassSchema(db), { enum: true, snapshot: false });
}
{
    // داخل معاملة (استيراد Excel بعد قفل الفريق): يُسأل باتصال المعاملة نفسه، لا باتصالٍ ثانٍ.
    const db = fakeDb([{ enum_ready: 1, snapshot_ready: 1 }]);
    const transaction = { id: "t-import" };
    await ageClassSchema(db, { transaction });
    check("سؤال الحارس بمعاملة المستدعي", db.sql[0][1].transaction, transaction);
}
{
    const db = fakeDb([new Error("ECONNREFUSED")]);
    check("قاعدةٌ لا تجيب: لا كتابة، ولا خطأ يُسقط إنشاء اللاعب", await ageClassSchema(db), { enum: false, snapshot: false });
}
check("اسم النسخة في الترحيل والرجوع نفسه، وبلا CREATE TABLE … SELECT (GTID)", await (async () => {
    const fs = await import("node:fs");
    const mig = fs.readFileSync(new URL("../deploy/sql/2026-12-30_age_classes.sql", import.meta.url), "utf8");
    const rb = fs.readFileSync(new URL("../deploy/rollback/2026-12-30_age_classes.sql", import.meta.url), "utf8");
    return [mig.includes(AGE_CLASS_SNAPSHOT_TABLE), rb.includes(AGE_CLASS_SNAPSHOT_TABLE), /'CREATE TABLE[^']*\bSELECT\b/i.test(mig)];
})(), [true, true, false]);

console.log(`\n${pass} نجح، ${fail} فشل`);
process.exit(fail ? 1 : 0);
