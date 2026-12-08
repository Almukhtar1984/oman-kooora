// نظام المراسلات (العميل، 2026-12-08): رقم المعاملة، وحالتها، ومن يرسل ومن
// يستقبل ومن يملك ماذا، والإشعار والعدّاد.
//
//   node tests/test-message-transactions.mjs

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import {
    archiveProblem, canSeeMessage, composeProblem, countIncoming, DEFAULT_MESSAGE_STATUS, deleteProblem,
    draftProblem, effectiveStatus, formatTransactionNumber, hasMessagePermission, isMessageReceiver,
    isMessageSender, MESSAGE_STATUSES, messageAudience, messageNotice, messageStatusLabel, notificationTargets,
    parseDraftReceivers, parseTransactionNumber, receiptKeyFor, replySubject, replyTarget, resolveReceivers,
    sendableProblem, serializeDraftReceivers, statusProblem, transactionYear,
} from "../src/Helpers/messageTransactions.mjs";
import {
    MESSAGE_GROUP_KEYS, messageCounts, summarizePending, summarizeTeamPending,
} from "../src/Helpers/pendingRequests.mjs";
import { MODULE_MUTATIONS } from "../src/Helpers/clubModules.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

// ── رقم المعاملة ──

check("الصيغة MSG-السنة-ستّ خانات", formatTransactionNumber(2026, 123), "MSG-2026-000123");
check("وما فوق المليون لا يُقصّ", formatTransactionNumber(2026, 1234567), "MSG-2026-1234567");
check("سنةٌ غير صالحة تُرفض", throws(() => formatTransactionNumber(26, 1)), true);
check("وتسلسلٌ صفر يُرفض", throws(() => formatTransactionNumber(2026, 0)), true);
check("القراءة تعيد السنة والتسلسل", parseTransactionNumber("MSG-2026-000123"), { year: 2026, serial: 123 });
check("وبحروفٍ صغيرة ومسافات", parseTransactionNumber("  msg-2026-000007 "), { year: 2026, serial: 7 });
check("وما ليس رقم معاملة null", parseTransactionNumber("REQ-1A2B3C4D"), null);
check("السنة بتوقيت مسقط: بعد منتصف ليل رأس السنة في عُمان سنةٌ جديدة",
    transactionYear(new Date("2026-12-31T20:30:00Z")), 2027);
check("وقبله السنة نفسها", transactionYear(new Date("2026-12-31T19:30:00Z")), 2026);

// ── حالة المعاملة ──

check("الحالات الأربع بأسمائها العربية", MESSAGE_STATUSES.map((s) => s.label),
    ["قيد الانتظار", "الإجراءات اللازمة", "مكتملة", "مؤرشفة"]);
check("الافتراضية قيد الانتظار", DEFAULT_MESSAGE_STATUS, "pending");
check("اسم الحالة", messageStatusLabel("action_required"), "الإجراءات اللازمة");
check("والمجهولة بلا اسم", messageStatusLabel("done"), null);

// ── الأطراف ──

const CLUB = "club-a";
const OTHER_CLUB = "club-b";
const club = { kind: "club", idClub: CLUB, isHead: true };
const teamOne = { kind: "team", idTeam: "team-1", idClub: CLUB, isHead: true };
const teamTwo = { kind: "team", idTeam: "team-2", idClub: CLUB, isHead: true };
const foreignTeam = { kind: "team", idTeam: "team-9", idClub: OTHER_CLUB, isHead: true };
const admin = { kind: "admin" };

const broadcast = { id: "m1", reference: "MSG-2026-000001", id_club_sender: CLUB, id_team_receiver: null };
const toTeamOne = { id: "m2", reference: "MSG-2026-000002", id_club_sender: CLUB, id_team_receiver: "team-1" };
const teamToClub = { id: "m3", reference: "MSG-2026-000003", id_team_sender: "team-1", id_team_receiver: null };
const teamToTeam = { id: "m4", reference: "MSG-2026-000004", id_team_sender: "team-2", id_team_receiver: "team-1" };
const draft = { ...toTeamOne, id: "m5", reference: null, is_draft: true };
const legacy = { ...broadcast, id: "m6", reference: null };
const fromTeamOne = { senderTeamClub: CLUB };

check("التعميم يصل كل فرق النادي", messageAudience(broadcast), { type: "club_teams", id: CLUB });
check("ورسالة الفريق بلا فريق تصل ناديه", messageAudience(teamToClub, fromTeamOne), { type: "club", id: CLUB });
check("والفريق المستقبِل المحدّد", messageAudience(teamToTeam), { type: "team", id: "team-1" });

check("النادي مُرسِل رسالته", isMessageSender(broadcast, club), true);
check("والفريق مُرسِل رسالته", isMessageSender(teamToClub, teamOne), true);
check("والفريق الآخر ليس مُرسِلها", isMessageSender(teamToClub, teamTwo), false);

check("التعميم يصل الفريق الأول", isMessageReceiver(broadcast, teamOne), true);
check("ولا يصل فريق نادٍ آخر", isMessageReceiver(broadcast, foreignTeam), false);
check("رسالة الفريق الأول لا تصل الفريق الثاني", isMessageReceiver(toTeamOne, teamTwo), false);
check("ورسالة الفريق إلى ناديه تصل النادي", isMessageReceiver(teamToClub, club, fromTeamOne), true);
check("والمسودة لا تصل أحداً", isMessageReceiver(draft, teamOne), false);

check("المستقبِل يرى الرسالة", canSeeMessage(toTeamOne, teamOne), true);
check("والغريب لا يراها", canSeeMessage(toTeamOne, teamTwo), false);
check("والمسودة يراها مُرسِلها", canSeeMessage(draft, club), true);
check("ولا يراها من كُتبت له", canSeeMessage(draft, teamOne), false);
check("ومدير النظام يرى كل شيء", canSeeMessage(draft, admin), true);
check("ومن لا حساب له لا يرى شيئاً", canSeeMessage(toTeamOne, { kind: null }), false);

// إيصال المستقبِل: لكل فريقٍ إيصاله في التعميم.
check("إيصال التعميم لفريقٍ مستقبِل هو إيصاله", receiptKeyFor(broadcast, teamOne), { type: "team", id: "team-1" });
check("ولا إيصال واحداً للمُرسِل في التعميم", receiptKeyFor(broadcast, club), null);
check("وللصف ذي المستقبِل الواحد إيصاله، يراه الطرفان", receiptKeyFor(toTeamOne, club), { type: "team", id: "team-1" });
check("وإيصال رسالة الفريق إلى ناديه للنادي", receiptKeyFor(teamToClub, teamOne, fromTeamOne), { type: "club", id: CLUB });
check("والمسودة بلا إيصال", receiptKeyFor(draft, club), null);

check("المعاملة بلا إيصال قيد الانتظار", effectiveStatus(toTeamOne, null), "pending");
check("وحالة الإيصال إن وُجد", effectiveStatus(toTeamOne, { status: "completed" }), "completed");
check("وما سبق النظام بلا حالة حتى يضعها المستقبِل", effectiveStatus(legacy, null), null);
check("والمسودة بلا حالة", effectiveStatus(draft, { status: "completed" }), null);

// ── الصلاحيات: صندوقا الوارد والصادر منفصلان ──

const clubStaff = (inbox, outbox) => ({ kind: "club", idClub: CLUB, isHead: false, permission: { inbox, outbox } });
const commentsOnly = clubStaff("1,2,3", "1");
check("تعليقات الوارد (٣) لا تمنح حذف الصادر (٣)", hasMessagePermission(commentsOnly, "outbox", "delete"), false);
check("لكنها تمنح تعليقات الوارد", hasMessagePermission(commentsOnly, "inbox", "comment"), true);
check("ومدير النادي يملك كل شيء", hasMessagePermission({ ...club }, "outbox", "delete"), true);
check("وصادر الفريق لا حذف فيه ولو لرئيسه", hasMessagePermission(teamOne, "outbox", "delete"), false);
check("وفتح صادر الفريق رمزه ٣", hasMessagePermission({ ...teamOne, isHead: false, permission: { outbox: "3" } }, "outbox", "open"), true);

// ── القرارات ──

check("حساب مدير النظام لا يكتب رسائل", composeProblem(admin)?.code, "MESSAGE_FORBIDDEN");
check("ولا من لا يملك الإضافة", composeProblem(clubStaff("1", "1"))?.code, "MESSAGE_FORBIDDEN");
check("ومن يملكها يكتب", composeProblem(clubStaff("", "1,2")), null);
check("والنادي بلا نادٍ معروف لا يكتب", composeProblem({ kind: "club", isHead: true })?.code, "MESSAGE_FORBIDDEN");

check("الموضوع مطلوب", sendableProblem({ subject: "  ", priority: "normal" })?.message, "الموضوع مطلوب");
check("والأولوية للإرسال", sendableProblem({ subject: "س", priority: null })?.message, "اختر الأولوية");
check("والمسودة تُحفظ بلا أولوية", sendableProblem({ subject: "س" }, { draft: true }), null);

check("المسودة يعدّلها مُرسِلها", draftProblem(draft, club), null);
check("ولا يعدّلها غيره", draftProblem(draft, teamOne)?.code, "MESSAGE_FORBIDDEN");
check("والمرسلة لا تُعدَّل", draftProblem(toTeamOne, club)?.code, "MESSAGE_ALREADY_SENT");
check("ورسالة غير موجودة", draftProblem(null, club)?.code, "MESSAGE_NOT_FOUND");

check("الحذف لمُرسِلها وحده", deleteProblem(toTeamOne, teamOne)?.code, "MESSAGE_FORBIDDEN");
check("والنادي بصلاحية الحذف يحذف المرسلة", deleteProblem(toTeamOne, clubStaff("", "1,3")), null);
check("وبتعليقات الوارد وحدها لا يحذف", deleteProblem(toTeamOne, commentsOnly)?.code, "MESSAGE_FORBIDDEN");
check("والمسودة تُحذف بصلاحية الإضافة", deleteProblem(draft, clubStaff("", "2")), null);
check("والفريق لا يحذف ما أرسل", deleteProblem(teamToClub, teamOne)?.code, "MESSAGE_FORBIDDEN");
check("ويحذف مسودته", deleteProblem({ ...teamToClub, is_draft: true }, teamOne), null);

check("المستقبِل يغيّر الحالة", statusProblem(toTeamOne, teamOne, "completed"), null);
check("والمُرسِل لا يغيّرها", statusProblem(toTeamOne, club, "completed")?.message,
    "حالة المعاملة يغيّرها المستقبِل — ولك أن تؤرشف نسختك");
check("والحالة المجهولة تُرفض", statusProblem(toTeamOne, teamOne, "done")?.code, "MESSAGE_INVALID_STATUS");
check("وبلا صلاحية فتح الوارد لا تتغيّر",
    statusProblem(toTeamOne, { ...teamOne, isHead: false, permission: { inbox: "1" } }, "completed")?.code, "MESSAGE_FORBIDDEN");
check("والنادي يغيّر حالة رسالة فريقه إليه", statusProblem(teamToClub, club, "action_required", fromTeamOne), null);

check("المُرسِل يؤرشف نسخته", archiveProblem(toTeamOne, club), null);
check("والمستقبِل لا يؤرشف نسخة المُرسِل", archiveProblem(toTeamOne, teamOne)?.code, "MESSAGE_FORBIDDEN");
check("والمسودة لا تُؤرشف", archiveProblem(draft, club)?.code, "MESSAGE_DRAFT");

// ── الرد ──

check("الفريق يردّ على تعميم ناديه: إلى النادي", replyTarget(broadcast, teamOne).target,
    { id_club_sender: null, id_team_sender: "team-1", id_team_receiver: null });
check("والنادي يردّ على رسالة فريقه: إلى ذلك الفريق", replyTarget(teamToClub, club, fromTeamOne).target,
    { id_club_sender: CLUB, id_team_sender: null, id_team_receiver: "team-1" });
check("والفريق يردّ على فريق: إلى الفريق المُرسِل", replyTarget(teamToTeam, teamOne).target,
    { id_club_sender: null, id_team_sender: "team-1", id_team_receiver: "team-2" });
check("ولا يُرَدّ على رسالةٍ لم تصلك", replyTarget(toTeamOne, teamTwo).problem?.code, "MESSAGE_FORBIDDEN");
check("ولا بلا صلاحية الإضافة",
    replyTarget(toTeamOne, { ...teamOne, isHead: false, permission: { inbox: "1,2", outbox: "1" } }).problem?.code, "MESSAGE_FORBIDDEN");
check("«رد:» مرة واحدة", replySubject("رد: طلب اجتماع"), "رد: طلب اجتماع");
check("وتُضاف لموضوعٍ جديد", replySubject("طلب اجتماع"), "رد: طلب اجتماع");

// ── المستقبِلون ──

const clubTeamIds = ["team-1", "team-2"];
check("النادي بلا اختيار: التعميم", resolveReceivers(club, {}, { clubTeamIds }), { receivers: [null] });
check("وبفرقٍ مختارة: صفٌّ لكل فريق", resolveReceivers(club, { picked: ["team-2", "team-1", "team-2"] }, { clubTeamIds }),
    { receivers: ["team-2", "team-1"] });
check("وفريقٌ من نادٍ آخر يُرفض", resolveReceivers(club, { picked: ["team-9"] }, { clubTeamIds }).problem?.code, "MESSAGE_TEAMS_REQUIRED");
check("والتعميم لنادٍ بلا فرق يُرفض", resolveReceivers(club, {}, { clubTeamIds: [] }).problem?.code, "MESSAGE_NO_TEAMS");
check("الفريق بلا اختيار: إلى ناديه", resolveReceivers(teamOne, {}, { clubTeamIds }), { receivers: [null] });
check("وإلى فريقٍ من فرق ناديه", resolveReceivers(teamOne, { single: "team-2" }, { clubTeamIds }), { receivers: ["team-2"] });
check("ولا إلى نفسه", resolveReceivers(teamOne, { single: "team-1" }, { clubTeamIds }).problem?.code, "MESSAGE_SELF");
check("ولا إلى فريق نادٍ آخر", resolveReceivers(teamOne, { single: "team-9" }, { clubTeamIds }).problem?.code, "MESSAGE_TEAMS_REQUIRED");

check("فرق المسودة تُحفظ JSON", serializeDraftReceivers(["team-1", "team-2", "team-1"]), '["team-1","team-2"]');
check("ولا شيء = null", serializeDraftReceivers([]), null);
check("وتُقرأ", parseDraftReceivers('["team-1","team-2"]'), ["team-1", "team-2"]);
check("والتالف لا شيء", parseDraftReceivers("{oops"), []);

// ── الإشعار: إلى المستقبِلين الحقيقيين ──

check("التعميم يُخبِر كل فرق النادي",
    notificationTargets([broadcast], { clubTeams: ["team-1", "team-2"] }), [{ id_team: "team-1" }, { id_team: "team-2" }]);
check("ورسالة الفريق إلى ناديه تُخبِر النادي",
    notificationTargets([teamToClub], { senderTeamClub: CLUB }), [{ id_club: CLUB }]);
check("والإرسال لعدة فرق يُخبِر كل فريق مرة",
    notificationTargets([toTeamOne, { ...toTeamOne, id_team_receiver: "team-2" }, toTeamOne]),
    [{ id_team: "team-1" }, { id_team: "team-2" }]);
check("والمسودة لا تُخبِر أحداً", notificationTargets([draft]), []);
check("نصّ الإشعار يحمل الموضوع والرقم",
    messageNotice({ subject: "طلب اجتماع", reference: "MSG-2026-000009" }), "رسالة جديدة «طلب اجتماع» — رقم المعاملة MSG-2026-000009");
check("والرد يُقال إنه رد", messageNotice({ subject: "س", reference: "MSG-2026-000009", reply: true }).startsWith("رد على معاملة"), true);

// ── العدّاد ──

const incoming = [
    { id: "a", reference: "MSG-2026-000010" },                 // لم تُقرأ
    { id: "b", reference: "MSG-2026-000011" },                 // قُرئت، قيد الانتظار
    { id: "c", reference: "MSG-2026-000012" },                 // تحتاج إجراء
    { id: "d", reference: "MSG-2026-000013" },                 // مكتملة
    { id: "e", reference: null },                              // سبقت النظام
    { id: "f", reference: "MSG-2026-000014", is_draft: true }, // مسودة
];
const receipts = [
    { id_message: "b", status: "pending", read_at: "2026-12-08 10:00:00" },
    { id_message: "c", status: "action_required", read_at: "2026-12-08 10:00:00" },
    { id_message: "d", status: "completed", read_at: "2026-12-08 10:00:00" },
];
check("العدّ: غير مقروءة، وبانتظار الإجراء، وقيد الانتظار", countIncoming(incoming, receipts), { unread: 1, pending: 1, action: 1 });
check("وبلا رسائل أصفار", countIncoming([], []), { unread: 0, pending: 0, action: 0 });

// المقروءة «قيد الانتظار» لا تُعدّ (قرار المالك، 2026-12-08): غير المقروءة والإجراءات اللازمة وحدهما.
const club3 = summarizePending({ players: 2, ...messageCounts({ unread: 3, pending: 1 }) });
check("الرسائل في عدّاد النادي — بلا المقروءة قيد الانتظار", club3.total, 5);
check("ولا مجموعة «قيد الانتظار» في العدّاد", "messagesPending" in messageCounts({ pending: 4 }), false);
check("وكلٌّ بمجموعته، والفارغة تُحذف", club3.groups.map((g) => g.key), ["players", "messagesUnread"]);
check("وتفتح صفحة الرسائل على ما عُدّ",
    club3.groups.find((g) => g.key === "messagesUnread").href, "/messages?tab=inbox&status=unread");
check("وفي عدّاد الفريق", summarizeTeamPending(messageCounts({ action: 2 })).groups.map((g) => g.key), ["messagesAction"]);
check("ومفاتيح الرسائل معروفة للشريط", MESSAGE_GROUP_KEYS, ["messagesUnread", "messagesAction"]);

// ── الحارس والترحيل ──

check("العمليات الجديدة في قسم «المراسلات»",
    ["sendMessage", "setMessageStatus", "archiveMessage", "markMessageRead"].every((name) => MODULE_MUTATIONS.messages.includes(name)), true);

const here = path.dirname(fileURLToPath(import.meta.url));
const sql = fs.readFileSync(path.join(here, "../deploy/sql/2026-12-09_message_transactions.sql"), "utf8");
const model = fs.readFileSync(path.join(here, "../src/Models/Message.mjs"), "utf8");
const added = ["reference", "is_draft", "draft_receivers", "id_parent_message", "id_user_sender", "sender_archived_at"];
check("كل عمود مضاف في النموذج وفي الترحيل",
    added.filter((column) => !model.includes(`${column}:`) || !sql.includes(`ADD COLUMN ${column} `)), []);
check("وكل ALTER محروس بفحص information_schema (يُعاد تشغيله بأمان)",
    (sql.match(/ALTER TABLE/g) || []).length, (sql.match(/SET @sql := IF\(@has_(col|idx) = 0,/g) || []).length);
check("والجداول الجديدة CREATE TABLE IF NOT EXISTS",
    ["message_receipts", "message_counters"].every((table) => sql.includes(`CREATE TABLE IF NOT EXISTS ${table}`)), true);
check("ولا تُمسّ الصفوف القائمة", /\b(UPDATE|DELETE)\s+(FROM\s+)?messages\b/i.test(sql), false);

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
