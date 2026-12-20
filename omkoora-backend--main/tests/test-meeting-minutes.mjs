// محاضر الاجتماعات — المرحلة الثانية (وثيقة العميل 2026-12-10): دورة الاعتماد، ومن يفعل
// ماذا، وقفل الاجتماع، والنسخ وما تغيّر بينها، والموقّعون، والبحث، وتنقية النص المنسّق.
//
//   node tests/test-meeting-minutes.mjs        (بلا قاعدة بيانات)

import { readFileSync } from "fs";
import Sequelize from "sequelize";

import * as M from "../src/Helpers/meetings.mjs";
import * as MM from "../src/Helpers/meetingMinutes.mjs";
import { richTextToPlain, safeHref, sanitizeRichText } from "../src/Helpers/safeHtml.mjs";
import { MODULE_MUTATIONS } from "../src/Helpers/clubModules.mjs";
import { typeDefs } from "../src/Graphql/Schemas/MeetingMinutes.mjs";
import { AUDIT_LABELS, auditRow } from "../src/Helpers/signatureAccess.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

const account = (n, extra = {}) => ({ kind: "club", idClub: "A", idUser: `u${n}`, idPerson: `p${n}`, isHead: false, codes: [], ...extra });
const head = account(1, { isHead: true });
const secretary = account(2);
const editor = account(3, { codes: ["1", "3"] });
const viewer = account(4, { codes: ["1"] });
const approver = account(5, { codes: ["1", "5"] });
const chairElsewhere = { kind: "team", idTeam: "T", idClub: "A", idUser: "u6", idPerson: "p6", isHead: true, codes: [] };
const member = { kind: "team", idTeam: "T2", idClub: "A", idUser: "u7", idPerson: "p7", isHead: true, codes: [] };
const otherHead = account(8, { idClub: "B", isHead: true });
const admin = { kind: "admin", idUser: "u9" };
const guestAccount = account(10);

const participants = [
    { id: "x6", role: "chair", name: "خالد سعيد", title: "رئيس الفريق", id_person: "p6", id_user: "u6", attendance: "present" },
    { id: "x2", role: "secretary", name: "سالم ناصر", id_person: "p2", id_user: "u2", attendance: "present" },
    { id: "x7", role: "member", name: "ناصر علي", id_person: "p7", id_user: "u7", attendance: "present", check_in: "18:05:00" },
    { id: "x11", role: "member", name: "أحمد الغائب", attendance: "absent" },
    { id: "x10", role: "guest", name: "ضيف", id_person: "p10", id_user: "u10", attendance: "present" },
];
const meeting = { id: "m", scope_key: "club:A", id_club: "A", status: "held", subject: "مجلس الإدارة", reference: "MTG-2026-0001", meeting_date: "2026-12-10", start_time: "18:00:00", end_time: "20:00:00", location: "المقر", mode: "in_person", id_meeting_type: "t1" };
const minutes = (status, extra = {}) => ({ id: "n", reference: "MIN-2026-0001", status, version: 1, revision: 4, body_html: "<p>نص</p>", ended_at: "20:10:00", ...extra });

// ── الرقم ──
check("MIN-السنة-أربع خانات", MM.formatMinutesNumber(2026, 3), "MIN-2026-0003");

// ── من يكتب ومن يعتمد (القسم 16) ──
const writes = (c) => MM.canWriteMinutes(meeting, c, participants);
const approves = (c) => MM.canApproveMinutes(meeting, c, participants);
check("يكتب: المقرر، ومن له التعديل، ورئيس النادي", [secretary, editor, head].map(writes), [true, true, true]);
check("ولا يكتب: العارض، والمعتمِد، والعضو، ونادٍ آخر، ومدير المنصة", [viewer, approver, member, otherHead, admin].map(writes), [false, false, false, false, false]);
check("يعتمد: رئيس الاجتماع ولو كان من فريق، ورئيس النادي، وصلاحية الاعتماد", [chairElsewhere, head, approver].map(approves), [true, true, true]);
check("ولا يعتمد: المقرر، ومن له التعديل، والعضو، ونادٍ آخر، ومدير المنصة", [secretary, editor, member, otherHead, admin].map(approves), [false, false, false, false, false]);
check("رمز الاعتماد لا يعطي تعديل الاجتماع", M.canEditMeeting(meeting, approver, participants), false);

// ── من يرى نسخة العمل ──
const sees = (status, c) => MM.canSeeWorkingCopy(minutes(status), meeting, c, participants);
check("المسودة لكاتبها ومن يعتمدها وحدهم", [secretary, chairElsewhere, member, viewer].map((c) => sees("draft", c)), [true, true, false, false]);
check("وفي المراجعة يراها الأعضاء، لا العارض ولا الضيف", [member, viewer, guestAccount].map((c) => sees("review", c)), [true, false, false]);
check("ونادٍ آخر لا يراها أبداً", ["draft", "review", "approval", "approved"].map((s) => sees(s, otherHead)), [false, false, false, false]);
check("الملاحظة تُغلق بالاعتماد", ["review", "approved"].map((s) => MM.canCommentMinutes(minutes(s), meeting, secretary, participants)), [true, false]);

// ── دورة الاعتماد (القسم 10) ──
const can = (status, action, args = {}) => MM.actionProblem(minutes(status), action, args) === null;
check("المسار: إرسال ← مراجعة ← اعتماد", [can("draft", "submit"), can("review", "forward"), can("approval", "approve")], [true, true, true]);
check("لا اختصار: المسودة لا تُعتمد، والمراجعة لا تُعتمد مباشرة", [can("draft", "approve"), can("draft", "forward"), can("review", "approve")], [false, false, false]);
check("يُعاد من المراجعة ومن الاعتماد، بملاحظة", [can("review", "return", { note: "صحّح" }), can("approval", "return", { note: "صحّح" }), can("review", "return")], [true, true, false]);
check("المعتمد لا يُرسل ولا يُعاد", [can("approved", "submit"), can("approved", "return", { note: "x" })], [false, false]);
check("ويُعاد فتحه بسبب", [can("approved", "reopen", { note: "خطأ" }), can("approved", "reopen"), can("draft", "reopen", { note: "x" })], [true, false, false]);
check("محضرٌ فارغ النص لا يُرسل", MM.actionProblem(minutes("draft", { body_html: "<p> &nbsp; </p><p></p>" }), "submit"), "نص المحضر فارغ");
check("ولا بلا وقت انتهاء", MM.actionProblem(minutes("draft", { ended_at: null }), "submit"), "اكتب وقت انتهاء الاجتماع");
check("صفحةٌ قديمة لا تعتمد نصّاً لم تره", can("approval", "approve", { revision: 3 }), false);
check("والحالية تعتمد", can("approval", "approve", { revision: 4 }), true);

check("الحفظ على نسخةٍ قديمة يُرفض", /شخصٍ آخر/.test(MM.saveProblem(minutes("draft"), { body_html: "x" }, 3) || ""), true);
check("والحفظ على الحالية يُقبل", MM.saveProblem(minutes("draft"), { body_html: "x", ended_at: "20:10" }, 4), null);
check("والمعتمد لا يُحفظ فوقه", /أعد فتحه/.test(MM.saveProblem(minutes("approved"), { body_html: "x" }, 4) || ""), true);
check("ووقتٌ غير صالح يُرفض", MM.saveProblem(minutes("draft"), { ended_at: "25:99" }, 4), "وقت انتهاء الاجتماع غير صالح");

// ── متى يُعدّ، ومتى يُقفل الاجتماع ──
check("يُعدّ بعد تسجيل الحضور", MM.createProblem(meeting, participants), null);
check("ولا يُعدّ لاجتماعٍ مجدول", Boolean(MM.createProblem({ ...meeting, status: "scheduled" }, participants)), true);
check("ولا بلا حاضرٍ واحد", Boolean(MM.createProblem(meeting, [{ role: "chair" }])), true);
check("ولا لسجلٍّ سابق", Boolean(MM.createProblem({ id: "old", id_club: "A", subject: "قديم" }, participants)), true);
check("بيانات الاجتماع تُقفل من المراجعة إلى الاعتماد", [null, minutes("draft"), minutes("review"), minutes("approval"), minutes("approved")].map((m) => Boolean(MM.meetingLockReason(m))), [false, false, true, true, true]);

// ── الحذف (القسم 18) ──
const deletes = (m, c, versions = 0) => MM.deleteMinutesProblem(m, meeting, c, { versions }) === null;
check("المسودة يحذفها من له الحذف", [deletes(minutes("draft"), head), deletes(minutes("draft"), account(3, { codes: ["4"] })), deletes(minutes("draft"), editor)], [true, true, false]);
check("وما اعتُمد مرةً لا يُحذف ولو أُعيد فتحه، ولو لرئيس النادي", [deletes(minutes("approved"), head), deletes(minutes("draft"), head, 1)], [false, false]);

// ── الموقّعون (القسم 11) ──
check("الافتراضي: الرئيس والمقرر", MM.signersOf(participants).map((p) => p.id), ["x6", "x2"]);
check("والأعضاء الحاضرون وحدهم، لا الغائب ولا الضيف", MM.signersOf(participants, ["members", "chair"]).map((p) => p.id), ["x6", "x7"]);
check("جهةٌ غير معروفة تُرفض، والفراغ يُرفض", [MM.signersProblem(["chair", "x"]), MM.signersProblem([])].map(Boolean), [true, true]);
check("نسخةٌ قديمة لا تُوقَّع", Boolean(MM.signProblem({ version: {}, signer: {}, isLatest: false })), true);
check("ولا يوقّع من ليس منهم، ولا مرتين", [MM.signProblem({ version: {} }), MM.signProblem({ version: {}, signer: {}, signed: true })].map(Boolean), [true, true]);

// ── الوثيقة (القسم 7) ──
const agenda = [{ id: "g1", title: "الميزانية", description: "شرح", discussion: "نوقشت" }];
const files = [{ id: "f1", label: "كشف.pdf", id_agenda_item: "g1" }, { id: "f2", label: "صورة.png", id_agenda_item: null }];
const build = (over = {}) => MM.buildMinutesDocument({ meeting, participants, agenda, files, minutes: minutes("approval"), owner: { clubName: "نادي أ", clubLogo: "a.png" }, typeName: "مجلس الإدارة", ...over });
const doc = build();
check("الرأس من الاجتماع", [doc.clubName, doc.reference, doc.title, doc.date, doc.weekday, doc.startTime, doc.endedAt, doc.place, doc.chair.name, doc.secretary.name],
    ["نادي أ", "MIN-2026-0001", "مجلس الإدارة", "2026-12-10", "الخميس", "18:00", "20:10", "المقر", "خالد سعيد", "سالم ناصر"]);
check("الحضور والغياب تلقائياً", doc.attendance.map((p) => p.attendanceLabel), ["حاضر", "حاضر", "حاضر", "غائب", "حاضر"]);
check("المرفق مع بنده، والعام وحده", [doc.agenda[0].files.map((f) => f.id), doc.files.map((f) => f.id)], [["f1"], ["f2"]]);
check("وكل ملفات النسخة تُعرف", MM.documentFileIds(doc).sort(), ["f1", "f2"]);
check("الافتتاحية باليوم والوقت بالعربية", /يوم الخميس الموافق 2026\/12\/10، الساعة 6:00 م/.test(MM.openingHtml({ meeting, participants })), true);
check("الافتتاحية تُهرَّب", MM.openingHtml({ meeting: { ...meeting, subject: "<img src=x>" }, participants }).includes("<img"), false);

check("لا تغيير بين نسختين متطابقتين", MM.snapshotChanges(doc, JSON.parse(JSON.stringify(doc))), []);
check("وتُسمّى الأقسام التي تغيّرت", MM.snapshotChanges(doc, build({ minutes: minutes("approval", { version: 2, body_html: "<p>آخر</p>" }), agenda: [{ ...agenda[0], discussion: "أُقرّت" }] })), ["المناقشات", "نص المحضر"]);
check("والبصمة تتغيّر بتغيّر النص", MM.snapshotHash("a") === MM.snapshotHash("b"), false);

// ── ما ينتظر المستدعي، والبحث ──
const pending = (status, c, needsSignature = false) => MM.pendingActionOf({ minutes: minutes(status), meeting, caller: c, participants, needsSignature });
check("المقرر يكتب، والرئيس يراجع ويعتمد، والموقّع يوقّع", [pending("draft", secretary), pending("review", chairElsewhere), pending("approval", chairElsewhere), pending("approved", secretary, true)], ["write", "review", "approve", "sign"]);
check("ولا شيء ينتظر العارض", ["draft", "review", "approval", "approved"].map((s) => pending(s, viewer)), [null, null, null, null]);
const rows = [
    { minutes: minutes("approved"), meeting, participants, typeName: "مجلس الإدارة", searchText: "الميزانية" },
    { minutes: minutes("review", { reference: "MIN-2026-0002" }), meeting: { ...meeting, subject: "اللجنة الفنية", reference: "MTG-2026-0002", meeting_date: "2026-11-01", id_meeting_type: "t2" }, participants: [], typeName: "لجنة", pendingAction: "review" },
];
const found = (filter) => MM.filterMinutes(rows, filter).map((r) => r.minutes.reference);
check("البحث برقم المحضر بأرقام عربية", found({ search: "min-٢٠٢٦-٠٠٠٢" }), ["MIN-2026-0002"]);
check("وبرقم الاجتماع، والحاضر، والحالة، والنص", ["MTG-2026-0001", "ناصر علي", "معتمد", "الميزانيه"].map((search) => found({ search })), Array(4).fill(["MIN-2026-0001"]));
check("والتصفية بالحالة والنوع والفترة وما ينتظرني", [found({ tab: "approved" }), found({ tab: "pending" }), found({ idType: "t2" }), found({ from: "2026-12-01" }), found({ tab: "mine" })],
    [["MIN-2026-0001"], ["MIN-2026-0002"], ["MIN-2026-0002"], ["MIN-2026-0001"], ["MIN-2026-0002"]]);
check("المؤشرات", MM.minutesCounts([minutes("draft"), minutes("review"), minutes("approval"), minutes("approved")]), { minutesDraft: 1, minutesPending: 2, minutesApproved: 1 });

// ── تنقية النص المنسّق ──
const clean = [
    ['<p style="text-align: center">نص <strong>عريض</strong></p>', '<p style="text-align: center">نص <strong>عريض</strong></p>'],
    ["<script>alert(1)</script>أ", "أ"],
    ["<img src=x onerror=alert(1)>أ", "أ"],
    ['<p onclick="x" style="background:url(//evil)">أ</p>', "<p>أ</p>"],
    ['<a href="java&#115;cript:alert(1)">أ</a>', "<a>أ</a>"],
    ['<a href="jav\tascript:alert(1)">أ</a>', "<a>أ</a>"],
    ['<a href="https://a.om/?x=1&y=2" onmouseover="x">أ</a>', '<a href="https://a.om/?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">أ</a>'],
    ["<svg><script>1</script></svg><iframe src=x></iframe>أ", "أ"],
    ["<p>أ</div></p><h2>ب", "<p>أ</p><h2>ب</h2>"],
    ["1 < 2", "1 &lt; 2"],
    ["<!-- <p>مخفي</p> -->أ", "أ"],
];
for (const [input, want] of clean) check(`تنقية ${JSON.stringify(input).slice(0, 48)}`, sanitizeRichText(input), want);
check("الناتج لا يتغيّر بتنقيةٍ ثانية", clean.every(([input]) => sanitizeRichText(sanitizeRichText(input)) === sanitizeRichText(input)), true);
check("الروابط المقبولة", ["https://a.om", "mailto:a@b.om", "tel:+968", "data:text/html,x", "//a.om", "/x"].map((u) => Boolean(safeHref(u))), [true, true, true, false, false, false]);
check("النص وحده", richTextToPlain("<p>أول</p><ul><li>ثانٍ&nbsp;</li></ul>"), "أول ثانٍ");
const started = Date.now();
sanitizeRichText(`<p${"  a".repeat(150_000)}`); sanitizeRichText("<".repeat(400_000)); sanitizeRichText("<a '".repeat(100_000));
check("نصٌّ خبيث طويل لا يوقف الخادم (أقل من ثانيتين)", Date.now() - started < 2000, true);

// ── لا عملية خارج حارس الأقسام، والتوقيع يُسجَّل ──
const source = typeDefs.loc?.source?.body || "";
const declared = [...(source.split("extend type Mutation {")[1]?.split("\n    }")[0] || "").matchAll(/^\s{8}(\w+)\(/gm)].map((m) => m[1]);
check("كل عمليات المحضر في قسم الاجتماعات", [declared.length, declared.filter((name) => !MODULE_MUTATIONS.meetings.includes(name))], [11, []]);
check("توقيع المحضر في سجل استخدام التوقيع", [Boolean(AUDIT_LABELS.sign_minutes), auditRow({ action: "sign_minutes", actor: "u" }).action], [true, "sign_minutes"]);

// ── الختم الرسمي (العميل، 2026-12-20) — المسار كاملاً في test-minutes-stamp.mjs ──
check("يُختم بجانب توقيع رئيس الاجتماع وحده: هو معتمِد المحضر", ["chair", "secretary", "member", "guest"].map((role) => MM.isApprovingSigner({ role })), [true, false, false, false]);
check("ورئيس الاجتماع يعتمد، والمقرر لا", [MM.canApproveMinutes(meeting, chairElsewhere, participants), MM.canApproveMinutes(meeting, secretary, participants)], [true, false]);
const teamScope = { kind: "team", id_club: null, id_team: "T" };
check("ختم النادي لاجتماع النادي، وختم الفريق لاجتماع الفريق", [MM.stampScopeOf(meeting), MM.stampScopeOf({ scope_key: "team:T" }), MM.stampScopeOf({ id_team: "T", id_club: "A" }), MM.stampScopeOf({})],
    [{ kind: "club", id_club: "A", id_team: null }, teamScope, teamScope, null]);
const stamps = (grant, { hasStamp = true, scope = MM.stampScopeOf(meeting) } = {}) => MM.stampAllowed({ grant, scope, hasStamp });
check("يختم من خوّله النادي الختمَ وللنادي ختمٌ مرفوع", stamps({ id_club: "A", id_team: null, can_sign: true, can_stamp: true }), true);
check("ولا بلا تخويل الختم، ولا بلا ختمٍ مرفوع، ولا بلا تخويل", [stamps({ id_club: "A", can_sign: true, can_stamp: false }), stamps({ id_club: "A", can_stamp: true }, { hasStamp: false }), stamps(null)], [false, false, false]);
check("ولا بتخويلٍ من فريقٍ في النادي، ولا من نادٍ آخر", [stamps({ id_club: "A", id_team: "T", can_stamp: true }), stamps({ id_club: "B", can_stamp: true })], [false, false]);
check("وفي اجتماع الفريق تخويل الفريق نفسه", [stamps({ id_club: "A", id_team: "T", can_stamp: true }, { scope: teamScope }), stamps({ id_club: "A", id_team: "T2", can_stamp: true }, { scope: teamScope }), stamps({ id_club: "A", can_stamp: true }, { scope: teamScope })], [true, false, false]);
check("ولا ختم لاجتماعٍ بلا صاحب", stamps({ id_club: "A", can_stamp: true }, { scope: null }), false);

const signerType = typeDefs.definitions.find((d) => d.name?.value === "MinutesSigner");
const fieldOf = (type, name) => type.fields.find((f) => f.name.value === name);
check("الختم في المخطّط: stamped، وstampImage بحارس @pii كصورة التوقيع",
    [Boolean(fieldOf(signerType, "stamped")), ["signatureImage", "stampImage"].map((name) => fieldOf(signerType, name)?.directives.map((d) => d.name.value))],
    [true, [["pii"], ["pii"]]]);
check("ومن يوقّع يعرف أن توقيعه يحمل الختم", Boolean(fieldOf(typeDefs.definitions.find((d) => d.name?.value === "MinutesPermissions"), "signsWithStamp")), true);
const stampSql = readFileSync(new URL("../deploy/sql/2026-12-20_minutes_stamp.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");
check("الترحيل يضيف العمود وحده، فارغاً، وقابلٌ للإعادة، ولا يمسّ صفّاً",
    [/ALTER TABLE meeting_minutes_signatures ADD COLUMN id_stamp_asset CHAR\(36\)[^']* NULL/.test(stampSql), /information_schema\.COLUMNS/.test(stampSql), /\b(DROP|DELETE|UPDATE|INSERT|TRUNCATE)\b/i.test(stampSql)],
    [true, true, false]);
const { default: defineSignature } = await import("../src/Models/MeetingMinutesSignature.mjs");
const offline = new Sequelize("mysql://u:p@127.0.0.1:1/x", { logging: false });
check("والنموذج يعرف العمود، فارغاً", defineSignature(offline, Sequelize).rawAttributes.id_stamp_asset?.allowNull, true);
await offline.close();

console.log(fail ? `\x1b[31m${fail} failed\x1b[0m, ${pass} passed` : `\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
