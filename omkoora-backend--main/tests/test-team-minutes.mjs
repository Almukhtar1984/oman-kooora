// محضر الفريق إلى ناديه (طلب العميل 2026-12-13): من يرسل ومتى، ومن يراه في النادي، وما
// يفعله به، وأثر الإعادة على محضر الفريق، والتصفية بالفريق والتاريخ والحالة.
//
//   node tests/test-team-minutes.mjs        (بلا قاعدة بيانات)

import { readFileSync } from "fs";
import * as M from "../src/Helpers/meetings.mjs";
import * as MM from "../src/Helpers/meetingMinutes.mjs";
import * as TM from "../src/Helpers/teamMinutes.mjs";
import { MODULE_MUTATIONS } from "../src/Helpers/clubModules.mjs";
import { typeDefs } from "../src/Graphql/Schemas/TeamMinutes.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

const club = (n, extra = {}) => ({ kind: "club", idClub: "A", idUser: `u${n}`, idPerson: `p${n}`, isHead: false, codes: [], ...extra });
const clubHead = club(1, { isHead: true });
const clubApprover = club(2, { codes: ["1", "5"] });
const clubViewer = club(3, { codes: ["1"] });
const clubEditor = club(4, { codes: ["1", "2", "3", "4"] });
const clubNothing = club(5);
const otherClubHead = club(6, { idClub: "B", isHead: true });
const team = (n, extra = {}) => ({ kind: "team", idTeam: "T", idClub: "A", idUser: `u${n}`, idPerson: `p${n}`, isHead: false, codes: [], ...extra });
const teamHead = team(11, { isHead: true });
const teamSecretary = team(12);
const teamMember = team(13, { codes: ["1"] });
const otherTeamHead = team(14, { idTeam: "T2", isHead: true });
const admin = { kind: "admin", idUser: "u20" };

const participants = [
    { id: "x11", role: "chair", name: "خالد سعيد", id_person: "p11", id_user: "u11", attendance: "present" },
    { id: "x12", role: "secretary", name: "سالم ناصر", id_person: "p12", id_user: "u12", attendance: "present" },
    { id: "x13", role: "member", name: "ناصر علي", id_person: "p13", id_user: "u13", attendance: "present" },
];
const meeting = { id: "m", scope_key: "team:T", status: "held", subject: "اجتماع الفريق", reference: "MTG-2026-0001", meeting_date: "2026-12-10" };
const clubMeeting = { ...meeting, scope_key: "club:A", id_club: "A" };
const minutes = (status = "approved", version = 1) => ({ id: "n", id_meeting: "m", reference: "MIN-2026-0001", status, version, revision: 4 });
const sent = (status = "sent", extra = {}) => ({
    id: "s", id_minutes: "n", id_version: "v1", id_team: "T", id_club: "A", version: 1, reference: "MIN-2026-0001", team_name: "الشباب",
    subject: "اجتماع الفريق", type_name: "اجتماع إداري", meeting_date: "2026-12-10", status, sent_at: "2026-12-11T08:00:00Z", ...extra,
});

// ── اجتماعات الفريق تبقى له: القاعدة القديمة لم تتوسّع ──
check("النادي لا يرى اجتماع فريقه ولا لمديره", [clubHead, clubApprover, otherClubHead].map((c) => M.canViewMeeting(meeting, c, participants)), [false, false, false]);
check("ولا مسودة محضره", MM.canSeeWorkingCopy(minutes("draft"), meeting, clubHead, participants), false);

// ── من يرسل ──
const sends = (c, m = meeting) => TM.canSendToClub(m, c, participants);
check("يرسل: رئيس الفريق والمقرر", [teamHead, teamSecretary].map((c) => sends(c)), [true, true]);
check("ولا يرسل: العضو العارض، وفريقٌ آخر، والنادي، ومدير المنصة", [teamMember, otherTeamHead, clubHead, admin].map((c) => sends(c)), [false, false, false, false]);
check("ومحضر النادي لا يُرسل إلى النادي", sends(clubHead, clubMeeting), false);

const problem = (over = {}) => TM.sendProblem({ minutes: minutes(), meeting, versions: [{ version: 1 }], submissions: [], idClub: "A", ...over });
check("يُرسل المعتمد", problem(), null);
check("ولا يُرسل ما لم يعتمده الفريق", ["draft", "review", "approval"].map((s) => Boolean(problem({ minutes: minutes(s) }))), [true, true, true]);
check("ولا نسخةٌ أُرسلت من قبل، في أي حالٍ كانت", TM.SUBMISSION_STATUS_VALUES.map((s) => Boolean(problem({ submissions: [sent(s)] }))), Array(6).fill(true));
check("وتُرسل النسخة التالية بعدها", problem({ minutes: minutes("approved", 2), versions: [{ version: 2 }, { version: 1 }], submissions: [sent("returned")] }), null);
check("ولا فريقٌ بلا نادٍ", problem({ idClub: null }), "الفريق غير مرتبطٍ بنادٍ");

// ── من يراه في النادي ومن يقرّر ──
const sees = (c) => TM.canSeeSubmission(sent(), c);
check("يراه نادي الفريق: المدير، ومن له «عرض»", [clubHead, clubApprover, clubViewer, clubEditor].map(sees), [true, true, true, true]);
check("ولا يراه نادٍ آخر، ولا من لا صلاحية له، ولا فريقٌ، ولا مدير المنصة", [otherClubHead, clubNothing, teamHead, otherTeamHead, admin, { kind: null }].map(sees), [false, false, false, false, false, false]);
check("وبلا سطرٍ لا شيء", TM.canSeeSubmission(null, clubHead), false);
const decides = (c) => TM.canDecide(sent(), c);
check("يقرّر المدير ومن له «اعتماد المحاضر» وحدهم", [clubHead, clubApprover, clubViewer, clubEditor, otherClubHead, teamHead].map(decides), [true, true, false, false, false, false]);

// ── ما يفعله النادي ──
const can = (status, action, args = {}) => TM.clubActionProblem(sent(status), action, args) === null;
check("يُستلم الجديد وحده", TM.SUBMISSION_STATUS_VALUES.map((s) => can(s, "receive")), [true, false, false, false, false, false]);
check("ويُراجع مرةً", TM.SUBMISSION_STATUS_VALUES.map((s) => can(s, "review")), [true, true, false, false, false, false]);
check("ويُعتمد ما لم يُقرَّر فيه", TM.SUBMISSION_STATUS_VALUES.map((s) => can(s, "approve")), [true, true, true, false, false, false]);
check("ويُعاد بملاحظة", TM.SUBMISSION_STATUS_VALUES.map((s) => can(s, "return", { note: "صحّح" })), [true, true, true, false, false, false]);
check("ولا يُعاد بلا ملاحظة، ولا بملاحظةٍ أطول من الحد", [can("received", "return"), can("received", "return", { note: "  " }), can("received", "return", { note: "أ".repeat(MM.LIMITS.note + 1) })], [false, false, false]);
check("ولا يُقرَّر في نسخةٍ حلّت محلّها أحدث", /نسخةً أحدث/.test(TM.clubActionProblem(sent("superseded"), "approve")), true);

// ── الإعادة تفتح محضر الفريق ──
check("تفتح المعتمد على النسخة نفسها", TM.returnReopens(sent(), minutes()), true);
check("ولا تمسّ ما فتحه الفريق بنفسه، ولا نسخةً أحدث اعتمدها", [TM.returnReopens(sent(), minutes("draft", 2)), TM.returnReopens(sent(), minutes("approved", 2)), TM.returnReopens(sent(), null)], [false, false, false]);
check("والسبب يُقصّ إلى حدّه ولا يُسقط الإعادة", [TM.returnReason("صحّح التاريخ"), TM.returnReason("أ".repeat(2000)).length], ["أعاده النادي للتعديل: صحّح التاريخ", MM.LIMITS.reason]);

// ── قائمة النادي ──
const rows = [
    sent("superseded", { id: "s1" }),
    sent("sent", { id: "s2", version: 2, sent_at: "2026-12-12T08:00:00Z" }),
    sent("approved", { id: "s3", id_minutes: "n2", id_team: "T2", team_name: "فريق النهضة", subject: "ميزانية الموسم", meeting_date: "2026-11-01", sent_at: "2026-11-02T08:00:00Z" }),
    sent("returned", { id: "s4", id_minutes: "n3", reference: "MIN-2026-0002", meeting_date: "2026-12-01", sent_at: "2026-12-02T08:00:00Z" }),
];
const latest = TM.latestPerMinutes(rows);
check("سطرٌ لكل محضر، بآخر نسخة", latest.map((r) => r.id).sort(), ["s2", "s3", "s4"]);
const found = (filter) => TM.filterSubmissions(latest, filter).map((r) => r.id);
check("الأحدث وصولاً أولاً", found({}), ["s2", "s4", "s3"]);
check("بالفريق وحده: لا يختلط محضر فريقٍ بآخر", [found({ idTeam: "T" }), found({ idTeam: "T2" })], [["s2", "s4"], ["s3"]]);
check("وبالحالة", [found({ status: "open" }), found({ status: "approved" }), found({ status: "returned" }), found({ status: "reviewed" })], [["s2"], ["s3"], ["s4"], []]);
check("وبتاريخ الاجتماع", [found({ from: "2026-12-01", to: "2026-12-05" }), found({ to: "2026-11-30" })], [["s4"], ["s3"]]);
check("والبحث باسم الفريق والعنوان والرقم بأرقامٍ عربية", [found({ search: "النهضه" }), found({ search: "ميزانية" }), found({ search: "MIN-٢٠٢٦-٠٠٠٢" })], [["s3"], ["s3"], ["s4"]]);
check("رقمان متطابقان لفريقين لا يدمجان محضرين", latest.filter((r) => r.reference === "MIN-2026-0001").length, 2);
check("المؤشرات", TM.submissionCounts(latest), { total: 3, open: 1, unread: 1, approved: 1, returned: 1 });
check("الفرق: من ينتظر قراراً أولاً", TM.teamsOf(latest), [{ id: "T", name: "الشباب", total: 2, open: 1 }, { id: "T2", name: "فريق النهضة", total: 1, open: 0 }]);

// ── الإشعارات ──
check("اسم الفريق في إشعار النادي، بلا «فريق فريق»", [TM.sentNotice(rows[0]).startsWith("محضر جديد من فريق الشباب: "), TM.sentNotice(rows[2]).includes("فريق فريق"), TM.sentNotice(rows[2]).includes("من فريق النهضة")], [true, false, true]);
check("والنسخة المعدّلة تُعرف", /نسخة معدّلة من فريق الشباب.*النسخة 2/.test(TM.sentNotice(rows[1])), true);
check("ولا يتجاوز الإشعار عموده", [TM.sentNotice(sent("sent", { subject: "أ".repeat(255) })), TM.clubReturnedNotice(sent(), "أ".repeat(2000))].map((b) => b.length <= 255), [true, true]);

// ── لا عملية خارج حارس الأقسام ولا بلا دخول، والنموذج يطابق الترحيل ──
const fields = (name) => typeDefs.definitions.filter((d) => d.name?.value === name && d.kind === "ObjectTypeExtension").flatMap((d) => d.fields);
check("العمليات الخمس في قسم الاجتماعات", [fields("Mutation").length, fields("Mutation").map((f) => f.name.value).filter((name) => !MODULE_MUTATIONS.meetings.includes(name))], [5, []]);
check("وكلها تحتاج تسجيل دخول", [...fields("Query"), ...fields("Mutation")].filter((f) => !f.directives.some((x) => x.name.value === "auth")).map((f) => f.name.value), []);
const sql = readFileSync(new URL("../deploy/sql/2026-12-14_meetings_team_minutes_to_club.sql", import.meta.url), "utf8").replace(/--.*$/gm, "");
const model = readFileSync(new URL("../src/Models/MeetingMinutesSubmission.mjs", import.meta.url), "utf8");
const columns = [...sql.matchAll(/^\s{4}(\w+)\s+(?:CHAR|INT|VARCHAR|DATE|DATETIME|ENUM|TEXT)\b/gm)].map((m) => m[1]).filter((c) => !["createdAt", "updatedAt"].includes(c));
const attributes = [...model.matchAll(/^\s{8}(\w+): \{/gm)].map((m) => m[1]);
check("أعمدة الترحيل هي حقول النموذج", columns, attributes);
check("والترحيل إضافةٌ فقط وقابلٌ للإعادة", [/\b(ALTER|DROP|UPDATE|DELETE|INSERT|TRUNCATE)\b/i.test(sql), /CREATE TABLE IF NOT EXISTS/.test(sql)], [false, true]);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
