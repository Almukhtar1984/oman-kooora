// محاضر الفرق الواردة إلى النادي (طلب العميل 2026-12-13).
//
// الفريق يعتمد محضره داخلياً ثم يرسل نسخته المعتمدة إلى ناديه. النادي يستلمها (بفتحها)،
// ويراجعها، ثم يعتمدها أو يعيدها بملاحظات. والنادي يرى النسخة المُرسلة وحدها: اجتماعات
// الفريق ومسوداته وما لم يرسله تبقى له (Helpers/meetings.mjs: canViewMeeting لا تتغيّر).
//
// الإعادة تفتح المحضر عند الفريق لنسخةٍ تالية — «إعادة الفتح» نفسها — فيعدّله ويعتمده
// ويرسله من جديد، وتبقى النسخة المُعادة محفوظة كما كانت.
//
// قرارات محضة: لا قاعدة بيانات.

import * as M from "./meetings.mjs";
import * as MM from "./meetingMinutes.mjs";
import { toWesternDigits } from "./PortalIdentity.mjs";

const text = (value) => String(value ?? "").trim();
const same = (a, b) => Boolean(a && b && String(a) === String(b));

// ───────────────────────── الحالات ─────────────────────────

export const SUBMISSION_STATUSES = [
    { value: "sent",       label: "أُرسل إلى النادي" },
    { value: "received",   label: "استلمه النادي" },
    { value: "reviewed",   label: "راجعه النادي" },
    { value: "approved",   label: "اعتمده النادي" },
    { value: "returned",   label: "أعاده النادي للتعديل" },
    { value: "superseded", label: "حلّت محلّه نسخةٌ أحدث" },
];
export const SUBMISSION_STATUS_VALUES = SUBMISSION_STATUSES.map((s) => s.value);
export const submissionStatusLabel = (value) => SUBMISSION_STATUSES.find((s) => s.value === value)?.label || null;

/** ما لم يقرّر فيه النادي بعد. */
export const OPEN_STATUSES = ["sent", "received", "reviewed"];
export const isOpen = (submission) => OPEN_STATUSES.includes(submission?.status);

// ما يفعله النادي: من أي حالة، وإلى أيها. الاعتماد والإعادة لا ينتظران خطوة «راجعه».
export const CLUB_ACTIONS = {
    receive: { from: ["sent"],             to: "received" },
    review:  { from: ["sent", "received"], to: "reviewed" },
    approve: { from: OPEN_STATUSES,        to: "approved" },
    return:  { from: OPEN_STATUSES,        to: "returned" },
};

// ───────────────────────── الفريق يرسل ─────────────────────────

const teamScopeOf = (meeting) => {
    const scope = M.parseScopeKey(M.meetingScopeKey(meeting));
    return scope?.type === "team" ? scope : null;
};
export const isTeamMeeting = (meeting) => Boolean(teamScopeOf(meeting));
export const teamIdOf = (meeting) => teamScopeOf(meeting)?.id || null;

/** يرسل إلى النادي: من يكتب محضر الفريق أو يعتمده. */
export const canSendToClub = (meeting, caller, participants = []) =>
    isTeamMeeting(meeting)
    && (MM.canWriteMinutes(meeting, caller, participants) || MM.canApproveMinutes(meeting, caller, participants));

/** لماذا لا يُرسل المحضر الآن، أو null. versions وsubmissions: الأحدث أولاً. */
export const sendProblem = ({ minutes, meeting, versions = [], submissions = [], idClub = null }) => {
    if (!minutes) return "المحضر غير موجود";
    if (!isTeamMeeting(meeting)) return "الإرسال إلى النادي لمحاضر الفرق";
    if (minutes.status !== "approved" || !versions.length) return "يُرسل المحضر إلى النادي بعد اعتماده في الفريق";
    if (!idClub) return "الفريق غير مرتبطٍ بنادٍ";
    if (submissions.some((s) => Number(s.version) === Number(minutes.version))) return "أُرسلت هذه النسخة إلى النادي من قبل";
    return null;
};

// ───────────────────────── النادي يستلم ويقرّر ─────────────────────────

/** يرى المحاضر الواردة: حساب النادي الذي أُرسلت إليه، بصلاحية «عرض» الاجتماعات. */
export const canReceive = (caller) =>
    caller?.kind === "club" && Boolean(caller.idClub) && M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.view);

export const canSeeSubmission = (submission, caller) =>
    Boolean(submission) && canReceive(caller) && same(submission.id_club, caller.idClub);

/** يراجع ويعتمد ويعيد: مدير النادي، أو من له صلاحية «اعتماد المحاضر». */
export const canDecide = (submission, caller) =>
    canSeeSubmission(submission, caller) && M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.approve);

/** لماذا لا تجري العملية الآن، أو null. */
export const clubActionProblem = (submission, action, { note = "" } = {}) => {
    const rule = CLUB_ACTIONS[action];
    if (!rule) return "عملية غير معروفة";
    if (!submission) return "المحضر غير موجود";
    if (!rule.from.includes(submission.status)) {
        if (submission.status === "superseded") return "أرسل الفريق نسخةً أحدث من هذا المحضر — حدّث الصفحة";
        return `المحضر الآن: ${submissionStatusLabel(submission.status)}`;
    }
    if (action === "return") {
        if (!text(note)) return "اكتب ملاحظاتك للفريق";
        if (text(note).length > MM.LIMITS.note) return `الملاحظات أطول من ${MM.LIMITS.note} حرف`;
    }
    return null;
};

/**
 * هل تفتح الإعادة محضر الفريق؟ نعم ما دام على النسخة المُعادة نفسها. فإن كان الفريق قد
 * أعاد فتحه بنفسه أو اعتمد نسخةً أحدث، فهو يعدّله بالفعل — تصله الملاحظات وحدها.
 */
export const returnReopens = (submission, minutes) =>
    Boolean(minutes) && !minutes.deletedAt && minutes.status === "approved" && Number(minutes.version) === Number(submission.version);

/** سبب النسخة التالية كما يُحفظ معها. */
export const returnReason = (note) => {
    const reason = `أعاده النادي للتعديل: ${text(note)}`;
    return reason.length <= MM.LIMITS.reason ? reason : `${reason.slice(0, MM.LIMITS.reason - 1)}…`;
};

// ───────────────────────── القائمة ─────────────────────────

/** سطرٌ لكل محضر: آخر ما أُرسل منه. */
export const latestPerMinutes = (submissions = []) => {
    const latest = new Map();
    for (const row of submissions) {
        const held = latest.get(String(row.id_minutes));
        if (!held || Number(row.version) > Number(held.version)) latest.set(String(row.id_minutes), row);
    }
    return [...latest.values()];
};

const sentKey = (row) => `${new Date(row.sent_at).toISOString()} ${row.reference} ${row.id}`;

/** status: open (بانتظار قرار النادي)، أو حالةٌ بعينها. التاريخ تاريخ الاجتماع. */
export const filterSubmissions = (rows = [], { status = null, idTeam = null, from = null, to = null, search = "" } = {}) => {
    const words = M.normalizeSearch(toWesternDigits(text(search))).split(" ").filter(Boolean);
    return rows.filter((row) => {
        if (status === "open" ? !isOpen(row) : SUBMISSION_STATUS_VALUES.includes(status) && row.status !== status) return false;
        if (idTeam && !same(row.id_team, idTeam)) return false;
        const date = row.meeting_date ? String(row.meeting_date) : "";
        if (from && (!date || date < from)) return false;
        if (to && (!date || date > to)) return false;
        if (!words.length) return true;
        const haystack = M.normalizeSearch([row.reference, row.subject, row.team_name, row.type_name, date].filter(Boolean).join(" | "));
        return words.every((word) => haystack.includes(word));
    }).sort((a, b) => sentKey(b).localeCompare(sentKey(a)));
};

export const submissionCounts = (rows = []) => ({
    total: rows.length,
    open: rows.filter(isOpen).length,
    unread: rows.filter((row) => row.status === "sent").length,
    approved: rows.filter((row) => row.status === "approved").length,
    returned: rows.filter((row) => row.status === "returned").length,
});

/** الفرق التي أرسلت، وما لكلٍّ منها: من ينتظر قراراً أولاً، ثم بالاسم. */
export const teamsOf = (rows = []) => {
    const teams = new Map();
    // الاسم من أحدث ما أرسله الفريق.
    for (const row of [...rows].sort((a, b) => sentKey(b).localeCompare(sentKey(a)))) {
        const key = String(row.id_team);
        if (!teams.has(key)) teams.set(key, { id: key, name: row.team_name || "فريق", total: 0, open: 0 });
        const team = teams.get(key);
        team.total += 1;
        if (isOpen(row)) team.open += 1;
    }
    return [...teams.values()].sort((a, b) => Number(b.open > 0) - Number(a.open > 0) || a.name.localeCompare(b.name, "ar"));
};

// ───────────────────────── الإشعارات ─────────────────────────

const fit = (body, max = 255) => (body.length <= max ? body : `${body.slice(0, max - 1)}…`);
// «فريق الشباب» أو «الشباب»: كلاهما يُقرأ «فريق الشباب».
const teamTitle = (name) => (/^(ال)?فريق/.test(text(name)) ? text(name) : `فريق ${text(name)}`);
const titleOf = (row) => `محضر «${text(row.subject)}» (${row.reference})`;

/** إلى النادي. */
export const sentNotice = (row) => fit(Number(row.version) > 1
    ? `نسخة معدّلة من ${teamTitle(row.team_name)}: ${titleOf(row)} — النسخة ${row.version}، بانتظار مراجعة النادي`
    : `محضر جديد من ${teamTitle(row.team_name)}: ${titleOf(row)} بانتظار مراجعة النادي`);
/** إلى الفريق. */
export const clubApprovedNotice = (row) => fit(`اعتمد النادي ${titleOf(row)}`);
export const clubReturnedNotice = (row, note) => fit(`أعاد النادي ${titleOf(row)} للتعديل: ${text(note)}`);
