// القرارات والتوصيات ومتابعة تنفيذها والتقارير — المرحلة الثالثة (وثيقة العميل 2026-12-10):
// الحالة و«متأخر» التلقائي، ومن يرى ومن يحدّث ومن يُغلق، والتكليف، والتنبيهات، والبحث،
// والتقارير التسعة.
//
//   node tests/test-meeting-decisions.mjs        (بلا قاعدة بيانات)

import * as M from "../src/Helpers/meetings.mjs";
import * as MM from "../src/Helpers/meetingMinutes.mjs";
import * as MD from "../src/Helpers/meetingDecisions.mjs";
import { buildReport, MEETING_REPORTS, periodProblem } from "../src/Helpers/meetingReports.mjs";
import { MODULE_MUTATIONS } from "../src/Helpers/clubModules.mjs";
import { typeDefs } from "../src/Graphql/Schemas/MeetingDecision.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

const account = (n, extra = {}) => ({ kind: "club", idClub: "A", idUser: `u${n}`, idPerson: `p${n}`, isHead: false, codes: [], ...extra });
const head = account(1, { isHead: true });
const secretary = account(2);
const viewer = account(4, { codes: ["1"] });
const approver = account(5, { codes: ["1", "5"] });
const doer = { kind: "team", idTeam: "T", idClub: "A", idUser: "u6", idPerson: "p6", isHead: true, codes: [] };
const member = { kind: "team", idTeam: "T2", idClub: "A", idUser: "u7", idPerson: "p7", isHead: true, codes: [] };
const otherHead = account(8, { idClub: "B", isHead: true });
const admin = { kind: "admin", idUser: "u9" };

const participants = [
    { id: "x1", role: "chair", name: "سالم ناصر", id_person: "p1", id_user: "u1", attendance: "present" },
    { id: "x2", role: "secretary", name: "مقرر محمد", id_person: "p2", id_user: "u2", attendance: "present" },
    { id: "x7", role: "member", name: "ناصر علي", id_person: "p7", id_user: "u7", attendance: "absent" },
];
const meeting = { id: "m", scope_key: "club:A", id_club: "A", status: "held", subject: "مجلس الإدارة", reference: "MTG-2026-0001", meeting_date: "2026-12-10", id_meeting_type: "t1" };
const minutes = (status, extra = {}) => ({ id: "n", reference: "MIN-2026-0001", status, version: 1, revision: 1, ...extra });
const decision = (extra = {}) => ({
    id: "d", id_meeting: "m", reference: "DEC-2026-0001", kind: "decision", text: "شراء معدات", issued_text: "شراء معدات", priority: "normal", status: "new",
    issued_at: "2026-12-11T08:00:00Z", due_date: "2026-12-20", id_person_responsible: "p6", id_user_responsible: "u6", responsible_name: "خالد سعيد", ...extra,
});
// ظهراً بمسقط.
const on = (day) => new Date(`${day}T08:00:00Z`);

// ── الرقم ──
check("DEC-السنة-أربع خانات", MD.formatDecisionNumber(2026, 12), "DEC-2026-0012");

// ── «متأخر» تلقائياً ──
const status = (extra, day) => MD.effectiveStatus(decision(extra), on(day));
check("يوم الاستحقاق ليس تأخيراً، وبعده متأخر", [status({}, "2026-12-20"), status({}, "2026-12-21")], ["new", "late"]);
check("يتأخر عند منتصف ليل مسقط لا ليل الخادم", [MD.effectiveStatus(decision(), new Date("2026-12-20T19:59:00Z")), MD.effectiveStatus(decision(), new Date("2026-12-20T20:01:00Z"))], ["new", "late"]);
check("قيد التنفيذ يتأخر كذلك؛ والمكتمل والملغي لا", ["in_progress", "completed", "cancelled"].map((s) => status({ status: s }, "2026-12-25")), ["late", "completed", "cancelled"]);
check("بلا استحقاق لا يتأخر، ولا قبل اعتماد المحضر", [status({ due_date: null }, "2027-01-01"), status({ issued_at: null }, "2027-01-01")], ["new", "new"]);
check("من سلّم التنفيذ وينتظر الإغلاق ليس متأخراً", status({ status: "in_progress", closure_requested_at: "2026-12-19T08:00:00Z" }, "2026-12-25"), "in_progress");
check("أيام التأخير", [MD.daysLate(decision(), on("2026-12-20")), MD.daysLate(decision(), on("2026-12-23"))], [0, 3]);
check("المكتمل 100%", [MD.progressOf(decision({ status: "completed", progress: 60 })), MD.progressOf(decision({ progress: 60 })), MD.progressOf(decision())], [100, 60, null]);

// ── من يرى ──
const sees = (d, caller, m = minutes("approved")) => MD.canSeeDecision(d, { meeting, minutes: m, caller, participants });
check("النافذ: أهل الاجتماع، والعارض، والمسؤول ولو لم يُدعَ", [head, secretary, viewer, member, doer].map((c) => sees(decision(), c)), [true, true, true, true, true]);
check("ونادٍ آخر ومن لا حساب له: لا", [sees(decision(), otherHead), sees(decision(), { kind: null })], [false, false]);
check("قبل الاعتماد: الكاتب والمعتمِد فقط", [secretary, head, approver, viewer, member, doer].map((c) => sees(decision({ issued_at: null }), c, minutes("draft"))), [true, true, true, false, false, false]);
check("وفي المراجعة يراه الأعضاء، لا المسؤول من خارج الاجتماع", [member, doer, viewer].map((c) => sees(decision({ issued_at: null }), c, minutes("review"))), [true, false, false]);
check("المُعاد فتحه: العارض يقرأ النص المعتمد لا المعدَّل", [true, false].map((w) => MD.visibleText(decision({ text: "معدَّل" }), { seesWorking: w })), ["معدَّل", "شراء معدات"]);

// ── من يفعل ──
check("يكتب: المقرر والرئيس؛ ويُغلق: الرئيس وصلاحية الاعتماد", [[secretary, head, approver, doer].map((c) => MD.canWriteDecisions(meeting, c, participants)), [secretary, head, approver, doer].map((c) => MD.canCloseDecisions(meeting, c, participants))], [[true, true, false, false], [false, true, true, false]]);
check("مدير المنصة يرى ولا يفعل", [sees(decision(), admin), MD.canManageDecision(meeting, admin, participants), MD.isResponsible(decision({ id_user_responsible: "u9" }), admin)], [true, false, false]);
const pending = (d, c) => MD.pendingActionOf(d, { meeting, caller: c, participants });
check("ما ينتظر كلاً", [pending(decision(), doer), pending(decision(), head), pending(decision({ closure_requested_at: "x" }), head), pending(decision({ closure_requested_at: "x" }), doer), pending(decision({ issued_at: null }), doer)], ["execute", null, "close", null, null]);

// ── الكتابة ──
check("تُكتب بعد الانعقاد وقبل المراجعة", [MD.writeProblem(meeting, null), MD.writeProblem(meeting, minutes("draft"))], [null, null]);
check("ولا تُكتب لاجتماعٍ لم ينعقد، ولا ومحضره قيد الاعتماد أو معتمد", [MD.writeProblem({ ...meeting, status: "scheduled" }), MD.writeProblem(meeting, minutes("review")), MD.writeProblem(meeting, minutes("approved"))].map(Boolean), [true, true, true]);
const input = (extra = {}) => MD.decisionInputProblem({ text: "نص", kind: "decision", priority: "normal", due_date: null, ...extra }, meeting, { isNew: true, count: 0 });
check("الإدخال السليم", [input(), input({ due_date: "2026-12-10" }), input({ kind: "recommendation", priority: "urgent" })], [null, null, null]);
check("والمرفوض", [input({ text: " " }), input({ kind: "x" }), input({ priority: "x" }), input({ due_date: "2026-12-09" }), input({ due_date: "2026-02-31" }), input({ text: "س".repeat(5001) })].map(Boolean), [true, true, true, true, true, true]);
check("النافذ لا يُحذف", [MD.deleteProblem(decision({ issued_at: null })), Boolean(MD.deleteProblem(decision()))], [null, true]);

check("والملغى يُقال إنه ملغى، لا «سجّل الحضور»", [MD.writeProblem({ ...meeting, status: "cancelled" }), MM.createProblem({ ...meeting, status: "cancelled" }, participants)].map((p) => /^الاجتماع ملغى/.test(p)), [true, true]);

// ── «إضافة قرار» و«إعداد محضر» من الصفحة العامة (العميل، 2026-12-21) ──
const today = on("2026-12-21");
const unmarked = participants.map((p) => ({ ...p, attendance: null }));
const pick = (id, extra = {}, more = {}) => ({ meeting: { ...meeting, id, meeting_date: "2026-12-21", ...extra }, minutes: null, caller: secretary, participants: unmarked, ...more });
const state = (purpose, extra, more) => MD.writeState(purpose, pick("m", extra, more), today);
check("اجتماع اليوم ينتظر حضوره: يظهر في القائمتين بملاحظته", ["decisions", "minutes"].map((x) => state(x, { status: "scheduled" })), ["attendance", "attendance"]);
check("والمؤجَّل الذي حلّ يومه كذلك", state("decisions", { status: "postponed" }), "attendance");
check("والمنعقد المسجَّل جاهز", ["decisions", "minutes"].map((x) => state(x, {}, { participants })), ["ready", "ready"]);
check("وما لم يأتِ يومه يُقال ذلك", ["decisions", "minutes"].map((x) => state(x, { status: "scheduled", meeting_date: "2026-12-22" })), ["upcoming", "upcoming"]);
check("ولا الملغى ولا السجل السابق ولا غرضٌ مجهول", [state("decisions", { status: "cancelled" }), state("minutes", { status: null, scope_key: null }), state("other", {}, { participants })], [null, null, null]);
check("ما أُعدّ محضره ليس في «إعداد محضر»، ومسودته تقبل القرارات", ["minutes", "decisions"].map((x) => state(x, {}, { participants, minutes: minutes("draft") })), [null, "ready"]);
check("وما اعتُمد محضره أو أُرسل لا تُضاف إليه قرارات", ["review", "approval", "approved"].map((x) => state("decisions", {}, { participants, minutes: minutes(x) })), [null, null, null]);
check("ولمن يكتب وحده: الرئيس والمقرر، لا العضو ولا العارض ولا المنصة ولا نادٍ آخر", [head, secretary, doer, member, viewer, admin, otherHead].map((caller) => state("decisions", {}, { participants, caller })), ["ready", "ready", null, null, null, null, null]);
check("الأحدث أولاً ولو كان ينتظر حضوره، ثم القادمة الأقرب فالأبعد", MD.meetingsToWrite("decisions", [
    pick("old", { meeting_date: "2026-11-01" }, { participants }), pick("far", { status: "scheduled", meeting_date: "2027-01-05" }), pick("today", { status: "scheduled" }),
    pick("gone", { status: "cancelled" }), pick("near", { status: "scheduled", meeting_date: "2026-12-23" }),
], today).map((r) => `${r.meeting.id}:${r.state}`), ["today:attendance", "old:ready", "near:upcoming", "far:upcoming"]);

// ── التنفيذ ──
const upd = (d, v, files = 0) => MD.updateProblem(d, v, { files });
check("تحديثٌ سليم", [upd(decision(), { status: "in_progress", progress: 30 }), upd(decision(), { status: "new", note: "ملاحظة" }), upd(decision(), { status: "done", note: "تم" }), upd(decision(), { status: "done" }, 1)], [null, null, null, null]);
check("والمرفوض", [upd(decision(), { status: "completed" }), upd(decision(), { status: "new" }), upd(decision(), { status: "in_progress", progress: 101 }), upd(decision(), { status: "in_progress", progress: 5.5 }), upd(decision(), { status: "done" }), upd(decision({ issued_at: null }), { status: "in_progress" }), upd(decision({ status: "completed" }), { status: "in_progress" })].map(Boolean), Array(7).fill(true));
const now = on("2026-12-15");
check("«تم التنفيذ» يطلب الإغلاق، والرجوع عنه يسحب الطلب", [MD.updateFields(decision(), { status: "done" }, { now, name: "خالد" }).closure_requester_name, MD.updateFields(decision({ closure_requested_at: now }), { status: "in_progress", progress: 80 }, { now }).closure_requested_at], ["خالد", null]);
check("الإعادة تحتاج طلب إغلاقٍ وملاحظة", [MD.returnProblem(decision(), "x"), MD.returnProblem(decision({ closure_requested_at: now }), ""), MD.returnProblem(decision({ closure_requested_at: now }), "ينقص")].map(Boolean), [true, true, false]);
check("الإلغاء وإعادة التفعيل بسبب", [MD.cancelProblem(decision(), ""), MD.cancelProblem(decision(), "سبب"), MD.reactivateProblem(decision(), "سبب"), MD.reactivateProblem(decision({ status: "cancelled" }), "سبب")].map(Boolean), [true, false, true, false]);

// ── التكليف ──
check("تغيّر التكليف بسطر", MD.assignmentChange(decision(), decision({ id_person_responsible: "p7", responsible_name: "ناصر علي", due_date: "2026-12-25", priority: "urgent" })), "المسؤول: ناصر علي بدل خالد سعيد، الاستحقاق: 2026-12-25 بدل 2026-12-20، الأولوية: عاجل");
check("وبلا تغيير: لا شيء", MD.assignmentChange(decision(), decision()), null);
check("استحقاقٌ قديم باقٍ يُقبل؛ وجديدٌ قبل الاجتماع لا", [MD.assignProblem(decision(), { priority: "normal", due_date: "2026-12-20" }, meeting), Boolean(MD.assignProblem(decision(), { priority: "normal", due_date: "2026-12-01" }, meeting))], [null, true]);

// ── التنبيهات ──
check("اقتراب الموعد: ثلاثة أيام فأقل، مرةً", [["2026-12-16", {}], ["2026-12-17", {}], ["2026-12-20", {}], ["2026-12-21", {}], ["2026-12-18", { due_reminder_sent_at: now }], ["2026-12-18", { issued_at: null }]].map(([day, e]) => MD.dueReminderDue(decision(e), on(day))), [false, true, true, false, false, false]);
check("التأخير: مرةً", [MD.lateNoticeDue(decision(), on("2026-12-21")), MD.lateNoticeDue(decision({ late_notice_sent_at: now }), on("2026-12-22"))], [true, false]);
check("في ساعات النهار", ["03:59", "04:00", "16:59", "17:00"].map((t) => MD.isDaytime(new Date(`2026-12-15T${t}:00Z`))), [false, true, true, false]);
const longText = decision({ text: "ن".repeat(4000), issued_text: "ن".repeat(4000) });
check("الإشعارات في 255 حرفاً", [MD.assignNotice(longText), MD.lateNotice(longText), MD.returnedNotice(longText, "م".repeat(2000)), MD.updateNotice(longText, { name: "س".repeat(150), status: "done", note: "م".repeat(2000) })].every((b) => b.length <= 255), true);
check("نص التذكير", MD.dueNotice(decision(), on("2026-12-19")), "اقترب موعد تنفيذ القرار DEC-2026-0001 «شراء معدات» — الاستحقاق غداً");

// ── في المحضر ──
const doc = MD.decisionsForDocument([decision({ id_agenda_item: "a2" }), decision({ id: "d2", kind: "recommendation", id_agenda_item: null })], [{ id: "a1", title: "أول" }, { id: "a2", title: "ثانٍ" }],
    [{ id: "f1", id_decision: "d", label: "عرض.pdf" }, { id: "f2", id_decision: "d", id_decision_update: "u", label: "إنجاز.pdf" }]);
check("القرار في المحضر ببنده ومرفقه، بلا مستندات الإنجاز", [doc[0].number, doc[0].agendaNumber, doc[0].agendaTitle, doc[0].files, doc[1].kindLabel, doc[1].agendaNumber], [1, 2, "ثانٍ", [{ id: "f1", label: "عرض.pdf" }], "توصية", null]);
const built = MM.buildMinutesDocument({ meeting, participants, agenda: [], files: [{ id: "f0", label: "a" }, { id: "f1", id_decision: "d", label: "b" }], minutes: minutes("draft"), decisions: doc });
check("مرفق القرار لا يظهر مرفقاً للاجتماع، وتحفظه النسخة", [built.files.map((f) => f.id), MM.documentFileIds(built)], [["f0"], ["f0", "f1"]]);

// ── القائمة ──
const row = (d, extra = {}) => ({ decision: d, meeting, minutes: minutes("approved"), participants, typeName: "مجلس الإدارة", pendingAction: null, assigned: false, text: d.text, ...extra });
const rows = [
    row(decision({ id: "1", reference: "DEC-2026-0001", due_date: "2026-12-30" })),
    row(decision({ id: "2", reference: "DEC-2026-0002", due_date: "2026-12-12" }), { pendingAction: "execute", assigned: true }),
    row(decision({ id: "3", reference: "DEC-2026-0003", status: "completed", responsible_name: "ناصر علي", id_person_responsible: "p7" })),
    row(decision({ id: "4", reference: "DEC-2026-0004", status: "in_progress", due_date: null, kind: "recommendation", priority: "urgent", responsible_name: null, id_person_responsible: null })),
    row(decision({ id: "5", reference: "DEC-2026-0005", issued_at: null })),
];
const ids = (f) => MD.filterDecisions(rows, f, now).map((r) => r.decision.id).join("");
check("المتأخر أولاً، ثم الأقرب موعداً، ثم المنتهي", ids({}), "25143");
check("التبويبات", ["mine", "assigned", "late", "new", "in_progress", "completed", "pending"].map((tab) => ids({ tab })), ["2", "2", "2", "1", "4", "3", "5"]);
check("التصفية بالنوع والأولوية والمسؤول", [ids({ kind: "recommendation" }), ids({ priority: "urgent" }), ids({ responsible: "person:p7" })], ["4", "4", "3"]);
check("والبحث بالرقم والمحضر والاسم والحالة، وبأرقامٍ عربية", [ids({ search: "DEC-2026-0003" }), ids({ search: "MIN-2026-0001" }).length, ids({ search: "ناصر علي مكتمل" }), ids({ search: "٠٠٠٤" }), ids({ search: "متاخر" })], ["3", 5, "3", "4", "2"]);
check("المؤشرات: النافذة وحدها", MD.decisionCounts(rows, now), { total: 4, new: 1, in_progress: 1, completed: 1, late: 1, cancelled: 0, closing: 0, mine: 1, assigned: 1 });
check("المسؤولون مرةً لكلٍّ", MD.responsibleOptions(rows).map((r) => r.name), ["خالد سعيد", "ناصر علي"]);

// ── المعاملة ──
check("تُربط بالنافذ، لمن يدير قرارات اجتماع ناديه", [MD.linkProblem(decision(), meeting, secretary, participants), ...[MD.linkProblem(decision({ issued_at: null }), meeting, secretary, participants), MD.linkProblem(decision(), meeting, doer, participants), MD.linkProblem(decision(), meeting, viewer, participants), MD.linkProblem(decision(), meeting, otherHead, participants)].map(Boolean)], [null, true, true, true, true]);

// ── التقارير ──
const reportRows = [
    { meeting, participants, typeName: "مجلس الإدارة", typeCode: "board", committeeName: null, minutes: minutes("approved", { approver_name: "سالم", approved_at: "2026-12-11T08:00:00Z" }), decisions: rows.map((r) => r.decision) },
    { meeting: { ...meeting, id: "m2", reference: "MTG-2026-0002", meeting_date: "2026-11-01", id_meeting_type: "t2" }, participants: [], typeName: "لجنة", typeCode: "committee", committeeName: "لجنة المسابقات", minutes: minutes("review", { submitted_at: "2026-12-12T08:00:00Z" }), decisions: [] },
    { meeting: { id: "m3", subject: "سجل قديم", createdAt: "2025-05-05T08:00:00Z" }, participants: [], typeName: null, typeCode: null, committeeName: null, minutes: null, decisions: [] },
];
const report = (key, f = {}) => buildReport(key, reportRows, f, now);
check("تسعة تقارير، كلٌّ بخلايا بعدد أعمدته", [MEETING_REPORTS.length, MEETING_REPORTS.every(({ key }) => report(key).rows.every((r) => r.cells.length === report(key).columns.length && r.cells.every((c) => typeof c === "string")))], [9, true]);
check("عدد الصفوف", MEETING_REPORTS.map(({ key }) => report(key).rows.length), [3, 1, 1, 1, 1, 4, 1, 3, 4]);
check("اللجنة باسمها", report("committees").rows[0].cells[2], "لجنة المسابقات");
check("أيام انتظار الاعتماد", report("minutes_pending").rows[0].cells.at(-1), "3");
check("المسؤولون: صاحب المتأخر أولاً", report("responsibles").rows[0].cells, ["خالد سعيد", "—", "2", "0", "0", "1", "1", "0", "0%"]);
check("نسبة الإنجاز بلا الملغي", report("decisions_status").summary.at(-1), { label: "نسبة الإنجاز", value: "25%" });
check("نسبة الحضور من المنعقد المسجَّل", report("board").summary.at(-1), { label: "نسبة الحضور", value: "67%" });
check("الفترة والنوع", [report("meetings", { from: "2026-12-01", to: "2026-12-31" }).rows.length, report("meetings", { idType: "t2" }).rows.length], [1, 1]);
check("فترةٌ مقلوبة أو تاريخٌ فاسد يُرفض", [periodProblem({ from: "2026-12-02", to: "2026-12-01" }), periodProblem({ from: "x" }), periodProblem({})].map(Boolean), [true, true, false]);
check("تقريرٌ غير معروف: null", report("x"), null);

// ── القسم المُطفأ ──
const mutations = typeDefs.definitions.filter((d) => d.name?.value === "Mutation").flatMap((d) => d.fields.map((f) => f.name.value));
check("كل عملية في قسم الاجتماعات", mutations.filter((name) => !MODULE_MUTATIONS.meetings.includes(name)), []);
check("وكل استعلامٍ وعملية تحتاج تسجيل دخول", typeDefs.definitions.filter((d) => ["Query", "Mutation"].includes(d.name?.value)).flatMap((d) => d.fields).filter((f) => !f.directives.some((x) => x.name.value === "auth")).map((f) => f.name.value), []);
check("مسقط هي المرجع", M.muscatDate(new Date("2026-12-20T20:01:00Z")), "2026-12-21");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
