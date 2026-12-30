// اسمٌ أطول من خانته (سجل الإنتاج، 2026-12-30 09:03–09:05).
//
// أربع محاولاتٍ لـ«تسجيل عضو جديد» سقطت على «Data too long for column 'first_name'» — والعمود
// varchar(20) — ورأى الفريق «تعذّر إرسال طلب التسجيل إلى النادي — لم يُسجَّل العضو، حاول مرة أخرى»
// بلا سبب. والإعادة لا تصلح شيئاً. وملفّا Excel كانا يقصّان الاسم إلى 20 حرفاً بصمت.
//
//   1) كل بابٍ يكتب اسم شخص يرفض ما لا يتّسع له عموده قبل أن يكتب شيئاً، برسالةٍ تسمّي الخانة وحدّها.
//   2) وما فات الفحص فرفضته القاعدة يُقال بالرسالة نفسها، لا «حاول مرة أخرى».
//   3) والملفّات: الصفّ الذي لا يتّسع اسمه لا يُضاف ويُذكر رقمه، ولا يُقصّ شيء.
//
//   node tests/test-field-limits.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);

const server = await memoryServer();
const { default: DB } = await load("src/Config/DBContact.mjs");
// رقم الاستمارة من meeting_counters — عدّادٌ في الذاكرة (كما في test-member-flow-orphan).
let serial = 0;
DB.query = async (sql) => {
    if (/INSERT INTO meeting_counters/.test(sql)) { serial += 1; return []; }
    if (/LAST_INSERT_ID/.test(sql)) return [{ serial }];
    throw new Error(`unexpected query: ${sql}`);
};
const limits = await load("src/Helpers/fieldLimits.mjs");
const { planMemberSheet, splitArabicName } = await load("src/Helpers/memberSheet.mjs");
const { Person, Assembly, Players } = server.models;
const { default: xlsx } = await import("xlsx");

const A = "club-a";
const { seed, context, as, check, title, done } = accessWorld(server, () => ({
    Assembly: [{ id: "as-a1", first_name: "عضو", second_name: "قائم", third_name: "", tribe: "الاختبار", card_number: "70000001", status: "accepted", id_team: "a1", id_club: A }],
    RequestFlow: [], RequestFlowEvent: [], RequestPayment: [], Attachment: [], Notification: [], EForm: [], SignatureGrant: [],
}));

const LONG = "عبدالرحمن بن سالم بن علي";          // 24 حرفاً — الاسم كاملاً في خانة الاسم الأول
const TWENTY = "ابتسام".padEnd(20, "ة");          // 20 حرفاً تماماً
const refusedWith = (answer) => [answer.error?.code, answer.writes];
const FIRST = `«الاسم الأول» 20 حرفاً على الأكثر، والمكتوب 24 حرفاً — اختصره ثم أرسل`;

// ══ الحدّ نفسه ══
title("الحدّ من تعريف النموذج، والعدّ حرفاً حرفاً");
{
    check("أعمدة الاسم في people وassemblies: 20",
        ["first_name", "second_name", "third_name", "tribe"].flatMap((f) => [limits.columnLimit(Person, f), limits.columnLimit(Assembly, f)]),
        [20, 20, 20, 20, 20, 20, 20, 20]);
    check("ورقم الهاتف 15 في people و20 في assemblies، والعمل 15", [limits.columnLimit(Person, "phone"), limits.columnLimit(Assembly, "phone"), limits.columnLimit(Players, "job")], [15, 20, 15]);
    check("وما ليس نصاً قصيراً لا حدّ له هنا", [limits.columnLimit(Assembly, "date_birth"), limits.columnLimit(Person, "nothing")], [null, null]);
    check("الطول كما يعدّه utf8mb4", [limits.charCount(LONG), limits.charCount(TWENTY), limits.charCount("😀😀")], [24, 20, 2]);
    check("20 حرفاً تمرّ، و24 لا", [limits.tooLongProblem(Person, { first_name: TWENTY }), limits.tooLongProblem(Person, { first_name: LONG })?.message], [null, FIRST]);
    check("والمسافات في آخره لا تُحتسب: القاعدة تقصّها بلا خطأ", limits.tooLongProblem(Person, { first_name: `${TWENTY}   ` }), null);
    check("وما ليس نصاً لا يُفحص", limits.tooLongProblem(Person, { first_name: 12345678901234567890123, person: { first_name: LONG } }), null);
    check("العدد بالعربية", [3, 10, 11, 20, 99, 100, 101, 115].map(limits.letters),
        ["3 أحرف", "10 أحرف", "11 حرفاً", "20 حرفاً", "99 حرفاً", "100 حرف", "101 حرف", "115 حرفاً"]);
    const dbError = Object.assign(new Error("Data too long for column 'tribe' at row 1"), { original: { sqlMessage: "Data too long for column 'tribe' at row 1" } });
    check("وما رفضته القاعدة يُسمّى بالعربية وبحدّه",
        limits.tooLongFromDatabase(dbError, server.models)?.message, "«القبيلة» 20 حرفاً على الأكثر — اختصره ثم أرسل");
    check("وبنصّ الرسالة وحده (formatError)", limits.tooLongFromDatabase("SequelizeDatabaseError: Data too long for column 'phone' at row 1", server.models)?.message,
        "«رقم الهاتف» أطول مما تتّسع له خانته — اختصره ثم أرسل");
    check("وغيره ليس من شأنه", limits.tooLongFromDatabase(new Error("connection lost"), server.models), null);
}

// ══ 1) «تسجيل عضو جديد» — الحالة التي وقعت ══
title("1) «تسجيل عضو جديد»: الاسم الأطول من خانته يُقال قبل الإرسال إلى النادي");
const REGISTER = `mutation($c: contentAssembly!){ registerMember(content: $c){ id } }`;
const registration = async (over = {}) => ({
    first_name: "تجربة", second_name: "محلية", tribe: "الاختبار", phone: "90001111", date_birth: "1990-05-01", card_number: "72990001",
    membership_form: await server.upload("form.pdf"), ...over,
});
{
    let r = await as("coach-a1", REGISTER, await registration({ first_name: LONG }).then((c) => ({ c })));
    check("الاسم كاملاً في «الاسم الأول»: يُرفض باسم الخانة وحدّها، ولا يُكتب شيء", [r.error?.code, r.error?.message, r.writes], ["FIELD_TOO_LONG", FIRST, []]);
    r = await as("coach-a1", REGISTER, { c: await registration({ tribe: "آل بو سعيدي من ولاية الرستاق" }) });
    check("والقبيلة كذلك", [r.error?.code, r.error?.message], ["FIELD_TOO_LONG", "«القبيلة» 20 حرفاً على الأكثر، والمكتوب 28 حرفاً — اختصره ثم أرسل"]);
    r = await as("coach-a1", REGISTER, { c: await registration({ first_name: TWENTY }) });
    check("و20 حرفاً تماماً يُسجَّل", [r.error, server.rows("Assembly").filter((row) => row.first_name === TWENTY).length], [null, 1]);

    // عمودٌ أضيق على الإنتاج مما في النموذج: القاعدة ترفض، والفريق يُقال له السبب لا «حاول مرة أخرى».
    server.load(seed());
    const create = Assembly.create;
    Assembly.create = async () => {
        throw Object.assign(new Error("Data too long for column 'second_name' at row 1"),
            { name: "SequelizeDatabaseError", original: { code: "ER_DATA_TOO_LONG", sqlMessage: "Data too long for column 'second_name' at row 1" } });
    };
    r = await server.ask(context("coach-a1"), REGISTER, { c: await registration() });
    Assembly.create = create;
    check("وما رفضته القاعدة يُقال باسم الخانة، ولا يبقى عضوٌ بلا طلب",
        [r.error?.code, r.error?.message, server.rows("Assembly").length, server.rows("RequestFlow").filter((flow) => flow.entity_type === "assembly").length],
        ["FIELD_TOO_LONG", "«الاسم الثاني» 20 حرفاً على الأكثر — اختصره ثم أرسل", 1, 0]);
}

// ══ 2) بقية الأبواب ══
title("2) كل بابٍ يكتب اسم شخص: يُرفض قبل الكتابة");
const person = (over = {}) => ({ first_name: "جديد", second_name: "اسم", third_name: "", tribe: "الاختبار", card_number: "n-card", phone: "99999999", date_birth: "1990-01-01", ...over });
const long = person({ first_name: LONG });
const doors = [
    ["createAssembly (النادي)", "manager-a", "mutation($c: contentAssembly!){ createAssembly(content: $c){ id } }",
        () => ({ c: { first_name: LONG, second_name: "اسم", tribe: "الاختبار", card_number: "70000009", id_club: A } })],
    ["updateAssembly", "manager-a", "mutation($c: contentAssembly!){ updateAssembly(id: \"as-a1\", content: $c){ status } }",
        () => ({ c: { first_name: LONG } })],
    ["createPlayer (الفريق)", "coach-a1", "mutation($c: contentPlayer!){ createPlayer(content: $c){ id } }",
        async () => ({ c: { id_team: "a1", activity: "قدم", player_center: "مهاجم", job: "طالب", person: long,
            nationalID: await server.upload("id.png"), nationalIDBack: await server.upload("back.png") } })],
    ["updatePlayer", "manager-a", "mutation($c: contentPlayer!){ updatePlayer(id: \"pl-a1\", idPerson: \"player-a1\", content: $c){ status } }",
        () => ({ c: { person: long } })],
    ["createMember", "coach-a1", "mutation($c: contentMember!){ createMember(content: $c){ id } }",
        () => ({ c: { occupation: "عضو", classification: "عضو", id_team: "a1", membership_date: "2026-01-01", person: long } })],
    ["updateMember", "manager-a", "mutation($c: contentMember!){ updateMember(id: \"m-member-a1\", idPerson: \"member-a1\", content: $c){ status } }",
        () => ({ c: { person: long } })],
    ["createTechnicalApparatus", "coach-a1", "mutation($c: contentTechnicalApparatus!){ createTechnicalApparatus(content: $c){ id } }",
        () => ({ c: { occupation: "مدرب", id_team: "a1", membership_date: "2026-01-01", person: long } })],
    ["updateTechnicalApparatus", "manager-a", "mutation($c: contentTechnicalApparatus!){ updateTechnicalApparatus(id: \"te-a1\", idPerson: \"tech-a1\", content: $c){ status } }",
        () => ({ c: { person: long } })],
    ["createClubManagement", "manager-a", "mutation($c: contentClubManagement!){ createClubManagement(content: $c){ id } }",
        () => ({ c: { membership_date: "2026-01-01", membership_date_end: "2027-01-01", id_club: A, user: { email: "new@x.test", password: "pw", role: "2", person: long } } })],
    ["updateClubManagement", "manager-a", "mutation($c: contentClubManagement!){ updateClubManagement(id: \"cm-helper-a\", idPerson: \"helper-a\", content: $c){ status } }",
        () => ({ c: { membership_date: "2026-01-01", user: { person: long } } })],
    ["createAdminMember (مدير فريق)", "manager-a", "mutation($c: contentAdminMember!){ createAdminMember(content: $c){ id } }",
        () => ({ c: { occupation: "مدير الفريق", id_team: "a1", membership_date: "2026-01-01", user: { email: "new@x.test", password: "pw", role: "3", person: long } } })],
    ["updateAdminMember", "manager-a", "mutation($c: contentAdminMember!){ updateAdminMember(id: \"m-coach-a1\", idPerson: \"coach-a1\", content: $c){ status } }",
        () => ({ c: { occupation: "مدير", user: { person: long } } })],
    ["createTeamWithAdmin (مدير الفريق الجديد)", "manager-a", "mutation($t: contentTeam!, $m: contentTeamManager!){ createTeamWithAdmin(team: $t, manager: $m){ id } }",
        () => ({ t: { name: "فريقٌ جديد", id_club: A }, m: { email: "new@x.test", password: "pw", person: long } })],
];
for (const [label, who, source, variables] of doors) {
    const answer = await as(who, source, await variables());
    check(`${label}: يُرفض باسم الخانة وحدّها ولا يُكتب شيء`, [answer.error?.code, answer.error?.message, answer.writes], ["FIELD_TOO_LONG", FIRST, []]);
}
{
    const answer = await as("manager-a", "mutation($c: contentPlayer!){ updatePlayer(id: \"pl-a1\", idPerson: \"player-a1\", content: $c){ status } }",
        { c: { job: "مهندس برمجيات أول" } });
    check("وخانةٌ قصيرة غير الاسم في النموذج نفسه (العمل: 15)", [answer.error?.code, answer.error?.message, answer.writes],
        ["FIELD_TOO_LONG", "«العمل» 15 حرفاً على الأكثر، والمكتوب 17 حرفاً — اختصره ثم أرسل", []]);
    const phone = await as("manager-a", "mutation($c: contentMember!){ updateMember(id: \"m-member-a1\", idPerson: \"member-a1\", content: $c){ status } }",
        { c: { person: { phone: "+968 9123 4567 89" } } });
    check("ورقم الهاتف في people: 15", [phone.error?.code, phone.error?.message], ["FIELD_TOO_LONG", "«رقم الهاتف» 15 حرفاً على الأكثر، والمكتوب 17 حرفاً — اختصره ثم أرسل"]);
    const fits = await as("manager-a", "mutation($c: contentMember!){ updateMember(id: \"m-member-a1\", idPerson: \"member-a1\", content: $c){ status } }",
        { c: { person: { first_name: TWENTY } } });
    check("وما يتّسع يُحفظ كما كان", [fits.error, fits.writes.map(([name]) => name)], [null, ["Person.update", "Members.update"]]);
}

// ══ 3) ملفّا Excel ══
title("3) ملف اللاعبين: الصفّ الذي لا يتّسع اسمه لا يُضاف ويُذكر رقمه — ولا يُقصّ");
const SHEET = "mutation ($file: Upload!, $teamId: ID!) { uploadPlayersSheet(file: $file, teamId: $teamId) { created failed tooLong tooLongRows numberOfPersonRefused } }";
const book = (rows) => {
    const workbook = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(rows), "1");
    return xlsx.write(workbook, { type: "buffer", bookType: "xlsx" });
};
{
    const split = book([
        ["الاسم الأول", "الاسم الثاني", "الاسم الثالث", "القبيلة", "الرقم المدني"],
        ["سالم", "خالد", "ناصر", "الاختبار", "81000001"],
        ["سالم", "خالد", "ناصر", "قبيلةٌ اسمها أطول من عشرين", "81000002"],
    ]);
    const r = await as("manager-a", SHEET, { teamId: "a1", file: await server.upload("players.xlsx", split) });
    const created = r.writes.filter(([name]) => name === "Person.create").map(([, data]) => data.tribe);
    check("أعمدة الاسم: الصف 3 لا يُضاف، ويُقال لماذا", [r.error, r.data?.uploadPlayersSheet], [null, {
        created: 1, failed: 0, tooLong: 1,
        tooLongRows: ["الصف 3: «القبيلة» في الملف 26 حرفاً، وخانته 20 حرفاً على الأكثر — لم يُضف"],
        numberOfPersonRefused: 1,
    }]);
    check("ولا يُكتب اسمٌ مقصوص", created, ["الاختبار"]);

    const full = book([["الاسم", "الرقم المدني"], ["سالم بن خالد بن ناصر الاختبار", "81000003"], ["عبدالرحمنبنسالمبنعليالحارثي خالد", "81000004"]]);
    const f = await as("manager-a", SHEET, { teamId: "a1", file: await server.upload("players.xlsx", full) });
    check("عمود الاسم الكامل: الجزء الأطول من خانته كذلك", [f.data?.uploadPlayersSheet?.created, f.data?.uploadPlayersSheet?.tooLongRows],
        [1, ["الصف 3: «الاسم الأول» في الملف 27 حرفاً، وخانته 20 حرفاً على الأكثر — لم يُضف"]]);
}

title("3) ملف الأعضاء: الجديد لا يُضاف، والقائم يبقى اسمه — وكلاهما يُذكر");
{
    check("تقسيم الاسم لا يقصّ شيئاً", splitArabicName("عبدالرحمنبنسالمبنعليالحارثي خالد"), ["عبدالرحمنبنسالمبنعليالحارثي", "", "", "خالد"]);
    const plan = planMemberSheet({
        rows: [
            { line: 2, name: "سالم خالد ناصر الاختبار", card: "82000001" },
            { line: 3, name: "عبدالرحمنبنسالمبنعليالحارثي خالد", card: "82000002" },
            { line: 4, name: "عبدالرحمنبنسالمبنعليالحارثي قائم", card: "82000003", phone: "91112222" },
        ],
        members: [{ id: "m-1", first_name: "عضو", second_name: "", third_name: "", tribe: "قائم", card_number: "82000003", membership_number: "7", status: "accepted" }],
    });
    check("الجديد ذو الاسم الطويل لا يُضاف", [plan.create.map((c) => c.line), plan.issues.filter((i) => i.skipped).map((i) => [i.line, i.message])],
        [[2], [[3, "«الاسم الأول» في الملف 27 حرفاً، وخانته 20 حرفاً على الأكثر — صحّح الاسم في الملف ثم ارفعه"]]]);
    check("والقائم يُحدَّث هاتفه ويبقى اسمه، مع ملاحظة", [plan.update.map((u) => [u.line, u.changes]), plan.issues.filter((i) => !i.skipped).map((i) => [i.line, i.message])],
        [[[4, { phone: "91112222" }]], [[4, "«الاسم الأول» في الملف 27 حرفاً، وخانته 20 حرفاً على الأكثر — بقي الاسم كما هو"]]]);
}

done();
