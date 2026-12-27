// صلاحيات الاجتماعات بحسب اللجنة ونوع الاجتماع (وثيقة الاجتماعات، القسم 16، 2026-12-28).
//
//   0) قراءة النطاق ومطابقته: NULL وحده «كل الاجتماعات»، والفارغ والتالف لا شيء.
//   1) الافتراضي لا يغيّر شيئاً: ما يراه السائلون الثمانية عشر بلا نطاق = لقطة ما قبل النطاق
//      (tests/fixtures/meeting-access-baseline.json، من origin/main ‏7a05e97 قبل هذا التغيير).
//   2) المقيَّد يرى نطاقه وحده، في الاستعلام نفسه: القوائم والعدّادات والمحاضر والقرارات ومحاضر
//      الفرق — والمدعوّ ورئيس النادي كما هما، والاجتماع القديم بلا نوعٍ لا يراه المقيَّد.
//   3) الكتابة في النطاق وحده: الإنشاء، والنقل بالتعديل، والسجلّ القديم، والأنواع، والاعتماد،
//      وتحويل القرار إلى مراسلة — وباب «اجتماع جديد» بالسائلين الثمانية عشر.
//   4) الإشعارات لمن يرى الاجتماع وحده: لا موجز النادي العام، ولا يتكرر، ولا يضيع.
//   5) حفظ النطاق: قائمةٌ فارغة تُرفض، وحقلٌ لم يُرسَل لا يغيّر، ولا يتّسع من مانحٍ محدود.
//
//   node tests/test-meeting-scope.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";
import { meetingExtra, probeAll } from "./support/meetingProbe.mjs";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);

const server = await memoryServer();
const M = await load("src/Helpers/meetings.mjs");
const N = await load("src/Helpers/meetingNotify.mjs");
const { SocketServer } = await load("src/Socket/initSocketServer.mjs");
const { linkableDecision } = await load("src/Graphql/Resolvers/MeetingDecision.mjs");
const { sendDecisionNotices } = await load("src/Schedule/decisionReminders.mjs");
const { default: DB } = await load("src/Config/DBContact.mjs");
const baseline = JSON.parse(fs.readFileSync(path.join(backend, "tests/fixtures/meeting-access-baseline.json"), "utf8"));

// عدّاد أرقام الاجتماعات (meeting_counters) في الذاكرة.
const counters = new Map();
let lastSerial = 0;
DB.query = async (sql, { replacements } = {}) => {
    if (/INSERT INTO meeting_counters/.test(sql)) {
        const key = replacements.join("|");
        lastSerial = (counters.get(key) || 0) + 1;
        counters.set(key, lastSerial);
        return [];
    }
    if (/LAST_INSERT_ID/.test(sql)) return [{ serial: lastSerial }];
    throw new Error(`unexpected query: ${sql}`);
};

/** عالم الاجتماعات بنطاقاتٍ لبعض الحسابات، وصفوفٍ تُضاف. */
const worldWith = (scopes = {}, add = {}) => accessWorld(server, (rows) => {
    const out = meetingExtra(scopes)(rows);
    for (const [table, list] of Object.entries(add)) {
        out[table] = [...(out[table] || []).filter((row) => !list.some((one) => one.id === row.id)), ...list];
    }
    return out;
});
const { check, title, done } = worldWith();

/** الباب بالسائلين الثمانية عشر (كما في accessWorld)، بعدّاد هذا الملف: لكل عالمٍ عدّاده. */
const door = async (world, label, source, variables, allowed) => {
    title(label);
    for (const [who, name] of Object.entries(world.WHO)) {
        const { data, error, writes } = await world.as(who, source, variables);
        const answer = data && Object.values(data)[0];
        const refused = Boolean(error) || answer?.ok === false;
        if (allowed.includes(who)) check(`${label}: يمرّ ${name}`, [error, refused, writes.length > 0], [null, false, true]);
        else check(`${label}: يُرفض ${name} ولا يُكتب شيء`, [refused, writes], [true, []]);
    }
};

const ids = (list) => (list || []).map((row) => row.id).sort();
const seen = async (world, who) => {
    const ask = async (source, variables) => world.as(who, source, variables);
    const view = async (id) => {
        const { data, error } = await ask(`query($id: ID){ meeting(id: $id){ id permissions { canEdit canDelete } } }`, { id });
        return error ? `✗ ${error.code}` : data.meeting.permissions;
    };
    const list = (await ask(`{ meetings(filter: {}) { total items { id } } }`)).data?.meetings;
    const dash = (await ask(`{ meetingDashboard { total canView canCreate canManageTypes } }`)).data?.meetingDashboard;
    const minutes = (await ask(`{ meetingMinutesList(filter: {}) { total items { id } } }`)).data?.meetingMinutesList;
    const decisions = (await ask(`{ meetingDecisions(filter: {}) { total items { id } } }`)).data?.meetingDecisions;
    const team = await ask(`{ teamMinutesList(filter: {}) { total items { id } } }`);
    return {
        list: ids(list?.items), total: list?.total, dash,
        minutes: ids(minutes?.items), decisions: ids(decisions?.items),
        team: team.error ? `✗ ${team.error.code}` : ids(team.data.teamMinutesList.items),
        board: await view("mt-board"), fin: await view("mt-fin"), legacy: await view("mt-legacy"),
    };
};

// ══ 0) قراءة النطاق ══

title("0) قراءة النطاق ومطابقته");
const scope = (text) => M.parseMeetingScope(text);
const asList = (parsed) => (parsed ? { types: [...parsed.types], committees: [...parsed.committees], all: parsed.allCommittees } : null);
check("NULL وحده «كل الاجتماعات»", [asList(scope(null)), asList(scope(undefined))], [null, null]);
check("والنصّ الفارغ والتالف لا شيء — لا يتّسع بالخطأ", [asList(scope("")), asList(scope("  ,, ")), asList(scope("أي شيء;drop")), asList(scope("type:"))],
    Array(4).fill({ types: [], committees: [], all: false }));
check("والقائمة تُقرأ بما يُفهم منها", asList(scope("type:t-board, committee:c-fin,committees:all,garbage")),
    { types: ["t-board"], committees: ["c-fin"], all: true });
const committeeTypes = new Set(["t-committee"]);
const meet = (over) => ({ id_meeting_type: null, id_committee: null, ...over });
const inScope = (text, meeting) => M.meetingInScope(meeting, scope(text), committeeTypes);
check("اجتماع اللجنة يطابق بلجنته وحدها، لا بنوعه", [
    inScope("committee:c-fin", meet({ id_meeting_type: "t-committee", id_committee: "c-fin" })),
    inScope("committee:c-fin", meet({ id_meeting_type: "t-committee", id_committee: "c-sport" })),
    inScope("type:t-committee", meet({ id_meeting_type: "t-committee", id_committee: "c-fin" })),
    inScope("committees:all", meet({ id_meeting_type: "t-committee", id_committee: "c-sport" })),
], [true, false, false, true]);
check("واجتماع لجنةٍ بلا لجنةٍ مختارة لـ«كل اللجان» وحدها", [
    inScope("committees:all", meet({ id_meeting_type: "t-committee" })), inScope("committee:c-fin", meet({ id_meeting_type: "t-committee" })),
], [true, false]);
check("والنوع بنوعه، والقديم بلا نوعٍ ولا لجنة لا يطابق نطاقاً", [
    inScope("type:t-board", meet({ id_meeting_type: "t-board" })), inScope("type:t-board", meet({ id_meeting_type: "t-general" })),
    inScope("type:t-board,committees:all", meet({})), M.meetingInScope(meet({}), null, committeeTypes),
], [true, false, false, true]);
check("ولجنةٌ أو نوعٌ حُذف لا يجعل صاحبه بلا قيد", inScope("committee:gone,type:gone", meet({ id_meeting_type: "t-board" })), false);

// ══ 1) الافتراضي ══

title("1) الافتراضي لا يغيّر شيئاً: ما يراه الثمانية عشر = ما قبل النطاق");
check("بلا نطاق (العمود NULL)", await probeAll(worldWith()), baseline);
check("وnull صريحاً لكل حسابٍ له صلاحيات", await probeAll(worldWith({ "u-helper-a": null, "u-helper-a1": null, "u-manager-b": null, "u-lost-club": null })), baseline);

// ══ 2) القراءة في النطاق ══

title("2) المقيَّد يرى نطاقه وحده، في الاستعلام نفسه");
let s = await seen(worldWith({ "u-helper-a": "committee:c-fin" }), "helper-a");
check("لجنة المالية: قائمته وعدّاده اجتماعها وحده", [s.list, s.total, s.dash.total], [["mt-fin"], 1, 1]);
check("ولا محضر المجلس ولا قراراته ولا محاضر الفرق الإدارية", [s.minutes, s.decisions, s.team], [[], [], []]);
check("واجتماع المجلس والقديم لا يُفتحان، واجتماع لجنته يُدار", [s.board, s.legacy, s.fin], ["✗ NOT_FOUND", "✗ NOT_FOUND", { canEdit: true, canDelete: true }]);
check("ولا يدير أنواع اجتماعات النادي (إعدادٌ عام)", [s.dash.canCreate, s.dash.canManageTypes], [true, false]);

s = await seen(worldWith({ "u-helper-a": "type:t-board" }), "helper-a");
check("مجلس الإدارة: اجتماعه ومحضره", [s.list, s.minutes, s.board.canDelete, s.fin], [["mt-board"], ["mm-board"], true, "✗ NOT_FOUND"]);
s = await seen(worldWith({ "u-helper-a": "type:t-general" }), "helper-a");
check("الجمعية العمومية: اجتماعها ومحضرها وقرارها", [s.list, s.minutes, s.decisions], [["mt-gen"], ["mm-gen"], ["md-gen"]]);
s = await seen(worldWith({ "u-helper-a": "committees:all" }), "helper-a");
check("كل اللجان", s.list, ["mt-fin", "mt-sport"]);
s = await seen(worldWith({ "u-helper-a": "type:t-admin" }), "helper-a");
check("والاجتماعات الإدارية: محاضر الفرق الإدارية الواردة وعدّادها", s.team, ["sub-team"]);
for (const [label, value] of [["نصٌّ فارغ", ""], ["تالف", "#$%"], ["لجنةٌ حُذفت", "committee:gone"]]) {
    s = await seen(worldWith({ "u-helper-a": value }), "helper-a");
    check(`${label}: لا شيء من باب الرموز`, [s.list, s.total, s.minutes, s.decisions, s.team, s.board], [[], 0, [], [], [], "✗ NOT_FOUND"]);
}

const invited = { id: "pp-helper", id_meeting: "mt-board", role: "member", source: "club_management", id_person: "helper-a", id_user: "u-helper-a", name: "helper-a", invited_at: "2026-12-01", response: "pending", sort_order: 2 };
const invitedWorld = worldWith({ "u-helper-a": "committee:c-sport" }, { MeetingParticipant: [invited] });
s = await seen(invitedWorld, "helper-a");
check("المدعوّ يرى اجتماعه خارج نطاقه، ولا يديره", [s.board, s.list], [{ canEdit: false, canDelete: false }, ["mt-sport"]]);
const mine = await invitedWorld.as("helper-a", `{ myMeetingInvitations { id } }`);
check("وفي «دعواتي»", ids(mine.data?.myMeetingInvitations), ["mt-board"]);
s = await seen(worldWith({}, { Permission: [{ id: "perm-manager-a", id_user: "u-manager-a", meeting: "", meeting_scope: "committee:c-fin" }] }), "manager-a");
check("ورئيس النادي بلا قيد ولو كُتب له نطاق", s.list, ["mt-board", "mt-fin", "mt-gen", "mt-legacy", "mt-sport"]);
s = await seen(worldWith({ "u-helper-a1": "type:t-board" }), "helper-a1");
check("وحساب الفريق المقيَّد بنوعٍ آخر لا يرى اجتماع فريقه، ويرى ما دُعي إليه", [s.list, s.fin], [[], { canEdit: false, canDelete: false }]);
s = await seen(worldWith({ "u-helper-a1": "type:t-admin" }), "helper-a1");
check("وبنوع اجتماعه يراه", s.list, ["mt-team"]);

// ══ 3) الكتابة في النطاق ══

title("3) الكتابة في النطاق وحده");
const SCHEDULE = `mutation($input: MeetingInput!){ scheduleMeeting(input: $input){ id } }`;
const input = (over = {}) => ({
    title: "اجتماعٌ جديد", id_meeting_type: "t-committee", id_committee: "c-fin", meeting_date: "2099-02-01", start_time: "18:00",
    mode: "in_person", location: "مقر النادي", participants: [{ role: "chair", source: "guest", name: "رئيس ضيف" }], ...over,
});
const scoped = worldWith({ "u-helper-a": "committee:c-fin" });
let r = await scoped.as("helper-a", SCHEDULE, { input: input() });
check("اجتماعٌ في لجنته يُنشأ", [r.error, Boolean(r.data?.scheduleMeeting?.id)], [null, true]);
r = await scoped.as("helper-a", SCHEDULE, { input: input({ id_committee: "c-sport" }) });
check("وفي لجنةٍ أخرى يُرفض ولا يُكتب", [r.error?.code, r.writes.length], ["OUT_OF_SCOPE", 0]);
r = await scoped.as("helper-a", SCHEDULE, { input: input({ id_meeting_type: "t-board", id_committee: null }) });
check("وفي المجلس يُرفض", r.error?.code, "OUT_OF_SCOPE");
r = await scoped.as("helper-a", `mutation{ createMeeting(content: { subject: "سجل", names_attending: "—" }){ id } }`);
check("والسجلّ القديم بلا نوعٍ يُرفض للمقيَّد", r.error?.code, "OUT_OF_SCOPE");
const EDIT = `mutation($id: ID!, $input: MeetingInput!){ editMeeting(id: $id, input: $input){ id committee { id } } }`;
r = await scoped.as("helper-a", EDIT, { id: "mt-fin", input: input({ id_committee: "c-sport" }) });
check("ولا يُنقل اجتماع لجنته إلى لجنةٍ أخرى بالتعديل", [r.error?.code, r.writes.length], ["OUT_OF_SCOPE", 0]);
r = await scoped.as("helper-a", EDIT, { id: "mt-fin", input: input({ title: "اسمٌ أوضح" }) });
check("ويعدّله في لجنته", [r.error, r.data?.editMeeting?.committee?.id], [null, "c-fin"]);
r = await scoped.as("helper-a", `mutation{ approveMeetingMinutes(id: "mm-board", revision: 1){ id } }`);
check("ولا يعتمد محضر المجلس (ولا يراه)", r.error?.code, "NOT_FOUND");
r = await scoped.as("helper-a", `mutation{ saveMeetingType(name: "نوعٌ جديد"){ id } }`);
check("ولا يضيف نوعاً للنادي", [Boolean(r.error), r.writes.length], [true, 0]);
r = await worldWith().as("helper-a", `mutation{ saveMeetingType(name: "نوعٌ جديد"){ id } }`);
check("وغير المقيَّد يضيفه كما كان", [r.error, r.writes.length > 0], [null, true]);

const linkAs = async (world, who, id) => {
    server.load(world.seed());
    try { await linkableDecision(world.context(who), id); return "ok"; } catch (error) { return error?.extensions?.code || error.message; }
};
check("تحويل قرار الجمعية العمومية إلى مراسلة: لا يصل إليه المقيَّد بلجنة", await linkAs(scoped, "helper-a", "md-gen"), "NOT_FOUND");
check("ويصل إليه من نطاقه الجمعية العمومية", await linkAs(worldWith({ "u-helper-a": "type:t-general" }), "helper-a", "md-gen"), "ok");

// «اجتماع جديد» في لجنة المالية: مدير النادي ومشرفه المقيَّد بها، ورؤساء فرق النادي (لجانه
// متاحةٌ لاجتماعات فرقه كما كانت). ونادي ب والفرق الأخرى والسوبر أدمن لا.
await door(scoped, "scheduleMeeting في لجنة المالية (مشرف نادي أ مقيَّدٌ بها)", SCHEDULE, { input: input() },
    ["manager-a", "helper-a", "coach-a1", "coach-a2"]);
await door(worldWith({ "u-helper-a": "committee:c-sport" }), "scheduleMeeting في لجنة المالية (مشرف نادي أ مقيَّدٌ بغيرها)", SCHEDULE, { input: input() },
    ["manager-a", "coach-a1", "coach-a2"]);

// ══ 4) الإشعارات ══

title("4) الإشعارات لمن يرى الاجتماع وحده");
const bodies = (who) => server.rows("Notification").filter((row) => row.id_user === who).map((row) => row.body);
const feed = () => server.rows("Notification").filter((row) => row.id_club || row.id_team);
const meetingRow = (id) => server.models.Meeting.findByPk(id);

server.load(worldWith().seed());
let sent = await N.notifyMeetingViewers(await meetingRow("mt-fin"), "محضر لجنة المالية للمراجعة");
check("لجنة المالية: رئيس النادي ومن له «عرض» — بحسابه، لا موجز النادي", [sent, bodies("u-manager-a").length, bodies("u-helper-a").length, feed().length], [2, 1, 1, 0]);
server.load(worldWith({ "u-helper-a": "committee:c-sport" }).seed());
await N.notifyMeetingViewers(await meetingRow("mt-fin"), "محضر لجنة المالية للمراجعة");
check("والمقيَّد بلجنةٍ أخرى لا يصله", [bodies("u-manager-a").length, bodies("u-helper-a").length], [1, 0]);
server.load(worldWith().seed());
await N.notifyMeetingViewers(await meetingRow("mt-fin"), "تحديث", { except: N.exceptOf({ id_user: "u-manager-a", id_person: "manager-a" }) });
check("ولا يتكرر لمن أُبلغ في الحدث نفسه (رئيس الاجتماع وهو رئيس النادي)", [bodies("u-manager-a").length, bodies("u-helper-a").length], [0, 1]);
server.load({ ...worldWith().seed(), Meeting: [...worldWith().seed().Meeting, { id: "mt-orphan", scope_key: "team:no-team", id_team: "no-team", id_meeting_type: "t-admin", id_user_created: "u-coach-a1", status: "scheduled" }] });
sent = await N.notifyMeetingViewers(await meetingRow("mt-orphan"), "لا أحد يراه");
check("ولا يضيع: بلا حسابٍ مؤهَّل فإلى منشئ الاجتماع", [sent, bodies("u-coach-a1")], [1, ["لا أحد يراه"]]);

server.load(worldWith().seed());
await N.notifyMeetingViewers(await meetingRow("mt-fin"), "يظهر في الجرس");
const bell = await server.ask(worldWith().context("helper-a"), `{ allNotificationUser { body } allNotificationClub(idClub: "club-a") { body } }`);
check("ويظهر في جرس لوحته (allNotificationUser)، لا في موجز النادي", [bell.data?.allNotificationUser?.map((n) => n.body), bell.data?.allNotificationClub?.length],
    [["يظهر في الجرس"], 0]);

const emitted = [];
const fakeSocket = (idUser, name) => ({ data: { idUser }, emit: (event, payload) => emitted.push([name, event, payload.body]) });
const socketServer = Object.create(SocketServer.prototype);
socketServer.io = { fetchSockets: async () => [fakeSocket("u-helper-a", "لوحة المشرف"), fakeSocket("u-helper-a", "هاتفه"), fakeSocket("u-manager-a", "لوحة المدير")] };
await socketServer.sendToUser("u-helper-a", { body: "فوراً" });
check("والقناة الفورية: كل لوحات الحساب المفتوحة، لا غيرها", emitted, [["لوحة المشرف", "newNotification", "فوراً"], ["هاتفه", "newNotification", "فوراً"]]);

// محاضر الفرق إلى النادي، ومن النادي إلى الفريق.
const unsent = (scopes = {}) => { const w = worldWith(scopes); const rows = w.seed(); return { w, rows: { ...rows, MeetingMinutesSubmission: [] } }; };
let { w, rows } = unsent();
server.load(rows);
r = await server.ask(w.context("coach-a1"), `mutation{ sendMinutesToClub(id: "mm-team", idVersion: "mv-team"){ id } }`);
check("محضر فريقٍ إلى النادي: لحسابات النادي التي ترى المحاضر الواردة، لا موجزه", [r.error, bodies("u-manager-a").length, bodies("u-helper-a").length, feed().length], [null, 1, 1, 0]);
({ w, rows } = unsent({ "u-helper-a": "type:t-board" }));
server.load(rows);
await server.ask(w.context("coach-a1"), `mutation{ sendMinutesToClub(id: "mm-team", idVersion: "mv-team"){ id } }`);
check("والمقيَّد بنوعٍ آخر لا يصله", [bodies("u-manager-a").length, bodies("u-helper-a").length], [1, 0]);
server.load(worldWith().seed());
r = await server.ask(worldWith().context("manager-a"), `mutation{ returnTeamMinutes(id: "sub-team", note: "أكمل التوقيع"){ id } }`);
check("وقرار النادي يصل حسابات الفريق التي ترى الاجتماع، لا موجز الفريق", [r.error, bodies("u-coach-a1").length, bodies("u-helper-a1").length, feed().length], [null, 1, 1, 0]);

// تنبيه القرار المتأخر المجدول.
server.load({ ...worldWith().seed(), MeetingDecision: [{ ...worldWith().seed().MeetingDecision[0], due_date: "2026-01-10" }] });
await sendDecisionNotices(new Date("2026-12-28T06:00:00Z"));
check("والقرار المتأخر: للمسؤول ولمن يرى الاجتماع، لا موجز النادي", [
    server.rows("Notification").some((row) => row.id_person === "member-a1"), bodies("u-manager-a").length, bodies("u-helper-a").length, feed().length,
], [true, 1, 1, 0]);

// ══ 5) حفظ النطاق ══

title("5) حفظ النطاق في «الصلاحيات»");
const clerk = {
    Person: [{ id: "clerk-a", first_name: "موظف" }, { id: "clerk2-a", first_name: "موظف2" }],
    ClubManagement: [{ id: "cm-clerk-a", id_club: "club-a", id_person: "clerk-a", role: "2" }, { id: "cm-clerk2-a", id_club: "club-a", id_person: "clerk2-a", role: "2" }],
    User: [
        { id: "u-clerk-a", role: "2", id_person: "clerk-a", email: "clerk@x.test", password: "x", activation: true },
        { id: "u-clerk2-a", role: "2", id_person: "clerk2-a", email: "clerk2@x.test", password: "x", activation: true },
    ],
};
const UPDATE = `mutation($id: ID!, $content: contentPermission!){ updatePermission(id: $id, content: $content){ status } }`;
const CREATE = `mutation($content: contentPermission!){ createPermission(content: $content){ id meeting_scope } }`;
const stored = (id) => server.row("Permission", id)?.meeting_scope;
const save = async (world, who, id, meeting_scope, extra = {}) => {
    const out = await world.as(who, UPDATE, { id, content: { meeting: ["1", "2"], ...(meeting_scope === undefined ? {} : { meeting_scope }), ...extra } });
    return [out.error?.code || "ok", stored(id)];
};
const club = worldWith({ "u-helper-a": "committee:c-fin" }, { ...clerk, Permission: [{ id: "perm-clerk-a", id_user: "u-clerk-a", meeting: "1" }] });
check("قائمةٌ فارغة تُرفض برسالة", await save(club, "manager-a", "perm-helper-a", []), ["MEETING_SCOPE_EMPTY", "committee:c-fin"]);
check("و«كل الاجتماعات» تُحفظ NULL", await save(club, "manager-a", "perm-helper-a", ["all"]), ["ok", null]);
check("والأنواع واللجان مرتّبةً", await save(club, "manager-a", "perm-helper-a", ["type:t-board", "committee:c-fin"]), ["ok", "committee:c-fin,type:t-board"]);
check("ونوع «اجتماع لجنة» لا يُختار نوعاً", (await save(club, "manager-a", "perm-helper-a", ["type:t-committee"]))[0], "MEETING_SCOPE_INVALID");
check("ولا لجنةٌ من نادٍ آخر", (await save(club, "manager-a", "perm-helper-a", ["committee:c-b"]))[0], "MEETING_SCOPE_INVALID");
check("ولا ما لا يُفهم، ولا «الكل» مع غيره", [
    (await save(club, "manager-a", "perm-helper-a", ["committee:c-fin", "x"]))[0], (await save(club, "manager-a", "perm-helper-a", ["all", "type:t-board"]))[0],
], ["MEETING_SCOPE_INVALID", "MEETING_SCOPE_INVALID"]);
check("وحقلٌ لم يُرسَل (نافذةٌ قديمة) لا يمسّ النطاق", await save(club, "manager-a", "perm-helper-a", undefined), ["ok", "committee:c-fin"]);
check("والمانح المقيَّد لا يمنح «كل الاجتماعات» ولا لجنةً ليست له", [
    (await save(club, "helper-a", "perm-clerk-a", ["all"]))[0], (await save(club, "helper-a", "perm-clerk-a", ["committee:c-sport"]))[0],
], ["MEETING_SCOPE_WIDER", "MEETING_SCOPE_WIDER"]);
check("ويمنح من نطاقه", await save(club, "helper-a", "perm-clerk-a", ["committee:c-fin"]), ["ok", "committee:c-fin"]);
r = await club.as("helper-a", CREATE, { content: { id_user: "u-clerk2-a", meeting: ["1"] } });
check("وإنشاء صلاحياتٍ بلا الحقل من مانحٍ مقيَّد يرث نطاقه، لا «الكل»", [r.error, r.data?.createPermission?.meeting_scope], [null, ["committee:c-fin"]]);
r = await club.as("manager-a", `query{ permission(id: "perm-helper-a"){ meeting_scope } }`);
check("ويُقرأ النطاق قائمة", r.data?.permission?.meeting_scope, ["committee:c-fin"]);

const teamWorld = worldWith();
check("رئيس الفريق يمنح حساب فريقه أنواعاً", await save(teamWorld, "coach-a1", "perm-helper-a1", ["type:t-admin"]), ["ok", "type:t-admin"]);
check("ولا لجاناً — اللجان لاجتماعات النادي", (await save(teamWorld, "coach-a1", "perm-helper-a1", ["committee:c-fin"]))[0], "MEETING_SCOPE_INVALID");
check("ونادي ب لا يمسّ نطاق حسابٍ من نادي أ", (await save(club, "manager-b", "perm-helper-a", ["all"]))[0] !== "ok", true);

done();
