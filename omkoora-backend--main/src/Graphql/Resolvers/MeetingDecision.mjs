import sequelize from 'sequelize';

import DB from "../../Config/DBContact.mjs";
import {
    Committee, Meeting, MeetingAgendaItem, MeetingDecision, MeetingDecisionUpdate, MeetingFile, MeetingMinutes, Message, Team,
} from '../../Models/index.mjs';
import * as M from "../../Helpers/meetings.mjs";
import { exceptOf } from "../../Helpers/meetingNotify.mjs";
import * as MM from "../../Helpers/meetingMinutes.mjs";
import * as MD from "../../Helpers/meetingDecisions.mjs";
import { buildReport, periodProblem, reportByKey } from "../../Helpers/meetingReports.mjs";
import { allocateSerial } from "../../Helpers/meetingCounter.mjs";
import { LINK_TTL_SECONDS, removeStoredFile, signedFilePath } from "../../Helpers/meetingFiles.mjs";
import { canSeeMessage } from "../../Helpers/messageTransactions.mjs";
import {
    accountsOf, attachMinutes, attachParticipants, audit, callerName, candidates, inApprovedMinutes, listMeetings, meetingCaller,
    minutesOf, notifyOwner, notifyPeople, ownerOf, participantsFor, readUploads, refuse, rethrow, scopeForList, scopeMeetings,
    storeUploads, typesById, viewable,
} from "./Meeting.mjs";

const { Op } = sequelize;

// ───────────────────────── القرارات والتوصيات ومتابعتها — المرحلة الثالثة ─────────────────────────
//
// القواعد في Helpers/meetingDecisions.mjs. القرار يُرى من اجتماعه، أو لأن المستدعي هو
// المسؤول عن تنفيذه — ولو لم يُدعَ إلى الاجتماع: يرى القرار وحده، لا الاجتماع.

const text = (value) => String(value ?? "").trim();
const orNull = (value) => (text(value) ? text(value) : null);
const same = (a, b) => Boolean(a && b && String(a) === String(b));
const NOT_FOUND = "القرار غير موجود أو ليس لديك الاطلاع عليه";
const ORDER = [["sort_order", "ASC"], ["serial", "ASC"]];

// ───────────────────────── الجلب ─────────────────────────

/** القرار بما يحتاجه محلّلو حقوله. */
const attach = (decision, ctx) => Object.assign(decision, { __ctx: ctx });

const visibleRow = (decision, ctx) => (MD.canSeeDecision(decision, ctx) ? attach(decision, ctx) : null);

/** القرار لمن يراه، أو رفض — بالرسالة نفسها لما لا يوجد وما لا يُرى. */
const load = async (context, id) => {
    const decision = id ? await MeetingDecision.findByPk(id) : null;
    const meeting = decision ? await Meeting.findByPk(decision.id_meeting) : null;
    if (!meeting) throw refuse(NOT_FOUND, "NOT_FOUND");
    const ctx = {
        meeting, caller: await meetingCaller(context), participants: await participantsFor(meeting), minutes: await minutesOf(meeting),
    };
    if (!visibleRow(decision, ctx)) throw refuse(NOT_FOUND, "NOT_FOUND");
    return { decision, ...ctx };
};

const reload = async (context, id) => (await load(context, id)).decision;

/** قرارات اجتماعٍ يراها المستدعي — مرةً لكل اجتماع في الطلب. */
const decisionsOfMeeting = (context, idMeeting) => {
    context.__decisionsByMeeting ??= new Map();
    const key = String(idMeeting);
    if (!context.__decisionsByMeeting.has(key)) {
        context.__decisionsByMeeting.set(key, (async () => {
            const { meeting, caller, participants } = await viewable(context, idMeeting);
            const ctx = { meeting, caller, participants, minutes: await minutesOf(meeting) };
            const rows = await MeetingDecision.findAll({ where: { id_meeting: meeting.id }, order: ORDER });
            return rows.map((row) => visibleRow(row, ctx)).filter(Boolean);
        })());
    }
    return context.__decisionsByMeeting.get(key);
};

const assignedTo = (caller) => [
    ...(caller.idPerson ? [{ id_person_responsible: caller.idPerson }] : []),
    ...(caller.idUser ? [{ id_user_responsible: caller.idUser }] : []),
];

/** ما يراه المستدعي من هذه الاجتماعات، وما كُلّف به من غيرها — صفوفاً للقائمة والمؤشرات. */
const decisionRows = async (context, caller, meetings) => {
    const known = new Map(meetings.map((meeting) => [String(meeting.id), meeting]));
    const mine = caller.kind === "admin" || !assignedTo(caller).length ? []
        : await MeetingDecision.findAll({ where: { [Op.or]: assignedTo(caller), issued_at: { [Op.ne]: null } } });
    const own = known.size ? await MeetingDecision.findAll({ where: { id_meeting: { [Op.in]: [...known.keys()] } } }) : [];
    const missing = [...new Set(mine.map((d) => String(d.id_meeting)))].filter((id) => !known.has(id));
    if (missing.length) {
        const others = await attachMinutes(await attachParticipants(await Meeting.findAll({ where: { id: { [Op.in]: missing } } })));
        for (const meeting of others) known.set(String(meeting.id), meeting);
    }
    const types = await typesById(context);
    const all = new Map([...own, ...mine].map((decision) => [String(decision.id), decision]));
    const rows = [];
    for (const decision of all.values()) {
        const meeting = known.get(String(decision.id_meeting));
        if (!meeting) continue;
        const participants = await participantsFor(meeting);
        const minutes = await minutesOf(meeting);
        const ctx = { meeting, caller, participants, minutes };
        if (!visibleRow(decision, ctx)) continue;
        rows.push({
            decision, meeting, minutes, participants,
            typeName: types.get(String(meeting.id_meeting_type))?.name || "",
            pendingAction: MD.pendingActionOf(decision, ctx),
            assigned: MD.isIssued(decision) && MD.isResponsible(decision, caller),
            text: MD.visibleText(decision, { seesWorking: MD.seesWorkingCopy(minutes, meeting, caller, participants) }),
        });
    }
    return rows;
};

/** اجتماعات اللوحة: نطاق المستدعي، وما يشارك فيه من غيره — مرةً للمؤشرات كلها. */
const dashboardMeetings = (dash, context) => {
    dash.__allMeetings ??= (async () => {
        const ids = new Set(dash.__meetings.map((meeting) => String(meeting.id)));
        const others = (await listMeetings(await meetingCaller(context), null)).filter((meeting) => !ids.has(String(meeting.id)));
        return [...dash.__meetings, ...others];
    })();
    return dash.__allMeetings;
};

const dashboardDecisions = (dash, context) => {
    dash.__decisionCounts ??= (async () =>
        MD.decisionCounts(await decisionRows(context, await meetingCaller(context), await dashboardMeetings(dash, context))))();
    return dash.__decisionCounts;
};

// ───────────────────────── المسؤول عن التنفيذ ─────────────────────────

const requireWriter = ({ meeting, caller, participants }) => {
    if (!MD.canWriteDecisions(meeting, caller, participants)) throw refuse("تسجيل القرارات لمقرر الاجتماع أو من له صلاحية التعديل");
};
const requireManager = ({ meeting, caller, participants }) => {
    if (!MD.canManageDecision(meeting, caller, participants)) throw refuse("إدارة القرار لمقرر الاجتماع أو من له صلاحية الاعتماد");
};
const requireCloser = ({ meeting, caller, participants }) => {
    if (!MD.canCloseDecisions(meeting, caller, participants)) throw refuse("هذا لرئيس الاجتماع أو من له صلاحية الاعتماد");
};

const fieldsOf = (person) => ({
    responsible_source: person?.source || null,
    responsible_source_id: person?.source_id || null,
    id_person_responsible: person?.id_person || null,
    id_user_responsible: person?.id_user || null,
    responsible_name: person?.name || null,
    responsible_title: person?.title || null,
});

/** سجلات صاحب الاجتماع لمن هو من حساباته؛ والمقرر من خارجها يختار من المشاركين وحدهم. */
const ownScope = (meeting, caller) => (M.ownsMeeting(meeting, caller) ? M.parseScopeKey(M.meetingScopeKey(meeting)) : null);

/** key: «participant:<id>» من المشاركين، أو «source:id» من سجلات النادي أو الفريق. */
const resolveResponsible = async (key, { meeting, caller, participants }) => {
    if (!key) return fieldsOf(null);
    const [source, id] = String(key).split(/:(.*)/s);
    if (source === "participant") {
        const p = participants.find((row) => same(row.id, id));
        if (!p) throw refuse("المسؤول ليس من المشاركين في الاجتماع", "INVALID_INPUT");
        // الحساب الآن، لا كما كان يوم الدعوة.
        const account = p.id_person ? (await accountsOf([p.id_person])).get(String(p.id_person)) : null;
        return fieldsOf({ source: p.source, source_id: p.source_id, id_person: p.id_person, id_user: account || p.id_user, name: p.name, title: p.title });
    }
    const scope = ownScope(meeting, caller);
    const [person] = scope && id ? await candidates(scope, new Map([[source, new Set([id])]])) : [];
    if (!person) throw refuse("المسؤول ليس من سجلات النادي أو الفريق", "INVALID_INPUT");
    return fieldsOf(person);
};

// ───────────────────────── الإشعارات ─────────────────────────

const responsibleOf = (decision) => ({ id_user: decision.id_user_responsible, id_person: decision.id_person_responsible });
const leadersOf = ({ participants, minutes }) => [
    participants.find((p) => p.role === "chair"), participants.find((p) => p.role === "secretary"),
    minutes?.id_user_author ? { id_user: minutes.id_user_author, id_person: null } : null,
];

/** قرارات المحضر تصير نافذةً باعتماده — داخل معاملة الاعتماد (Resolvers/MeetingMinutes.mjs). */
export const issueDecisions = async (meeting, transaction, now = new Date()) => {
    const rows = await MeetingDecision.findAll({ where: { id_meeting: meeting.id }, order: ORDER, transaction, lock: transaction.LOCK.UPDATE });
    const fresh = rows.filter((row) => !row.issued_at);
    const changed = rows.filter((row) => row.issued_at && row.issued_text !== row.text);
    for (const row of fresh) {
        await row.update({
            issued_at: now, issued_text: row.text, assigned_at: row.responsible_name ? now : null, due_reminder_sent_at: MD.reminderStampFor(row, now),
        }, { transaction });
    }
    for (const row of changed) await row.update({ issued_text: row.text }, { transaction });
    return { fresh, changed };
};

/** بعد ثبوت الاعتماد: يصل كل مسؤولٍ ما كُلّف به. */
export const notifyIssued = async (caller, { fresh = [], changed = [] } = {}) => {
    for (const decision of fresh) await notifyPeople(caller, [responsibleOf(decision)], MD.assignNotice(decision));
    for (const decision of changed.filter(MD.isOpen)) await notifyPeople(caller, [responsibleOf(decision)], MD.textChangeNotice(decision));
};

const auditDecision = (context, meeting, decision, action, summary) =>
    audit(context, { meeting, entityType: "decision", entityId: decision.id, action, summary });

// ───────────────────────── الكتابة ─────────────────────────

const fileRows = (stored, decision, caller, idUpdate = null) => stored.map((row) => ({
    ...row, id_meeting: decision.id_meeting, id_decision: decision.id, id_decision_update: idUpdate, id_user: caller.idUser,
}));

const discard = (stored) => Promise.all(stored.map((row) => removeStoredFile(row.file_name)));

/** القفل على المحضر: لا يُضاف قرارٌ إلى محضرٍ أُرسل للمراجعة في اللحظة نفسها. */
const assertWritable = async (meeting, transaction) => {
    const minutes = await MeetingMinutes.findOne({ where: { id_meeting: meeting.id }, transaction, lock: transaction.LOCK.UPDATE });
    const problem = MD.writeProblem(meeting, minutes);
    if (problem) throw refuse(problem, "INVALID_STATE");
};

/**
 * عمليةٌ على قرارٍ نافذ: الصف مقفلٌ والشرط يُفحص عليه، ويُكتب سطرٌ في سجل التنفيذ
 * بالحالة بعدها ومستنداتها.
 */
const follow = async (context, { decision, caller }, kind, { check, fields, note = null, stored = [] }) => {
    const name = await callerName(context);
    const now = new Date();
    return DB.transaction(async (transaction) => {
        const row = await MeetingDecision.findByPk(decision.id, { transaction, lock: transaction.LOCK.UPDATE });
        const problem = check(row);
        if (problem) throw refuse(problem, "INVALID_STATE");
        await row.update({ ...fields(row, { now, name }), last_activity_at: now, id_user_updated: caller.idUser }, { transaction });
        const entry = await MeetingDecisionUpdate.create({
            id_decision: row.id, kind, status: row.status, progress: MD.progressOf(row), note: orNull(note), id_user: caller.idUser, user_name: name,
        }, { transaction });
        if (stored.length) await MeetingFile.bulkCreate(fileRows(stored, row, caller, entry.id), { transaction });
        return row;
    });
};

/** قرارٌ تُربط به معاملةٌ جديدة (Resolvers/Message.mjs)، أو رفض. */
export const linkableDecision = async (context, id) => {
    if (!id) return null;
    const { decision, meeting, caller, participants } = await load(context, id);
    const problem = MD.linkProblem(decision, meeting, caller, participants);
    if (problem) throw refuse(problem);
    return decision;
};

const seesWorking = ({ __ctx: { minutes, meeting, caller, participants } }) => MD.seesWorkingCopy(minutes, meeting, caller, participants);
const seesMeeting = ({ __ctx: { meeting, caller, participants } }) => M.canViewMeeting(meeting, caller, participants);

// ───────────────────────── المحلِّلات ─────────────────────────

export const resolvers = {
    Query: {
        meetingDecision: async (obj, { id }, context) => {
            try { return (await load(context, id)).decision; } catch (error) { rethrow("meetingDecision", error); }
        },

        meetingDecisions: async (obj, { filter }, context) => {
            try {
                const caller = await meetingCaller(context);
                const scope = await scopeForList(context, filter || {});
                const rows = await decisionRows(context, caller, await listMeetings(caller, scope));
                const filtered = MD.filterDecisions(rows, {
                    tab: filter?.tab || "all", search: filter?.search || "", idType: filter?.idType || null, from: filter?.from || null,
                    to: filter?.to || null, kind: filter?.kind || null, priority: filter?.priority || null, responsible: filter?.responsible || null,
                });
                return { total: filtered.length, items: filtered.slice(0, 500).map((row) => row.decision), responsibles: MD.responsibleOptions(rows) };
            } catch (error) { rethrow("meetingDecisions", error); }
        },

        meetingsToWrite: async (obj, { purpose }, context) => {
            try {
                if (!MD.WRITE_PURPOSES.includes(purpose)) throw refuse("اختيارٌ غير معروف", "INVALID_INPUT");
                const caller = await meetingCaller(context);
                const meetings = await listMeetings(caller, await scopeForList(context));
                const rows = await Promise.all(meetings.map(async (meeting) => ({
                    meeting, caller, participants: await participantsFor(meeting), minutes: await minutesOf(meeting),
                })));
                return MD.meetingsToWrite(purpose, rows).slice(0, 300);
            } catch (error) { rethrow("meetingsToWrite", error); }
        },

        meetingDecisionPeople: async (obj, { idMeeting }, context) => {
            try {
                const { meeting, caller, participants } = await viewable(context, idMeeting);
                requireManager({ meeting, caller, participants });
                const invited = participants.map((p) => ({
                    key: `participant:${p.id}`, group: "المشاركون في الاجتماع", name: p.name, title: p.title, hasAccount: Boolean(p.id_user),
                }));
                const scope = ownScope(meeting, caller);
                const persons = new Set(participants.map((p) => p.id_person).filter(Boolean).map(String));
                const records = new Set(participants.filter((p) => p.source_id).map((p) => `${p.source}:${p.source_id}`));
                const others = (scope ? await candidates(scope) : []).filter((c) => {
                    if (records.has(`${c.source}:${c.source_id}`) || (c.id_person && persons.has(c.id_person))) return false;
                    if (c.id_person) persons.add(c.id_person);
                    return true;
                });
                return [...invited, ...others.map((c) => ({
                    key: `${c.source}:${c.source_id}`, group: M.SOURCE_LABELS[c.source] || c.source, name: c.name, title: c.title, hasAccount: Boolean(c.id_user),
                }))];
            } catch (error) { rethrow("meetingDecisionPeople", error); }
        },

        meetingDecisionFileLink: async (obj, { id }, context) => {
            try {
                const file = await MeetingFile.findByPk(id, { paranoid: false });
                if (!file?.id_decision) throw refuse("الملف غير موجود", "NOT_FOUND");
                await load(context, file.id_decision);
                if (file.deletedAt && !(await inApprovedMinutes(file))) throw refuse("الملف غير موجود", "NOT_FOUND");
                const link = signedFilePath(String(file.id));
                return { url: link.path, expiresIn: LINK_TTL_SECONDS };
            } catch (error) { rethrow("meetingDecisionFileLink", error); }
        },

        meetingReport: async (obj, { key, filter }, context) => {
            try {
                if (!reportByKey(key)) throw refuse("تقرير غير معروف", "INVALID_INPUT");
                const problem = periodProblem(filter || {});
                if (problem) throw refuse(problem, "INVALID_INPUT");
                const scope = await scopeForList(context, filter || {});
                if (!scope) throw refuse("التقارير لمن له صلاحية عرض الاجتماعات");
                const meetings = await scopeMeetings(scope);
                const ids = meetings.map((meeting) => meeting.id);
                const [types, decisions, committees, owner] = await Promise.all([
                    typesById(context),
                    ids.length ? MeetingDecision.findAll({ where: { id_meeting: { [Op.in]: ids } }, order: ORDER }) : [],
                    Committee.findAll({ where: { id: { [Op.in]: meetings.map((m) => m.id_committee).filter(Boolean) } }, attributes: ["id", "name"], raw: true, paranoid: false }),
                    ownerOf({ scope_key: `${scope.type}:${scope.id}` }),
                ]);
                const byMeeting = new Map(ids.map((id) => [String(id), []]));
                for (const decision of decisions) byMeeting.get(String(decision.id_meeting)).push(decision);
                const committeeName = new Map(committees.map((c) => [String(c.id), c.name]));
                const now = new Date();
                const report = buildReport(key, meetings.map((meeting) => ({
                    meeting, participants: meeting.__participants, minutes: meeting.__minutes, decisions: byMeeting.get(String(meeting.id)),
                    typeName: types.get(String(meeting.id_meeting_type))?.name || null, typeCode: types.get(String(meeting.id_meeting_type))?.code || null,
                    committeeName: committeeName.get(String(meeting.id_committee)) || null,
                })), filter || {}, now);
                return { ...report, ...owner, from: filter?.from || null, to: filter?.to || null, createdAt: M.muscatStamp(now) };
            } catch (error) { rethrow("meetingReport", error); }
        },
    },

    Meeting: {
        decisions: async (meeting, args, context) => decisionsOfMeeting(context, meeting.id),
    },

    MeetingAgendaItem: {
        decisions: async (item, args, context) =>
            (await decisionsOfMeeting(context, item.id_meeting)).filter((decision) => same(decision.id_agenda_item, item.id)),
    },

    MeetingPermissions: {
        canAddDecision: async ({ __meeting: meeting }, args, context) => {
            if (!meeting) return false;
            const caller = await meetingCaller(context);
            return MD.canWriteDecisions(meeting, caller, await participantsFor(meeting)) && !MD.writeProblem(meeting, await minutesOf(meeting));
        },
        decisionsBlocker: async ({ __meeting: meeting }, args, context) => {
            if (!meeting) return null;
            const caller = await meetingCaller(context);
            return MD.canWriteDecisions(meeting, caller, await participantsFor(meeting)) ? MD.writeProblem(meeting, await minutesOf(meeting)) : null;
        },
    },

    MeetingDashboard: {
        decisions: (dash, args, context) => dashboardDecisions(dash, context),
        canWrite: async (dash, args, context) => {
            const caller = await meetingCaller(context);
            if (dash.canView && M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.edit) && !M.isScoped(caller)) return true;
            const meetings = await dashboardMeetings(dash, context);
            return meetings.some((meeting) => !M.isLegacyMeeting(meeting) && MD.canWriteDecisions(meeting, caller, meeting.__participants));
        },
    },

    DecisionCounts: {
        inProgress: (counts) => counts.in_progress,
    },

    MeetingDecision: {
        kindLabel: (d) => MD.kindLabel(d.kind),
        text: (d) => MD.visibleText(d, { seesWorking: seesWorking(d) }),
        priorityLabel: (d) => MD.priorityLabel(d.priority),
        issued: (d) => MD.isIssued(d),
        status: (d) => MD.effectiveStatus(d),
        statusLabel: (d) => MD.decisionStatusLabel(MD.effectiveStatus(d)),
        rawStatus: (d) => d.status,
        daysLate: (d) => MD.daysLate(d),
        progress: (d) => MD.progressOf(d),
        dueDate: (d) => (d.due_date ? String(d.due_date).slice(0, 10) : null),
        assignedAt: (d) => M.muscatStamp(d.assigned_at),
        issuedAt: (d) => M.muscatStamp(d.issued_at),
        awaitingClosure: (d) => MD.isOpen(d) && Boolean(d.closure_requested_at),
        closureRequestedAt: (d) => M.muscatStamp(d.closure_requested_at),
        closureRequesterName: (d) => d.closure_requester_name,
        closedAt: (d) => M.muscatStamp(d.closed_at),
        closerName: (d) => d.closer_name,
        lastActivityAt: (d) => M.muscatStamp(d.last_activity_at || d.issued_at),
        responsible: (d) => (d.responsible_name ? {
            name: d.responsible_name, title: d.responsible_title, hasAccount: Boolean(d.id_user_responsible), isMe: MD.isResponsible(d, d.__ctx.caller),
        } : null),
        // اختيار المسؤول في النموذج: مفتاحه من المشاركين إن كان منهم، وإلا من سجله.
        responsibleKey: (d) => {
            if (!d.responsible_name) return null;
            const p = d.__ctx.participants.find((row) => same(row.id_person, d.id_person_responsible)
                || (same(row.source_id, d.responsible_source_id) && row.source === d.responsible_source)
                || (row.source === "guest" && d.responsible_source === "guest" && row.name === d.responsible_name));
            if (p) return `participant:${p.id}`;
            return d.responsible_source_id ? `${d.responsible_source}:${d.responsible_source_id}` : null;
        },
        idAgendaItem: (d) => d.id_agenda_item,
        agendaTitle: async (d) => (d.id_agenda_item
            ? (await MeetingAgendaItem.findByPk(d.id_agenda_item, { attributes: ["title"], raw: true, paranoid: false }))?.title || null : null),
        // من كُلّف ولم يُدعَ يرى عنوان الاجتماع وتاريخه، ولا يفتحه.
        idMeeting: (d) => (seesMeeting(d) ? d.id_meeting : null),
        meetingReference: (d) => d.__ctx.meeting.reference,
        meetingTitle: (d) => d.__ctx.meeting.subject,
        meetingDate: (d) => M.effectiveDate(d.__ctx.meeting),
        minutesReference: (d) => d.__ctx.minutes?.reference || null,
        minutesStatusLabel: (d) => MM.minutesStatusLabel(d.__ctx.minutes?.status),
        owner: async (d) => { const owner = await ownerOf(d.__ctx.meeting); return owner.teamName || owner.clubName; },
        files: (d) => MeetingFile.findAll({ where: { id_decision: d.id, id_decision_update: null }, order: [["createdAt", "ASC"]] }),
        updates: (d) => MeetingDecisionUpdate.findAll({ where: { id_decision: d.id }, order: [["createdAt", "DESC"]], limit: 200 }),
        pendingAction: (d) => MD.pendingActionOf(d, d.__ctx),
        permissions: (d) => {
            const { meeting, caller, participants, minutes } = d.__ctx;
            const writer = MD.canWriteDecisions(meeting, caller, participants) && !MD.writeProblem(meeting, minutes);
            const manager = MD.canManageDecision(meeting, caller, participants);
            const closer = MD.canCloseDecisions(meeting, caller, participants);
            const running = MD.isIssued(d) && MD.isOpen(d);
            return {
                canEdit: writer,
                canDelete: writer && !MD.deleteProblem(d),
                canUpdate: running && (manager || MD.isResponsible(d, caller)),
                canAssign: running && manager,
                canClose: running && closer,
                canReturn: running && closer && Boolean(d.closure_requested_at),
                canCancel: running && closer,
                canReactivate: MD.isIssued(d) && !MD.isOpen(d) && closer,
                canConvert: !MD.linkProblem(d, meeting, caller, participants),
            };
        },
        // المعاملات التي حُوِّل إليها، مما يراه المستدعي في مراسلاته.
        messages: async (d) => {
            const { caller } = d.__ctx;
            const rows = await Message.findAll({
                where: { id_meeting_decision: d.id, is_draft: false, id_parent_message: null }, order: [["createdAt", "DESC"]], limit: 100,
            });
            const teams = new Map((await Team.findAll({
                where: { id: { [Op.in]: rows.map((row) => row.id_team_sender).filter(Boolean) } }, attributes: ["id", "id_club"], raw: true,
            })).map((team) => [String(team.id), team.id_club]));
            return rows.filter((row) => canSeeMessage(row, caller, { senderTeamClub: teams.get(String(row.id_team_sender)) || null }));
        },
    },

    DecisionUpdate: {
        statusLabel: (entry) => MD.decisionStatusLabel(entry.status),
        userName: (entry) => entry.user_name,
        createdAt: (entry) => M.muscatStamp(entry.createdAt),
        files: (entry) => MeetingFile.findAll({ where: { id_decision_update: entry.id }, order: [["createdAt", "ASC"]] }),
    },

    Message: {
        // رقم القرار ومحضره لكل من يرى المعاملة؛ ورابط القرار لمن يراه.
        meetingDecision: async ({ id_meeting_decision: id }, args, context) => {
            if (!id) return null;
            const decision = await MeetingDecision.findByPk(id, { paranoid: false });
            if (!decision) return null;
            const readable = await load(context, id).then(() => true, () => false);
            const minutes = await MeetingMinutes.findOne({ where: { id_meeting: decision.id_meeting }, attributes: ["reference"], raw: true });
            return { id: readable ? id : null, reference: decision.reference, kindLabel: MD.kindLabel(decision.kind), minutesReference: minutes?.reference || null };
        },
    },

    Mutation: {
        saveMeetingDecision: async (obj, { idMeeting, id, input, files: uploads }, context) => {
            try {
                const found = await viewable(context, idMeeting);
                const { meeting, caller } = found;
                requireWriter(found);
                const blocked = MD.writeProblem(meeting, await minutesOf(meeting));
                if (blocked) throw refuse(blocked, "INVALID_STATE");
                const existing = id ? await MeetingDecision.findOne({ where: { id, id_meeting: meeting.id } }) : null;
                if (id && !existing) throw refuse(NOT_FOUND, "NOT_FOUND");
                const values = { kind: text(input.kind), text: text(input.text), priority: text(input.priority), due_date: orNull(input.dueDate), id_agenda_item: input.idAgendaItem || null };
                const count = await MeetingDecision.count({ where: { id_meeting: meeting.id } });
                const problem = MD.decisionInputProblem(values, meeting, { count, isNew: !existing });
                if (problem) throw refuse(problem, "INVALID_INPUT");
                if (values.id_agenda_item && !await MeetingAgendaItem.findOne({ where: { id: values.id_agenda_item, id_meeting: meeting.id }, attributes: ["id"], raw: true })) {
                    throw refuse("البند ليس من هذا الاجتماع", "INVALID_INPUT");
                }
                // النافذ (محضرٌ أُعيد فتحه): نصّه وبنده هنا، والتكليف والموعد من «تعديل التكليف» ليُبلَّغ المسؤول.
                const assignment = existing?.issued_at
                    ? { due_date: existing.due_date, priority: existing.priority }
                    : await resolveResponsible(input.responsibleKey, found);

                const stored = await storeUploads(await readUploads(uploads));
                const scopeKey = M.meetingScopeKey(meeting);
                const year = M.meetingYear(M.effectiveDate(meeting));
                const decision = await DB.transaction(async (transaction) => {
                    await assertWritable(meeting, transaction);
                    let row = existing;
                    if (row) await row.update({ ...values, ...assignment, id_user_updated: caller.idUser }, { transaction });
                    else {
                        const serial = await allocateSerial(DB, { kind: "decision", scopeKey, year }, transaction);
                        row = await MeetingDecision.create({
                            ...values, ...assignment, id_meeting: meeting.id, scope_key: scopeKey, serial, reference: MD.formatDecisionNumber(year, serial),
                            sort_order: serial, id_user_created: caller.idUser, id_user_updated: caller.idUser,
                        }, { transaction });
                    }
                    if (stored.length) await MeetingFile.bulkCreate(fileRows(stored, row, caller), { transaction });
                    return row;
                }).catch(async (error) => { await discard(stored); throw error; });
                await auditDecision(context, meeting, decision, existing ? "decision_update" : "decision_add",
                    `${existing ? "تعديل" : "تسجيل"} ${MD.kindLabel(decision.kind)} ${decision.reference}${decision.responsible_name ? ` — ${decision.responsible_name}` : ""}`);
                return await reload(context, decision.id);
            } catch (error) { rethrow("saveMeetingDecision", error); }
        },

        deleteMeetingDecision: async (obj, { id }, context) => {
            try {
                const found = await load(context, id);
                requireWriter(found);
                const { decision, meeting } = found;
                await DB.transaction(async (transaction) => {
                    await assertWritable(meeting, transaction);
                    const problem = MD.deleteProblem(decision);
                    if (problem) throw refuse(problem, "INVALID_STATE");
                    await MeetingFile.destroy({ where: { id_decision: decision.id }, transaction });
                    await decision.destroy({ transaction });
                });
                await auditDecision(context, meeting, decision, "decision_delete", `حذف ${MD.kindLabel(decision.kind)} ${decision.reference}`);
                return true;
            } catch (error) { rethrow("deleteMeetingDecision", error); }
        },

        deleteMeetingDecisionFile: async (obj, { id }, context) => {
            try {
                const file = await MeetingFile.findByPk(id);
                // مستند الإنجاز جزءٌ من سجل التنفيذ: لا يُحذف.
                if (!file?.id_decision || file.id_decision_update) throw refuse("الملف غير موجود", "NOT_FOUND");
                const found = await load(context, file.id_decision);
                requireWriter(found);
                await DB.transaction(async (transaction) => {
                    await assertWritable(found.meeting, transaction);
                    await file.destroy({ transaction });
                });
                await auditDecision(context, found.meeting, found.decision, "file_delete", `حذف المرفق «${file.label || file.file_name}» من ${found.decision.reference}`);
                return true;
            } catch (error) { rethrow("deleteMeetingDecisionFile", error); }
        },

        updateMeetingDecision: async (obj, { id, input, files: uploads }, context) => {
            try {
                const found = await load(context, id);
                const { meeting, caller, participants } = found;
                if (!MD.isResponsible(found.decision, caller) && !MD.canManageDecision(meeting, caller, participants)) {
                    throw refuse("تحديث التنفيذ للمسؤول عنه أو لمن يدير قرارات الاجتماع");
                }
                const files = await readUploads(uploads);
                const values = { status: text(input.status), progress: input.progress ?? null, note: text(input.note) };
                const check = (row) => MD.updateProblem(row, values, { files: files.length });
                // يُفحص قبل كتابة الملفات، ثم على الصف وهو مقفل.
                const early = check(found.decision);
                if (early) throw refuse(early, "INVALID_INPUT");
                const stored = await storeUploads(files);
                const done = values.status === "done";
                const decision = await follow(context, found, done ? "done" : "progress", {
                    check, fields: (row, meta) => MD.updateFields(row, values, meta), note: values.note, stored,
                }).catch(async (error) => { await discard(stored); throw error; });
                await auditDecision(context, meeting, decision, "decision_progress",
                    `${decision.reference}: ${done ? "تم التنفيذ — بانتظار الإغلاق" : MD.decisionStatusLabel(values.status)}${values.progress !== null ? ` (${values.progress}%)` : ""}`);
                const body = MD.updateNotice(decision, { ...values, name: await callerName(context) });
                await notifyPeople(caller, [...leadersOf(found), responsibleOf(decision)], body);
                // ما ينتظر اعتماداً يصل حسابات صاحب الاجتماع التي تراه أيضاً: الرئيس قد يكون بلا حساب.
                if (done && !MD.canCloseDecisions(meeting, caller, participants)) {
                    await notifyOwner(meeting, body, { except: exceptOf(caller, leadersOf(found), responsibleOf(decision)) });
                }
                return await reload(context, id);
            } catch (error) { rethrow("updateMeetingDecision", error); }
        },

        assignMeetingDecision: async (obj, { id, input }, context) => {
            try {
                const found = await load(context, id);
                requireManager(found);
                const { meeting, caller, decision: before } = found;
                const previous = before.get({ plain: true });
                const unchanged = input.responsibleKey && input.responsibleKey === resolvers.MeetingDecision.responsibleKey(before);
                const person = unchanged ? {} : await resolveResponsible(input.responsibleKey, found);
                const values = { priority: text(input.priority), due_date: orNull(input.dueDate), ...person };
                const next = { ...previous, ...values };
                const change = MD.assignmentChange(previous, next);
                if (!change && !text(input.note)) throw refuse("لم يتغيّر شيء في التكليف", "INVALID_INPUT");
                if (text(input.note).length > MD.LIMITS.note) throw refuse(`الملاحظات أطول من ${MD.LIMITS.note} حرف`, "INVALID_INPUT");
                const moved = MD.responsibleKeyOf(previous) !== MD.responsibleKeyOf(next);
                const redated = String(previous.due_date || "") !== String(values.due_date || "");
                const decision = await follow(context, found, "assign", {
                    check: (row) => MD.assignProblem(row, values, meeting),
                    note: [change, text(input.note)].filter(Boolean).join(" — "),
                    fields: (row, { now }) => ({
                        ...values,
                        ...(moved ? { assigned_at: next.responsible_name ? now : null } : {}),
                        // موعدٌ أو مسؤولٌ جديد: يُذكَّر ويُنبَّه من جديد.
                        ...(moved || redated ? { due_reminder_sent_at: MD.reminderStampFor(values, now), late_notice_sent_at: null } : {}),
                    }),
                });
                await auditDecision(context, meeting, decision, "decision_assign", `${decision.reference}: ${change || text(input.note)}`);
                if (moved) {
                    await notifyPeople(caller, [responsibleOf(decision)], MD.assignNotice(decision));
                    await notifyPeople(caller, [{ id_user: previous.id_user_responsible, id_person: previous.id_person_responsible }], MD.unassignNotice(decision));
                } else {
                    await notifyPeople(caller, [responsibleOf(decision)], MD.changeNotice(decision, change || text(input.note)));
                }
                return await reload(context, id);
            } catch (error) { rethrow("assignMeetingDecision", error); }
        },

        closeMeetingDecision: async (obj, { id, note }, context) => {
            try {
                const found = await load(context, id);
                requireCloser(found);
                const decision = await follow(context, found, "close", {
                    check: (row) => MD.closeProblem(row, note), note,
                    fields: (row, { now, name }) => ({ status: "completed", closure_requested_at: row.closure_requested_at, closed_at: now, closer_name: name, id_user_closed: found.caller.idUser }),
                });
                await auditDecision(context, found.meeting, decision, "decision_close", `اعتماد إغلاق ${decision.reference}`);
                await notifyPeople(found.caller, [responsibleOf(decision), ...leadersOf(found).slice(1)], MD.closeNotice(decision));
                return await reload(context, id);
            } catch (error) { rethrow("closeMeetingDecision", error); }
        },

        returnMeetingDecision: async (obj, { id, note }, context) => {
            try {
                const found = await load(context, id);
                requireCloser(found);
                const decision = await follow(context, found, "return", {
                    check: (row) => MD.returnProblem(row, note), note,
                    fields: () => ({ status: "in_progress", closure_requested_at: null, closure_requester_name: null }),
                });
                await auditDecision(context, found.meeting, decision, "decision_return", `لم يُعتمد إغلاق ${decision.reference}: ${text(note)}`);
                await notifyPeople(found.caller, [responsibleOf(decision)], MD.returnedNotice(decision, note));
                return await reload(context, id);
            } catch (error) { rethrow("returnMeetingDecision", error); }
        },

        cancelMeetingDecision: async (obj, { id, reason }, context) => {
            try {
                const found = await load(context, id);
                requireCloser(found);
                const decision = await follow(context, found, "cancel", {
                    check: (row) => MD.cancelProblem(row, reason), note: reason,
                    fields: (row, { now, name }) => ({
                        status: "cancelled", closure_requested_at: null, closure_requester_name: null, closed_at: now, closer_name: name, id_user_closed: found.caller.idUser,
                    }),
                });
                await auditDecision(context, found.meeting, decision, "decision_cancel", `إلغاء ${decision.reference}: ${text(reason)}`);
                await notifyPeople(found.caller, [responsibleOf(decision), ...leadersOf(found)], MD.cancelNotice(decision, reason));
                return await reload(context, id);
            } catch (error) { rethrow("cancelMeetingDecision", error); }
        },

        reactivateMeetingDecision: async (obj, { id, reason }, context) => {
            try {
                const found = await load(context, id);
                requireCloser(found);
                const decision = await follow(context, found, "reactivate", {
                    check: (row) => MD.reactivateProblem(row, reason), note: reason,
                    fields: () => ({
                        status: "in_progress", closure_requested_at: null, closure_requester_name: null, closed_at: null, closer_name: null, id_user_closed: null,
                    }),
                });
                await auditDecision(context, found.meeting, decision, "decision_reactivate", `إعادة ${decision.reference} إلى التنفيذ: ${text(reason)}`);
                await notifyPeople(found.caller, [responsibleOf(decision), ...leadersOf(found)], MD.reactivateNotice(decision, reason));
                return await reload(context, id);
            } catch (error) { rethrow("reactivateMeetingDecision", error); }
        },
    },
};
