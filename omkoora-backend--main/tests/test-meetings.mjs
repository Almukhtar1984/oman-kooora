// نظام الاجتماعات — المرحلة الأولى (وثيقة العميل 2026-12-10): الرقم التلقائي وتفرّده تحت
// التزامن، والفصل بين الأندية والفرق، والصلاحيات، والدعوة والرد، والحضور، وجدول الأعمال،
// والمرفقات المحمية برابطٍ موقّع.
//
//   node tests/test-meetings.mjs
//
// اختبار التزامن يحتاج MySQL محلياً: ينشئ قاعدةً مؤقتة ويحذفها بعده، ولا يقبل غير
// 127.0.0.1/localhost. MEETINGS_TEST_MYSQL=mysql://user:pass@127.0.0.1:3306 يغيّر الاتصال؛
// وبلا MySQL يُتخطّى ويُقال ذلك صراحةً.

import fs from "fs";
import os from "os";
import path from "path";
import { Readable } from "stream";
import Sequelize from "sequelize";

import * as M from "../src/Helpers/meetings.mjs";
import {
    contentDisposition, isStoredName, meetingFileProblem, resolveMeetingFilesDir, signedFilePath,
    storeMeetingFile, verifyFileSignature, LINK_TTL_SECONDS,
} from "../src/Helpers/meetingFiles.mjs";
import { allocateSerial } from "../src/Helpers/meetingCounter.mjs";
import { UPLOADS_DIR } from "../src/Helpers/Upload.mjs";
import { MODULE_MUTATIONS } from "../src/Helpers/clubModules.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

// ── الرقم ──

check("الصيغة MTG-السنة-أربع خانات", M.formatMeetingNumber(2026, 7), "MTG-2026-0007");
check("وما فوق 9999 لا يُقصّ", M.formatMeetingNumber(2026, 12345), "MTG-2026-12345");
check("تسلسل صفر يُرفض", throws(() => M.formatMeetingNumber(2026, 0)), true);
check("القراءة بأرقام عربية ومسافات", M.parseMeetingNumber(" mtg-٢٠٢٦-٠٠٠٧ "), { year: 2026, serial: 7 });
check("وما ليس رقم اجتماع null", M.parseMeetingNumber("MSG-2026-000001"), null);
check("سنة الرقم سنة تاريخ الاجتماع لا يوم إنشائه", M.meetingYear("2027-01-04", new Date("2026-12-20T10:00:00Z")), 2027);
check("ووقت الإجراء بتوقيت مسقط أياً كان توقيت الخادم", [M.muscatStamp("2026-12-12T23:38:00Z"), M.muscatStamp(null)], ["2026-12-13 03:38", null]);
check("اليوم بتوقيت مسقط: 20:30 UTC ليلة رأس السنة سنةٌ جديدة", M.muscatDate(new Date("2026-12-31T20:30:00Z")), "2027-01-01");

// ── صاحب الاجتماع ──

const CLUB_A = "club-a", CLUB_B = "club-b", TEAM_A1 = "team-a1", TEAM_B1 = "team-b1";
check("مفتاح النادي", M.scopeKeyOf({ idClub: CLUB_A }), "club:club-a");
check("ومفتاح الفريق يتقدّم على ناديه", M.scopeKeyOf({ idClub: CLUB_A, idTeam: TEAM_A1 }), "team:team-a1");
check("السجل القديم للنادي يُعرف من عموده", M.meetingScopeKey({ id_club: CLUB_A, id_team: null }), "club:club-a");
check("والقديم للفريق من عمود الفريق", M.meetingScopeKey({ id_club: null, id_team: TEAM_A1 }), "team:team-a1");

const head = (kind, extra = {}) => ({ kind, idUser: `u-${kind}`, idPerson: `p-${kind}`, isHead: true, codes: [], ...extra });
const clubA = head("club", { idClub: CLUB_A, idUser: "u-ca", idPerson: "p-ca" });
const clubB = head("club", { idClub: CLUB_B, idUser: "u-cb", idPerson: "p-cb" });
const teamA1 = head("team", { idTeam: TEAM_A1, idClub: CLUB_A, idUser: "u-ta", idPerson: "p-ta" });
const viewer = { kind: "club", idClub: CLUB_A, idUser: "u-v", idPerson: "p-v", isHead: false, codes: ["1"] };
const adder = { ...viewer, idUser: "u-add", idPerson: "p-add", codes: ["1", "2"] };
const editor = { ...viewer, idUser: "u-ed", idPerson: "p-ed", codes: ["1", "3"] };
const deleter = { ...viewer, idUser: "u-del", idPerson: "p-del", codes: ["1", "4"] };
const nobody = { kind: "club", idClub: CLUB_A, idUser: "u-n", idPerson: "p-n", isHead: false, codes: [] };
const admin = { kind: "admin", idUser: "u-admin" };

const clubMeeting = { id: "m1", scope_key: "club:club-a", id_club: CLUB_A, status: "scheduled", meeting_date: "2026-12-20", start_time: "18:30:00", subject: "مجلس الإدارة", reference: "MTG-2026-0001" };
const teamMeeting = { id: "m2", scope_key: "team:team-a1", id_team: TEAM_A1, status: "scheduled", meeting_date: "2026-12-20", start_time: "10:00", subject: "إدارة الفريق" };
const legacy = { id: "m3", id_club: CLUB_A, subject: "محضر قديم", names_attending: "ناصر، سالم", createdAt: new Date("2025-05-01T10:00:00Z") };

// ── الفصل بين الأندية والفرق (القسم 18، والاختبار 14) ──

check("النادي يملك اجتماعه", M.ownsMeeting(clubMeeting, clubA), true);
check("ولا يملك نادٍ آخر اجتماعه", M.ownsMeeting(clubMeeting, clubB), false);
check("ولا يملك النادي اجتماع فريقه", M.ownsMeeting(teamMeeting, clubA), false);
check("ولا الفريق اجتماع ناديه", M.ownsMeeting(clubMeeting, teamA1), false);
check("النادي الآخر لا يرى الاجتماع", M.canViewMeeting(clubMeeting, clubB, []), false);
check("ولا يعدّله ولو كان مدير ناديه", M.canEditMeeting(clubMeeting, clubB, []), false);
check("ولا يحذفه", M.canDeleteMeeting(clubMeeting, clubB), false);
check("والسجل القديم لا يراه نادٍ آخر", M.canViewMeeting(legacy, clubB, []), false);
check("ويراه صاحبه", M.canViewMeeting(legacy, clubA, []), true);

// ── الصلاحيات (الاختبار 13) ──

check("بلا «عرض» لا يرى اجتماعات ناديه", M.canViewMeeting(clubMeeting, nobody, []), false);
check("و«عرض» يرى", M.canViewMeeting(clubMeeting, viewer, []), true);
check("و«عرض» وحده لا يُنشئ", M.canCreateMeeting(viewer), false);
check("و«اضافة» تُنشئ", M.canCreateMeeting(adder), true);
check("ومدير النادي يُنشئ بلا رموز", M.canCreateMeeting(clubA), true);
check("ومدير المنصة لا يُنشئ لنادٍ", M.canCreateMeeting(admin), false);
check("و«اضافة» لا تعدّل", M.canEditMeeting(clubMeeting, adder, []), false);
check("و«تعديل» تعدّل", M.canEditMeeting(clubMeeting, editor, []), true);
check("و«تعديل» لا تحذف", M.canDeleteMeeting(clubMeeting, editor), false);
check("و«حذف» تحذف", M.canDeleteMeeting(clubMeeting, deleter), true);

const parts = [
    { id: "pa", role: "chair", id_person: "p-v", id_user: "u-v", name: "رئيس", invited_at: new Date() },
    { id: "pb", role: "secretary", id_person: "p-n", id_user: "u-n", name: "مقرر", invited_at: new Date() },
    { id: "pc", role: "member", id_person: "p-ta", id_user: "u-ta", name: "رئيس الفريق", invited_at: new Date(), response: "pending" },
    { id: "pd", role: "member", id_person: null, id_user: null, source: "assembly", source_id: "as1", name: "عضو جمعية" },
];
check("رئيس الاجتماع من حسابات النادي يعدّله بلا «تعديل»", M.canEditMeeting(clubMeeting, viewer, parts), true);
check("والمقرر كذلك ولو بلا «عرض»", M.canEditMeeting(clubMeeting, nobody, parts), true);
check("والمقرر يرى الاجتماع بصفته مدعوّاً", M.canViewMeeting(clubMeeting, nobody, parts), true);
check("رئيس فريقٍ مدعوٌّ لاجتماع ناديه يراه", M.canViewMeeting(clubMeeting, teamA1, parts), true);
check("ولا يعدّله: ليس من حسابات صاحبه", M.canEditMeeting(clubMeeting, teamA1, parts), false);
check("ومدير المنصة يرى", M.canViewMeeting(clubMeeting, admin, []), true);
check("ولا يعدّل", M.canEditMeeting(clubMeeting, admin, []), false);

const held = { ...clubMeeting, status: "held" };
check("الاجتماع المنعقد لا يحذفه صاحب «حذف»", Boolean(M.deleteProblem(held, deleter)), true);
check("ويحذفه مدير النادي", M.deleteProblem(held, clubA), null);
check("والسجل القديم يحذفه صاحب «حذف» كما كان", M.deleteProblem(legacy, deleter), null);

// ── الدعوة والرد (الاختبار 2) ──

check("المدعوّ يردّ على دعوته", M.canRespond(parts[2], teamA1), true);
check("ولا يردّ غيره عنه", M.canRespond(parts[2], clubB), false);
check("ويردّ المنظّم نيابةً عنه", M.canRespond(parts[2], editor, { canEdit: true }), true);
check("الرد قبل إرسال الدعوة يُرفض", M.responseProblem(clubMeeting, { ...parts[2], invited_at: null }, "accepted"), "لم تُرسل الدعوة بعد");
check("والرد بقيمةٍ مجهولة يُرفض", Boolean(M.responseProblem(clubMeeting, parts[2], "maybe")), true);
check("والاعتذار بملاحظة يمرّ", M.responseProblem(clubMeeting, parts[2], "declined", "سفر"), null);
check("ولا ردّ على اجتماعٍ ملغى", M.responseProblem({ ...clubMeeting, status: "cancelled" }, parts[2], "accepted"), "الاجتماع ملغى");
check("ولا دعوات لاجتماعٍ منعقد", M.invitationProblem(held), "الاجتماع انعقد");
check("ولا للسجل القديم", Boolean(M.invitationProblem(legacy)), true);

// ── الحضور (الاختبار 2) ──

const dayOf = new Date("2026-12-20T15:00:00Z");
check("الحضور قبل يوم الاجتماع يُرفض", M.attendanceProblem(clubMeeting, [], new Date("2026-12-19T10:00:00Z")), "يُسجَّل الحضور يوم الاجتماع أو بعده");
check("ويوم الاجتماع يمرّ", M.attendanceProblem(clubMeeting, [{ attendance: "present", check_in: "18:35" }], dayOf), null);
check("والانصراف قبل الحضور يُرفض", M.attendanceProblem(clubMeeting, [{ attendance: "present", check_in: "19:00", check_out: "18:00" }], dayOf), "وقت الانصراف بعد وقت الحضور");
check("ووقت الحضور للغائب يُرفض", Boolean(M.attendanceProblem(clubMeeting, [{ attendance: "absent", check_in: "18:00" }], dayOf)), true);
check("وحالةٌ مجهولة تُرفض", Boolean(M.attendanceProblem(clubMeeting, [{ attendance: "late" }], dayOf)), true);
check("ولا حضور لاجتماعٍ ملغى", M.attendanceProblem({ ...clubMeeting, status: "cancelled" }, [], dayOf), "الاجتماع ملغى");
check("ملخّص الحضور", M.attendanceSummary([
    { response: "accepted", attendance: "present" }, { response: "declined", attendance: "excused" },
    { response: "pending", attendance: "absent" }, { response: "pending" },
]), { invited: 4, accepted: 1, declined: 1, pending: 2, present: 1, absent: 1, excused: 1, unmarked: 1 });

// ── القرارات والمحضر ينتظران الحضور: من يسجّله ومتى (العميل، 2026-12-21) ──
//
// رئيس الاجتماع رأى «مؤكد الحضور» على الجميع فظنّ الحضور مسجَّلاً، ولم يجد ما يضيف به قراراً.

const hint = (caller, meeting = clubMeeting, who = parts, now = dayOf) => M.attendanceHint(meeting, caller, who, now);
check("الرد «سيحضر»، والحضور «حاضر»: لا يُقرأ أحدهما مكان الآخر", [M.responseLabel("accepted"), M.attendanceLabel("present")], ["سيحضر", "حاضر"]);
check("وإشعار المنظّم كذلك", M.responseNotice(clubMeeting, { name: "سالم", response: "accepted" }), "سالم سيحضر اجتماع «مجلس الإدارة» (MTG-2026-0001)");
check("لمن يسجّله: سجّل من حضر، والرد وحده لا يكفي", hint(viewer), "سجّل من حضر الاجتماع فعلاً، ثم تُضاف القرارات ويُعدّ المحضر. الرد على الدعوة وحده لا يكفي.");
check("وقبل يومه: متى يُفتح، بيومه وتاريخه", hint(viewer, clubMeeting, parts, new Date("2026-12-19T10:00:00Z")), "يُسجَّل الحضور يوم الاجتماع، الأحد 20 ديسمبر 2026، ثم تُضاف القرارات ويُعدّ المحضر.");
check("ويومه بتوقيت مسقط: 20:30 UTC ليلته يومُه", hint(viewer, clubMeeting, parts, new Date("2026-12-19T20:30:00Z")) === hint(viewer), true);
check("ولمن لا يسجّله: من يسجّله", hint(teamA1), "يسجّل الحضور رئيس الاجتماع أو مقرره، ثم تُضاف القرارات ويُعدّ المحضر.");
check("ولا يُذكر مقررٌ لاجتماعٍ بلا مقرر", hint(teamA1, clubMeeting, [parts[0], parts[2]]), "يسجّل الحضور رئيس الاجتماع، ثم تُضاف القرارات ويُعدّ المحضر.");
check("ومقررٌ حسابه في فريق لا يُقال له «يسجّله المقرر»", hint(teamA1, clubMeeting, [parts[0], { ...parts[2], role: "secretary" }]), "يسجّل الحضور من يملك تعديل الاجتماعات في النادي، ثم تُضاف القرارات ويُعدّ المحضر.");
check("سُجّل الجميع غائبين: لم ينعقد", /^سُجّل الحضور بلا حاضرٍ واحد/.test(hint(viewer, clubMeeting, parts.map((p) => ({ ...p, attendance: "absent" })))), true);
check("وبعد تسجيل حاضرٍ لا جملة، ولا لملغىً ولا لسجلٍّ سابق", [
    hint(viewer, held, [{ ...parts[0], attendance: "present" }]), hint(viewer, { ...clubMeeting, status: "cancelled" }), hint(clubA, legacy),
], [null, null, null]);

// ── حالة الاجتماع ──

check("الإلغاء يحتاج سبباً", M.statusChangeProblem(clubMeeting, "cancelled"), "اكتب سبب الإلغاء");
check("والإلغاء بسبب يمرّ", M.statusChangeProblem(clubMeeting, "cancelled", { reason: "تعارض" }), null);
check("الملغى يعود مجدولاً", M.statusChangeProblem({ ...clubMeeting, status: "cancelled" }, "scheduled"), null);
check("والملغى لا يصير منعقداً", Boolean(M.statusChangeProblem({ ...clubMeeting, status: "cancelled" }, "held")), true);
check("والمنعقد بحضورٍ مسجّل لا يعود مجدولاً", Boolean(M.statusChangeProblem(held, "scheduled", { hasAttendance: true })), true);
check("والسجل القديم لا تتغيّر حالته", Boolean(M.statusChangeProblem(legacy, "cancelled", { reason: "x" })), true);
check("السجل القديم يُعرض منعقداً بتاريخ تسجيله", [M.effectiveStatus(legacy), M.effectiveDate(legacy)], ["held", "2025-05-01"]);

// ── التحقق من الإدخال (الاختبار 1) ──

const valid = { title: "مجلس الإدارة", id_meeting_type: "t1", meeting_date: "2026-12-20", start_time: "18:30", end_time: "20:00", mode: "in_person", location: "المقر" };
const people = [
    { role: "chair", source: "club_management", source_id: "cm1", id_person: "p1", name: "أحمد" },
    { role: "secretary", source: "assembly", source_id: "as1", name: "سالم" },
    { role: "guest", source: "guest", name: "ضيف" },
];
check("اجتماع صحيح يمرّ", M.meetingInputProblem(valid, people, "club"), null);
check("بلا عنوان يُرفض", M.meetingInputProblem({ ...valid, title: " " }, people), "اكتب عنوان الاجتماع");
check("بتاريخٍ مستحيل يُرفض", M.meetingInputProblem({ ...valid, meeting_date: "2026-02-30" }, people), "اختر تاريخ الاجتماع");
check("والنهاية قبل البداية تُرفض", M.meetingInputProblem({ ...valid, end_time: "18:00" }, people), "وقت النهاية بعد وقت البداية");
check("والحضوري بلا مكان يُرفض", M.meetingInputProblem({ ...valid, location: "" }, people), "اكتب مكان الاجتماع");
check("وعن بُعد بلا مكان يمرّ", M.meetingInputProblem({ ...valid, mode: "remote", location: "" }, people), null);
check("ورابطٌ ليس http يُرفض", Boolean(M.meetingInputProblem({ ...valid, remote_link: "javascript:alert(1)" }, people)), true);
check("بلا رئيس يُرفض", M.meetingInputProblem(valid, people.slice(1)), "اختر رئيس الاجتماع");
check("ورئيسان يُرفضان", M.meetingInputProblem(valid, [...people, { ...people[0], source_id: "cm2", id_person: "p2" }]), "للاجتماع رئيسٌ واحد");
check("والشخص نفسه مرتين يُرفض (وإن جاء من سجلّين)",
    /مرتين/.test(M.meetingInputProblem(valid, [...people, { role: "member", source: "member", source_id: "m9", id_person: "p1", name: "أحمد" }]) || ""), true);
check("ومصدر الفريق في اجتماع النادي يُرفض", Boolean(M.meetingInputProblem(valid, [...people, { role: "member", source: "technical", source_id: "t9", name: "مدرب" }], "club")), true);
check("والمدعوّ بلا سجل (لا ضيف) يُرفض", M.meetingInputProblem(valid, [...people, { role: "member", source: "assembly", name: "كتابة" }]), "اختر المدعوّ من القائمة");
check("الأسماء للعمود القديم لا تتجاوز 255", M.legacyNamesAttending(Array.from({ length: 60 }, (_, i) => ({ name: `عضو رقم ${i}` }))).length <= 255, true);

// ── جدول الأعمال (الاختبار 3) ──

check("بندٌ بعنوان يمرّ", M.agendaItemProblem({ title: "الميزانية", discussion: "نوقشت" }, 3, { isNew: true }), null);
check("وبلا عنوان يُرفض", M.agendaItemProblem({ title: "" }), "اكتب عنوان البند");
check("والبند المئة والواحد يُرفض", Boolean(M.agendaItemProblem({ title: "x" }, 100, { isNew: true })), true);
check("الترتيب الكامل يمرّ", M.reorderProblem(["a", "b", "c"], ["c", "a", "b"]), null);
check("والناقص يُرفض", Boolean(M.reorderProblem(["a", "b"], ["a"])), true);
check("والمكرّر يُرفض", Boolean(M.reorderProblem(["a", "b"], ["a", "a"])), true);
check("وبندٌ غريب يُرفض", M.reorderProblem(["a", "b"], ["a", "z"]), "بندٌ ليس من هذا الاجتماع");

// ── البحث والتصفية (القسم 12) ──

const rows = [
    { meeting: clubMeeting, typeName: "اجتماع مجلس الإدارة", participants: [{ name: "أحمد بن سعيد" }, { name: "سالم الهنائي" }] },
    { meeting: { ...clubMeeting, id: "x2", reference: "MTG-2026-0002", subject: "لجنة المسابقات", meeting_date: "2026-11-01", status: "held" }, typeName: "اجتماع لجنة", participants: [{ name: "خالد" }] },
    { meeting: legacy, typeName: "", participants: [] },
];
const now = new Date("2026-12-10T08:00:00Z");
check("البحث برقم الاجتماع", M.filterMeetings(rows, { search: "mtg-2026-0002" }, now).map((r) => r.meeting.id), ["x2"]);
check("وباسم مدعوّ بلا همزة ولا تشكيل", M.filterMeetings(rows, { search: "احمد" }, now).map((r) => r.meeting.id), ["m1"]);
check("وبالنوع", M.filterMeetings(rows, { search: "لجنة" }, now).map((r) => r.meeting.id), ["x2"]);
check("وبأسماء السجل القديم", M.filterMeetings(rows, { search: "سالم" }, now).map((r) => r.meeting.id).sort(), ["m1", "m3"]);
check("القادمة وحدها", M.filterMeetings(rows, { tab: "upcoming" }, now).map((r) => r.meeting.id), ["m1"]);
check("والمنعقدة تشمل القديم", M.filterMeetings(rows, { tab: "held" }, now).map((r) => r.meeting.id), ["x2", "m3"]);
check("وبالفترة", M.filterMeetings(rows, { from: "2026-11-01", to: "2026-11-30" }, now).map((r) => r.meeting.id), ["x2"]);
check("مؤشرات اللوحة", M.dashboardCounts(rows.map((r) => r.meeting), now),
    { total: 3, upcoming: 1, held: 2, postponed: 0, cancelled: 0, thisMonth: 1 });

// ── الإشعارات والتذكير (القسم 15) ──

check("نص الدعوة لا يتجاوز عمود الإشعار", M.invitationNotice({ ...clubMeeting, subject: "ع".repeat(400) }).length <= 255, true);
check("ويذكر اليوم والتاريخ والوقت والمكان", M.invitationNotice({ ...clubMeeting, location: "المقر" }, { owner: "نادي أ" }),
    "دعوة من نادي أ لحضور «مجلس الإدارة» (MTG-2026-0001) — الأحد 2026-12-20 18:30، المقر");
const invited = { ...clubMeeting, invitations_sent_at: new Date() };
check("التذكير قبل الموعد بأقل من يوم", M.reminderDue(invited, new Date("2026-12-20T00:00:00Z")), true);
check("ولا تذكير قبل ذلك", M.reminderDue(invited, new Date("2026-12-18T10:00:00Z")), false);
check("ولا بعد الموعد", M.reminderDue(invited, new Date("2026-12-20T15:00:00Z")), false);
check("ولا مرتين", M.reminderDue({ ...invited, reminder_sent_at: new Date() }, new Date("2026-12-20T00:00:00Z")), false);
check("ولا قبل إرسال الدعوات", M.reminderDue(clubMeeting, new Date("2026-12-20T00:00:00Z")), false);
check("بدء الاجتماع بتوقيت مسقط", M.meetingStartsAt(clubMeeting).toISOString(), "2026-12-20T14:30:00.000Z");
check("من لا حساب له ولا شخص لا يُبلَّغ", M.notifiable(parts[3]), false);
check("والمعتذر لا يُذكَّر", M.notifiable({ id_user: "u", response: "declined" }, { onlyAccepted: true }), false);

check("الصفة الإنجليزية تُحفظ بالعربية", [M.roleTitle("member"), M.roleTitle(" Manager "), M.roleTitle("firstDegree"), M.roleTitle("أمين السر")], ["عضو", "مدير الفريق", "الفريق الأول", "أمين السر"]);

// ── قسم الاجتماعات المُطفأ يرفض كل العمليات ──

for (const name of ["scheduleMeeting", "editMeeting", "setMeetingStatus", "sendMeetingInvitations", "respondMeetingInvitation",
    "recordMeetingAttendance", "saveMeetingAgendaItem", "deleteMeetingAgendaItem", "reorderMeetingAgenda",
    "addMeetingFiles", "deleteMeetingFile", "saveMeetingType", "deleteMeetingType"]) {
    check(`«${name}» في قسم الاجتماعات`, MODULE_MUTATIONS.meetings.includes(name), true);
}

// ── المرفقات المحمية ──

check("PDF يُقبل", meetingFileProblem("جدول الأعمال.pdf"), null);
check("وملفٌ تنفيذي يُرفض", Boolean(meetingFileProblem("x.exe")), true);
check("واسمٌ يحاول الخروج من المجلد ليس اسماً مخزّناً", isStoredName("../../.env"), false);
check("والمجلد الخاص خارج مجلد الرفع العام", path.relative(UPLOADS_DIR, resolveMeetingFilesDir()).startsWith(".."), true);
check("ومجلدٌ داخل الرفع العام يُرفض", throws(() => resolveMeetingFilesDir(path.join(UPLOADS_DIR, "meetings"))), true);

const secret = "test-secret";
const t0 = Date.UTC(2026, 11, 10, 8, 0, 0);
const link = signedFilePath("f1", { now: t0, secret });
const [, , id, exp, sig] = link.path.split("/");
check("الرابط الموقّع يُقبل", verifyFileSignature(id, exp, sig, { now: t0 + 1000, secret }), true);
check("وبعد انتهاء صلاحيته يُرفض", verifyFileSignature(id, exp, sig, { now: t0 + (LINK_TTL_SECONDS + 5) * 1000, secret }), false);
// بحرفٍ أخير غير حرفه: «A» ثابتةً كانت تطابقه أحياناً فلا يتغيّر التوقيع.
check("وتوقيعٌ معدَّل يُرفض", verifyFileSignature(id, exp, sig.slice(0, -1) + (sig.endsWith("A") ? "B" : "A"), { now: t0, secret }), false);
check("ولملفٍ آخر يُرفض", verifyFileSignature("f2", exp, sig, { now: t0, secret }), false);
check("وانتهاءٌ مُطال يُرفض", verifyFileSignature(id, String(Number(exp) + 3600), sig, { now: t0, secret }), false);
check("وبسرٍّ آخر يُرفض", verifyFileSignature(id, exp, sig, { now: t0, secret: "other" }), false);
check("الاسم العربي في التنزيل", contentDisposition("محضر.pdf", "x.PDF"), `inline; filename="____.pdf"; filename*=UTF-8''${encodeURIComponent("محضر.pdf")}`);

{
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "meeting-files-"));
    const upload = (name, bytes) => Promise.resolve({ filename: name, createReadStream: () => Readable.from([Buffer.alloc(bytes, 1)]) });
    const stored = await storeMeetingFile(upload("جدول.pdf", 100), { dir });
    check("الملف يُكتب في المجلد الخاص باسمٍ نكتبه نحن", [isStoredName(stored.file_name), stored.size_bytes, stored.label], [true, 100, "جدول.pdf"]);
    let tooBig = null;
    try { await storeMeetingFile(upload("كبير.pdf", 2048), { dir, limit: 1024 }); } catch (error) { tooBig = error.code; }
    check("والأكبر من الحد يُرفض", tooBig, "FILE_TOO_LARGE");
    check("ولا يبقى منه شيء", fs.readdirSync(dir).length, 1);
    fs.rmSync(dir, { recursive: true, force: true });
}

// ── تفرّد الأرقام تحت التزامن (الاختبار 1) — MySQL محلي ──

const url = process.env.MEETINGS_TEST_MYSQL || "mysql://root@127.0.0.1:3306";
const host = (() => { try { return new URL(url).hostname; } catch { return ""; } })();
if (!["127.0.0.1", "localhost"].includes(host)) {
    console.log(`\x1b[33m–\x1b[0m اختبار التزامن متخطّى: لا يعمل إلا على MySQL محلي (${host || "?"})`);
} else {
    const server = new Sequelize(url, { logging: false, dialect: "mysql", pool: { max: 20 } });
    let reachable = true;
    try { await server.authenticate(); } catch { reachable = false; }
    if (!reachable) {
        console.log("\x1b[33m–\x1b[0m اختبار التزامن متخطّى: لا MySQL محلي على", url.replace(/\/\/[^@]*@/, "//"));
        await server.close();
    } else {
        const name = `meetings_test_${process.pid}_${Date.now()}`;
        await server.query(`CREATE DATABASE \`${name}\``);
        const db = new Sequelize(`${url.replace(/\/$/, "")}/${name}`, { logging: false, dialect: "mysql", pool: { max: 25 } });
        try {
            await db.query(`CREATE TABLE meeting_counters (kind VARCHAR(20) NOT NULL, scope_key VARCHAR(45) NOT NULL, year INT NOT NULL,
                last_number INT NOT NULL DEFAULT 0, PRIMARY KEY (kind, scope_key, year)) ENGINE=InnoDB`);
            await db.query(`CREATE TABLE meetings (id INT AUTO_INCREMENT PRIMARY KEY, scope_key VARCHAR(45) NULL, reference VARCHAR(20) NULL,
                UNIQUE KEY uq_meetings_scope_reference (scope_key, reference)) ENGINE=InnoDB`);
            const create = (scopeKey, fail = false) => db.transaction(async (transaction) => {
                const serial = await allocateSerial(db, { scopeKey, year: 2026 }, transaction);
                const reference = M.formatMeetingNumber(2026, serial);
                await db.query("INSERT INTO meetings (scope_key, reference) VALUES (?, ?)", { replacements: [scopeKey, reference], transaction });
                if (fail) throw new Error("rollback");
                return reference;
            });
            const N = 40;
            const results = await Promise.allSettled([
                ...Array.from({ length: N }, () => create("club:A")),
                ...Array.from({ length: 10 }, () => create("club:B")),
                ...Array.from({ length: 5 }, () => create("club:A", true)),
            ]);
            const okA = results.slice(0, N).filter((r) => r.status === "fulfilled").map((r) => r.value);
            check(`${N} إنشاءً متزامناً لنادٍ واحد كلها نجحت`, okA.length, N);
            check("وأرقامها كلها مختلفة", new Set(okA).size, N);
            const stored = await db.query("SELECT reference FROM meetings WHERE scope_key = 'club:A' ORDER BY reference", { type: Sequelize.QueryTypes.SELECT });
            check("ومتتالية بلا ثغرة (الفاشل يُرجع رقمه)", stored.map((r) => r.reference),
                Array.from({ length: N }, (_, i) => M.formatMeetingNumber(2026, i + 1)));
            const okB = results.slice(N, N + 10).filter((r) => r.status === "fulfilled").map((r) => r.value).sort();
            check("ونادٍ آخر يبدأ من واحد", okB[0], "MTG-2026-0001");
            let duplicate = null;
            try { await db.query("INSERT INTO meetings (scope_key, reference) VALUES ('club:A', 'MTG-2026-0001')"); } catch (error) { duplicate = error.name; }
            check("والفهرس الفريد يمنع رقماً مكرّراً لو تجاوز أحدٌ العدّاد", duplicate, "SequelizeUniqueConstraintError");
        } finally {
            await db.close();
            await server.query(`DROP DATABASE \`${name}\``);
            await server.close();
        }
    }
}

console.log(fail ? `\x1b[31m${fail} failed\x1b[0m, ${pass} passed` : `\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
