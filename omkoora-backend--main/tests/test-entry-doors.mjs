// أبواب إدخال اللاعبين والأعضاء والجهاز الفني والانتقالات — ما قد يسبب مشاكل (2026-12-30):
//
//   أ) بياناتٌ شخصية تُطبع في سجلّ الخادم (logs/combined.log وpm2): رقم مدني، هاتف، اسم، ملف بطاقة.
//   ب) إضافةٌ من عدّة خطوات بلا معاملة تترك سجلاً ناقصاً: شخصٌ بلا دور، أو شخصٌ بدورين.
//   ج) تاريخ ميلادٍ في المستقبل يُحفظ — ويُرفض الآن دون أن يمنع تعديل سجلٍّ قديم لم يُلمس تاريخه.
//
// كل حالةٍ هنا تفشل على main قبل الإصلاح.
//
//   node tests/test-entry-doors.mjs

import sequelize from "sequelize";
import { inspect } from "node:util";
import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const { default: DB } = await import("../src/Config/DBContact.mjs");
// رقم الاستمارة (meeting_counters) لتسجيل العضو — عدّادٌ في الذاكرة.
let serial = 0;
DB.query = async (sql) => {
    if (/INSERT INTO meeting_counters/.test(sql)) { serial += 1; return []; }
    if (/LAST_INSERT_ID/.test(sql)) return [{ serial }];
    throw new Error(`unexpected query: ${sql}`);
};

const SECRET = { card: "70013579", phone: "93571357", name: "مسعودالتجريبي" };
const { check, title, done, contextOf, seed } = accessWorld(server, () => ({
    Person: [
        { id: "p-secret", first_name: SECRET.name, second_name: "س", card_number: SECRET.card, phone: SECRET.phone, date_birth: "2008-01-01" },
        { id: "p-tech-old", first_name: "فني", second_name: "قائم", card_number: "70024680", phone: "92468024", date_birth: "1980-01-01" },
        // سجلٌّ قديم تاريخه في المستقبل (قبل هذا الإصلاح): يُعدَّل هاتفه دون أن يُرفض.
        { id: "p-future-old", first_name: "قديم", second_name: "مستقبل", card_number: "70011111", phone: "91111110", date_birth: "2099-01-01" },
        { id: "p-member-future", first_name: "عضو", second_name: "مستقبل", card_number: "70011112", phone: "91111112", date_birth: "2099-01-01" },
    ],
    Members: [{ id: "m-future", id_team: "a1", id_person: "p-member-future", occupation: "عضو", membership_date: "2026-01-01" }],
    Players: [
        { id: "pl-secret", id_team: "a1", id_person: "p-secret", status: "accepted" },
        { id: "pl-future-old", id_team: "a1", id_person: "p-future-old", status: "accepted", job: "طالب" },
    ],
    TechnicalApparatus: [{ id: "te-old", id_team: "a1", id_person: "p-tech-old", status: "accepted", membership_date: "2026-01-01" }],
    Permission: [{ id: "perm-x", id_user: "u-coach-a1", members: "1" }],
    Match: [{ id: "ma", id_league: "la", id_user: "u-official", code: "TESTCODE", date: "2026-01-01" }],
    Assembly: [{ id: "as-a1", id_club: "club-a", first_name: "عضو", second_name: "قائم", tribe: "الاختبار", card_number: "70000001", status: "accepted", id_team: "a1", date_birth: "1990-01-01" }],
    RequestFlow: [], RequestFlowEvent: [], RequestPayment: [], Attachment: [], Notification: [], EForm: [], SignatureGrant: [],
}));

// ── ما يُطبع: console.* ومخرجات logger (winston يكتب إلى stdout/stderr) ──
const printed = [];
const capture = async (run) => {
    const keep = { log: console.log, error: console.error, warn: console.warn, info: console.info, out: process.stdout.write, err: process.stderr.write };
    // كما يطبعه console: الكائن بـ util.inspect (ومعه sql وparameters في خطأ Sequelize).
    const grab = (...args) => { printed.push(args.map((a) => (typeof a === "string" ? a : inspect(a, { depth: 6 }))).join(" ")); };
    console.log = grab; console.error = grab; console.warn = grab; console.info = grab;
    process.stdout.write = (chunk, ...rest) => { printed.push(String(chunk)); return true; };
    process.stderr.write = (chunk, ...rest) => { printed.push(String(chunk)); return true; };
    printed.length = 0;
    try { return await run(); } finally {
        Object.assign(console, { log: keep.log, error: keep.error, warn: keep.warn, info: keep.info });
        process.stdout.write = keep.out; process.stderr.write = keep.err;
        await new Promise((resolve) => setTimeout(resolve, 20));      // ما يكتبه winston بعد الوعد
    }
};
const leaked = (...secrets) => secrets.filter((secret) => printed.some((line) => line.includes(secret)));
const ask = (who, source, variables) => server.ask(contextOf(`u-${who}`), source, variables);
const dbFailure = (parameters) => Object.assign(new sequelize.DatabaseError(Object.assign(new Error("Lock wait timeout exceeded"), { sql: "INSERT INTO x VALUES (?)" })), { parameters });

const CREATE_PLAYER = "mutation($c: contentPlayer!){ createPlayer(content: $c){ id } }";
const playerInput = async (over = {}, files = {}) => ({
    c: {
        id_team: "a1", activity: "قدم", player_center: "مهاجم", job: "طالب",
        person: { first_name: "جديد", second_name: "اسم", third_name: "", tribe: "الاختبار", card_number: "70055555", phone: "95555555", date_birth: "2010-01-01", ...over },
        nationalID: await server.upload(files.front || "id.png"), nationalIDBack: await server.upload(files.back || "back.png"),
        ...(files.parent ? { parentApproval: await server.upload(files.parent) } : {}),
    },
});
const CREATE_TECH = "mutation($c: contentTechnicalApparatus!){ createTechnicalApparatus(content: $c){ id } }";
const techInput = async (over = {}, extra = {}) => ({
    c: { occupation: "مدرب", id_team: "a1", membership_date: "2026-01-01", person: { first_name: "فني", second_name: "جديد", third_name: "", tribe: "الاختبار", card_number: "70066666", phone: "96666666", date_birth: "1985-01-01", ...over }, ...extra },
});
const counts = () => ({ people: server.rows("Person").length, players: server.rows("Players").length, techs: server.rows("TechnicalApparatus").length });

// ══ أ) بياناتٌ شخصية في السجلّ ══
title("أ) لا رقم مدني ولا هاتف ولا اسم ولا ملف بطاقة في سجلّ الخادم");
{
    server.load(seed());
    await capture(() => ask("owner", "mutation { deletePermission(id: \"p-secret\") { status } }"));
    check("deletePermission لا يطبع الشخص (Permission.mjs)", leaked(SECRET.card, SECRET.phone, SECRET.name), []);

    server.load(seed());
    await capture(() => ask("owner", "mutation($c: UpdateMatchInput!){ updateMatch(id: \"ma\", content: $c){ status } }", { c: { note: `ملاحظة عن ${SECRET.name} ${SECRET.phone}` } }));
    check("updateMatch لا يطبع ما أُرسل (League.mjs)", leaked(SECRET.name, SECRET.phone), []);

    server.load(seed());
    await capture(async () => ask("coach-a1", CREATE_PLAYER, await playerInput({}, { front: `card-${SECRET.card}.png` })));
    check("createPlayer لا يطبع ملف البطاقة (Players.mjs)", leaked(SECRET.card), []);

    server.load(seed());
    const realPlayer = server.models.Players.create;
    server.models.Players.create = async () => { throw dbFailure(["95555555", "70055555"]); };
    await capture(async () => ask("coach-a1", CREATE_PLAYER, await playerInput()));
    server.models.Players.create = realPlayer;
    check("وفشل قاعدة البيانات لا يطبع قيم الصفّ (console.error(error))", leaked("95555555", "70055555"), []);

    server.load(seed());
    const realTech = server.models.TechnicalApparatus.create;
    server.models.TechnicalApparatus.create = async () => { throw dbFailure(["96666666", "70066666"]); };
    await capture(async () => ask("coach-a1", CREATE_TECH, await techInput()));
    server.models.TechnicalApparatus.create = realTech;
    check("createTechnicalApparatus: فشل القاعدة لا يطبع قيم الصفّ (TechnicalApparatus.mjs)", leaked("96666666", "70066666"), []);

    // طلب إعارة: الإشعار يبني اسم اللاعب ويطبعه (Notification.getPName).
    server.load(seed());
    const realFind = server.models.Players.findByPk;
    server.models.Players.findByPk = async (id, options) => {
        const found = await realFind(id, options);
        if (found && options?.include && id === "pl-secret") found.person = server.row("Person", "p-secret");
        return found;
    };
    await capture(() => ask("coach-a1", "mutation($c: contentTransfer!){ createTransfer(content: $c){ id } }", {
        c: { status: "waiting", type: "internal", id_player: "pl-secret", id_team_from: "a1", id_team_to: "b1", transition_type: "loan", date_start: "2026-01-01", date_end: "2026-02-01" },
    }));
    server.models.Players.findByPk = realFind;
    check("طلب الإعارة لا يطبع اسم اللاعب (Notification.mjs)", leaked(SECRET.name), []);

    check("createListPlayer — لا شاشة تستعملها، وكانت تطبع الملف كله — حُذفت",
        server.schema.getMutationType().getFields().createListPlayer === undefined, true);
}

// ══ ب) إضافةٌ لا تترك سجلاً ناقصاً ══
title("ب) createPlayer: كل شيء أو لا شيء");
{
    server.load(seed());
    let before = counts();
    let r = await ask("coach-a1", CREATE_PLAYER, await playerInput({}, { front: "id.pdf" }));
    check("صورة بطاقة ليست صورة: يُرفض قبل أن يُكتب شخصٌ أو لاعب", [r.error?.code, counts()], ["NATIONAL_ID_NOT_IMAGE", before]);

    server.load(seed());
    r = await ask("coach-a1", CREATE_PLAYER, await playerInput({}, { parent: "approval.png" }));
    check("وموافقة وليّ الأمر ليست PDF: كذلك", [r.error?.code, counts()], ["PARENT_APPROVAL_NOT_PDF", before]);

    server.load(seed());
    const real = server.models.Players.create;
    server.models.Players.create = async () => { throw dbFailure([]); };
    r = await ask("coach-a1", CREATE_PLAYER, await playerInput());
    server.models.Players.create = real;
    check("وفشل حفظ اللاعب لا يترك شخصاً بلا دور", [Boolean(r.error), counts()], [true, before]);

    server.load(seed());
    r = await ask("coach-a1", CREATE_PLAYER, await playerInput());
    const made = server.rows("Players").find((p) => p.id === r.data?.createPlayer?.id);
    check("والسليم يُحفظ ومعه ملفا البطاقة", [r.error, Boolean(made?.nationalID), Boolean(made?.nationalIDBack), counts().people - before.people], [null, true, true, 1]);
}

title("ب) createTechnicalApparatus: كل شيء أو لا شيء، ولا شخصٌ ثانٍ بالرقم نفسه");
{
    server.load(seed());
    const before = counts();
    let r = await ask("coach-a1", CREATE_TECH, await techInput({}, { testimony_experience: await server.upload("cv.docx") }));
    check("شهادة الخبرة ليست PDF: يُرفض قبل أن يُكتب الشخص", [Boolean(r.error), counts()], [true, before]);

    server.load(seed());
    const real = server.models.TechnicalApparatus.create;
    server.models.TechnicalApparatus.create = async () => { throw dbFailure([]); };
    r = await ask("coach-a1", CREATE_TECH, await techInput());
    server.models.TechnicalApparatus.create = real;
    check("وفشل حفظ الجهاز الفني لا يترك شخصاً بلا دور", [Boolean(r.error), counts()], [true, before]);

    server.load(seed());
    r = await ask("coach-a1", CREATE_TECH, await techInput({ card_number: "70024680", phone: "90000001" }));
    check("رقمٌ مدني مسجَّل بهاتفٍ آخر: لا يُنشأ شخصٌ ثانٍ بالرقم نفسه",
        [r.error?.code, server.rows("Person").filter((p) => p.card_number === "70024680").length], ["CARD_NUMBER_ALREADY_EXISTS", 1]);
}

title("ب) createMember: الشخص والعضو معاً");
const CREATE_MEMBER = "mutation($c: contentMember!){ createMember(content: $c){ id } }";
const memberInput = (over = {}) => ({
    c: { occupation: "عضو", classification: "عضو", id_team: "a1", membership_date: "2026-01-01",
        person: { first_name: "عضو", second_name: "جديد", third_name: "", tribe: "الاختبار", card_number: "70077777", phone: "97777777", date_birth: "1990-01-01", ...over } },
});
{
    server.load(seed());
    const before = server.rows("Person").length;
    const real = server.models.Members.create;
    server.models.Members.create = async () => { throw dbFailure([]); };
    const r = await ask("coach-a1", CREATE_MEMBER, memberInput());
    server.models.Members.create = real;
    check("فشل حفظ العضو لا يترك شخصاً بلا دور (Members.mjs)", [Boolean(r.error), server.rows("Person").length], [true, before]);
    server.load(seed());
    const ok = await ask("coach-a1", CREATE_MEMBER, memberInput());
    check("والسليم يُحفظ شخصاً وعضواً", [ok.error, server.rows("Members").filter((m) => m.id_person === server.rows("Person").find((p) => p.card_number === "70077777")?.id).length], [null, 1]);
}

title("ب) التحويل بين لاعب وجهاز فني: لا يبقى الشخص بدورين");
{
    server.load(seed());
    const realDestroy = server.models.Players.destroy;
    server.models.Players.destroy = async () => { throw dbFailure([]); };
    let r = await ask("manager-a", "mutation { convertPlayerToTechnical(idPlayer: \"pl-secret\", classification: \"مدرب\", membership_date: \"2026-01-01\", membership_date_end: \"2027-01-01\") { id } }");
    server.models.Players.destroy = realDestroy;
    check("لاعب → جهاز فني: فشل حذف سجلّ اللاعب لا يترك سجلّ الجهاز الفني",
        [Boolean(r.error), server.rows("TechnicalApparatus").filter((t) => t.id_person === "p-secret").length, Boolean(server.row("Players", "pl-secret")?.deletedAt)], [true, 0, false]);

    server.load(seed());
    const realTechDestroy = server.models.TechnicalApparatus.destroy;
    server.models.TechnicalApparatus.destroy = async () => { throw dbFailure([]); };
    r = await ask("manager-a", "mutation { convertTechnicalToPlayer(idTechnical: \"te-old\", activity: \"قدم\", player_center: \"مهاجم\", class: \"أ\") { id } }");
    server.models.TechnicalApparatus.destroy = realTechDestroy;
    check("جهاز فني → لاعب: كذلك",
        [Boolean(r.error), server.rows("Players").filter((p) => p.id_person === "p-tech-old").length, Boolean(server.row("TechnicalApparatus", "te-old")?.deletedAt)], [true, 0, false]);
}

// ══ ج) تاريخ ميلادٍ في المستقبل ══
title("ج) تاريخ ميلادٍ في المستقبل يُرفض برسالة عربية — والسجلّ القديم الذي لم يُلمس تاريخه يُعدَّل");
const FUTURE = "2099-01-01";
const FUTURE_MESSAGE = "تاريخ الميلاد في المستقبل — اختر تاريخ الميلاد الصحيح ثم احفظ";
{
    const refused = (r) => [r.error?.code, r.error?.message, r.writes];
    const NO = ["BIRTH_DATE_IN_FUTURE", FUTURE_MESSAGE, []];
    server.load(seed());
    check("createPlayer", refused(await ask("coach-a1", CREATE_PLAYER, await playerInput({ date_birth: FUTURE }))), NO);
    server.load(seed());
    const UPDATE_PLAYER = "mutation($c: contentPlayer!){ updatePlayer(id: \"pl-secret\", idPerson: \"p-secret\", content: $c){ status } }";
    check("updatePlayer: تاريخٌ جديد في المستقبل", refused(await ask("manager-a", UPDATE_PLAYER, { c: { person: { date_birth: FUTURE } } })), NO);
    server.load(seed());
    const old = await ask("manager-a", "mutation($c: contentPlayer!){ updatePlayer(id: \"pl-future-old\", idPerson: \"p-future-old\", content: $c){ status } }",
        { c: { person: { date_birth: FUTURE, phone: "91111119" } } });
    check("updatePlayer: سجلٌّ قديم تاريخه في المستقبل لم يُلمس — يُحفظ هاتفه", [old.error, server.row("Person", "p-future-old").phone], [null, "91111119"]);

    server.load(seed());
    check("createTechnicalApparatus", refused(await ask("coach-a1", CREATE_TECH, await techInput({ date_birth: FUTURE }))), NO);
    server.load(seed());
    check("updateTechnicalApparatus", refused(await ask("manager-a", "mutation($c: contentTechnicalApparatus!){ updateTechnicalApparatus(id: \"te-old\", idPerson: \"p-tech-old\", content: $c){ status } }",
        { c: { person: { date_birth: FUTURE } } })), NO);

    server.load(seed());
    check("registerMember", refused(await ask("coach-a1", "mutation($c: contentAssembly!){ registerMember(content: $c){ id } }", {
        c: { first_name: "عضو", second_name: "جديد", tribe: "الاختبار", phone: "90001111", date_birth: FUTURE, card_number: "72990001", membership_form: await server.upload("form.pdf") },
    })), NO);
    server.load(seed());
    check("createAssembly", refused(await ask("manager-a", "mutation($c: contentAssembly!){ createAssembly(content: $c){ id } }",
        { c: { first_name: "عضو", second_name: "جديد", tribe: "الاختبار", card_number: "70000019", date_birth: FUTURE, id_club: "club-a" } })), NO);
    server.load(seed());
    check("updateAssembly", refused(await ask("manager-a", "mutation($c: contentAssembly!){ updateAssembly(id: \"as-a1\", content: $c){ status } }",
        { c: { date_birth: FUTURE } })), NO);
    server.load(seed());
    check("createTeamWithAdmin (مدير الفريق)", refused(await ask("manager-a", "mutation($t: contentTeam!, $m: contentTeamManager!){ createTeamWithAdmin(team: $t, manager: $m){ id } }",
        { t: { name: "فريقٌ جديد", id_club: "club-a" }, m: { email: "new@x.test", password: "pw", person: { first_name: "مدير", second_name: "جديد", tribe: "الاختبار", phone: "90002222", date_birth: FUTURE } } })), NO);

    server.load(seed());
    check("createMember", refused(await ask("coach-a1", CREATE_MEMBER, memberInput({ date_birth: FUTURE }))), NO);
    server.load(seed());
    check("updateMember", refused(await ask("manager-a", "mutation($c: contentMember!){ updateMember(id: \"m-member-a1\", idPerson: \"member-a1\", content: $c){ status } }",
        { c: { person: { date_birth: FUTURE } } })), NO);
    server.load(seed());
    const oldMember = await ask("manager-a", "mutation($c: contentMember!){ updateMember(id: \"m-future\", idPerson: \"p-member-future\", content: $c){ status } }",
        { c: { person: { date_birth: FUTURE, phone: "91111113" } } });
    check("updateMember: سجلٌّ قديم لم يُلمس تاريخه — يُحفظ هاتفه", [oldMember.error, server.row("Person", "p-member-future").phone], [null, "91111113"]);
    server.load(seed());
    check("createAdminMember (مدير فريق)", refused(await ask("manager-a", "mutation($c: contentAdminMember!){ createAdminMember(content: $c){ id } }",
        { c: { occupation: "مدير الفريق", id_team: "a1", membership_date: "2026-01-01", user: { email: "new@x.test", password: "pw", role: "3",
            person: { first_name: "مدير", second_name: "جديد", tribe: "الاختبار", card_number: "70088888", phone: "98888888", date_birth: FUTURE } } } })), NO);
    server.load(seed());
    check("updateAdminMember", refused(await ask("manager-a", "mutation($c: contentAdminMember!){ updateAdminMember(id: \"m-coach-a1\", idPerson: \"coach-a1\", content: $c){ status } }",
        { c: { occupation: "مدير", user: { person: { date_birth: FUTURE } } } })), NO);

    server.load(seed());
    const ok = await ask("coach-a1", CREATE_PLAYER, await playerInput({ date_birth: "2010-05-05" }));
    check("وتاريخٌ في الماضي يُحفظ كما كان", [ok.error, server.rows("Person").find((p) => p.card_number === "70055555")?.date_birth], [null, "2010-05-05"]);
}

done();
