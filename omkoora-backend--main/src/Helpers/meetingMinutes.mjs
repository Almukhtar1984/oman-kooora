// محضر الاجتماع — المرحلة الثانية (وثيقة العميل 2026-12-10، الأقسام 7 و10 و11 و12 و13).
//
// «مسودة ← بانتظار المراجعة ← بانتظار الاعتماد ← معتمد»: المقرر يكتب ويرسل، ورئيس
// الاجتماع يراجع ويعيد بملاحظاته أو يمرّر، ثم يُعتمد فتُثبَّت نسخته. والمعتمد لا
// يُعدَّل: يُعاد فتحه بسببٍ مكتوب فتصدر نسخةٌ تالية، وتبقى الأولى كما اعتُمدت.
//
// قرارات محضة: لا قاعدة بيانات. الـresolver يجلب، وهنا يُقرَّر.

import crypto from "crypto";

import * as M from "./meetings.mjs";
import { richTextToPlain } from "./safeHtml.mjs";
import { grantInScope } from "./signatureAccess.mjs";
import { toWesternDigits } from "./PortalIdentity.mjs";

const text = (value) => String(value ?? "").trim();
const same = (a, b) => Boolean(a && b && String(a) === String(b));

// ───────────────────────── الرقم ─────────────────────────

export const MINUTES_PREFIX = "MIN";

export const formatMinutesNumber = (year, serial) => {
    const y = Number(year);
    const n = Number(serial);
    if (!Number.isInteger(y) || y < 2000 || y > 9999) throw new Error("سنة المحضر غير صالحة");
    if (!Number.isInteger(n) || n < 1) throw new Error("تسلسل المحضر غير صالح");
    return `${MINUTES_PREFIX}-${y}-${String(n).padStart(4, "0")}`;
};

// ───────────────────────── الحالات ─────────────────────────

export const MINUTES_STATUSES = [
    { value: "draft",    label: "مسودة" },
    { value: "review",   label: "بانتظار المراجعة" },
    { value: "approval", label: "بانتظار الاعتماد" },
    { value: "approved", label: "معتمد" },
];
export const MINUTES_STATUS_VALUES = MINUTES_STATUSES.map((s) => s.value);
export const minutesStatusLabel = (value) => MINUTES_STATUSES.find((s) => s.value === value)?.label || null;

// العملية: من أي حالة، وإلى أيها.
export const ACTIONS = {
    submit:  { from: ["draft"],              to: "review" },
    return:  { from: ["review", "approval"], to: "draft" },
    forward: { from: ["review"],             to: "approval" },
    approve: { from: ["approval"],           to: "approved" },
    reopen:  { from: ["approved"],           to: "draft" },
};

export const LIMITS = { body: 500_000, closing: 5000, note: 2000, reason: 500 };

// ───────────────────────── من يفعل ماذا (القسم 16) ─────────────────────────

/** يكتب المحضر: من يعدّل الاجتماع، ومقرر الاجتماع ولو كان حسابه في فريقٍ من فرق النادي. */
export const canWriteMinutes = (meeting, caller, participants = []) => {
    if (!meeting || !caller?.kind || caller.kind === "admin") return false;
    if (M.canEditMeeting(meeting, caller, participants)) return true;
    return M.participantOf(participants, caller)?.role === "secretary";
};

/**
 * يراجع ويعتمد: رئيس الاجتماع، أو رئيس النادي/الفريق صاحب الاجتماع، أو من أُعطي
 * صلاحية «اعتماد المحاضر» (الرمز 5). رئيسٌ بلا حساب (من الجمعية أو ضيف) يعتمد عنه
 * رئيس النادي أو الفريق.
 */
export const canApproveMinutes = (meeting, caller, participants = []) => {
    if (!meeting || !caller?.kind || caller.kind === "admin") return false;
    if (M.participantOf(participants, caller)?.role === "chair") return true;
    return M.ownsMeeting(meeting, caller) && M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.approve);
};

/**
 * يرى نسخة العمل (غير المعتمدة): كاتبها ومن يعتمدها دائماً، وأعضاء الاجتماع وهي في
 * المراجعة والاعتماد ليبدوا ملاحظاتهم. ومن يملك «عرض» وحده يرى المعتمد.
 */
export const canSeeWorkingCopy = (minutes, meeting, caller, participants = []) => {
    if (!minutes || !meeting) return false;
    if (caller?.kind === "admin") return true;
    if (canWriteMinutes(meeting, caller, participants) || canApproveMinutes(meeting, caller, participants)) return true;
    const mine = M.participantOf(participants, caller);
    return Boolean(mine) && mine.role !== "guest" && (minutes.status === "review" || minutes.status === "approval");
};

/** يبدي ملاحظة: من يرى نسخة العمل، ما لم تُعتمد. */
export const canCommentMinutes = (minutes, meeting, caller, participants = []) =>
    caller?.kind !== "admin" && minutes?.status !== "approved" && canSeeWorkingCopy(minutes, meeting, caller, participants);

// ───────────────────────── الشروط ─────────────────────────

/** لماذا لا يُنشأ محضرٌ لهذا الاجتماع، أو null. */
export const createProblem = (meeting, participants = []) => {
    if (!meeting) return "الاجتماع غير موجود";
    if (M.isLegacyMeeting(meeting)) return "هذا سجلٌّ سابق — لا يُعدّ له محضر";
    if (M.effectiveStatus(meeting) !== "held") return "يُعدّ المحضر بعد انعقاد الاجتماع — سجّل الحضور أولاً";
    if (!participants.some((p) => p.attendance === "present")) return "سجّل الحضور أولاً: يظهر في المحضر تلقائياً";
    return null;
};

/**
 * لماذا لا تجري العملية الآن، أو null.
 * revision: ما كان على شاشة المستدعي. كل حفظٍ وكل انتقالٍ يزيده، فلا يُعتمد نصٌّ لم
 * يره من اعتمده: صفحةٌ مفتوحة من أمس بعد أن أُعيد المحضر وعُدّل.
 */
export const actionProblem = (minutes, action, { note = "", revision = undefined } = {}) => {
    const rule = ACTIONS[action];
    if (!rule) return "عملية غير معروفة";
    if (!minutes) return "المحضر غير موجود";
    if (!rule.from.includes(minutes.status)) {
        if (minutes.status === "approved") return "المحضر معتمد — لتعديله أعد فتحه";
        return `المحضر الآن «${minutesStatusLabel(minutes.status)}»`;
    }
    if (revision !== undefined && Number(revision) !== Number(minutes.revision)) {
        return "تغيّر المحضر بعد أن فتحته — حدّث الصفحة وراجعه من جديد";
    }
    if (action === "submit") {
        if (!richTextToPlain(minutes.body_html)) return "نص المحضر فارغ";
        if (!minutes.ended_at) return "اكتب وقت انتهاء الاجتماع";
    }
    if (action === "return") {
        if (!text(note)) return "اكتب ملاحظاتك للمقرر";
        if (text(note).length > LIMITS.note) return `الملاحظات أطول من ${LIMITS.note} حرف`;
    }
    if (action === "reopen") {
        if (!text(note)) return "اكتب سبب إعادة الفتح";
        if (text(note).length > LIMITS.reason) return `السبب أطول من ${LIMITS.reason} حرف`;
    }
    return null;
};

/** لماذا لا تُحفظ المسودة، أو null. revision: النسخة التي فتحها الكاتب. */
export const saveProblem = (minutes, input = {}, revision = null) => {
    if (!minutes) return "المحضر غير موجود";
    if (minutes.status !== "draft") return actionProblem(minutes, "submit");
    if (Number(revision) !== Number(minutes.revision)) {
        return "حُفظ المحضر من شخصٍ آخر بعد أن فتحته — حدّث الصفحة قبل الحفظ، وانسخ ما كتبته أولاً";
    }
    if (String(input.body_html ?? "").length > LIMITS.body) return "نص المحضر طويل جداً";
    if (text(input.closing_notes).length > LIMITS.closing) return `الملاحظات الختامية أطول من ${LIMITS.closing} حرف`;
    if (input.ended_at && !M.normalizeTime(input.ended_at)) return "وقت انتهاء الاجتماع غير صالح";
    return null;
};

/**
 * ما دام المحضر قيد المراجعة أو معتمداً، لا تتغيّر بيانات الاجتماع التي يُبنى منها
 * (الحضور، جدول الأعمال، المرفقات): «تعديل البنود وحذفها قبل اعتماد المحضر».
 */
export const meetingLockReason = (minutes) => {
    if (!minutes || minutes.status === "draft") return null;
    if (minutes.status === "approved") return `المحضر ${minutes.reference} معتمد — أعد فتحه لتعديل الاجتماع`;
    return `المحضر ${minutes.reference} ${minutesStatusLabel(minutes.status)} — يُعاد للمقرر قبل تعديل الاجتماع`;
};

/** محضرٌ لم يُعتمد قط يُحذف؛ وما اعتُمد مرةً يبقى. */
export const deleteMinutesProblem = (minutes, meeting, caller, { versions = 0 } = {}) => {
    if (!minutes) return "المحضر غير موجود";
    if (versions > 0 || minutes.status === "approved") return "اعتُمد هذا المحضر — لا يُحذف، ويُعدَّل بإعادة فتحه";
    if (!M.ownsMeeting(meeting, caller) || !M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.delete)) {
        return "ليست لديك صلاحية حذف المحضر";
    }
    if (minutes.status !== "draft") return `المحضر الآن «${minutesStatusLabel(minutes.status)}» — يُعاد للمقرر قبل حذفه`;
    return null;
};

// ───────────────────────── الموقّعون (القسم 11) ─────────────────────────

export const SIGNER_GROUPS = [
    { value: "chair",     label: "رئيس الاجتماع" },
    { value: "secretary", label: "مقرر الاجتماع" },
    { value: "members",   label: "الأعضاء الحاضرون" },
];
export const DEFAULT_SIGNERS = ["chair", "secretary"];

/** القيمة المخزّنة → المجموعات المعروفة بترتيبها. */
export const parseSigners = (stored) => {
    if (stored === null || stored === undefined) return [...DEFAULT_SIGNERS];
    const wanted = (Array.isArray(stored) ? stored : String(stored).split(",")).map((s) => text(s));
    return SIGNER_GROUPS.map((g) => g.value).filter((value) => wanted.includes(value));
};

export const signersProblem = (list) => {
    const unknown = (list || []).filter((value) => !SIGNER_GROUPS.some((g) => g.value === value));
    if (unknown.length) return "جهة توقيعٍ غير معروفة";
    if (!parseSigners(list || []).length) return "اختر من يوقّع المحضر";
    return null;
};

/** من يوقّع هذا المحضر: الرئيس والمقرر، ومن حضر من الأعضاء إن طُلب. الضيف لا يوقّع. */
export const signersOf = (participants = [], groups = DEFAULT_SIGNERS) => {
    const wanted = parseSigners(groups);
    return (participants || []).filter((p) => {
        if (p.role === "chair") return wanted.includes("chair");
        if (p.role === "secretary") return wanted.includes("secretary");
        return p.role === "member" && wanted.includes("members") && p.attendance === "present";
    }).sort((a, b) => ["chair", "secretary", "member"].indexOf(a.role) - ["chair", "secretary", "member"].indexOf(b.role));
};

/** لماذا لا يوقّع المستدعي هذه النسخة، أو null. */
export const signProblem = ({ version, signer, signed = false, isLatest = true } = {}) => {
    if (!version) return "لا نسخة معتمدة تُوقَّع";
    if (!isLatest) return "صدرت نسخةٌ أحدث من هذا المحضر";
    if (!signer) return "لست من الموقّعين على هذا المحضر";
    if (signed) return "وقّعت هذه النسخة من قبل";
    return null;
};

// ───────────────────────── الختم الرسمي (العميل، 2026-12-20) ─────────────────────────
//
// «التوقيع الإلكتروني والختم» على المحضر كما في المراسلات: ختمٌ واحد للنسخة، بجانب توقيع
// معتمِدها. والمعتمِد بين الموقّعين هو رئيس الاجتماع: هو من يراجع ويعتمد (canApproveMinutes)،
// وإليه يُرسل المحضر للاعتماد (notifyApprovers). غيره يوقّع كما كان، بلا ختم.

/** يُختم بجانب توقيع هذا الموقّع؟ رئيس الاجتماع وحده. */
export const isApprovingSigner = (signer) => signer?.role === "chair";

/**
 * نطاق الجهة صاحبة الاجتماع، بشكل signatureAccess.scopeOf: ختم النادي لاجتماع النادي،
 * وختم الفريق لاجتماع الفريق — ولو كان الرئيس حساباً من نطاقٍ آخر.
 */
export const stampScopeOf = (meeting) => {
    const scope = M.parseScopeKey(M.meetingScopeKey(meeting));
    if (scope?.type === "team") return { kind: "team", id_club: null, id_team: scope.id };
    if (scope?.type === "club") return { kind: "club", id_club: scope.id, id_team: null };
    return null;
};

/**
 * يحمل التوقيعُ الختم: خوّلته الجهة صاحبة الاجتماع نفسها «الختم» (لا جهةٌ أخرى انتقل منها)،
 * ولها ختمٌ مرفوع. وإلا يوقّع بلا ختم — لا يُرفض توقيعه.
 */
export const stampAllowed = ({ grant, scope, hasStamp } = {}) =>
    Boolean(scope && grantInScope(grant, scope) && grant.can_stamp && hasStamp);

// ───────────────────────── وثيقة المحضر (القسم 7) ─────────────────────────

const time = (value) => M.normalizeTime(value);

/**
 * المحضر من بيانات الاجتماع تلقائياً — شكلٌ واحد للعرض والطباعة والحفظ عند الاعتماد.
 * decisions جاهزةً من decisionsForDocument (Helpers/meetingDecisions.mjs).
 */
export const buildMinutesDocument = ({
    meeting, participants = [], agenda = [], files = [], minutes, owner = {}, typeName = null, signerGroups = DEFAULT_SIGNERS,
    decisions = [],
}) => {
    const person = (p) => (p ? { id: String(p.id), name: p.name, title: p.title || null } : null);
    const fileRow = (f) => ({ id: String(f.id), label: f.label || f.file_name });
    return {
        reference: minutes.reference,
        version: Number(minutes.version) || 1,
        meetingReference: meeting.reference || null,
        title: meeting.subject,
        typeName,
        clubName: owner.clubName || null,
        clubLogo: owner.clubLogo || null,
        teamName: owner.teamName || null,
        teamLogo: owner.teamLogo || null,
        date: M.effectiveDate(meeting),
        weekday: M.weekdayOf(M.effectiveDate(meeting)),
        startTime: time(meeting.start_time),
        endedAt: time(minutes.ended_at),
        mode: meeting.mode || null,
        modeLabel: M.meetingModeLabel(meeting.mode),
        place: text(meeting.location) || null,
        chair: person(participants.find((p) => p.role === "chair")),
        secretary: person(participants.find((p) => p.role === "secretary")),
        attendance: participants.map((p) => ({
            id: String(p.id), name: p.name, title: p.title || null, role: p.role, roleLabel: M.participantRoleLabel(p.role),
            attendance: p.attendance || null, attendanceLabel: M.attendanceLabel(p.attendance) || "لم يُسجَّل",
            checkIn: time(p.check_in), checkOut: time(p.check_out), note: p.attendance_note || null,
        })),
        agenda: agenda.map((item, index) => ({
            id: String(item.id), number: index + 1, title: item.title,
            description: item.description || null, discussion: item.discussion || null,
            files: files.filter((f) => same(f.id_agenda_item, item.id)).map(fileRow),
        })),
        bodyHtml: minutes.body_html || "",
        closingNotes: minutes.closing_notes || null,
        decisions,
        files: files.filter((f) => !f.id_agenda_item && !f.id_decision).map(fileRow),
        signers: signersOf(participants, signerGroups).map((p) => ({
            id: String(p.id), role: p.role, roleLabel: M.participantRoleLabel(p.role), name: p.name, title: p.title || null,
            hasAccount: Boolean(p.id_user),
        })),
    };
};

/** كل ملفات الوثيقة: مرفقات الاجتماع ومرفقات بنوده وقراراته. */
export const documentFileIds = (doc) => [
    ...(doc?.files || []), ...(doc?.agenda || []).flatMap((item) => item.files || []), ...(doc?.decisions || []).flatMap((d) => d.files || []),
].map((f) => String(f.id));

/** بصمة النسخة المعتمدة: التوقيع عليها هي بعينها. */
export const snapshotHash = (snapshot) => crypto.createHash("sha256").update(String(snapshot)).digest("hex");

export const readSnapshot = (version) => {
    try { return JSON.parse(version?.snapshot || "null"); } catch { return null; }
};

// ما يُقارَن بين نسختين، وكيف يُسمّى في سجل التغييرات.
const CHANGE_PARTS = [
    ["بيانات الاجتماع", (d) => [d.title, d.typeName, d.date, d.startTime, d.endedAt, d.mode, d.place, d.chair?.name, d.secretary?.name]],
    ["الحضور والغياب", (d) => (d.attendance || []).map((p) => [p.name, p.role, p.attendance, p.checkIn, p.checkOut, p.note])],
    ["جدول الأعمال", (d) => (d.agenda || []).map((i) => [i.title, i.description])],
    ["المناقشات", (d) => (d.agenda || []).map((i) => [i.title, i.discussion])],
    ["نص المحضر", (d) => d.bodyHtml || ""],
    ["القرارات والتوصيات", (d) => d.decisions || []],
    ["الملاحظات الختامية", (d) => d.closingNotes || ""],
    ["المرفقات", (d) => documentFileIds(d)],
    ["الموقّعون", (d) => (d.signers || []).map((s) => [s.name, s.role])],
];

/** أسماء ما اختلف بين النسختين — [] إن تطابقتا. */
export const snapshotChanges = (previous, next) => {
    if (!previous) return [];
    return CHANGE_PARTS.filter(([, pick]) => JSON.stringify(pick(previous)) !== JSON.stringify(pick(next))).map(([label]) => label);
};

/** «18:30» → «6:30 م»، كما تعرضه اللوحتان. */
const arabicTime = (value) => {
    const [hours, rest] = String(value).split(":");
    const h = Number(hours);
    return `${h % 12 || 12}:${rest} ${h < 12 ? "ص" : "م"}`;
};

const escapeHtml = (value) => text(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** افتتاحية المحضر من بيانات الاجتماع — يعدّلها المقرر كما يشاء. */
export const openingHtml = ({ meeting, participants = [], owner = {} }) => {
    const date = M.effectiveDate(meeting);
    const chair = participants.find((p) => p.role === "chair");
    const host = owner.teamName || owner.clubName;
    const place = meeting.mode === "remote" ? "عن بُعد" : text(meeting.location) ? `في ${escapeHtml(meeting.location)}` : "";
    const when = [`إنه في يوم ${M.weekdayOf(date)} الموافق ${date?.replace(/-/g, "/")}`, time(meeting.start_time) ? `الساعة ${arabicTime(time(meeting.start_time))}` : ""].filter(Boolean).join("، ");
    const what = `عُقد «${escapeHtml(meeting.subject)}»${host ? ` في ${escapeHtml(host)}` : ""}`;
    const chaired = chair ? `برئاسة ${escapeHtml(chair.name)}${chair.title ? ` (${escapeHtml(chair.title)})` : ""}` : "";
    return `<p>${[when, [what, place].filter(Boolean).join("، "), chaired].filter(Boolean).join("، ")}، وبحضور الأعضاء المذكورين في هذا المحضر.</p>`
        + "<p>افتُتح الاجتماع بالترحيب بالحاضرين، ثم نوقشت بنود جدول الأعمال على النحو المبيّن أدناه.</p>";
};

// ───────────────────────── الإشعارات (القسم 15) ─────────────────────────

const fit = (body, max = 255) => (body.length <= max ? body : `${body.slice(0, max - 1)}…`);
const titleOf = (minutes, meeting) => `محضر «${text(meeting?.subject)}» (${minutes?.reference || ""})`;

export const submitNotice = (minutes, meeting) => fit(`${titleOf(minutes, meeting)} بانتظار مراجعتك`);
export const forwardNotice = (minutes, meeting) => fit(`${titleOf(minutes, meeting)} بانتظار الاعتماد`);
export const returnNotice = (minutes, meeting, note) => fit(`أُعيد ${titleOf(minutes, meeting)} للتعديل: ${text(note)}`);
export const approveNotice = (minutes, meeting) =>
    fit(`اعتُمد ${titleOf(minutes, meeting)}${Number(minutes?.version) > 1 ? ` — النسخة ${minutes.version}` : ""}`);
export const signNotice = (minutes, meeting) => fit(`${titleOf(minutes, meeting)} معتمد، وينتظر توقيعك`);
export const reopenNotice = (minutes, meeting, reason) => fit(`أُعيد فتح ${titleOf(minutes, meeting)} لإصدار نسخة معدّلة: ${text(reason)}`);

// ───────────────────────── القائمة والبحث (القسم 12) ─────────────────────────

export const MINUTES_TABS = ["all", "mine", "draft", "review", "approval", "pending", "approved"];

/** ما ينتظر المستدعي في هذا المحضر: write | review | approve | sign، أو null. */
export const pendingActionOf = ({ minutes, meeting, caller, participants = [], needsSignature = false }) => {
    if (!minutes || !caller?.kind || caller.kind === "admin") return null;
    if (minutes.status === "review" && canApproveMinutes(meeting, caller, participants)) return "review";
    if (minutes.status === "approval" && canApproveMinutes(meeting, caller, participants)) return "approve";
    if (minutes.status === "draft" && canWriteMinutes(meeting, caller, participants)) return "write";
    if (minutes.status === "approved" && needsSignature) return "sign";
    return null;
};

/**
 * يطابق البحث: رقم المحضر، ورقم الاجتماع، والعنوان، والتاريخ، والنوع، والرئيس والمقرر
 * والحضور، وحالة المحضر، ونصّه لمن يراه.
 */
export const minutesMatches = ({ minutes, meeting, participants = [], typeName = "", searchText = "" }, query) => {
    const words = M.normalizeSearch(query).split(" ").filter(Boolean);
    if (!words.length) return true;
    const haystack = M.normalizeSearch([
        minutes.reference, minutesStatusLabel(minutes.status), meeting.reference, meeting.subject, M.effectiveDate(meeting),
        typeName, ...participants.map((p) => p.name), searchText,
    ].filter(Boolean).join(" | "));
    return words.every((word) => haystack.includes(word));
};

/** rows: [{ minutes, meeting, participants, typeName, pendingAction, searchText }] */
export const filterMinutes = (rows, { tab = "all", search = "", idType = null, from = null, to = null } = {}) => {
    const out = (rows || []).filter((row) => {
        const { minutes, meeting } = row;
        if (tab === "mine" && !row.pendingAction) return false;
        if (tab === "pending" && !["review", "approval"].includes(minutes.status)) return false;
        if (MINUTES_STATUS_VALUES.includes(tab) && minutes.status !== tab) return false;
        if (idType && !same(meeting.id_meeting_type, idType)) return false;
        const date = M.effectiveDate(meeting);
        if (from && (!date || date < from)) return false;
        if (to && (!date || date > to)) return false;
        return minutesMatches(row, toWesternDigits(search));
    });
    const key = ({ minutes, meeting }) => `${M.effectiveDate(meeting) || ""} ${minutes.reference}`;
    return out.sort((a, b) => key(b).localeCompare(key(a)));
};

export const minutesCounts = (list = []) => {
    const counts = { minutesDraft: 0, minutesPending: 0, minutesApproved: 0 };
    for (const minutes of list) {
        if (minutes.status === "draft") counts.minutesDraft += 1;
        else if (minutes.status === "approved") counts.minutesApproved += 1;
        else counts.minutesPending += 1;
    }
    return counts;
};
