// تقارير الاجتماعات والمحاضر والقرارات (وثيقة العميل 2026-12-10، القسم 14): تسعة تقارير،
// كلٌّ منها جدولٌ وملخّص — يُعرض ويُطبع ويُصدَّر بالشكل نفسه.
//
// الفترة في كل التقارير بتاريخ الاجتماع: القرار «صدر» يوم اجتماعه، لا يوم اعتُمد محضره.
// والقرارات في التقارير هي النافذة (اعتُمد محضرها).
//
// قرارات محضة: الـresolver يجلب اجتماعات المستدعي ومحاضرها وقراراتها، وهنا تُحسب.

import * as M from "./meetings.mjs";
import * as MM from "./meetingMinutes.mjs";
import * as MD from "./meetingDecisions.mjs";

const same = (a, b) => Boolean(a && b && String(a) === String(b));

export const MEETING_REPORTS = [
    { key: "meetings",           title: "الاجتماعات حسب الفترة",        group: "meetings" },
    { key: "board",              title: "اجتماعات مجلس الإدارة",        group: "meetings" },
    { key: "committees",         title: "اجتماعات اللجان",              group: "meetings" },
    { key: "minutes_approved",   title: "المحاضر المعتمدة",             group: "minutes" },
    { key: "minutes_pending",    title: "المحاضر بانتظار الاعتماد",     group: "minutes" },
    { key: "decisions_status",   title: "القرارات حسب حالة التنفيذ",    group: "decisions" },
    { key: "decisions_late",     title: "القرارات المتأخرة",            group: "decisions" },
    { key: "responsibles",       title: "إنجاز القرارات حسب المسؤول",   group: "decisions" },
    { key: "decisions_issued",   title: "القرارات الصادرة خلال الفترة", group: "decisions" },
];
export const reportByKey = (key) => MEETING_REPORTS.find((report) => report.key === key) || null;

/** سبب رفض الفترة، أو null. */
export const periodProblem = ({ from = null, to = null } = {}) => {
    if (from && !M.isValidDate(from)) return "تاريخ البداية غير صالح";
    if (to && !M.isValidDate(to)) return "تاريخ النهاية غير صالح";
    if (from && to && to < from) return "نهاية الفترة قبل بدايتها";
    return null;
};

const cell = (value) => (value === null || value === undefined || value === "" ? "—" : String(value));
const percent = (part, whole) => (whole ? `${Math.round((part / whole) * 100)}%` : "—");
const holder = (participants, role) => (participants || []).find((p) => p.role === role)?.name || null;
const byDateDesc = (a, b) => `${M.effectiveDate(b.meeting) || ""} ${b.meeting.reference || ""}`.localeCompare(`${M.effectiveDate(a.meeting) || ""} ${a.meeting.reference || ""}`);

const DAY_MS = 24 * 60 * 60 * 1000;
const daysSince = (date, now) => (date
    ? Math.max(0, Math.round((Date.parse(`${M.muscatDate(now)}T00:00:00Z`) - Date.parse(`${M.muscatDate(date)}T00:00:00Z`)) / DAY_MS)) : null);

// ───────────────────────── الاجتماعات ─────────────────────────

const meetingsReport = (rows, { committee = false } = {}) => {
    const columns = ["رقم الاجتماع", "العنوان", ...(committee ? ["اللجنة"] : ["النوع"]), "التاريخ", "الرئيس", "المقرر", "الحالة", "الحضور", "المحضر", "القرارات"];
    const counts = { held: 0, scheduled: 0, postponed: 0, cancelled: 0 };
    let present = 0;
    let marked = 0;
    const out = rows.map(({ meeting, participants, typeName, committeeName, minutes, decisions }) => {
        const status = M.effectiveStatus(meeting);
        counts[status] += 1;
        const attendance = M.attendanceSummary(participants);
        if (status === "held" && !M.isLegacyMeeting(meeting)) {
            present += attendance.present;
            marked += attendance.present + attendance.absent + attendance.excused;
        }
        return {
            idMeeting: meeting.id, idDecision: null,
            cells: [
                meeting.reference || "سجل سابق", meeting.subject, committee ? committeeName : typeName, M.effectiveDate(meeting),
                holder(participants, "chair"), holder(participants, "secretary"), M.meetingStatusLabel(status),
                participants.length ? `${attendance.present} من ${attendance.invited}` : null,
                minutes ? `${minutes.reference} (${MM.minutesStatusLabel(minutes.status)})` : null,
                decisions.length || null,
            ].map(cell),
        };
    });
    return {
        columns, rows: out,
        summary: [
            { label: "الاجتماعات", value: String(rows.length) }, { label: "منعقدة", value: String(counts.held) },
            { label: "مجدولة", value: String(counts.scheduled) }, { label: "مؤجلة", value: String(counts.postponed) },
            { label: "ملغاة", value: String(counts.cancelled) }, { label: "نسبة الحضور", value: percent(present, marked) },
        ],
    };
};

// ───────────────────────── المحاضر ─────────────────────────

const minutesReport = (rows, { pending = false } = {}, now) => {
    const wanted = rows.filter(({ minutes }) => minutes && (pending ? ["review", "approval"].includes(minutes.status) : minutes.status === "approved"));
    const base = ["رقم المحضر", "الاجتماع", "تاريخ الاجتماع", "الرئيس", "المقرر"];
    return {
        columns: pending ? [...base, "الحالة", "أُرسل للمراجعة", "أيام الانتظار"] : [...base, "اعتمده", "تاريخ الاعتماد", "النسخة", "القرارات"],
        rows: wanted.map(({ meeting, participants, minutes, decisions }) => ({
            idMeeting: meeting.id, idDecision: null,
            cells: [
                minutes.reference, meeting.subject, M.effectiveDate(meeting), holder(participants, "chair"), holder(participants, "secretary"),
                ...(pending
                    ? [MM.minutesStatusLabel(minutes.status), M.muscatStamp(minutes.submitted_at), daysSince(minutes.submitted_at, now)]
                    : [minutes.approver_name, M.muscatStamp(minutes.approved_at), minutes.version, decisions.length]),
            ].map(cell),
        })),
        summary: pending ? [
            { label: "بانتظار المراجعة", value: String(wanted.filter((row) => row.minutes.status === "review").length) },
            { label: "بانتظار الاعتماد", value: String(wanted.filter((row) => row.minutes.status === "approval").length) },
        ] : [
            { label: "المحاضر المعتمدة", value: String(wanted.length) },
            { label: "منها معدّلة بعد اعتمادها", value: String(wanted.filter((row) => Number(row.minutes.version) > 1).length) },
        ],
    };
};

// ───────────────────────── القرارات ─────────────────────────

const STATUS_ORDER = MD.DECISION_STATUSES.map((status) => status.value);

const statusSummary = (list, now) => {
    const counts = MD.decisionCounts(list.map(({ decision }) => ({ decision })), now);
    return [
        { label: "القرارات", value: String(counts.total) },
        ...MD.DECISION_STATUSES.map((status) => ({ label: status.label, value: String(counts[status.value]) })),
        // الملغي ليس مطلوباً إنجازه.
        { label: "نسبة الإنجاز", value: percent(counts.completed, counts.total - counts.cancelled) },
    ];
};

const decisionsReport = (list, now, { late = false } = {}) => ({
    columns: ["رقم القرار", "النوع", "النص", "الاجتماع", "تاريخه", "المسؤول", "الأولوية", "الاستحقاق", ...(late ? ["أيام التأخير"] : ["الحالة"]), "الإنجاز"],
    rows: list.map(({ decision, meeting }) => ({
        idMeeting: meeting.id, idDecision: decision.id,
        cells: [
            decision.reference, MD.kindLabel(decision.kind), MD.visibleText(decision), meeting.subject, M.effectiveDate(meeting),
            decision.responsible_name || "لم يُسند", MD.priorityLabel(decision.priority), decision.due_date,
            late ? MD.daysLate(decision, now) : MD.decisionStatusLabel(MD.effectiveStatus(decision, now)),
            MD.progressOf(decision) === null ? null : `${MD.progressOf(decision)}%`,
        ].map(cell),
    })),
    summary: late
        ? [{ label: "القرارات المتأخرة", value: String(list.length) }, { label: "أطول تأخير (أيام)", value: String(Math.max(0, ...list.map(({ decision }) => MD.daysLate(decision, now)))) }]
        : statusSummary(list, now),
});

const responsiblesReport = (list, now) => {
    const people = new Map();
    for (const { decision } of list) {
        const key = MD.responsibleKeyOf(decision) || "none";
        if (!people.has(key)) people.set(key, { name: decision.responsible_name || "لم يُسند", title: decision.responsible_title, rows: [] });
        people.get(key).rows.push({ decision });
    }
    const rows = [...people.values()].map(({ name, title, rows: own }) => ({ name, title, counts: MD.decisionCounts(own, now) }))
        .sort((a, b) => b.counts.late - a.counts.late || b.counts.total - a.counts.total || a.name.localeCompare(b.name, "ar"));
    return {
        columns: ["المسؤول", "الصفة", "المسند إليه", "مكتمل", "قيد التنفيذ", "جديد", "متأخر", "ملغي", "نسبة الإنجاز"],
        rows: rows.map(({ name, title, counts }) => ({
            idMeeting: null, idDecision: null,
            cells: [name, title, counts.total, counts.completed, counts.in_progress, counts.new, counts.late, counts.cancelled,
                percent(counts.completed, counts.total - counts.cancelled)].map(cell),
        })),
        summary: [{ label: "المسؤولون", value: String([...people.keys()].filter((key) => key !== "none").length) }, ...statusSummary(list, now)],
    };
};

// ───────────────────────── التقرير ─────────────────────────

/**
 * @param {string} key  أحد MEETING_REPORTS
 * @param {Array} rows  [{ meeting, participants, typeName, typeCode, committeeName, minutes, decisions }]
 * @param {{ from?, to?, idType? }} filter
 * @returns {{ key, title, columns: string[], rows: [{ idMeeting, idDecision, cells: string[] }], summary: [{ label, value }] }}
 */
export const buildReport = (key, rows, { from = null, to = null, idType = null } = {}, now = new Date()) => {
    const report = reportByKey(key);
    if (!report) return null;
    const inPeriod = (rows || []).filter(({ meeting }) => {
        const date = M.effectiveDate(meeting);
        if (from && (!date || date < from)) return false;
        if (to && (!date || date > to)) return false;
        return !idType || same(meeting.id_meeting_type, idType);
    }).map((row) => ({ ...row, decisions: (row.decisions || []).filter(MD.isIssued) })).sort(byDateDesc);
    const decisions = inPeriod.flatMap((row) => row.decisions.map((decision) => ({ decision, meeting: row.meeting })));

    const body = {
        meetings: () => meetingsReport(inPeriod),
        board: () => meetingsReport(inPeriod.filter((row) => row.typeCode === "board")),
        committees: () => meetingsReport(inPeriod.filter((row) => row.typeCode === "committee"), { committee: true }),
        minutes_approved: () => minutesReport(inPeriod, {}, now),
        minutes_pending: () => minutesReport(inPeriod, { pending: true }, now),
        decisions_status: () => decisionsReport([...decisions].sort((a, b) =>
            STATUS_ORDER.indexOf(MD.effectiveStatus(a.decision, now)) - STATUS_ORDER.indexOf(MD.effectiveStatus(b.decision, now))), now),
        decisions_late: () => decisionsReport(decisions.filter(({ decision }) => MD.isLate(decision, now))
            .sort((a, b) => MD.daysLate(b.decision, now) - MD.daysLate(a.decision, now)), now, { late: true }),
        responsibles: () => responsiblesReport(decisions, now),
        decisions_issued: () => decisionsReport(decisions, now),
    }[key]();
    return { key, title: report.title, ...body };
};
