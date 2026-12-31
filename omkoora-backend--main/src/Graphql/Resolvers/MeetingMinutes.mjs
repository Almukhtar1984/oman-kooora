import sequelize from 'sequelize';

import DB from "../../Config/DBContact.mjs";
import {
    Meeting, MeetingType, MeetingAgendaItem, MeetingFile, MeetingMinutes, MeetingMinutesVersion,
    MeetingMinutesSignature, MeetingMinutesNote, MeetingTypeSetting, MeetingDecision, SignatureAsset,
} from '../../Models/index.mjs';
import * as M from "../../Helpers/meetings.mjs";
import { exceptOf } from "../../Helpers/meetingNotify.mjs";
import * as MM from "../../Helpers/meetingMinutes.mjs";
import * as MD from "../../Helpers/meetingDecisions.mjs";
import { allocateSerial } from "../../Helpers/meetingCounter.mjs";
import { richTextToPlain, sanitizeRichText } from "../../Helpers/safeHtml.mjs";
import { assetDataUrl } from "../../Helpers/signatureVault.mjs";
import { nameInImageOf } from "../../Helpers/signatureNameInImage.mjs";
import {
    audit, callerName, listMeetings, meetingCaller, minutesOf, myInvitations, notifyOwner, notifyPeople, ownerOf, participantsFor, refuse,
    rethrow, scopeForList, typesById, viewable,
} from "./Meeting.mjs";
import { issueDecisions, notifyIssued } from "./MeetingDecision.mjs";
import { minutesStampFor, prepareMinutesSign, recordMinutesSign } from "./Signature.mjs";

const { Op } = sequelize;

// ───────────────────────── محاضر الاجتماعات — المرحلة الثانية ─────────────────────────
//
// القواعد في Helpers/meetingMinutes.mjs. كل عملية تمرّ أولاً بالاجتماع (viewable): من لا
// يرى الاجتماع لا يعرف أن له محضراً، وبالرسالة نفسها لما لا يوجد.

const text = (value) => String(value ?? "").trim();
const same = (a, b) => Boolean(a && b && String(a) === String(b));
const NOT_FOUND = "المحضر غير موجود أو ليس لديك الاطلاع عليه";

// ───────────────────────── الجلب ─────────────────────────

const signerGroupsOf = async (idClub, idMeetingType) => {
    const row = idClub && idMeetingType
        ? await MeetingTypeSetting.findOne({ where: { id_club: idClub, id_meeting_type: idMeetingType }, raw: true })
        : null;
    return MM.parseSigners(row?.minutes_signers);
};

/** المحضر من بيانات الاجتماع الآن. */
const workingDocument = async (context, meeting, minutes, participants) => {
    const owner = await ownerOf(meeting);
    const [agenda, files, types, signerGroups, decisions] = await Promise.all([
        MeetingAgendaItem.findAll({ where: { id_meeting: meeting.id }, order: [["sort_order", "ASC"], ["createdAt", "ASC"]], raw: true }),
        MeetingFile.findAll({ where: { id_meeting: meeting.id }, order: [["createdAt", "ASC"]], raw: true }),
        typesById(context),
        signerGroupsOf(owner.idClub, meeting.id_meeting_type),
        MeetingDecision.findAll({ where: { id_meeting: meeting.id }, order: [["sort_order", "ASC"], ["serial", "ASC"]], raw: true }),
    ]);
    return MM.buildMinutesDocument({
        meeting, participants, agenda, files, minutes, owner, signerGroups,
        decisions: MD.decisionsForDocument(decisions, agenda, files),
        typeName: types.get(String(meeting.id_meeting_type))?.name || null,
    });
};

export const versionsOf = (minutes) => {
    if (!minutes.__versions) {
        minutes.__versions = MeetingMinutesVersion.findAll({ where: { id_minutes: minutes.id }, order: [["version", "DESC"]] });
    }
    return minutes.__versions;
};

/** النسخة المعتمدة وثيقةً، بتوقيعاتها. */
export const versionDocument = async (version, { isCurrent }) => {
    const doc = MM.readSnapshot(version);
    if (!doc) throw refuse(NOT_FOUND, "NOT_FOUND");
    const signatures = await MeetingMinutesSignature.findAll({ where: { id_version: version.id }, raw: true });
    const byParticipant = new Map(signatures
        .filter((s) => s.content_hash === version.content_hash)
        .map((s) => [String(s.id_participant), s]));
    return {
        ...doc, idVersion: version.id, status: "approved", isCurrent,
        approverName: version.approver_name, approvedAt: version.approved_at,
        signers: (doc.signers || []).map((signer) => ({ ...signer, __signature: byParticipant.get(String(signer.id)) || null })),
    };
};

/** المحضر لمن يراه: نسخة العمل، أو وله نسخةٌ معتمدة — وإلا رفض. */
export const load = async (context, id) => {
    const minutes = id ? await MeetingMinutes.findByPk(id) : null;
    if (!minutes) throw refuse(NOT_FOUND, "NOT_FOUND");
    const found = await viewable(context, minutes.id_meeting);
    if (!await visible(minutes, found)) throw refuse(NOT_FOUND, "NOT_FOUND");
    found.meeting.__minutes = minutes;
    return attach(minutes, found);
};

/** ما يحتاجه محلّلو الحقول، مُلحقاً بالصف. */
const attach = (minutes, { meeting, caller, participants }) => {
    minutes.__meeting = meeting;
    minutes.__participants = participants;
    return { minutes, meeting, caller, participants };
};

const visible = async (minutes, { meeting, caller, participants }) =>
    MM.canSeeWorkingCopy(minutes, meeting, caller, participants) || (await versionsOf(minutes)).length > 0;

export const reload = async (context, id) => {
    const minutes = await MeetingMinutes.findByPk(id);
    const found = await viewable(context, minutes.id_meeting);
    found.meeting.__minutes = minutes;
    return attach(minutes, found).minutes;
};

// ───────────────────────── الإشعارات ─────────────────────────

const chairOf = (participants) => participants.find((p) => p.role === "chair");
const authorsOf = (minutes, participants) => [
    participants.find((p) => p.role === "secretary"),
    minutes.id_user_author ? { id_user: minutes.id_user_author, id_person: null } : null,
];

/** من يراجع ويعتمد: رئيس الاجتماع بحسابه، وصندوق النادي أو الفريق ما لم يكن المرسل نفسه معتمِداً. */
const notifyApprovers = async ({ meeting, caller, participants }, body) => {
    await notifyPeople(caller, [chairOf(participants)], body);
    if (!MM.canApproveMinutes(meeting, caller, participants)) await notifyOwner(meeting, body, { except: exceptOf(caller, chairOf(participants)) });
};

// ───────────────────────── الانتقال ─────────────────────────

/**
 * ينقل المحضر بين حالاته: الصف مقفلٌ في المعاملة، فلا يجري انتقالان معاً، والشرط
 * يُفحص عليه وهو مقفل. work(minutes, transaction) يكتب ما يخصّ العملية ويعيد حقولها.
 */
const transition = async (id, action, args, work) => DB.transaction(async (transaction) => {
    const minutes = await MeetingMinutes.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    const problem = MM.actionProblem(minutes, action, args);
    if (problem) throw refuse(problem, "INVALID_STATE");
    const fields = await work(minutes, transaction);
    await minutes.update({ ...fields, status: MM.ACTIONS[action].to, revision: minutes.revision + 1 }, { transaction });
    return minutes;
});

/**
 * يفتح المعتمد لنسخةٍ تالية ويكتب سببها، ويعيد حقول المحضر. kind: «reopen» من الفريق أو
 * النادي صاحب الاجتماع، و«return» حين يعيد النادي محضر فريقه (Resolvers/TeamMinutes.mjs).
 */
export const openNextVersion = async (row, { kind = "reopen", note, reason, idUser, name }, transaction) => {
    await MeetingMinutesNote.create({
        id_minutes: row.id, version: row.version + 1, kind, body: text(note), id_user: idUser, user_name: name,
    }, { transaction });
    return {
        version: row.version + 1, reopen_reason: text(reason ?? note),
        submitted_at: null, submitter_name: null, reviewed_at: null, reviewer_name: null, id_user_reviewed: null,
        approved_at: null, approver_name: null, id_user_approved: null,
    };
};

const requireWriter = ({ meeting, caller, participants }) => {
    if (!MM.canWriteMinutes(meeting, caller, participants)) throw refuse("إعداد المحضر لمقرر الاجتماع أو من له صلاحية التعديل");
};
const requireApprover = ({ meeting, caller, participants }) => {
    if (!MM.canApproveMinutes(meeting, caller, participants)) {
        throw refuse("المراجعة والاعتماد لرئيس الاجتماع أو من له صلاحية الاعتماد");
    }
};

export const auditMinutes = (context, meeting, minutes, action, summary) =>
    audit(context, { meeting, entityType: "minutes", entityId: minutes.id, action, summary });

// ───────────────────────── القائمة ─────────────────────────

/** نسخٌ معتمدة تنتظر توقيع المستدعي: معرّفات المحاضر. */
const awaitingSignature = async (rows, caller) => {
    const candidates = rows.filter((row) => row.minutes.status === "approved" && M.participantOf(row.participants, caller));
    if (!candidates.length) return new Set();
    const versions = await MeetingMinutesVersion.findAll({
        where: { id_minutes: { [Op.in]: candidates.map((row) => row.minutes.id) } },
        attributes: ["id", "id_minutes", "version", "signer_ids"], raw: true,
    });
    const signed = new Set((await MeetingMinutesSignature.findAll({
        where: { id_version: { [Op.in]: versions.map((v) => v.id) }, id_user: caller.idUser }, attributes: ["id_version"], raw: true,
    })).map((row) => String(row.id_version)));
    const waiting = new Set();
    for (const { minutes, participants } of candidates) {
        const version = versions.find((v) => same(v.id_minutes, minutes.id) && Number(v.version) === Number(minutes.version));
        const mine = M.participantOf(participants, caller);
        if (version && !signed.has(String(version.id)) && String(version.signer_ids || "").split(",").includes(String(mine.id))) {
            waiting.add(String(minutes.id));
        }
    }
    return waiting;
};

/** المحاضر التي يراها المستدعي من هذه الاجتماعات، وما ينتظره في كلٍّ منها. */
const minutesRows = async (context, meetings, caller) => {
    const types = await typesById(context);
    const rows = [];
    for (const meeting of meetings) {
        const minutes = await minutesOf(meeting);
        if (!minutes) continue;
        const participants = await participantsFor(meeting);
        rows.push({ minutes, meeting, participants, typeName: types.get(String(meeting.id_meeting_type))?.name || "" });
    }
    const waiting = await awaitingSignature(rows, caller);
    return rows.map((row) => ({
        ...row,
        pendingAction: MM.pendingActionOf({ ...row, caller, needsSignature: waiting.has(String(row.minutes.id)) }),
    }));
};

/** مؤشرات المحاضر — تعدّ ما تعرضه القائمة نفسها، فلا يقول المؤشر صفراً وتحته محضر. */
const dashboardMinutes = (dash, context) => {
    if (!dash.__minutesCounts) {
        dash.__minutesCounts = (async () => {
            const caller = await meetingCaller(context);
            const ids = new Set(dash.__meetings.map((meeting) => String(meeting.id)));
            const others = caller.kind === "admin" ? [] : await myInvitations(caller, { invitedOnly: false });
            const rows = await minutesRows(context, [...dash.__meetings, ...others.filter((meeting) => !ids.has(String(meeting.id)))], caller);
            return { ...MM.minutesCounts(rows.map((row) => row.minutes)), minutesMine: rows.filter((row) => row.pendingAction).length };
        })();
    }
    return dash.__minutesCounts;
};

// ───────────────────────── المحلِّلات ─────────────────────────

export const resolvers = {
    Query: {
        meetingMinutes: async (obj, { idMeeting }, context) => {
            try {
                const found = await viewable(context, idMeeting);
                const minutes = await minutesOf(found.meeting);
                if (!minutes || !await visible(minutes, found)) return null;
                return attach(minutes, found).minutes;
            } catch (error) { rethrow("meetingMinutes", error); }
        },

        meetingMinutesVersion: async (obj, { id }, context) => {
            try {
                const version = await MeetingMinutesVersion.findByPk(id);
                if (!version) throw refuse(NOT_FOUND, "NOT_FOUND");
                await viewable(context, version.id_meeting);
                const latest = await MeetingMinutesVersion.max("version", { where: { id_minutes: version.id_minutes } });
                return await versionDocument(version, { isCurrent: Number(latest) === Number(version.version) });
            } catch (error) { rethrow("meetingMinutesVersion", error); }
        },

        meetingMinutesList: async (obj, { filter }, context) => {
            try {
                const caller = await meetingCaller(context);
                const scope = await scopeForList(context, filter || {});
                const rows = await minutesRows(context, await listMeetings(caller, scope), caller);
                // النصّ يُبحث فيه لمن يراه، ويُستخرج عند البحث فقط.
                const search = text(filter?.search);
                const searchable = search ? rows.map((row) => ({
                    ...row,
                    searchText: row.minutes.status === "approved" || MM.canSeeWorkingCopy(row.minutes, row.meeting, caller, row.participants)
                        ? `${richTextToPlain(row.minutes.body_html)} ${row.minutes.closing_notes || ""}` : "",
                })) : rows;
                const filtered = MM.filterMinutes(searchable, {
                    tab: filter?.tab || "all", search, idType: filter?.idType || null, from: filter?.from || null, to: filter?.to || null,
                });
                return { total: filtered.length, items: filtered.slice(0, 500) };
            } catch (error) { rethrow("meetingMinutesList", error); }
        },
    },

    Meeting: {
        minutes: (meeting) => minutesOf(meeting),
    },

    MeetingPermissions: {
        canCreateMinutes: async ({ __meeting: meeting }, args, context) => {
            if (!meeting || await minutesOf(meeting)) return false;
            const participants = await participantsFor(meeting);
            return MM.canWriteMinutes(meeting, await meetingCaller(context), participants) && !MM.createProblem(meeting, participants);
        },
        minutesBlocker: async ({ __meeting: meeting }, args, context) => {
            if (!meeting || await minutesOf(meeting)) return null;
            const participants = await participantsFor(meeting);
            return MM.canWriteMinutes(meeting, await meetingCaller(context), participants) ? MM.createProblem(meeting, participants) : null;
        },
    },

    MeetingDashboard: {
        minutesDraft: async (dash, args, context) => (await dashboardMinutes(dash, context)).minutesDraft,
        minutesPending: async (dash, args, context) => (await dashboardMinutes(dash, context)).minutesPending,
        minutesApproved: async (dash, args, context) => (await dashboardMinutes(dash, context)).minutesApproved,
        minutesMine: async (dash, args, context) => (await dashboardMinutes(dash, context)).minutesMine,
    },

    MeetingType: {
        minutesSigners: async (type, args, context) => signerGroupsOf((await meetingCaller(context)).idClub, type.id),
    },

    MinutesBrief: {
        statusLabel: (minutes) => MM.minutesStatusLabel(minutes.status),
    },

    MinutesRow: {
        id: ({ minutes }) => minutes.id,
        reference: ({ minutes }) => minutes.reference,
        status: ({ minutes }) => minutes.status,
        statusLabel: ({ minutes }) => MM.minutesStatusLabel(minutes.status),
        version: ({ minutes }) => minutes.version,
        approvedAt: ({ minutes }) => M.muscatStamp(minutes.approved_at),
        approverName: ({ minutes }) => minutes.approver_name,
        updatedAt: ({ minutes }) => M.muscatStamp(minutes.updatedAt),
    },

    MeetingMinutes: {
        idMeeting: (minutes) => minutes.id_meeting,
        statusLabel: (minutes) => MM.minutesStatusLabel(minutes.status),
        canSeeWorking: async (minutes, args, context) =>
            MM.canSeeWorkingCopy(minutes, minutes.__meeting, await meetingCaller(context), minutes.__participants),
        bodyHtml: async (minutes, args, context) =>
            (MM.canSeeWorkingCopy(minutes, minutes.__meeting, await meetingCaller(context), minutes.__participants) ? minutes.body_html : null),
        closingNotes: async (minutes, args, context) =>
            (MM.canSeeWorkingCopy(minutes, minutes.__meeting, await meetingCaller(context), minutes.__participants) ? minutes.closing_notes : null),
        endedAt: (minutes) => M.normalizeTime(minutes.ended_at),
        authorName: (minutes) => minutes.author_name,
        submittedAt: (minutes) => M.muscatStamp(minutes.submitted_at),
        submitterName: (minutes) => minutes.submitter_name,
        reviewedAt: (minutes) => M.muscatStamp(minutes.reviewed_at),
        reviewerName: (minutes) => minutes.reviewer_name,
        approvedAt: (minutes) => M.muscatStamp(minutes.approved_at),
        approverName: (minutes) => minutes.approver_name,
        reopenReason: (minutes) => minutes.reopen_reason,
        updatedAt: (minutes) => M.muscatStamp(minutes.updatedAt),

        document: async (minutes, args, context) => {
            const caller = await meetingCaller(context);
            const versions = await versionsOf(minutes);
            // المعتمد يُقرأ من نسخته المثبّتة لا من بيانات الاجتماع.
            if (minutes.status === "approved" && versions.length) return versionDocument(versions[0], { isCurrent: true });
            if (MM.canSeeWorkingCopy(minutes, minutes.__meeting, caller, minutes.__participants)) {
                const doc = await workingDocument(context, minutes.__meeting, minutes, minutes.__participants);
                return { ...doc, idVersion: null, status: minutes.status, isCurrent: true, approverName: null, approvedAt: null };
            }
            return versionDocument(versions[0], { isCurrent: true });
        },
        versions: (minutes) => versionsOf(minutes),
        // ملاحظات المراجعة لمن يرى نسخة العمل؛ وبعد الاعتماد لكاتب المحضر ومن يعتمده.
        notes: async (minutes, args, context) => {
            if (!MM.canSeeWorkingCopy(minutes, minutes.__meeting, await meetingCaller(context), minutes.__participants)) return [];
            return MeetingMinutesNote.findAll({ where: { id_minutes: minutes.id }, order: [["createdAt", "DESC"]], limit: 200 });
        },
        permissions: async (minutes, args, context) => {
            const caller = await meetingCaller(context);
            const { __meeting: meeting, __participants: participants } = minutes;
            const writer = MM.canWriteMinutes(meeting, caller, participants);
            const approver = MM.canApproveMinutes(meeting, caller, participants);
            const versions = await versionsOf(minutes);
            const slot = await mySignerSlot(minutes, caller);
            return {
                canWrite: writer && minutes.status === "draft",
                canReturn: approver && MM.ACTIONS.return.from.includes(minutes.status),
                canForward: approver && minutes.status === "review",
                canApprove: approver && minutes.status === "approval",
                canReopen: approver && minutes.status === "approved",
                canDelete: !MM.deleteMinutesProblem(minutes, meeting, caller, { versions: versions.length }),
                canComment: MM.canCommentMinutes(minutes, meeting, caller, participants),
                canSign: Boolean(slot),
                // يعرف معتمِد المحضر قبل أن يُدخل رمزه أن توقيعه يحمل ختم الجهة.
                signsWithStamp: Boolean(slot && MM.isApprovingSigner(slot)
                    && await minutesStampFor(caller.idUser, MM.stampScopeOf(meeting))),
            };
        },
        pendingAction: async (minutes, args, context) => {
            const caller = await meetingCaller(context);
            return MM.pendingActionOf({
                minutes, meeting: minutes.__meeting, caller, participants: minutes.__participants,
                needsSignature: Boolean(await mySignerSlot(minutes, caller)),
            });
        },
    },

    MinutesVersion: {
        approvedAt: (version) => M.muscatStamp(version.approved_at),
        approverName: (version) => version.approver_name,
        changeReason: (version) => version.change_reason,
        changes: (version) => { try { return JSON.parse(version.changes || "[]"); } catch { return []; } },
    },

    MinutesNote: {
        userName: (note) => note.user_name,
        createdAt: (note) => M.muscatStamp(note.createdAt),
    },

    MinutesDocument: {
        // نسخٌ اعتُمدت قبل نظام القرارات: بلا قرارات.
        decisions: (doc) => doc.decisions || [],
        statusLabel: (doc) => MM.minutesStatusLabel(doc.status),
        approvedAt: (doc) => M.muscatStamp(doc.approvedAt),
    },

    MinutesSigner: {
        signed: (signer) => Boolean(signer.__signature),
        signedAt: (signer) => M.muscatStamp(signer.__signature?.signed_at),
        signatureImage: (signer) => frozenImage(signer.__signature?.id_signature_asset),
        stamped: (signer) => Boolean(signer.__signature?.id_stamp_asset),
        stampImage: (signer) => frozenImage(signer.__signature?.id_stamp_asset),
        // صورة توقيعه فيها اسمه وصفته: لا يُكتبان تحتها (2026-12-31).
        signerInImage: (signer) => nameInImageOf(signer.__signature?.id_signature_asset),
    },

    Mutation: {
        createMeetingMinutes: async (obj, { idMeeting }, context) => {
            try {
                const found = await viewable(context, idMeeting);
                const { meeting, caller, participants } = found;
                requireWriter(found);
                const problem = MM.createProblem(meeting, participants);
                if (problem) throw refuse(problem, "INVALID_STATE");
                const owner = await ownerOf(meeting);
                const name = await callerName(context);
                const scopeKey = M.meetingScopeKey(meeting);
                const year = M.meetingYear(M.effectiveDate(meeting));
                const fields = {
                    status: "draft", body_html: MM.openingHtml({ meeting, participants, owner }), closing_notes: null,
                    ended_at: M.normalizeTime(meeting.end_time), id_user_author: caller.idUser, author_name: name, id_user_updated: caller.idUser,
                    submitted_at: null, submitter_name: null, reviewed_at: null, reviewer_name: null, id_user_reviewed: null,
                };
                const minutes = await DB.transaction(async (transaction) => {
                    // قفل الاجتماع: ضغطتان معاً تُنشئان محضراً واحداً.
                    await Meeting.findByPk(meeting.id, { transaction, lock: transaction.LOCK.UPDATE });
                    const existing = await MeetingMinutes.findOne({ where: { id_meeting: meeting.id }, paranoid: false, transaction });
                    if (existing && !existing.deletedAt) throw refuse("للاجتماع محضرٌ بالفعل", "ALREADY_EXISTS");
                    if (existing) {
                        // مسودةٌ حُذفت: تعود برقمها نفسه، فلا رقم يضيع ولا يتكرّر.
                        await existing.restore({ transaction });
                        return existing.update({ ...fields, revision: existing.revision + 1 }, { transaction });
                    }
                    const serial = await allocateSerial(DB, { kind: "minutes", scopeKey, year }, transaction);
                    return MeetingMinutes.create({
                        ...fields, id_meeting: meeting.id, scope_key: scopeKey, serial, reference: MM.formatMinutesNumber(year, serial),
                    }, { transaction });
                });
                await auditMinutes(context, meeting, minutes, "minutes_create", `إعداد المحضر ${minutes.reference}`);
                return await reload(context, minutes.id);
            } catch (error) { rethrow("createMeetingMinutes", error); }
        },

        saveMeetingMinutes: async (obj, { id, revision, input }, context) => {
            try {
                const found = await load(context, id);
                requireWriter(found);
                const body = sanitizeRichText(input.bodyHtml);
                const values = { body_html: body, closing_notes: text(input.closingNotes) || null, ended_at: input.endedAt || null };
                await DB.transaction(async (transaction) => {
                    const minutes = await MeetingMinutes.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
                    const problem = MM.saveProblem(minutes, values, revision);
                    if (problem) throw refuse(problem, minutes?.status === "draft" && Number(revision) !== Number(minutes.revision) ? "STALE" : "INVALID_INPUT");
                    await minutes.update({
                        ...values, ended_at: M.normalizeTime(values.ended_at), revision: minutes.revision + 1, id_user_updated: found.caller.idUser,
                    }, { transaction });
                });
                await auditMinutes(context, found.meeting, found.minutes, "minutes_save", `حفظ مسودة ${found.minutes.reference}`);
                return await reload(context, id);
            } catch (error) { rethrow("saveMeetingMinutes", error); }
        },

        submitMeetingMinutes: async (obj, { id, revision }, context) => {
            try {
                const found = await load(context, id);
                requireWriter(found);
                const name = await callerName(context);
                const minutes = await transition(id, "submit", { revision }, async () => ({
                    submitted_at: new Date(), submitter_name: name, reviewed_at: null, reviewer_name: null, id_user_reviewed: null,
                }));
                await auditMinutes(context, found.meeting, minutes, "minutes_submit", `إرسال ${minutes.reference} للمراجعة`);
                await notifyApprovers(found, MM.submitNotice(minutes, found.meeting));
                return await reload(context, id);
            } catch (error) { rethrow("submitMeetingMinutes", error); }
        },

        returnMeetingMinutes: async (obj, { id, revision, note }, context) => {
            try {
                const found = await load(context, id);
                requireApprover(found);
                const name = await callerName(context);
                const minutes = await transition(id, "return", { note, revision }, async (row, transaction) => {
                    await MeetingMinutesNote.create({
                        id_minutes: row.id, version: row.version, kind: "return", body: text(note), id_user: found.caller.idUser, user_name: name,
                    }, { transaction });
                    return { reviewed_at: null, reviewer_name: null, id_user_reviewed: null };
                });
                await auditMinutes(context, found.meeting, minutes, "minutes_return", `إعادة ${minutes.reference} للتعديل: ${text(note)}`);
                await notifyPeople(found.caller, authorsOf(minutes, found.participants), MM.returnNotice(minutes, found.meeting, note));
                return await reload(context, id);
            } catch (error) { rethrow("returnMeetingMinutes", error); }
        },

        forwardMeetingMinutes: async (obj, { id, revision }, context) => {
            try {
                const found = await load(context, id);
                requireApprover(found);
                const name = await callerName(context);
                const minutes = await transition(id, "forward", { revision }, async () => ({
                    reviewed_at: new Date(), reviewer_name: name, id_user_reviewed: found.caller.idUser,
                }));
                await auditMinutes(context, found.meeting, minutes, "minutes_forward", `مراجعة ${minutes.reference} وإرساله للاعتماد`);
                await notifyApprovers(found, MM.forwardNotice(minutes, found.meeting));
                await notifyPeople(found.caller, authorsOf(minutes, found.participants), MM.forwardNotice(minutes, found.meeting));
                return await reload(context, id);
            } catch (error) { rethrow("forwardMeetingMinutes", error); }
        },

        approveMeetingMinutes: async (obj, { id, revision }, context) => {
            try {
                const found = await load(context, id);
                requireApprover(found);
                const { meeting, caller, participants } = found;
                const name = await callerName(context);
                let doc;
                let issued;
                const minutes = await transition(id, "approve", { revision }, async (row, transaction) => {
                    const now = new Date();
                    doc = await workingDocument(context, meeting, row, participants);
                    const snapshot = JSON.stringify(doc);
                    const previous = await MeetingMinutesVersion.findOne({ where: { id_minutes: row.id }, order: [["version", "DESC"]], transaction });
                    await MeetingMinutesVersion.create({
                        id_minutes: row.id, id_meeting: meeting.id, version: row.version, snapshot, content_hash: MM.snapshotHash(snapshot),
                        change_reason: previous ? row.reopen_reason : null,
                        changes: previous ? JSON.stringify(MM.snapshotChanges(MM.readSnapshot(previous), doc)) : null,
                        signer_ids: doc.signers.map((signer) => signer.id).join(","),
                        id_user_approved: caller.idUser, approver_name: name, approved_at: now,
                    }, { transaction });
                    // قرارات المحضر تصير نافذةً باعتماده.
                    issued = await issueDecisions(meeting, transaction, now);
                    return { approved_at: now, approver_name: name, id_user_approved: caller.idUser };
                });
                await auditMinutes(context, meeting, minutes, "minutes_approve", `اعتماد ${minutes.reference} — النسخة ${minutes.version}`);
                const signerIds = new Set(doc.signers.map((signer) => signer.id));
                await notifyPeople(caller, participants.filter((p) => signerIds.has(String(p.id)) && p.id_user), MM.signNotice(minutes, meeting));
                await notifyPeople(caller, [
                    ...participants.filter((p) => !(signerIds.has(String(p.id)) && p.id_user)), ...authorsOf(minutes, []),
                ], MM.approveNotice(minutes, meeting));
                await notifyIssued(caller, issued);
                return await reload(context, id);
            } catch (error) { rethrow("approveMeetingMinutes", error); }
        },

        reopenMeetingMinutes: async (obj, { id, revision, reason }, context) => {
            try {
                const found = await load(context, id);
                requireApprover(found);
                const name = await callerName(context);
                const minutes = await transition(id, "reopen", { note: reason, revision }, (row, transaction) =>
                    openNextVersion(row, { note: reason, idUser: found.caller.idUser, name }, transaction));
                await auditMinutes(context, found.meeting, minutes, "minutes_reopen", `إعادة فتح ${minutes.reference} لإصدار النسخة ${minutes.version}: ${text(reason)}`);
                await notifyPeople(found.caller, [...authorsOf(minutes, found.participants), chairOf(found.participants)], MM.reopenNotice(minutes, found.meeting, reason));
                return await reload(context, id);
            } catch (error) { rethrow("reopenMeetingMinutes", error); }
        },

        deleteMeetingMinutes: async (obj, { id }, context) => {
            try {
                const found = await load(context, id);
                await DB.transaction(async (transaction) => {
                    const minutes = await MeetingMinutes.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
                    const versions = await MeetingMinutesVersion.count({ where: { id_minutes: id }, transaction });
                    const problem = MM.deleteMinutesProblem(minutes, found.meeting, found.caller, { versions });
                    if (problem) throw refuse(problem, "INVALID_STATE");
                    await minutes.destroy({ transaction });
                });
                await auditMinutes(context, found.meeting, found.minutes, "minutes_delete", `حذف مسودة ${found.minutes.reference}`);
                return true;
            } catch (error) { rethrow("deleteMeetingMinutes", error); }
        },

        addMeetingMinutesNote: async (obj, { id, body }, context) => {
            try {
                const found = await load(context, id);
                const { minutes, meeting, caller, participants } = found;
                if (!MM.canCommentMinutes(minutes, meeting, caller, participants)) throw refuse("الملاحظات على المحضر قبل اعتماده، لأعضاء الاجتماع");
                if (!text(body)) throw refuse("اكتب الملاحظة", "INVALID_INPUT");
                if (text(body).length > MM.LIMITS.note) throw refuse(`الملاحظة أطول من ${MM.LIMITS.note} حرف`, "INVALID_INPUT");
                const name = await callerName(context);
                await MeetingMinutesNote.create({
                    id_minutes: minutes.id, version: minutes.version, kind: "comment", body: text(body), id_user: caller.idUser, user_name: name,
                });
                await auditMinutes(context, meeting, minutes, "minutes_note", `ملاحظة على ${minutes.reference}`);
                await notifyPeople(caller, authorsOf(minutes, participants),
                    `ملاحظة من ${name || "عضو"} على محضر «${meeting.subject}» (${minutes.reference}): ${text(body)}`.slice(0, 255));
                return await reload(context, id);
            } catch (error) { rethrow("addMeetingMinutesNote", error); }
        },

        signMeetingMinutes: async (obj, { id, idVersion, pin }, context) => {
            try {
                const found = await load(context, id);
                const { minutes, meeting, caller } = found;
                if (minutes.status !== "approved") throw refuse("يُوقَّع المحضر بعد اعتماده", "INVALID_STATE");
                const versions = await versionsOf(minutes);
                const version = versions.find((row) => same(row.id, idVersion));
                const { signer, signed } = version ? await signerSlot(version, found) : {};
                const problem = MM.signProblem({ version, signer, signed, isLatest: same(versions[0]?.id, idVersion) });
                if (problem) throw refuse(problem, "INVALID_STATE");

                // معتمِد المحضر يوقّع بختم الجهة صاحبة الاجتماع إن خُوِّله؛ ويُثبَّت الختم هنا.
                const proof = await prepareMinutesSign(context, {
                    pin, stampScope: MM.isApprovingSigner(signer) ? MM.stampScopeOf(meeting) : null,
                });
                try {
                    await DB.transaction(async (transaction) => {
                        // إعادة الفتح تنتظر هذا القفل: لا توقيع على نسخةٍ فُتحت في اللحظة نفسها.
                        const row = await MeetingMinutes.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
                        if (row?.status !== "approved" || Number(row.version) !== Number(version.version)) {
                            throw refuse("أُعيد فتح المحضر — يُوقَّع بعد اعتماد نسخته الجديدة", "INVALID_STATE");
                        }
                        await MeetingMinutesSignature.create({
                            id_version: version.id, id_participant: signer.id, id_user: caller.idUser,
                            signer_name: signer.name, signer_title: signer.title, role: signer.role,
                            id_signature_asset: proof.asset?.id || null, id_stamp_asset: proof.stamp?.id || null,
                            content_hash: version.content_hash,
                            method: "internal_pin", signed_at: new Date(),
                        }, { transaction });
                        await recordMinutesSign(context, proof, `${minutes.reference} — النسخة ${version.version}`, transaction);
                    });
                } catch (error) {
                    if (error?.name === "SequelizeUniqueConstraintError") throw refuse("وقّعت هذه النسخة من قبل", "INVALID_STATE");
                    throw error;
                }
                await auditMinutes(context, meeting, minutes, "minutes_sign",
                    `${proof.stamp ? "توقيع وختم" : "توقيع"} ${signer.name} على ${minutes.reference} — النسخة ${version.version}`);
                return await reload(context, id);
            } catch (error) { rethrow("signMeetingMinutes", error); }
        },

        saveMinutesSigners: async (obj, { idMeetingType, signers }, context) => {
            try {
                const caller = await meetingCaller(context);
                if (caller.kind !== "club" || !M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.edit) || M.isScoped(caller)) {
                    throw refuse("إعدادات الاجتماعات يديرها مدير النادي أو من له صلاحية التعديل");
                }
                const type = await MeetingType.findByPk(idMeetingType);
                if (!type || (type.id_club && !same(type.id_club, caller.idClub))) throw refuse("النوع ليس من أنواع ناديك");
                const problem = MM.signersProblem(signers);
                if (problem) throw refuse(problem, "INVALID_INPUT");
                const value = MM.parseSigners(signers).join(",");
                await MeetingTypeSetting.upsert({
                    id_club: caller.idClub, id_meeting_type: type.id, minutes_signers: value, id_user_updated: caller.idUser,
                });
                await audit(context, {
                    meeting: { scope_key: `club:${caller.idClub}` }, entityType: "meeting_type", entityId: type.id, action: "type_signers",
                    summary: `الموقّعون على محضر «${type.name}»: ${MM.SIGNER_GROUPS.filter((g) => value.split(",").includes(g.value)).map((g) => g.label).join("، ")}`,
                });
                return type;
            } catch (error) { rethrow("saveMinutesSigners", error); }
        },
    },
};

/**
 * صورة التوقيع أو الختم كما كانت ساعة التوقيع، data URL. القديمة تبقى بعد الاستبدال (حذف
 * ليّن): المحضر بتوقيعه وختمه يوم وُقّع.
 */
async function frozenImage(idAsset) {
    if (!idAsset) return null;
    const asset = await SignatureAsset.findByPk(idAsset, { paranoid: false });
    return asset ? assetDataUrl(asset.file) : null;
}

/** خانة المستدعي في توقيعات نسخة: { signer, signed }. */
async function signerSlot(version, { caller, participants }) {
    const mine = M.participantOf(participants, caller);
    const signer = mine ? (MM.readSnapshot(version)?.signers || []).find((s) => same(s.id, mine.id)) || null : null;
    const signed = signer
        ? Boolean(await MeetingMinutesSignature.findOne({ where: { id_version: version.id, id_participant: signer.id }, attributes: ["id"], raw: true }))
        : false;
    return { signer, signed };
}

/** خانةٌ تنتظر توقيع المستدعي على النسخة المعتمدة الأخيرة، أو null. */
async function mySignerSlot(minutes, caller) {
    if (minutes.status !== "approved") return null;
    const [latest] = await versionsOf(minutes);
    if (!latest) return null;
    const { signer, signed } = await signerSlot(latest, { caller, participants: minutes.__participants });
    return signer && !signed ? signer : null;
}
