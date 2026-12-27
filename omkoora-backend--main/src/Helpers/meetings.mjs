// نظام الاجتماعات والمحاضر — المرحلة الأولى: الاجتماع، وجدول أعماله، والدعوات، والحضور.
//
// وثيقة العميل (2026-12-10): «إنشاء رقم اجتماع تلقائي وفريد لكل نادٍ، مع منع التكرار»،
// و«فصل بيانات الأندية بشكل كامل، والتحقق من صلاحيات الوصول عند كل عملية»، و«إعادة
// استخدام بيانات الأعضاء والمستخدمين الموجودة» بدل الأسماء المكتوبة.
//
// قرارات محضة: لا قاعدة بيانات. الـresolver يجلب الاجتماع ومشاركيه والمستدعي،
// وهنا يُقرَّر من يرى ومن يعدّل وما يُقبل.

import { ageClassLabel } from "./ageClass.mjs";
import { MUSCAT_OFFSET_MS, muscatDate, muscatStamp, muscatTime } from "./omanTime.mjs";
import { toWesternDigits } from "./PortalIdentity.mjs";

// ───────────────────────── الرقم التلقائي ─────────────────────────

// «MTG-2026-0007» على نسق «MSG-…» للمراسلات و«REQ-…» للطلبات: الحروف اللاتينية
// لا ينقلب ترتيبها في سطرٍ عربي، وتُكتب من أي لوحة مفاتيح.
export const MEETING_PREFIX = "MTG";

export const formatMeetingNumber = (year, serial) => {
    const y = Number(year);
    const n = Number(serial);
    if (!Number.isInteger(y) || y < 2000 || y > 9999) throw new Error("سنة الاجتماع غير صالحة");
    if (!Number.isInteger(n) || n < 1) throw new Error("تسلسل الاجتماع غير صالح");
    return `${MEETING_PREFIX}-${y}-${String(n).padStart(4, "0")}`;
};

export const parseMeetingNumber = (value) => {
    const match = /^MTG-(\d{4})-(\d{4,})$/.exec(toWesternDigits(String(value ?? "")).trim().toUpperCase());
    return match ? { year: Number(match[1]), serial: Number(match[2]) } : null;
};

// «اليوم» و«السنة» وأوقات السجل كما يراها النادي، لا بساعة الخادم.
export { muscatDate, muscatTime, muscatStamp };

/** سنة الرقم: سنة تاريخ الاجتماع نفسه، لا سنة يوم إنشائه — اجتماع يناير يُنشأ في ديسمبر. */
export const meetingYear = (meetingDate, now = new Date()) => {
    const match = /^(\d{4})-\d{2}-\d{2}$/.exec(String(meetingDate || ""));
    return match ? Number(match[1]) : Number(muscatDate(now).slice(0, 4));
};

// ───────────────────────── صاحب الاجتماع ─────────────────────────

// الاجتماع للنادي أو لفريق. ومفتاحه يجمع النوع والمعرّف: بها يتفرّد الرقم، وبها يُعرف
// من يملك الاجتماع — فاجتماع الفريق لا يظهر للنادي، ولا اجتماع نادٍ لنادٍ آخر.
export const scopeKeyOf = ({ idClub = null, idTeam = null } = {}) => {
    if (idTeam) return `team:${idTeam}`;
    if (idClub) return `club:${idClub}`;
    return null;
};

export const parseScopeKey = (key) => {
    const match = /^(club|team):(.+)$/.exec(String(key || ""));
    return match ? { type: match[1], id: match[2] } : null;
};

/** مفتاح صاحب الاجتماع، وللسجل القديم (بلا مفتاح) يُستنتج من عموديه. */
export const meetingScopeKey = (meeting) => {
    if (!meeting) return null;
    if (meeting.scope_key) return meeting.scope_key;
    if (meeting.id_team) return `team:${meeting.id_team}`;
    if (meeting.id_club) return `club:${meeting.id_club}`;
    return null;
};

// ───────────────────────── القوائم ─────────────────────────

export const MEETING_STATUSES = [
    { value: "scheduled", label: "مجدول" },
    { value: "held",      label: "منعقد" },
    { value: "postponed", label: "مؤجل" },
    { value: "cancelled", label: "ملغى" },
];
export const MEETING_STATUS_VALUES = MEETING_STATUSES.map((s) => s.value);

export const MEETING_MODES = [
    { value: "in_person", label: "حضوري" },
    { value: "remote",    label: "عن بُعد" },
    { value: "hybrid",    label: "مختلط" },
];
export const MEETING_MODE_VALUES = MEETING_MODES.map((m) => m.value);

export const PARTICIPANT_ROLES = [
    { value: "chair",     label: "رئيس الاجتماع" },
    { value: "secretary", label: "مقرر الاجتماع" },
    { value: "member",    label: "عضو" },
    { value: "guest",     label: "ضيف" },
];
export const PARTICIPANT_ROLE_VALUES = PARTICIPANT_ROLES.map((r) => r.value);

// «سيحضر» لا «مؤكد الحضور»: الرد على الدعوة وعدٌ بالحضور، والحضور الفعلي يُسجَّل يوم
// الاجتماع. الأولى قرأها العميل حضوراً مسجَّلاً فلم يسجّله (2026-12-21).
export const INVITATION_RESPONSES = [
    { value: "pending",  label: "بانتظار الرد" },
    { value: "accepted", label: "سيحضر" },
    { value: "declined", label: "معتذر" },
];
export const INVITATION_RESPONSE_VALUES = INVITATION_RESPONSES.map((r) => r.value);

export const ATTENDANCE_STATES = [
    { value: "present", label: "حاضر" },
    { value: "absent",  label: "غائب" },
    { value: "excused", label: "معتذر" },
];
export const ATTENDANCE_VALUES = ATTENDANCE_STATES.map((a) => a.value);

// من أين يأتي المشارك: سجلات المنصة نفسها (القسم 17: «منع تكرار إدخال البيانات»).
export const PARTICIPANT_SOURCES = {
    club: ["club_management", "member", "committee_member", "assembly", "guest"],
    team: ["member", "technical", "assembly", "guest"],
};
export const SOURCE_LABELS = {
    club_management: "إدارة النادي",
    member: "إدارة الفريق",
    technical: "الجهاز الفني",
    committee_member: "اللجان",
    assembly: "الجمعية العمومية",
    guest: "ضيف",
};

const labelOf = (list, value) => list.find((item) => item.value === value)?.label || null;
export const meetingStatusLabel = (value) => labelOf(MEETING_STATUSES, value);
export const meetingModeLabel = (value) => labelOf(MEETING_MODES, value);
export const participantRoleLabel = (value) => labelOf(PARTICIPANT_ROLES, value);
export const responseLabel = (value) => labelOf(INVITATION_RESPONSES, value);
export const attendanceLabel = (value) => labelOf(ATTENDANCE_STATES, value);

// ───────────────────────── السجل القديم ─────────────────────────

// قبل هذا النظام كان «الاجتماع» محضراً لاجتماعٍ مضى: موضوع، وأسماء حاضرين نصّاً،
// ووصف. يبقى كما هو ويُعرض «منعقداً» بتاريخ تسجيله، بلا رقم.
export const isLegacyMeeting = (meeting) => Boolean(meeting) && !meeting.status && !meeting.scope_key;

export const effectiveStatus = (meeting) => meeting?.status || (meeting ? "held" : null);

export const effectiveDate = (meeting) => {
    if (!meeting) return null;
    if (meeting.meeting_date) return String(meeting.meeting_date).slice(0, 10);
    return meeting.createdAt ? muscatDate(meeting.createdAt) : null;
};

/** القادم: مجدول أو مؤجل، وتاريخه اليوم أو بعده. */
export const isUpcoming = (meeting, now = new Date()) => {
    const status = effectiveStatus(meeting);
    if (status !== "scheduled" && status !== "postponed") return false;
    const date = effectiveDate(meeting);
    return Boolean(date) && date >= muscatDate(now);
};

// ───────────────────────── الصلاحيات ─────────────────────────

// رموز «صلاحيات محضر الاجتماعات» كما في نافذة الصلاحيات في اللوحتين. «اعتماد المحاضر»
// (5) للمرحلة الثانية: يراجع المحضر ويعتمده غيرُ رئيس الاجتماع ورئيس النادي أو الفريق.
export const MEETING_PERMISSIONS = { view: "1", add: "2", edit: "3", delete: "4", approve: "5" };

export const permissionCodes = (stored) =>
    String(stored ?? "").split(",").map((code) => code.trim()).filter(Boolean);

/**
 * المستدعي: { kind: "admin" | "club" | "team" | null, idUser, idPerson, idClub, idTeam, isHead, codes }
 * رئيس الفريق ومدير النادي يملكان الصلاحيات كلها، كما تقرّر اللوحتان.
 */
export const hasMeetingPermission = (caller, code) => {
    if (!caller?.kind || caller.kind === "admin") return false;
    if (caller.isHead) return true;
    return (caller.codes || []).includes(String(code));
};

// ───────────────────────── نطاق الاجتماعات (القسم 16) ─────────────────────────
//
// «قابلة للتخصيص حسب المستخدم واللجنة ونوع الاجتماع» (2026-12-28). لكل حسابٍ نطاقٌ تعمل
// رموزه داخله (permissions.meeting_scope):
//   NULL                 — كل الاجتماعات، كما كان كل حسابٍ قبله.
//   type:<id>            — نوع اجتماع (المجلس، الجمعية العمومية، إداري…).
//   committee:<id>       — لجنةٌ بعينها.
//   committees:all       — كل اللجان.
// اجتماع اللجنة يطابق بلجنته وحدها؛ ونوع «اجتماع لجنة» لا يُختار نوعاً. واجتماعٌ قديم بلا
// نوع ولا لجنة لا يراه المقيَّد. ولا يتّسع بالخطأ: نصٌّ فارغ أو تالف، أو قائمةٌ حُذفت
// أنواعها ولجانها، لا شيء — لا «كل الاجتماعات».
// ورئيس النادي أو الفريق بلا نطاق، والمدعوّ والمسؤول عن التنفيذ يبقيان كما هما: الدعوة
// والتكليف منحٌ صريح لاجتماعٍ بعينه.

export const SCOPE_ALL_COMMITTEES = "committees:all";
const SCOPE_TOKEN = /^(type|committee):([A-Za-z0-9_-]{1,64})$/;

/**
 * النطاق كما يُخزَّن ← { types, committees, allCommittees } — أو null لكل الاجتماعات.
 * null وحده «كل الاجتماعات»؛ وكل نصٍّ (ولو فارغاً) قائمةٌ، وما لا يُقرأ منها يُسقَط.
 */
export const parseMeetingScope = (stored) => {
    if (stored === null || stored === undefined) return null;
    const scope = { types: new Set(), committees: new Set(), allCommittees: false };
    for (const token of String(stored).split(",").map((part) => part.trim()).filter(Boolean)) {
        if (token === SCOPE_ALL_COMMITTEES) { scope.allCommittees = true; continue; }
        const match = SCOPE_TOKEN.exec(token);
        if (!match) continue;
        (match[1] === "type" ? scope.types : scope.committees).add(match[2]);
    }
    return scope;
};

/** القائمة كما تُخزَّن، مرتّبةً بلا تكرار. */
export const formatMeetingScope = (tokens = []) => [...new Set(tokens.map((token) => String(token).trim()).filter(Boolean))].sort().join(",");

/**
 * هل يقع الاجتماع في النطاق؟ committeeTypeIds: معرّفات نوع «اجتماع لجنة» — اجتماعٌ من هذا
 * النوع بلا لجنةٍ مختارة لا يطابقه إلا «كل اللجان».
 */
export const meetingInScope = (meeting, scope, committeeTypeIds = new Set()) => {
    if (!scope) return true;
    if (!meeting) return false;
    if (meeting.id_committee) return scope.allCommittees || scope.committees.has(String(meeting.id_committee));
    const type = meeting.id_meeting_type ? String(meeting.id_meeting_type) : null;
    if (!type) return false;
    if (committeeTypeIds.has(type)) return scope.allCommittees;
    return scope.types.has(type);
};

/** نطاق المستدعي على هذا الاجتماع — بلا نطاقٍ (null) يقع فيه كل شيء. */
export const withinScope = (meeting, caller) =>
    meetingInScope(meeting, caller?.meetingScope || null, caller?.committeeTypeIds || new Set());

/** هل يملك نطاقاً محدوداً؟ (يُمنع من إعدادات النادي العامة: الأنواع والموقّعون.) */
export const isScoped = (caller) => Boolean(caller?.meetingScope);

/** لماذا لا يُنشأ اجتماعٌ بهذا النوع واللجنة، أو يُنقل إليهما — أو null. */
export const scopeProblem = (caller, { id_meeting_type = null, id_committee = null } = {}) => {
    if (!isScoped(caller)) return null;
    return withinScope({ id_meeting_type, id_committee }, caller)
        ? null
        : "هذا النوع أو هذه اللجنة خارج نطاق اجتماعاتك — اختر من نطاقك، أو اطلب توسيعه من رئيس النادي";
};

export const callerScopeKey = (caller) => {
    if (caller?.kind === "club") return scopeKeyOf({ idClub: caller.idClub });
    if (caller?.kind === "team") return scopeKeyOf({ idTeam: caller.idTeam });
    return null;
};

const same = (a, b) => Boolean(a && b && String(a) === String(b));

/** هل الاجتماع لنادي المستدعي أو فريقه؟ (لا لنادٍ آخر، ولا لفريقٍ من فرق ناديه.) */
export const ownsMeeting = (meeting, caller) => {
    const mine = callerScopeKey(caller);
    return Boolean(mine) && meetingScopeKey(meeting) === mine;
};

/** صاحبه وفي نطاقه: الباب الذي تمرّ منه رموز الصلاحيات (عرض، تعديل، حذف، اعتماد). */
export const controlsMeeting = (meeting, caller) => ownsMeeting(meeting, caller) && withinScope(meeting, caller);

/** مشاركة المستدعي في هذا الاجتماع — بشخصه أو بحسابه. */
export const participantOf = (participants, caller) => {
    if (!caller?.kind) return null;
    return (participants || []).find((p) =>
        same(p.id_person, caller.idPerson) || same(p.id_user, caller.idUser)) || null;
};

/**
 * يرى الاجتماع: صاحبه بصلاحية «عرض»، ومن دُعي إليه (وإن كان من نطاقٍ آخر:
 * رئيس فريقٍ مدعوٌّ لاجتماع ناديه)، ومدير المنصة.
 */
export const canViewMeeting = (meeting, caller, participants = []) => {
    if (!meeting || !caller?.kind) return false;
    if (caller.kind === "admin") return true;
    if (controlsMeeting(meeting, caller) && hasMeetingPermission(caller, MEETING_PERMISSIONS.view)) return true;
    return Boolean(participantOf(participants, caller)) && !isLegacyMeeting(meeting);
};

export const canCreateMeeting = (caller) =>
    (caller?.kind === "club" || caller?.kind === "team")
    && Boolean(callerScopeKey(caller))
    && hasMeetingPermission(caller, MEETING_PERMISSIONS.add);

/** يعدّله صاحبه بصلاحية «تعديل» في نطاقه، أو رئيس الاجتماع ومقرره من حسابات صاحبه. */
export const canEditMeeting = (meeting, caller, participants = []) => {
    if (!meeting || !ownsMeeting(meeting, caller)) return false;
    if (withinScope(meeting, caller) && hasMeetingPermission(caller, MEETING_PERMISSIONS.edit)) return true;
    const mine = participantOf(participants, caller);
    return Boolean(mine) && (mine.role === "chair" || mine.role === "secretary");
};

export const canDeleteMeeting = (meeting, caller) =>
    Boolean(meeting) && controlsMeeting(meeting, caller) && hasMeetingPermission(caller, MEETING_PERMISSIONS.delete);

/** الاجتماع المنعقد يحذفه رئيس النادي أو الفريق وحده: حضوره سجلٌّ لا يضيع بخطأ. */
export const deleteProblem = (meeting, caller) => {
    if (!meeting) return "الاجتماع غير موجود";
    if (!canDeleteMeeting(meeting, caller)) return "ليست لديك صلاحية حذف هذا الاجتماع";
    if (!isLegacyMeeting(meeting) && effectiveStatus(meeting) === "held" && !caller.isHead) {
        return "الاجتماع منعقد وسُجّل — حذفه لرئيس النادي أو الفريق وحده";
    }
    return null;
};

// ───────────────────────── التحقق من الإدخال ─────────────────────────

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

export const isValidDate = (value) => {
    const match = DATE.exec(String(value || ""));
    if (!match) return false;
    const date = new Date(`${match[1]}-${match[2]}-${match[3]}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

/** «18:30» أو «18:30:00» → «18:30»، وما سواه null. */
export const normalizeTime = (value) => {
    const text = toWesternDigits(String(value ?? "")).trim();
    const match = TIME.exec(text);
    return match ? `${match[1]}:${match[2]}` : null;
};

const isHttpUrl = (value) => {
    try {
        const url = new URL(String(value));
        return url.protocol === "https:" || url.protocol === "http:";
    } catch {
        return false;
    }
};

export const LIMITS = {
    title: 255, location: 255, remoteLink: 500, notes: 5000, statusReason: 255,
    participants: 300, guestName: 150, title_of_participant: 100,
    agendaTitle: 255, agendaText: 10000, agendaItems: 100, responseNote: 255, attendanceNote: 255,
    typeName: 100,
};

const text = (value) => String(value ?? "").trim();

/** مفتاح المشارك: الشخص نفسه، أو سجله، أو اسم الضيف — فلا يُدعى أحدٌ مرتين. */
export const participantKey = (p) => {
    if (p?.id_person) return `person:${p.id_person}`;
    if (p?.source && p?.source_id) return `${p.source}:${p.source_id}`;
    return `guest:${text(p?.name).replace(/\s+/g, " ")}`;
};

/**
 * سبب رفض بيانات الاجتماع، أو null.
 *
 * @param {object} input  { title, meeting_date, start_time, end_time, mode, location, remote_link, notes }
 * @param {Array}  participants  [{ role, source, source_id, name }] بعد مطابقتها بسجلات المنصة
 * @param {"club"|"team"} kind  نطاق صاحب الاجتماع: يحدّد مصادر المدعوّين المقبولة
 */
export const meetingInputProblem = (input, participants = [], kind = "club") => {
    const title = text(input?.title);
    if (!title) return "اكتب عنوان الاجتماع";
    if (title.length > LIMITS.title) return `عنوان الاجتماع أطول من ${LIMITS.title} حرفاً`;
    if (!input?.id_meeting_type) return "اختر نوع الاجتماع";
    if (!isValidDate(input?.meeting_date)) return "اختر تاريخ الاجتماع";
    const start = normalizeTime(input?.start_time);
    if (!start) return "اختر وقت بداية الاجتماع";
    if (input?.end_time) {
        const end = normalizeTime(input.end_time);
        if (!end) return "وقت النهاية غير صالح";
        if (end <= start) return "وقت النهاية بعد وقت البداية";
    }
    if (!MEETING_MODE_VALUES.includes(input?.mode)) return "اختر طريقة الاجتماع: حضوري أو عن بُعد أو مختلط";
    if (input.mode !== "remote" && !text(input?.location)) return "اكتب مكان الاجتماع";
    if (text(input?.location).length > LIMITS.location) return `المكان أطول من ${LIMITS.location} حرفاً`;
    if (input?.remote_link) {
        if (text(input.remote_link).length > LIMITS.remoteLink) return "رابط الاجتماع طويل جداً";
        if (!isHttpUrl(text(input.remote_link))) return "رابط الاجتماع عن بُعد يبدأ بـ https://";
    }
    if (text(input?.notes).length > LIMITS.notes) return `الملاحظات أطول من ${LIMITS.notes} حرف`;
    return participantsProblem(participants, kind);
};

export const participantsProblem = (participants = [], kind = "club") => {
    const list = participants || [];
    if (list.length > LIMITS.participants) return `عدد المدعوّين أكثر من ${LIMITS.participants}`;
    const allowed = PARTICIPANT_SOURCES[kind] || [];
    const chairs = list.filter((p) => p.role === "chair");
    const secretaries = list.filter((p) => p.role === "secretary");
    if (chairs.length === 0) return "اختر رئيس الاجتماع";
    if (chairs.length > 1) return "للاجتماع رئيسٌ واحد";
    if (secretaries.length > 1) return "للاجتماع مقررٌ واحد";
    const seen = new Map();
    for (const p of list) {
        if (!PARTICIPANT_ROLE_VALUES.includes(p.role)) return "صفة المشارك غير معروفة";
        if (!allowed.includes(p.source)) return `«${text(p.name) || "مشارك"}» ليس من سجلات ${kind === "team" ? "الفريق" : "النادي"}`;
        if (p.source === "guest") {
            if (!text(p.name)) return "اكتب اسم الضيف";
            if (text(p.name).length > LIMITS.guestName) return "اسم الضيف طويل جداً";
        } else if (!p.source_id) {
            return "اختر المدعوّ من القائمة";
        }
        if (text(p.title).length > LIMITS.title_of_participant) return "الصفة أطول من 100 حرف";
        const key = participantKey(p);
        if (seen.has(key)) return `«${text(p.name) || "هذا الشخص"}» مختارٌ مرتين`;
        seen.set(key, p);
    }
    return null;
};

/** الأسماء للعمود القديم names_attending (255 حرفاً): ما زالت شاشاتٌ قديمة تقرؤه. */
export const legacyNamesAttending = (participants = []) => {
    const joined = (participants || []).map((p) => text(p.name)).filter(Boolean).join("، ");
    if (joined.length <= 255) return joined || "—";
    return `${joined.slice(0, 252).replace(/[،\s]+$/, "")}…`;
};

// ───────────────────────── حالة الاجتماع ─────────────────────────

// من أين إلى أين. «منعقد» يرجع «مجدولاً» لتصحيح خطأ ما لم يُسجَّل حضور.
const TRANSITIONS = {
    scheduled: ["held", "postponed", "cancelled"],
    postponed: ["scheduled", "held", "cancelled"],
    cancelled: ["scheduled"],
    held: ["scheduled"],
};

export const statusChangeProblem = (meeting, next, { hasAttendance = false, reason = "" } = {}) => {
    if (!meeting) return "الاجتماع غير موجود";
    if (isLegacyMeeting(meeting)) return "هذا سجلٌّ سابق لا تتغيّر حالته";
    if (!MEETING_STATUS_VALUES.includes(next)) return "حالة غير معروفة";
    const current = effectiveStatus(meeting);
    if (current === next) return null;
    if (!(TRANSITIONS[current] || []).includes(next)) {
        return `لا ينتقل الاجتماع من «${meetingStatusLabel(current)}» إلى «${meetingStatusLabel(next)}»`;
    }
    if (current === "held" && hasAttendance) return "سُجّل حضور هذا الاجتماع — لا يرجع مجدولاً";
    if ((next === "cancelled" || next === "postponed") && !text(reason)) {
        return next === "cancelled" ? "اكتب سبب الإلغاء" : "اكتب سبب التأجيل";
    }
    if (text(reason).length > LIMITS.statusReason) return "السبب أطول من 255 حرفاً";
    return null;
};

/** ما لم ينعقد بعد يُعدَّل كله؛ والمنعقد والملغى لا تتغيّر بياناته الأساسية. */
export const editProblem = (meeting) => {
    if (!meeting) return "الاجتماع غير موجود";
    if (isLegacyMeeting(meeting)) return null;
    const status = effectiveStatus(meeting);
    if (status === "cancelled") return "الاجتماع ملغى — أعده مجدولاً قبل التعديل";
    return null;
};

// ───────────────────────── الدعوات ─────────────────────────

export const invitationProblem = (meeting) => {
    if (!meeting) return "الاجتماع غير موجود";
    if (isLegacyMeeting(meeting)) return "هذا سجلٌّ سابق لا تُرسل له دعوات";
    const status = effectiveStatus(meeting);
    if (status === "cancelled") return "الاجتماع ملغى";
    if (status === "held") return "الاجتماع انعقد";
    return null;
};

/** الرد على الدعوة: المدعوّ نفسه، أو من يدير الاجتماع نيابةً عنه. */
export const canRespond = (participant, caller, { canEdit = false } = {}) => {
    if (!participant || !caller?.kind) return false;
    if (canEdit) return true;
    return same(participant.id_person, caller.idPerson) || same(participant.id_user, caller.idUser);
};

export const responseProblem = (meeting, participant, response, note = "") => {
    const problem = invitationProblem(meeting);
    if (problem) return problem;
    if (!participant) return "الدعوة غير موجودة";
    if (!participant.invited_at) return "لم تُرسل الدعوة بعد";
    if (!["accepted", "declined"].includes(response)) return "اختر: سيحضر أو يعتذر";
    if (text(note).length > LIMITS.responseNote) return "الملاحظة أطول من 255 حرفاً";
    return null;
};

// ───────────────────────── الحضور ─────────────────────────

/** الحضور يُسجَّل يوم الاجتماع أو بعده، لاجتماعٍ غير ملغى. */
export const attendanceProblem = (meeting, entries = [], now = new Date()) => {
    if (!meeting) return "الاجتماع غير موجود";
    if (isLegacyMeeting(meeting)) return "هذا سجلٌّ سابق — الحضور فيه نصٌّ كما كُتب";
    if (effectiveStatus(meeting) === "cancelled") return "الاجتماع ملغى";
    const date = effectiveDate(meeting);
    if (date && date > muscatDate(now)) return "يُسجَّل الحضور يوم الاجتماع أو بعده";
    for (const entry of entries || []) {
        if (entry.attendance != null && !ATTENDANCE_VALUES.includes(entry.attendance)) return "حالة حضور غير معروفة";
        const checkIn = entry.check_in ? normalizeTime(entry.check_in) : null;
        const checkOut = entry.check_out ? normalizeTime(entry.check_out) : null;
        if (entry.check_in && !checkIn) return "وقت الحضور غير صالح";
        if (entry.check_out && !checkOut) return "وقت الانصراف غير صالح";
        if ((checkIn || checkOut) && entry.attendance !== "present") return "وقت الحضور والانصراف للحاضر وحده";
        if (checkIn && checkOut && checkOut < checkIn) return "وقت الانصراف بعد وقت الحضور";
        if (text(entry.note).length > LIMITS.attendanceNote) return "ملاحظة الحضور أطول من 255 حرفاً";
    }
    return null;
};

/**
 * الحضور الفعلي لم يُسجَّل بعد — وعليه تنتظر القرارات والمحضر. ومن سُجّلوا كلهم غائبين
 * لم ينعقد اجتماعهم.
 */
export const attendanceMissing = (meeting, participants = []) => {
    if (!meeting || isLegacyMeeting(meeting) || effectiveStatus(meeting) === "cancelled") return false;
    return effectiveStatus(meeting) !== "held" || !(participants || []).some((p) => p.attendance === "present");
};

/**
 * ما يُقال في تبويبي القرارات والمحضر حين ينتظران الحضور: متى يُسجَّل، ومن يسجّله — أو
 * null. جملةٌ واحدة لكل من يفتح الاجتماع: من يسجّله، ومن لا يملك إلا الاطلاع.
 */
export const attendanceHint = (meeting, caller, participants = [], now = new Date()) => {
    if (!attendanceMissing(meeting, participants)) return null;
    const then = "ثم تُضاف القرارات ويُعدّ المحضر";
    const date = effectiveDate(meeting);
    if (date && date > muscatDate(now)) return `يُسجَّل الحضور يوم الاجتماع، ${arabicDay(date)}، ${then}.`;
    if (canEditMeeting(meeting, caller, participants)) {
        return (participants || []).some((p) => p.attendance)
            ? `سُجّل الحضور بلا حاضرٍ واحد. سجّل من حضر فعلاً، ${then}.`
            : `سجّل من حضر الاجتماع فعلاً، ${then}. الرد على الدعوة وحده لا يكفي.`;
    }
    // رئيسٌ أو مقررٌ حسابه خارج النادي أو الفريق صاحب الاجتماع: لا يُقال له «يسجّله المقرر».
    const mine = participantOf(participants, caller)?.role;
    const recorder = mine === "chair" || mine === "secretary"
        ? `من يملك تعديل الاجتماعات في ${parseScopeKey(meetingScopeKey(meeting))?.type === "team" ? "الفريق" : "النادي"}`
        : (participants || []).some((p) => p.role === "secretary") ? "رئيس الاجتماع أو مقرره" : "رئيس الاجتماع";
    return `يسجّل الحضور ${recorder}، ${then}.`;
};

/** ملخّص الحضور كما يظهر في المحضر لاحقاً. */
export const attendanceSummary = (participants = []) => {
    const summary = { invited: 0, accepted: 0, declined: 0, pending: 0, present: 0, absent: 0, excused: 0, unmarked: 0 };
    for (const p of participants || []) {
        summary.invited += 1;
        summary[p.response || "pending"] += 1;
        if (p.attendance) summary[p.attendance] += 1;
        else summary.unmarked += 1;
    }
    return summary;
};

// ───────────────────────── جدول الأعمال ─────────────────────────

export const agendaItemProblem = (item, count = 0, { isNew = false } = {}) => {
    const title = text(item?.title);
    if (!title) return "اكتب عنوان البند";
    if (title.length > LIMITS.agendaTitle) return `عنوان البند أطول من ${LIMITS.agendaTitle} حرفاً`;
    if (text(item?.description).length > LIMITS.agendaText) return "شرح البند طويل جداً";
    if (text(item?.discussion).length > LIMITS.agendaText) return "المناقشات طويلة جداً";
    if (isNew && count >= LIMITS.agendaItems) return `جدول الأعمال ${LIMITS.agendaItems} بنداً على الأكثر`;
    return null;
};

/** الترتيب الجديد: كل بنود الاجتماع، كلٌّ مرة واحدة، لا أقل ولا أكثر. */
export const reorderProblem = (currentIds = [], nextIds = []) => {
    const current = (currentIds || []).map(String);
    const next = (nextIds || []).map(String);
    if (current.length !== next.length || new Set(next).size !== next.length) return "ترتيب البنود ناقص أو مكرّر";
    if (next.some((id) => !current.includes(id))) return "بندٌ ليس من هذا الاجتماع";
    return null;
};

// ───────────────────────── الإشعارات ─────────────────────────

const WEEKDAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const weekdayOf = (date) => {
    if (!isValidDate(date)) return "";
    return WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
};

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
/** «2026-12-24» → «الخميس 24 ديسمبر 2026» — كما تكتبه اللوحتان. */
export const arabicDay = (date) => {
    if (!isValidDate(date)) return "";
    const [year, month, day] = date.split("-").map(Number);
    return `${weekdayOf(date)} ${day} ${MONTHS[month - 1]} ${year}`;
};

const fit = (body, max = 255) => (body.length <= max ? body : `${body.slice(0, max - 1)}…`);

/** نص إشعار الدعوة — عمود الإشعار 255 حرفاً. */
export const invitationNotice = (meeting, { owner = "" } = {}) => {
    const when = [weekdayOf(meeting?.meeting_date), meeting?.meeting_date, normalizeTime(meeting?.start_time)]
        .filter(Boolean).join(" ");
    const where = meeting?.mode === "remote" ? "عن بُعد" : text(meeting?.location);
    const from = owner ? ` من ${owner}` : "";
    return fit(`دعوة${from} لحضور «${text(meeting?.subject)}» (${meeting?.reference || ""}) — ${when}${where ? `، ${where}` : ""}`);
};

export const reminderNotice = (meeting) => {
    const time = normalizeTime(meeting?.start_time);
    const where = meeting?.mode === "remote" ? "عن بُعد" : text(meeting?.location);
    return fit(`تذكير: اجتماع «${text(meeting?.subject)}» (${meeting?.reference || ""}) ${meeting?.meeting_date || ""} الساعة ${time || ""}${where ? `، ${where}` : ""}`);
};

export const changeNotice = (meeting, status) => {
    const label = meetingStatusLabel(status) || "";
    const reason = text(meeting?.status_reason);
    return fit(`اجتماع «${text(meeting?.subject)}» (${meeting?.reference || ""}) ${label}${reason ? `: ${reason}` : ""}`);
};

export const responseNotice = (meeting, participant) => {
    const verb = participant?.response === "accepted" ? "سيحضر" : "اعتذر عن حضور";
    return fit(`${text(participant?.name)} ${verb} اجتماع «${text(meeting?.subject)}» (${meeting?.reference || ""})`);
};

/** موعد بداية الاجتماع لحظةً في الزمن (بتوقيت مسقط). */
export const meetingStartsAt = (meeting) => {
    const time = normalizeTime(meeting?.start_time);
    if (!isValidDate(meeting?.meeting_date) || !time) return null;
    return new Date(new Date(`${meeting.meeting_date}T${time}:00Z`).getTime() - MUSCAT_OFFSET_MS);
};

/** التذكير «قبل موعد الاجتماع»: مرةً واحدة، في الساعات الـ24 السابقة له، بعد إرسال الدعوات. */
export const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;
export const reminderDue = (meeting, now = new Date()) => {
    if (!meeting || meeting.reminder_sent_at || !meeting.invitations_sent_at) return false;
    if (effectiveStatus(meeting) !== "scheduled") return false;
    const startsAt = meetingStartsAt(meeting);
    if (!startsAt) return false;
    const left = startsAt.getTime() - new Date(now).getTime();
    return left > 0 && left <= REMINDER_WINDOW_MS;
};

/** من يُبلَّغ: من له حساب، أو شخصٌ في المنصة (بوابة الأعضاء تقرأ إشعاراته). */
export const notifiable = (participant, { onlyAccepted = false } = {}) => {
    if (!participant || (!participant.id_user && !participant.id_person)) return false;
    if (onlyAccepted) return participant.response !== "declined";
    return true;
};

// ───────────────────────── البحث والتصفية ─────────────────────────

/** نصٌّ للبحث: بلا تشكيل ولا تطويل، والهمزات والتاء المربوطة والياء موحّدة، والأرقام لاتينية. */
export const normalizeSearch = (value) => toWesternDigits(String(value ?? ""))
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim();

/**
 * يطابق البحث: رقم الاجتماع، والعنوان، والتاريخ، والنوع، والرئيس، والمقرر،
 * والمدعوّين (القسم 12). كل كلمةٍ في البحث موجودة في نصٍّ واحد على الأقل.
 */
export const meetingMatches = (meeting, query, { typeName = "", participants = [] } = {}) => {
    const words = normalizeSearch(query).split(" ").filter(Boolean);
    if (!words.length) return true;
    const haystack = normalizeSearch([
        meeting?.reference, meeting?.subject, effectiveDate(meeting), typeName, meeting?.location,
        meeting?.names_attending,
        ...(participants || []).map((p) => p.name),
    ].filter(Boolean).join(" | "));
    return words.every((word) => haystack.includes(word));
};

/**
 * تصفية قائمة الاجتماعات. tab: all | upcoming | held | cancelled | postponed.
 * from/to «YYYY-MM-DD» شاملان.
 */
export const filterMeetings = (rows, { tab = "all", search = "", idType = null, from = null, to = null } = {}, now = new Date()) => {
    const out = (rows || []).filter(({ meeting, typeName, participants }) => {
        const status = effectiveStatus(meeting);
        if (tab === "upcoming" && !isUpcoming(meeting, now)) return false;
        if (["held", "cancelled", "postponed", "scheduled"].includes(tab) && status !== tab) return false;
        if (idType && String(meeting.id_meeting_type || "") !== String(idType)) return false;
        const date = effectiveDate(meeting);
        if (from && (!date || date < from)) return false;
        if (to && (!date || date > to)) return false;
        return meetingMatches(meeting, search, { typeName, participants });
    });
    // الموعد ثم الرقم: اجتماعان في الساعة نفسها يظهران بترتيبٍ ثابت.
    const key = ({ meeting }) => `${effectiveDate(meeting) || ""} ${normalizeTime(meeting.start_time) || ""} ${meeting.reference || ""}`;
    // القادمة الأقرب أولاً، وغيرها الأحدث أولاً.
    out.sort((a, b) => (tab === "upcoming" ? key(a).localeCompare(key(b)) : key(b).localeCompare(key(a))));
    return out;
};

/** مؤشرات لوحة التحكم — ما يخص المرحلة الأولى (القسم 3). */
export const dashboardCounts = (meetings = [], now = new Date()) => {
    const counts = { total: 0, upcoming: 0, held: 0, postponed: 0, cancelled: 0, thisMonth: 0 };
    const month = muscatDate(now).slice(0, 7);
    for (const meeting of meetings || []) {
        counts.total += 1;
        const status = effectiveStatus(meeting);
        if (isUpcoming(meeting, now)) counts.upcoming += 1;
        if (status === "held") counts.held += 1;
        if (status === "postponed") counts.postponed += 1;
        if (status === "cancelled") counts.cancelled += 1;
        if ((effectiveDate(meeting) || "").slice(0, 7) === month) counts.thisMonth += 1;
    }
    return counts;
};

// ───────────────────────── الأنواع ─────────────────────────

export const meetingTypeProblem = (name, existingNames = []) => {
    const clean = text(name);
    if (!clean) return "اكتب اسم النوع";
    if (clean.length > LIMITS.typeName) return "اسم النوع أطول من 100 حرف";
    if ((existingNames || []).some((other) => normalizeSearch(other) === normalizeSearch(clean))) {
        return `النوع «${clean}» موجود`;
    }
    return null;
};

// ───────────────────────── الأشخاص ─────────────────────────

// صفاتٌ كتبها التصنيف القديم أو حساب مدير الفريق بالإنجليزية — تُحفظ وتُعرض بالعربية،
// كما في lib/helpers/classificationDetails.ts في اللوحتين.
// ودرجات اللاعبين تبقى في سجلّ من حُوِّل من لاعبٍ إلى الجهاز الفني (classificationDetails.ts).
const ROLE_TITLES = {
    member: "عضو", technical: "جهاز فني", manager: "مدير الفريق",
    firstdegree: "الفريق الأول", seconddegree: "تحت 23 سنة", young: "تحت 18 سنة", rookies: "تحت 16 سنة",
};
export const roleTitle = (value) => {
    const raw = text(value);
    // والفئات العمرية الست (2026-11-22) باسمها: «الناشئون» لا juniors.
    return ROLE_TITLES[raw.toLowerCase()] || ageClassLabel(raw) || raw;
};

export const personName = (person) =>
    [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
        .map((part) => text(part)).filter(Boolean).join(" ");
