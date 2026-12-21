// القرارات والتوصيات ومتابعة تنفيذها — المرحلة الثالثة (وثيقة العميل 2026-12-10، الأقسام
// 8 و9 و12 و15 و17).
//
// القرار جزءٌ من المحضر: يكتبه المقرر بعد انعقاد الاجتماع، ويصير نافذاً باعتماد محضره،
// فيصل المسؤولَ عن تنفيذه. ونصّه بعدها لا يتغيّر إلا بإعادة فتح المحضر؛ أما التكليف
// والموعد والتقدّم فعملٌ يومي لا يمسّ النسخة المعتمدة.
//
// والمسؤول يقول «تم التنفيذ»، ورئيس الاجتماع أو من له صلاحية الاعتماد يعتمد الإغلاق.
//
// قرارات محضة: لا قاعدة بيانات.

import * as M from "./meetings.mjs";
import * as MM from "./meetingMinutes.mjs";
import { toWesternDigits } from "./PortalIdentity.mjs";

const text = (value) => String(value ?? "").trim();
const same = (a, b) => Boolean(a && b && String(a) === String(b));
const labelOf = (list, value) => list.find((item) => item.value === value)?.label || null;

// ───────────────────────── الرقم والقوائم ─────────────────────────

export const DECISION_PREFIX = "DEC";

/** رقمٌ واحد للقرارات والتوصيات: تغيير النوع في المسودة لا يغيّر الرقم. */
export const formatDecisionNumber = (year, serial) => {
    const y = Number(year);
    const n = Number(serial);
    if (!Number.isInteger(y) || y < 2000 || y > 9999) throw new Error("سنة القرار غير صالحة");
    if (!Number.isInteger(n) || n < 1) throw new Error("تسلسل القرار غير صالح");
    return `${DECISION_PREFIX}-${y}-${String(n).padStart(4, "0")}`;
};

export const DECISION_KINDS = [
    { value: "decision",       label: "قرار" },
    { value: "recommendation", label: "توصية" },
];
export const DECISION_PRIORITIES = [
    { value: "urgent", label: "عاجل" },
    { value: "medium", label: "متوسط" },
    { value: "normal", label: "عادي" },
];
export const DECISION_STATUSES = [
    { value: "new",         label: "جديد" },
    { value: "in_progress", label: "قيد التنفيذ" },
    { value: "completed",   label: "مكتمل" },
    { value: "late",        label: "متأخر" },
    { value: "cancelled",   label: "ملغي" },
];
export const kindLabel = (value) => labelOf(DECISION_KINDS, value);
export const priorityLabel = (value) => labelOf(DECISION_PRIORITIES, value);
export const decisionStatusLabel = (value) => labelOf(DECISION_STATUSES, value);

export const LIMITS = { text: 5000, note: 2000, reason: 500, perMeeting: 200 };

// ───────────────────────── الحالة ─────────────────────────

/** ما زال ينتظر تنفيذاً (لم يكتمل ولم يُلغَ). */
export const isOpen = (decision) => decision?.status === "new" || decision?.status === "in_progress";

/** نافذ: اعتُمد المحضر الذي صدر فيه. */
export const isIssued = (decision) => Boolean(decision?.issued_at);

const dueOf = (decision) => (decision?.due_date ? String(decision.due_date).slice(0, 10) : null);

/**
 * متأخر: نافذٌ لم يكتمل ولم يُلغَ وقد مضى يوم استحقاقه بتوقيت مسقط. ومن سلّم التنفيذ
 * وينتظر اعتماد الإغلاق ليس متأخراً: التأخير عندئذٍ ليس منه.
 */
export const isLate = (decision, now = new Date()) => {
    const due = dueOf(decision);
    return isIssued(decision) && isOpen(decision) && !decision.closure_requested_at && Boolean(due) && due < M.muscatDate(now);
};

/** الحالة كما تُعرض: «متأخر» تغلب «جديد» و«قيد التنفيذ» تلقائياً. */
export const effectiveStatus = (decision, now = new Date()) => (isLate(decision, now) ? "late" : decision?.status || null);

const DAY_MS = 24 * 60 * 60 * 1000;
const dayNumber = (date) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS);

/** أيام التأخير، أو 0. */
export const daysLate = (decision, now = new Date()) =>
    (isLate(decision, now) ? dayNumber(M.muscatDate(now)) - dayNumber(dueOf(decision)) : 0);

/** المكتمل 100%، وغيره ما كُتب. */
export const progressOf = (decision) => (decision?.status === "completed" ? 100 : decision?.progress ?? null);

/** النص كما يراه المستدعي: من لا يرى نسخة العمل يرى ما اعتُمد، لا ما يُعدَّل الآن. */
export const visibleText = (decision, { seesWorking = false } = {}) =>
    (!seesWorking && decision?.issued_text ? decision.issued_text : decision?.text);

// ───────────────────────── من يفعل ماذا (القسم 16) ─────────────────────────

export const isResponsible = (decision, caller) => Boolean(caller?.kind) && caller.kind !== "admin"
    && (same(decision?.id_person_responsible, caller.idPerson) || same(decision?.id_user_responsible, caller.idUser));

/** يكتب القرارات: من يكتب المحضر. ويُغلقها ويلغيها: من يعتمده. */
export const canWriteDecisions = MM.canWriteMinutes;
export const canCloseDecisions = MM.canApproveMinutes;

/** يتابع التنفيذ نيابةً عن المسؤول ويغيّر التكليف: كاتب المحضر أو من يعتمده. */
export const canManageDecision = (meeting, caller, participants = []) =>
    canWriteDecisions(meeting, caller, participants) || canCloseDecisions(meeting, caller, participants);

export const seesWorkingCopy = (minutes, meeting, caller, participants = []) => {
    if (caller?.kind === "admin") return true;
    if (canManageDecision(meeting, caller, participants)) return true;
    return Boolean(minutes) && MM.canSeeWorkingCopy(minutes, meeting, caller, participants);
};

/**
 * يرى القرار: النافذ لمن يرى اجتماعه ولمن كُلّف بتنفيذه (ولو لم يُدعَ إلى الاجتماع)؛ وما لم
 * يُعتمد محضره لمن يرى نسخة العمل وحده.
 */
export const canSeeDecision = (decision, { meeting, minutes = null, caller, participants = [] }) => {
    if (!decision || !meeting || !caller?.kind) return false;
    if (caller.kind === "admin") return true;
    if (isIssued(decision)) return isResponsible(decision, caller) || M.canViewMeeting(meeting, caller, participants);
    return M.canViewMeeting(meeting, caller, participants) && seesWorkingCopy(minutes, meeting, caller, participants);
};

/** ما ينتظر المستدعي: close (اعتماد إغلاق) | execute (تنفيذ)، أو null. */
export const pendingActionOf = (decision, { meeting, caller, participants = [] }) => {
    if (!isIssued(decision) || !isOpen(decision) || !caller?.kind || caller.kind === "admin") return null;
    if (decision.closure_requested_at) return canCloseDecisions(meeting, caller, participants) ? "close" : null;
    return isResponsible(decision, caller) ? "execute" : null;
};

// ───────────────────────── كتابة القرار ─────────────────────────

/** لماذا لا تُكتب قرارات هذا الاجتماع الآن، أو null. */
export const writeProblem = (meeting, minutes = null) => {
    if (!meeting) return "الاجتماع غير موجود";
    if (M.isLegacyMeeting(meeting)) return "هذا سجلٌّ سابق بلا قرارات";
    if (M.effectiveStatus(meeting) === "cancelled") return "الاجتماع ملغى — لا تُسجَّل له قرارات";
    if (M.effectiveStatus(meeting) !== "held") return "تُسجَّل القرارات بعد تسجيل من حضر الاجتماع فعلاً";
    return MM.meetingLockReason(minutes);
};

// ───────────────────────── من صفحة القرارات أو المحاضر إلى اجتماعها ─────────────────────────

export const WRITE_PURPOSES = ["decisions", "minutes"];

/**
 * «إضافة قرار» و«إعداد محضر» من الصفحتين العامتين: هل يُختار هذا الاجتماع؟
 * ready (يُكتب الآن) | attendance (ينتظر تسجيل الحضور) | upcoming (لم يأتِ يومه) | null.
 */
export const writeState = (purpose, { meeting, minutes = null, caller, participants = [] }, now = new Date()) => {
    if (!WRITE_PURPOSES.includes(purpose) || !canWriteDecisions(meeting, caller, participants)) return null;
    if (M.isLegacyMeeting(meeting) || M.effectiveStatus(meeting) === "cancelled") return null;
    // ما أُعدّ محضره يُكمَل من قائمة المحاضر؛ وما اعتُمد محضره لا تُضاف إليه قرارات.
    if (purpose === "minutes" ? Boolean(minutes) : Boolean(MM.meetingLockReason(minutes))) return null;
    const problem = purpose === "minutes" ? MM.createProblem(meeting, participants) : writeProblem(meeting, minutes);
    if (!problem) return "ready";
    return M.effectiveDate(meeting) > M.muscatDate(now) ? "upcoming" : "attendance";
};

/** الأحدث أولاً — فاجتماع اليوم في رأس القائمة وإن لم يُسجَّل حضوره — ثم القادمة، الأقرب فالأبعد. */
export const meetingsToWrite = (purpose, rows, now = new Date()) => {
    const key = ({ meeting }) => `${M.effectiveDate(meeting) || ""} ${M.normalizeTime(meeting.start_time) || ""} ${meeting.reference || ""}`;
    const listed = (rows || []).map((row) => ({ ...row, state: writeState(purpose, row, now) })).filter((row) => row.state);
    const upcoming = listed.filter((row) => row.state === "upcoming").sort((a, b) => key(a).localeCompare(key(b)));
    const others = listed.filter((row) => row.state !== "upcoming").sort((a, b) => key(b).localeCompare(key(a)));
    return [...others, ...upcoming];
};

const dueProblem = (value, meeting) => {
    if (!value) return null;
    if (!M.isValidDate(value)) return "تاريخ الاستحقاق غير صالح";
    const held = M.effectiveDate(meeting);
    if (held && value < held) return "تاريخ الاستحقاق قبل تاريخ الاجتماع";
    return null;
};

export const decisionInputProblem = (input, meeting, { count = 0, isNew = false } = {}) => {
    if (!text(input?.text)) return "اكتب نص القرار";
    if (text(input.text).length > LIMITS.text) return `نص القرار أطول من ${LIMITS.text} حرف`;
    if (!DECISION_KINDS.some((k) => k.value === input?.kind)) return "اختر النوع: قرار أو توصية";
    if (!DECISION_PRIORITIES.some((p) => p.value === input?.priority)) return "اختر الأولوية: عاجل أو متوسط أو عادي";
    if (isNew && count >= LIMITS.perMeeting) return `${LIMITS.perMeeting} قرار على الأكثر للاجتماع الواحد`;
    return dueProblem(input?.due_date, meeting);
};

/** يُحذف ما لم يصدر قط؛ والنافذ يُلغى بسببٍ ويبقى سجلّه. */
export const deleteProblem = (decision) => {
    if (!decision) return "القرار غير موجود";
    if (isIssued(decision)) return "القرار نافذ في محضرٍ معتمد — لا يُحذف، ويُلغى بسببٍ مكتوب";
    return null;
};

// ───────────────────────── التنفيذ ─────────────────────────

const followProblem = (decision) => {
    if (!decision) return "القرار غير موجود";
    if (!isIssued(decision)) return "يبدأ التنفيذ بعد اعتماد المحضر";
    if (decision.status === "completed") return "القرار مكتمل";
    if (decision.status === "cancelled") return "القرار ملغي";
    return null;
};

export const UPDATE_STATUSES = ["new", "in_progress", "done"];

/**
 * تحديث التنفيذ: status = new | in_progress | done («تم التنفيذ» يطلب اعتماد الإغلاق).
 * files: عدد المستندات المرفقة مع التحديث.
 */
export const updateProblem = (decision, { status, progress = null, note = "" } = {}, { files = 0 } = {}) => {
    const blocked = followProblem(decision);
    if (blocked) return blocked;
    if (!UPDATE_STATUSES.includes(status)) return "حالة التنفيذ غير معروفة";
    if (progress !== null && progress !== undefined && (!Number.isInteger(progress) || progress < 0 || progress > 100)) {
        return "نسبة الإنجاز بين 0 و100";
    }
    if (text(note).length > LIMITS.note) return `الملاحظات أطول من ${LIMITS.note} حرف`;
    if (status === "done") {
        if (decision.closure_requested_at) return "أُرسل القرار للإغلاق من قبل، وينتظر الاعتماد";
        if (!text(note) && !files) return "اكتب ما أُنجز أو أرفق ما يثبته";
        return null;
    }
    const unchanged = status === decision.status && !decision.closure_requested_at
        && (progress ?? null) === (decision.progress ?? null) && !text(note) && !files;
    return unchanged ? "لم يتغيّر شيء: غيّر الحالة أو النسبة، أو اكتب ملاحظة" : null;
};

/** حقول القرار بعد التحديث. «قيد التنفيذ» بعد «تم التنفيذ» تسحب طلب الإغلاق. */
export const updateFields = (decision, { status, progress = null }, { now = new Date(), name = null } = {}) => (status === "done"
    ? { status: "in_progress", progress: progress ?? decision.progress ?? null, closure_requested_at: now, closure_requester_name: name, last_activity_at: now }
    : { status, progress: progress ?? null, closure_requested_at: null, closure_requester_name: null, last_activity_at: now });

export const closeProblem = (decision, note = "") => followProblem(decision)
    || (text(note).length > LIMITS.note ? `الملاحظات أطول من ${LIMITS.note} حرف` : null);

export const returnProblem = (decision, note = "") => {
    const blocked = followProblem(decision);
    if (blocked) return blocked;
    if (!decision.closure_requested_at) return "لم يُطلب إغلاق هذا القرار";
    if (!text(note)) return "اكتب ما ينقص ليكتمل التنفيذ";
    return text(note).length > LIMITS.note ? `الملاحظات أطول من ${LIMITS.note} حرف` : null;
};

const reasonProblem = (reason, empty) => {
    if (!text(reason)) return empty;
    return text(reason).length > LIMITS.reason ? `السبب أطول من ${LIMITS.reason} حرف` : null;
};

export const cancelProblem = (decision, reason = "") => followProblem(decision) || reasonProblem(reason, "اكتب سبب الإلغاء");

export const reactivateProblem = (decision, reason = "") => {
    if (!decision) return "القرار غير موجود";
    if (isOpen(decision)) return "القرار قيد التنفيذ";
    return reasonProblem(reason, "اكتب سبب إعادة القرار إلى التنفيذ");
};

export const assignProblem = (decision, input, meeting) => followProblem(decision)
    || (!DECISION_PRIORITIES.some((p) => p.value === input?.priority) ? "اختر الأولوية: عاجل أو متوسط أو عادي" : null)
    || (dueOf(decision) === (input?.due_date || null) ? null : dueProblem(input?.due_date, meeting));

/** هل تغيّر المسؤول؟ الشخص نفسه إن عُرف، وإلا سجلّه، وإلا اسمه. */
export const responsibleKeyOf = (d) => {
    if (d?.id_person_responsible) return `person:${d.id_person_responsible}`;
    if (d?.responsible_source_id) return `${d.responsible_source}:${d.responsible_source_id}`;
    return d?.responsible_name ? `name:${M.normalizeSearch(d.responsible_name)}` : null;
};

/** ما تغيّر في التكليف، سطراً للسجل — أو null إن لم يتغيّر شيء. */
export const assignmentChange = (before, after) => {
    const parts = [];
    if (responsibleKeyOf(before) !== responsibleKeyOf(after)) {
        parts.push(after.responsible_name ? `المسؤول: ${after.responsible_name}${before.responsible_name ? ` بدل ${before.responsible_name}` : ""}` : `بلا مسؤول (كان ${before.responsible_name})`);
    }
    if (dueOf(before) !== dueOf(after)) parts.push(after.due_date ? `الاستحقاق: ${dueOf(after)}${before.due_date ? ` بدل ${dueOf(before)}` : ""}` : "أُزيل تاريخ الاستحقاق");
    if (before.priority !== after.priority) parts.push(`الأولوية: ${priorityLabel(after.priority)}`);
    return parts.length ? parts.join("، ") : null;
};

// ───────────────────────── في المحضر (القسم 7) ─────────────────────────

/** القرارات كما تُكتب في المحضر وتُثبَّت في نسخته. files: مرفقات القرار، لا مستندات الإنجاز. */
export const decisionsForDocument = (decisions = [], agenda = [], files = []) => decisions.map((d, index) => {
    const at = agenda.findIndex((item) => same(item.id, d.id_agenda_item));
    return {
        id: String(d.id), number: index + 1, reference: d.reference, kind: d.kind, kindLabel: kindLabel(d.kind), text: d.text,
        agendaNumber: at < 0 ? null : at + 1, agendaTitle: at < 0 ? null : agenda[at].title,
        responsible: d.responsible_name || null, dueDate: dueOf(d), priority: d.priority, priorityLabel: priorityLabel(d.priority),
        files: files.filter((f) => same(f.id_decision, d.id) && !f.id_decision_update).map((f) => ({ id: String(f.id), label: f.label || f.file_name })),
    };
});

// ───────────────────────── الإشعارات (القسم 15) ─────────────────────────

const fit = (body, max = 255) => (body.length <= max ? body : `${body.slice(0, max - 1)}…`);
const brief = (decision, max = 90) => {
    const body = text(decision?.issued_text || decision?.text).replace(/\s+/g, " ");
    return body.length <= max ? body : `${body.slice(0, max - 1)}…`;
};
const named = (decision) => `${kindLabel(decision?.kind) === "توصية" ? "التوصية" : "القرار"} ${decision?.reference || ""} «${brief(decision)}»`;

export const assignNotice = (decision) =>
    fit(`كُلّفت بتنفيذ ${named(decision)}${decision.due_date ? ` — الاستحقاق ${dueOf(decision)}` : ""}`);
export const unassignNotice = (decision) => fit(`لم تعد مسؤولاً عن تنفيذ ${named(decision)}`);
export const changeNotice = (decision, change) => fit(`تعديل على تكليفك في ${named(decision)}: ${change}`);
export const textChangeNotice = (decision) => fit(`عُدّل نصّ ${named(decision)} في نسخةٍ جديدة من المحضر`);
export const updateNotice = (decision, { name = "", status, progress = null, note = "" } = {}) => fit(
    `${name || "المسؤول"}: ${status === "done" ? "تم تنفيذ" : "تحديث على"} ${named(decision)}`
    + `${status !== "done" && progress !== null ? ` — ${progress}%` : ""}${status === "done" ? " — بانتظار اعتماد الإغلاق" : ""}${text(note) ? `: ${text(note)}` : ""}`,
);
export const closeNotice = (decision) => fit(`اعتُمد إغلاق ${named(decision)} — مكتمل`);
export const returnedNotice = (decision, note) => fit(`لم يُعتمد إغلاق ${named(decision)}: ${text(note)}`);
export const cancelNotice = (decision, reason) => fit(`أُلغي ${named(decision)}: ${text(reason)}`);
export const reactivateNotice = (decision, reason) => fit(`أُعيد ${named(decision)} إلى التنفيذ: ${text(reason)}`);
export const dueNotice = (decision, now = new Date()) => {
    const left = dayNumber(dueOf(decision)) - dayNumber(M.muscatDate(now));
    const when = left <= 0 ? "اليوم" : left === 1 ? "غداً" : `${dueOf(decision)}`;
    return fit(`اقترب موعد تنفيذ ${named(decision)} — الاستحقاق ${when}`);
};
export const lateNotice = (decision) => fit(`تأخر تنفيذ ${named(decision)} — كان استحقاقه ${dueOf(decision)}${decision.responsible_name ? `، والمسؤول ${decision.responsible_name}` : ""}`);

/** «عند اقتراب موعد تنفيذ القرار»: في الأيام الثلاثة السابقة ويوم الاستحقاق، مرةً لكل موعد. */
export const DUE_SOON_DAYS = 3;
const withinDue = (decision, now) => {
    const due = dueOf(decision);
    if (!due) return false;
    const left = dayNumber(due) - dayNumber(M.muscatDate(now));
    return left >= 0 && left <= DUE_SOON_DAYS;
};
const followable = (decision) => isIssued(decision) && isOpen(decision) && !decision.closure_requested_at;
export const dueReminderDue = (decision, now = new Date()) =>
    followable(decision) && !decision.due_reminder_sent_at && withinDue(decision, now);
export const lateNoticeDue = (decision, now = new Date()) => isLate(decision, now) && !decision.late_notice_sent_at;

/** التكليف في الأيام الثلاثة الأخيرة يحمل الموعد نفسه: لا تذكير بعده بساعات. */
export const reminderStampFor = (decision, now = new Date()) => (withinDue(decision, now) ? now : null);

/** التنبيهات في ساعات النهار بمسقط، لا بعد منتصف الليل. */
export const isDaytime = (now = new Date()) => {
    const hour = Number(M.muscatTime(now).slice(0, 2));
    return hour >= 8 && hour < 21;
};

// ───────────────────────── القائمة والبحث (القسمان 9 و12) ─────────────────────────

export const DECISION_TABS = ["all", "mine", "assigned", "new", "in_progress", "closing", "late", "completed", "cancelled", "pending"];

/**
 * row: { decision, meeting, minutes, participants, typeName, pendingAction, assigned, text }
 * يطابق البحث: رقم القرار والمحضر والاجتماع، والعنوان، والتاريخ، والنوع، والرئيس والمقرر
 * والحضور، ونص القرار، والحالة، والمسؤول.
 */
export const decisionMatches = (row, query, now = new Date()) => {
    const words = M.normalizeSearch(query).split(" ").filter(Boolean);
    if (!words.length) return true;
    const { decision, meeting, minutes, participants = [], typeName = "" } = row;
    const haystack = M.normalizeSearch([
        decision.reference, kindLabel(decision.kind), row.text ?? decision.text, decision.responsible_name,
        decisionStatusLabel(effectiveStatus(decision, now)), priorityLabel(decision.priority), dueOf(decision),
        minutes?.reference, meeting?.reference, meeting?.subject, M.effectiveDate(meeting), typeName,
        ...participants.map((p) => p.name),
    ].filter(Boolean).join(" | "));
    return words.every((word) => haystack.includes(word));
};

const inTab = (row, tab, now) => {
    const { decision } = row;
    if (tab === "mine") return Boolean(row.pendingAction);
    if (tab === "assigned") return Boolean(row.assigned);
    if (tab === "pending") return !isIssued(decision);
    if (tab === "all") return true;
    // ما لم يُعتمد محضره ليس له حالة تنفيذٍ بعد.
    if (!isIssued(decision)) return false;
    if (tab === "closing") return isOpen(decision) && Boolean(decision.closure_requested_at);
    return effectiveStatus(decision, now) === tab;
};

/** المتأخر أولاً، ثم الأقرب موعداً، ثم ما لا موعد له، ثم ما انتهى. */
const orderKey = ({ decision }, now) => {
    const status = effectiveStatus(decision, now);
    const rank = status === "late" ? 0 : isOpen(decision) ? 1 : 2;
    return `${rank} ${rank < 2 ? dueOf(decision) || "9999-99-99" : ""}`;
};

export const filterDecisions = (rows, {
    tab = "all", search = "", idType = null, from = null, to = null, kind = null, priority = null, responsible = null,
} = {}, now = new Date()) => (rows || []).filter((row) => {
    const { decision, meeting } = row;
    if (!inTab(row, tab, now)) return false;
    if (idType && !same(meeting?.id_meeting_type, idType)) return false;
    if (kind && decision.kind !== kind) return false;
    if (priority && decision.priority !== priority) return false;
    if (responsible && responsibleKeyOf(decision) !== responsible) return false;
    const date = M.effectiveDate(meeting);
    if (from && (!date || date < from)) return false;
    if (to && (!date || date > to)) return false;
    return decisionMatches(row, toWesternDigits(search), now);
}).sort((a, b) => orderKey(a, now).localeCompare(orderKey(b, now)) || b.decision.reference.localeCompare(a.decision.reference));

/** المسؤولون في القائمة — خيارات التصفية، كلٌّ مرةً. */
export const responsibleOptions = (rows = []) => {
    const seen = new Map();
    for (const { decision } of rows) {
        const key = responsibleKeyOf(decision);
        if (key && !seen.has(key)) seen.set(key, { key, name: decision.responsible_name });
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
};

/** مؤشرات اللوحة (القسم 3): القرارات النافذة؛ وما لم يُعتمد محضره ليس قراراً بعد. */
export const decisionCounts = (rows = [], now = new Date()) => {
    const counts = { total: 0, new: 0, in_progress: 0, completed: 0, late: 0, cancelled: 0, closing: 0, mine: 0, assigned: 0 };
    for (const row of rows) {
        if (!isIssued(row.decision)) continue;
        counts.total += 1;
        counts[effectiveStatus(row.decision, now)] += 1;
        if (isOpen(row.decision) && row.decision.closure_requested_at) counts.closing += 1;
        if (row.pendingAction) counts.mine += 1;
        if (row.assigned) counts.assigned += 1;
    }
    return counts;
};

// ───────────────────────── التحويل إلى معاملة (القسم 17) ─────────────────────────

/** لماذا لا تُربط معاملةٌ بهذا القرار، أو null. المعاملة تخرج باسم صاحب الاجتماع. */
export const linkProblem = (decision, meeting, caller, participants = []) => {
    if (!decision || !meeting) return "القرار غير موجود";
    if (!isIssued(decision)) return "يُحوَّل القرار إلى معاملة بعد اعتماد المحضر";
    if (!M.ownsMeeting(meeting, caller) || !canManageDecision(meeting, caller, participants)) {
        return "تحويل القرار إلى معاملة لمن يدير قرارات الاجتماع";
    }
    return null;
};
