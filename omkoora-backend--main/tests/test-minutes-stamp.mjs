// الختم الرسمي على المحضر المعتمد (العميل، 2026-12-20) — من الـresolver نفسه.
//
// معتمِد المحضر (رئيس الاجتماع) يوقّع فيُضاف بجانب توقيعه ختم الجهة صاحبة الاجتماع إن
// خوّلته الختمَ فيها، وغيره يوقّع بلا ختم. ختم النادي لاجتماع النادي، وختم الفريق لاجتماع
// الفريق — ويصل مع محضر الفريق إلى ناديه. والمحضر يبقى بختمه يوم وُقّع ولو استُبدل الختم.
//
// بلا قاعدة بيانات: النماذج تُستبدل دوالّها بمخزنٍ في الذاكرة (كما في test-club-fee-claims.mjs)،
// والصور في خزنةٍ مؤقتة (SIGNATURES_DIR) تُمحى في آخره.
//
//   node tests/test-minutes-stamp.mjs

import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";

const vault = fs.mkdtempSync(path.join(os.tmpdir(), "minutes-stamp-"));
process.env.SIGNATURES_DIR = vault;

const { resolvers } = await import("../src/Graphql/Resolvers/MeetingMinutes.mjs");
const { resolvers: teamMinutes } = await import("../src/Graphql/Resolvers/TeamMinutes.mjs");
const {
    ClubManagement, Club, Meeting, MeetingAuditLog, MeetingMinutes, MeetingMinutesSignature, MeetingMinutesSubmission,
    MeetingMinutesVersion, MeetingParticipant, Members, Permission, Person, SignatureAsset, SignatureAuditLog,
    SignatureGrant, SignaturePin, Team,
} = await import("../src/Models/index.mjs");
const { default: DB } = await import("../src/Config/DBContact.mjs");
const MM = await import("../src/Helpers/meetingMinutes.mjs");
const { hashPin } = await import("../src/Helpers/signaturePin.mjs");
const { assetDataUrl } = await import("../src/Helpers/signatureVault.mjs");
const { default: sharp } = await import("sharp");

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const codeOf = async (fn) => {
    try { await fn(); return "OK"; } catch (error) { return error?.extensions?.code || error?.code || error?.message; }
};

// ── المخزن ──
const CLUB = "club-a";
const TEAM = "team-t";
const PIN = "382917";
let clock = Date.parse("2026-12-20T08:00:00Z");
const tick = () => new Date(clock += 1000);
const same = (a, b) => (a ?? null) === (b ?? null);
const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => same(row[key], value));

const assets = [];
const grants = [];
const signatures = [];
const signatureAudit = [];
const meetingAudit = [];

/** صورةٌ في الخزنة وصفّها — كما يكتبها uploadSignatureAsset. */
const putAsset = async (fields, color) => {
    const file = `${crypto.randomUUID()}.png`;
    const bytes = await sharp({ create: { width: 24, height: 24, channels: 4, background: color } }).png().toBuffer();
    fs.writeFileSync(path.join(vault, file), bytes);
    const row = { id: crypto.randomUUID(), file, id_club: null, id_team: null, id_user: null, deletedAt: null, createdAt: tick(), ...fields };
    assets.push(row);
    return row;
};
/** استبدال صورة الجهة: حذفٌ ليّن للقديمة وصفٌّ جديد (uploadSignatureAsset). */
const replaceAsset = async (where, color) => {
    for (const row of assets.filter((r) => !r.deletedAt && matches(r, where))) row.deletedAt = tick();
    return putAsset(where, color);
};

const users = {
    head:    { id: "u-head", id_person: "p-head", role: "2" },
    sec:     { id: "u-sec", id_person: "p-sec", role: "2" },
    teamHead: { id: "u-th", id_person: "p-th", role: "3" },
    teamSec: { id: "u-ts", id_person: "p-ts", role: "3" },
};
const managers = [{ id_person: "p-head", id_club: CLUB, role: "1" }, { id_person: "p-sec", id_club: CLUB, role: "2" }];
const members = [{ id_person: "p-th", id_team: TEAM, classification: "رئيس" }, { id_person: "p-ts", id_team: TEAM, classification: "أمين السر" }];
const pins = new Map();
for (const user of Object.values(users)) {
    pins.set(user.id, {
        id_user: user.id, pin_hash: await hashPin(PIN), pin_changed_at: new Date(), failed_count: 0, lock_count: 0, locked_until: null,
        async update(values) { Object.assign(this, values); return this; },
    });
}

const meetings = [
    { id: "m-c", scope_key: `club:${CLUB}`, id_club: CLUB, subject: "مجلس الإدارة" },
    { id: "m-c2", scope_key: `club:${CLUB}`, id_club: CLUB, subject: "اللجنة المالية" },
    { id: "m-t", scope_key: `team:${TEAM}`, id_team: TEAM, subject: "اجتماع الفريق" },
].map((m, i) => ({ status: "held", reference: `MTG-2026-000${i + 1}`, meeting_date: "2026-12-18", start_time: "18:00:00", end_time: "20:00:00", mode: "in_person", ...m }));
const people = (idMeeting, chair, secretary) => [
    { id: `${idMeeting}-chair`, id_meeting: idMeeting, role: "chair", name: "رئيس الاجتماع", id_person: chair.id_person, id_user: chair.id, attendance: "present" },
    { id: `${idMeeting}-sec`, id_meeting: idMeeting, role: "secretary", name: "مقرر الاجتماع", id_person: secretary.id_person, id_user: secretary.id, attendance: "present" },
];
const participants = [
    ...people("m-c", users.head, users.sec), ...people("m-c2", users.head, users.sec), ...people("m-t", users.teamHead, users.teamSec),
];

const minutesRows = meetings.map((meeting, i) => ({
    id: `n-${meeting.id.slice(2)}`, id_meeting: meeting.id, reference: `MIN-2026-000${i + 1}`, status: "approved", version: 1, revision: 5,
    body_html: "<p>نص المحضر</p>", ended_at: "20:00:00",
}));
const versions = [];
/** نسخةٌ معتمدة كما يكتبها approveMeetingMinutes. */
const approve = (minutes) => {
    const meeting = meetings.find((m) => m.id === minutes.id_meeting);
    const doc = MM.buildMinutesDocument({ meeting, participants: participants.filter((p) => p.id_meeting === meeting.id), minutes, owner: {} });
    const snapshot = JSON.stringify(doc);
    const row = {
        id: `v-${minutes.id.slice(2)}-${minutes.version}`, id_minutes: minutes.id, id_meeting: meeting.id, version: minutes.version,
        snapshot, content_hash: MM.snapshotHash(snapshot), signer_ids: doc.signers.map((s) => s.id).join(","), approved_at: tick(),
    };
    versions.push(row);
    return row;
};
minutesRows.forEach(approve);

// ── النماذج ──
const copy = (row) => (row ? { ...row } : null);
Meeting.findByPk = async (id) => copy(meetings.find((m) => m.id === id));
MeetingParticipant.findAll = async ({ where }) => participants.filter((p) => p.id_meeting === where.id_meeting).map(copy);
MeetingMinutes.findByPk = async (id) => copy(minutesRows.find((m) => m.id === id));
MeetingMinutesVersion.findAll = async ({ where }) => versions.filter((v) => v.id_minutes === where.id_minutes)
    .sort((a, b) => b.version - a.version).map(copy);
MeetingMinutesVersion.findByPk = async (id) => copy(versions.find((v) => v.id === id));
MeetingMinutesSignature.findOne = async ({ where }) => copy(signatures.find((s) => matches(s, where)));
MeetingMinutesSignature.findAll = async ({ where }) => signatures.filter((s) => matches(s, where)).map(copy);
MeetingMinutesSignature.create = async (data) => {
    if (signatures.some((s) => s.id_version === data.id_version && s.id_participant === data.id_participant)) {
        throw Object.assign(new Error("duplicate"), { name: "SequelizeUniqueConstraintError" });
    }
    const row = { id: crypto.randomUUID(), ...data };
    signatures.push(row);
    return copy(row);
};
MeetingMinutesSubmission.findAll = async ({ where }) => [{ id: "s1", id_minutes: where.id_minutes, id_club: where.id_club, id_version: "v-t-1" }];
MeetingAuditLog.create = async (row) => { meetingAudit.push(row); return row; };

Permission.findOne = async () => null;
ClubManagement.findOne = async ({ where }) => copy(managers.find((m) => matches(m, where)));
Members.findOne = async ({ where }) => copy(members.find((m) => matches(m, where)));
Team.findByPk = async (id) => (id === TEAM ? { id: TEAM, id_club: CLUB, name: "الفريق الأول" } : null);
Club.findByPk = async (id) => (id === CLUB ? { id: CLUB, name: "النادي" } : null);
Person.findByPk = async (id) => ({ id, first_name: id });

SignatureAsset.findOne = async ({ where }) => copy(assets.filter((a) => !a.deletedAt && matches(a, where))
    .sort((a, b) => b.createdAt - a.createdAt)[0]);
SignatureAsset.findByPk = async (id, options = {}) => copy(assets.find((a) => a.id === id && (options.paranoid === false || !a.deletedAt)));
SignatureGrant.findOne = async ({ where }) => copy(grants.find((g) => matches(g, where)));
SignaturePin.scope = () => ({ findOne: async ({ where }) => pins.get(where.id_user) || null });
SignatureAuditLog.create = async (row) => { signatureAudit.push(row); return row; };
DB.transaction = async (work) => work({ LOCK: { UPDATE: "UPDATE" } });

// ── الصور والتخويل ──
const clubStamp = await putAsset({ kind: "stamp", id_club: CLUB }, "#b91c1c");
// ختم الفريق يحمل نادي الفريق كذلك (setSignatureGrant/uploadSignatureAsset يكتبان النطاق كاملاً).
const teamStamp = await putAsset({ kind: "stamp", id_club: CLUB, id_team: TEAM }, "#1d4ed8");
const headSignature = await putAsset({ kind: "signature", id_club: CLUB, id_user: users.head.id }, "#111827");
await putAsset({ kind: "signature", id_club: CLUB, id_team: TEAM, id_user: users.teamHead.id }, "#111827");
const grant = (user, scope, canStamp) => grants.push({ id_user: user.id, ...scope, can_sign: true, can_stamp: canStamp });
grant(users.head, { id_club: CLUB, id_team: null }, true);
grant(users.sec, { id_club: CLUB, id_team: null }, true);
grant(users.teamHead, { id_club: CLUB, id_team: TEAM }, true);
grant(users.teamSec, { id_club: CLUB, id_team: TEAM }, true);

// ── الأفعال ──
const as = (user) => ({ isAuth: true, user: { ...user } });
const loadMinutes = async (id, user) => {
    const context = as(user);
    const row = await MeetingMinutes.findByPk(id);
    const meeting = await Meeting.findByPk(row.id_meeting);
    row.__meeting = meeting;
    row.__participants = await MeetingParticipant.findAll({ where: { id_meeting: meeting.id } });
    return { row, context };
};
const permissions = async (id, user) => {
    const { row, context } = await loadMinutes(id, user);
    return resolvers.MeetingMinutes.permissions(row, {}, context);
};
const sign = async (id, user, pin = PIN) => {
    const version = versions.filter((v) => v.id_minutes === id).sort((a, b) => b.version - a.version)[0];
    return resolvers.Mutation.signMeetingMinutes({}, { id, idVersion: version.id, pin }, as(user));
};
/** خانات التوقيع كما تصل الواجهة: { role: [signed, stamped, stampImage, signatureImage] }. */
const shown = async (doc) => {
    const out = {};
    for (const signer of doc.signers) {
        out[signer.role] = [
            resolvers.MinutesSigner.signed(signer), resolvers.MinutesSigner.stamped(signer),
            await resolvers.MinutesSigner.stampImage(signer), await resolvers.MinutesSigner.signatureImage(signer),
        ];
    }
    return out;
};
const documentOf = async (id, user) => {
    const { row, context } = await loadMinutes(id, user);
    return resolvers.MeetingMinutes.document(row, {}, context);
};
const image = (asset) => assetDataUrl(asset.file);
const stampsOf = (idVersion) => signatures.filter((s) => s.id_version === idVersion && s.id_stamp_asset).length;

// ── 1. محضر النادي: رئيس الاجتماع مخوَّلٌ الختم ──
check("رئيس الاجتماع يعرف قبل الرمز أن توقيعه يحمل الختم", (await permissions("n-c", users.head)).signsWithStamp, true);
check("والمقرر لا، ولو خُوِّل الختم في ناديه", [(await permissions("n-c", users.sec)).canSign, (await permissions("n-c", users.sec)).signsWithStamp], [true, false]);

check("رمزٌ خاطئ لا يوقّع ولا يختم", await codeOf(() => sign("n-c", users.head, "111111")), "WRONG_PIN");
check("ولا صفّ يُكتب", signatures.length, 0);
pins.get(users.head.id).failed_count = 0;

await sign("n-c", users.sec);
await sign("n-c", users.head);
const rowOf = (user, idVersion) => signatures.find((s) => s.id_user === user.id && s.id_version === idVersion);
check("الختم يُخزَّن بجانب توقيع الرئيس: ختم النادي نفسه", rowOf(users.head, "v-c-1").id_stamp_asset, clubStamp.id);
check("وتوقيع المقرر بلا ختم", rowOf(users.sec, "v-c-1").id_stamp_asset, null);
check("ختمٌ واحد للنسخة", stampsOf("v-c-1"), 1);
const clubDoc = await shown(await documentOf("n-c", users.sec));
check("ويُعاد الختم صورةً لمن يرى المحضر، بجانب توقيع الرئيس وحده", clubDoc, {
    chair: [true, true, await image(clubStamp), await image(headSignature)],
    secretary: [true, false, null, null],
});
const used = signatureAudit.filter((row) => row.action === "sign_minutes");
check("وسجل التوقيع يقول «مع الختم» للرئيس وحده", used.map((row) => [row.id_user, row.with_stamp, /مع الختم/.test(row.detail)]),
    [[users.sec.id, false, false], [users.head.id, true, true]]);
check("وسجل الاجتماع كذلك", meetingAudit.filter((row) => row.action === "minutes_sign").map((row) => row.summary.split(" ")[0] + (row.summary.includes("وختم") ? " وختم" : "")),
    ["توقيع", "توقيع وختم"]);
check("ولا ينتظر الرئيسَ توقيعٌ بعدها", [(await permissions("n-c", users.head)).canSign, (await permissions("n-c", users.head)).signsWithStamp], [false, false]);
check("ولا يوقّع مرتين", await codeOf(() => sign("n-c", users.head)), "INVALID_STATE");

// ── 2. استبدال الختم بعد التوقيع لا يغيّر المحضر ──
const newClubStamp = await replaceAsset({ kind: "stamp", id_club: CLUB, id_team: null, id_user: null }, "#047857");
const afterReplace = await shown(await documentOf("n-c", users.head));
check("الختم مثبَّتٌ يوم التوقيع: الصورة القديمة نفسها", afterReplace.chair[2], await image(clubStamp));
check("لا الجديدة", afterReplace.chair[2] === await image(newClubStamp), false);
// إعادة الفتح تُصدر نسخةً تالية يوقّعها الرئيس من جديد — بالختم الجديد.
minutesRows.find((m) => m.id === "n-c").version = 2;
approve(minutesRows.find((m) => m.id === "n-c"));
await sign("n-c", users.head);
check("والنسخة التالية تحمل الختم الجديد", rowOf(users.head, "v-c-2").id_stamp_asset, newClubStamp.id);
check("والأولى باقيةٌ بختمها", rowOf(users.head, "v-c-1").id_stamp_asset, clubStamp.id);

// ── 3. معتمِدٌ بلا تخويل الختم ──
grants.find((g) => g.id_user === users.head.id).can_stamp = false;
check("لا يُعرض عليه الختم", (await permissions("n-c2", users.head)).signsWithStamp, false);
check("ويوقّع بلا ختم — لا يُرفض توقيعه", [await codeOf(() => sign("n-c2", users.head)), rowOf(users.head, "v-c2-1").id_stamp_asset], ["OK", null]);
check("وتوقيعه يظهر بلا ختم", (await shown(await documentOf("n-c2", users.head))).chair, [true, false, null, await image(headSignature)]);

// ── 4. محضر الفريق: ختم الفريق، لا ختم ناديه ──
check("رئيس اجتماع الفريق يوقّع بختم الفريق", (await permissions("n-t", users.teamHead)).signsWithStamp, true);
await sign("n-t", users.teamSec);
await sign("n-t", users.teamHead);
check("الختم المخزَّن ختم الفريق", rowOf(users.teamHead, "v-t-1").id_stamp_asset, teamStamp.id);
check("ومقرر الفريق بلا ختم", rowOf(users.teamSec, "v-t-1").id_stamp_asset, null);
const sent = await teamMinutes.TeamMinutes.document({ submission: { id: "s1", id_minutes: "n-t", id_club: CLUB, id_version: "v-t-1" } });
const atClub = await shown(sent);
check("ويصل مع المحضر إلى النادي: ختم الفريق بجانب توقيع رئيسه", [atClub.chair[1], atClub.chair[2]], [true, await image(teamStamp)]);
check("لا ختم النادي", [atClub.chair[2] === await image(clubStamp), atClub.chair[2] === await image(newClubStamp)], [false, false]);
check("ومراجعة النادي لا تضيف ختماً", stampsOf("v-t-1"), 1);

// ── 5. تخويلٌ من جهةٍ أخرى لا يختم ──
// رئيس فريقٍ يرأس اجتماع النادي: تخويله في فريقه، لا في النادي.
participants.find((p) => p.id === "m-c2-chair").id_person = users.teamHead.id_person;
participants.find((p) => p.id === "m-c2-chair").id_user = users.teamHead.id;
versions.splice(versions.findIndex((v) => v.id === "v-c2-1"), 1);
signatures.splice(signatures.findIndex((s) => s.id_version === "v-c2-1"), 1);
approve(minutesRows.find((m) => m.id === "n-c2"));
check("رئيس فريقٍ يرأس اجتماع النادي لا يختم بختم النادي", (await permissions("n-c2", users.teamHead)).signsWithStamp, false);
await sign("n-c2", users.teamHead);
check("ويوقّع بلا ختم", rowOf(users.teamHead, "v-c2-1").id_stamp_asset, null);

fs.rmSync(vault, { recursive: true, force: true });
console.log(fail ? `\x1b[31m${fail} failed\x1b[0m, ${pass} passed` : `\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
