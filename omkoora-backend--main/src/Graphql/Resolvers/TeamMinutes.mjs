import sequelize from 'sequelize';

import DB from "../../Config/DBContact.mjs";
import { Meeting, MeetingFile, MeetingMinutes, MeetingMinutesSubmission, MeetingMinutesVersion, Team } from '../../Models/index.mjs';
import { notifyAccountsOf, notifyMeetingViewers } from "../../Helpers/meetingNotify.mjs";
import { LINK_TTL_SECONDS, signedFilePath } from "../../Helpers/meetingFiles.mjs";
import * as M from "../../Helpers/meetings.mjs";
import * as MM from "../../Helpers/meetingMinutes.mjs";
import * as TM from "../../Helpers/teamMinutes.mjs";
import { audit, callerName, meetingCaller, ownerOf, refuse, rethrow, scopeFilterWhere } from "./Meeting.mjs";
import { auditMinutes, load, openNextVersion, reload, versionDocument, versionsOf } from "./MeetingMinutes.mjs";

const { Op } = sequelize;

// ───────────────────────── محاضر الفرق الواردة إلى النادي ─────────────────────────
//
// القواعد في Helpers/teamMinutes.mjs. النادي لا يمرّ بالاجتماع (viewable) لأنه لا يراه:
// يصل إلى النسخة المُرسلة من سطر إرسالها وحده، وبالرسالة نفسها لما لا يوجد وما لا يخصّه.

const same = (a, b) => Boolean(a && b && String(a) === String(b));
const text = (value) => String(value ?? "").trim();
const NOT_FOUND = "المحضر غير موجود أو ليس لديك الاطلاع عليه";
const NEWEST = [["version", "DESC"]];

/**
 * محاضر الفرق في نطاق حسابٍ محدود (القسم 16): اجتماعات الفرق من أنواع نطاقه — واللجان لا
 * تنطبق على اجتماعات الفرق. شرطٌ في الاستعلام نفسه، أو null لمن لا نطاق له.
 */
const submissionScope = async (caller) => {
    const filter = scopeFilterWhere(caller);
    if (!filter) return null;
    const meetings = await Meeting.findAll({
        where: { [Op.and]: [{ scope_key: { [Op.like]: "team:%" } }, filter] }, attributes: ["id"], raw: true,
    });
    return { id_meeting: { [Op.in]: meetings.map((row) => row.id) } };
};

/** المحضر الوارد لمن يراه في النادي، أو رفض. */
const received = async (context, id) => {
    const submission = id ? await MeetingMinutesSubmission.findByPk(id) : null;
    const caller = await meetingCaller(context);
    if (!TM.canSeeSubmission(submission, caller)) throw refuse(NOT_FOUND, "NOT_FOUND");
    if (M.isScoped(caller)) {
        const meeting = await Meeting.findByPk(submission.id_meeting, { paranoid: false, attributes: ["id", "id_meeting_type", "id_committee"] });
        if (!M.withinScope(meeting, caller)) throw refuse(NOT_FOUND, "NOT_FOUND");
    }
    return { submission, caller };
};

/** ما أُرسل من هذا المحضر إلى هذا النادي، الأحدث أولاً. */
const siblings = (submission) => {
    if (!submission.__siblings) {
        submission.__siblings = MeetingMinutesSubmission.findAll({
            where: { id_minutes: submission.id_minutes, id_club: submission.id_club }, order: NEWEST,
        });
    }
    return submission.__siblings;
};

/** ما أرسله الفريق كله، مرةً في الطلب: قائمة المحاضر تسأل عن كل سطر. */
const sentByTeam = (context, idTeam) => {
    context.__sentMinutes ??= new Map();
    if (!context.__sentMinutes.has(idTeam)) {
        context.__sentMinutes.set(idTeam, MeetingMinutesSubmission.findAll({ where: { id_team: idTeam } })
            .then((rows) => new Map(TM.latestPerMinutes(rows).map((row) => [String(row.id_minutes), row]))));
    }
    return context.__sentMinutes.get(idTeam);
};

const submissionsOf = (minutes) => {
    if (!minutes.__submissions) {
        minutes.__submissions = MeetingMinutesSubmission.findAll({ where: { id_minutes: minutes.id }, order: NEWEST });
    }
    return minutes.__submissions;
};

const clubOfTeam = async (idTeam, transaction) => {
    const team = idTeam ? await Team.findByPk(idTeam, { attributes: ["id", "name", "id_club"], raw: true, transaction }) : null;
    return { teamName: team?.name || null, idClub: team?.id_club ? String(team.id_club) : null };
};

/** من فعلها ومتى، لخطوةٍ لم تُسجَّل بعد: من اعتمد فقد استلم وراجع. */
const stamp = (submission, step, { now, name, idUser }) => {
    const [at, by, user] = { received: ["received_at", "receiver_name", "id_user_received"], reviewed: ["reviewed_at", "reviewer_name", "id_user_reviewed"] }[step];
    return submission[at] ? {} : { [at]: now, [by]: name, [user]: idUser };
};

const SUMMARIES = {
    receive: (row) => `استلم النادي ${row.reference}`,
    review:  (row) => `راجع النادي ${row.reference}`,
    approve: (row) => `اعتمد النادي ${row.reference} — النسخة ${row.version}`,
    return:  (row, note) => `أعاد النادي ${row.reference} للتعديل: ${text(note)}`,
};

/**
 * ما يفعله النادي بالمحضر الوارد. القفل على محضر الفريق أولاً ثم على سطر الإرسال، كما في
 * الإرسال: فلا يقرّر النادي في نسخةٍ يستبدلها الفريق في اللحظة نفسها، ولا يقرّر فيها اثنان.
 */
const clubAction = async (context, id, action, { note = "" } = {}) => {
    const found = await received(context, id);
    if (!TM.canDecide(found.submission, found.caller)) throw refuse("مراجعة محاضر الفرق واعتمادها لمدير النادي أو من له صلاحية «اعتماد المحاضر»");
    const name = await callerName(context);
    const who = { now: new Date(), name, idUser: found.caller.idUser };
    const submission = await DB.transaction(async (transaction) => {
        const lock = transaction.LOCK.UPDATE;
        const minutes = await MeetingMinutes.findByPk(found.submission.id_minutes, { transaction, lock, paranoid: false });
        const row = await MeetingMinutesSubmission.findByPk(id, { transaction, lock });
        const problem = TM.clubActionProblem(row, action, { note });
        if (problem) throw refuse(problem, "INVALID_STATE");
        const decided = action === "approve" || action === "return";
        await row.update({
            status: TM.CLUB_ACTIONS[action].to,
            ...stamp(row, "received", who), ...stamp(row, "reviewed", who),
            ...(decided ? { decided_at: who.now, decider_name: name, id_user_decided: who.idUser } : {}),
            ...(action === "return" ? { return_note: text(note) } : {}),
        }, { transaction });
        if (action === "return" && TM.returnReopens(row, minutes)) {
            const { clubName } = await ownerOf({ scope_key: `club:${row.id_club}` });
            const fields = await openNextVersion(minutes, {
                kind: "return", note, reason: TM.returnReason(note), idUser: who.idUser,
                name: [name, clubName].filter(Boolean).join(" — ").slice(0, 150) || null,
            }, transaction);
            await minutes.update({ ...fields, status: MM.ACTIONS.reopen.to, revision: minutes.revision + 1 }, { transaction });
        }
        return row;
    });
    await auditClub(context, submission, action, note);
    return submission;
};

/** في سجل اجتماع الفريق نفسه: الفريق يرى ما فعله ناديه ومتى. */
const auditClub = (context, row, action, note) => audit(context, {
    meeting: { id: row.id_meeting, scope_key: `team:${row.id_team}` }, entityType: "minutes", entityId: row.id_minutes,
    action: `minutes_club_${action}`, summary: SUMMARIES[action](row, note),
});

// قرار النادي يصل حسابات الفريق التي ترى ذلك الاجتماع — لا موجز الفريق العام (2026-12-28).
// ولا يضيع: اجتماعٌ حُذف أو لا حساب يراه، فإلى من أرسله.
const notifyTeam = async (row, body) => {
    const meeting = await Meeting.findByPk(row.id_meeting, { paranoid: false });
    if (meeting) return notifyMeetingViewers(meeting, body);
    return notifyAccountsOf({ type: "team", id: String(row.id_team) }, { id: row.id_meeting }, body, { fallbackUser: row.id_user_sent });
};

const asTeamMinutes = (submission) => ({ id: submission.id, submission });

export const resolvers = {
    Query: {
        teamMinutesList: async (obj, { filter }, context) => {
            try {
                const caller = await meetingCaller(context);
                if (!TM.canReceive(caller)) throw refuse("محاضر الفرق الواردة لحسابات النادي التي لها صلاحية عرض الاجتماعات");
                const inScope = await submissionScope(caller);
                const rows = TM.latestPerMinutes(await MeetingMinutesSubmission.findAll({ where: { id_club: caller.idClub, ...(inScope || {}) } }));
                const items = TM.filterSubmissions(rows, {
                    status: filter?.status || null, idTeam: filter?.idTeam || null,
                    from: filter?.from || null, to: filter?.to || null, search: filter?.search || "",
                });
                return {
                    total: items.length, items: items.slice(0, 500), teams: TM.teamsOf(rows),
                    counts: TM.submissionCounts(filter?.idTeam ? rows.filter((row) => same(row.id_team, filter.idTeam)) : rows),
                };
            } catch (error) { rethrow("teamMinutesList", error); }
        },

        teamMinutes: async (obj, { id }, context) => {
            try {
                return asTeamMinutes((await received(context, id)).submission);
            } catch (error) { rethrow("teamMinutes", error); }
        },

        teamMinutesFileLink: async (obj, { id, idFile }, context) => {
            try {
                const { submission } = await received(context, id);
                const version = await MeetingMinutesVersion.findByPk(submission.id_version);
                const listed = MM.documentFileIds(MM.readSnapshot(version)).includes(String(idFile));
                // حُذف من الاجتماع بعد الإرسال: يبقى مفتوحاً من النسخة التي حملته.
                const file = listed ? await MeetingFile.findByPk(idFile, { paranoid: false }) : null;
                if (!file) throw refuse("الملف غير موجود", "NOT_FOUND");
                return { url: signedFilePath(String(file.id)).path, expiresIn: LINK_TTL_SECONDS };
            } catch (error) { rethrow("teamMinutesFileLink", error); }
        },
    },

    TeamMinutes: {
        document: async ({ submission }) => {
            const version = await MeetingMinutesVersion.findByPk(submission.id_version);
            if (!version) throw refuse(NOT_FOUND, "NOT_FOUND");
            const [latest] = await siblings(submission);
            return versionDocument(version, { isCurrent: same(latest?.id, submission.id) });
        },
        others: async ({ submission }) => (await siblings(submission)).filter((row) => !same(row.id, submission.id)),
        beingRevised: async ({ submission }) => {
            const minutes = await MeetingMinutes.findByPk(submission.id_minutes, { attributes: ["version"], raw: true });
            return Number(minutes?.version) > Number(submission.version);
        },
        permissions: async ({ submission }, args, context) => {
            const decides = TM.canDecide(submission, await meetingCaller(context));
            const can = (action) => decides && TM.CLUB_ACTIONS[action].from.includes(submission.status);
            return { canReview: can("review"), canApprove: can("approve"), canReturn: can("return") };
        },
    },

    MinutesSubmission: {
        idTeam: (row) => row.id_team,
        teamName: (row) => row.team_name,
        typeName: (row) => row.type_name,
        meetingDate: (row) => row.meeting_date,
        weekday: (row) => M.weekdayOf(row.meeting_date),
        statusLabel: (row) => TM.submissionStatusLabel(row.status),
        isOpen: (row) => TM.isOpen(row),
        sentAt: (row) => M.muscatStamp(row.sent_at),
        senderName: (row) => row.sender_name,
        receivedAt: (row) => M.muscatStamp(row.received_at),
        receiverName: (row) => row.receiver_name,
        reviewedAt: (row) => M.muscatStamp(row.reviewed_at),
        reviewerName: (row) => row.reviewer_name,
        decidedAt: (row) => M.muscatStamp(row.decided_at),
        deciderName: (row) => row.decider_name,
        returnNote: (row) => row.return_note,
    },

    MeetingMinutes: {
        clubSubmissions: (minutes) => (TM.isTeamMeeting(minutes.__meeting) ? submissionsOf(minutes) : []),
        canSendToClub: async (minutes, args, context) => {
            const { __meeting: meeting, __participants: participants } = minutes;
            if (!TM.canSendToClub(meeting, await meetingCaller(context), participants)) return false;
            const [versions, submissions, { idClub }] = await Promise.all([
                versionsOf(minutes), submissionsOf(minutes), clubOfTeam(TM.teamIdOf(meeting)),
            ]);
            return !TM.sendProblem({ minutes, meeting, versions, submissions, idClub });
        },
    },

    MinutesRow: {
        clubSubmission: async ({ minutes, meeting }, args, context) => {
            const idTeam = TM.teamIdOf(meeting);
            return idTeam ? (await sentByTeam(context, idTeam)).get(String(minutes.id)) || null : null;
        },
    },

    MeetingDashboard: {
        receivesTeamMinutes: async (dash, args, context) => TM.canReceive(await meetingCaller(context)),
        teamMinutesWaiting: async (dash, args, context) => {
            const caller = await meetingCaller(context);
            if (!TM.canDecide({ id_club: caller.idClub }, caller)) return 0;
            const inScope = await submissionScope(caller);
            return MeetingMinutesSubmission.count({ where: { id_club: caller.idClub, status: { [Op.in]: TM.OPEN_STATUSES }, ...(inScope || {}) } });
        },
    },

    Mutation: {
        sendMinutesToClub: async (obj, { id, idVersion }, context) => {
            try {
                const { meeting, caller, participants } = await load(context, id);
                if (!TM.isTeamMeeting(meeting)) throw refuse("الإرسال إلى النادي لمحاضر الفرق", "INVALID_STATE");
                if (!TM.canSendToClub(meeting, caller, participants)) throw refuse("إرسال المحضر إلى النادي لمن يكتبه أو يعتمده في الفريق");
                const name = await callerName(context);
                const idTeam = TM.teamIdOf(meeting);
                const submission = await DB.transaction(async (transaction) => {
                    const minutes = await MeetingMinutes.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
                    const [versions, submissions, { idClub, teamName }] = [
                        await MeetingMinutesVersion.findAll({ where: { id_minutes: id }, order: NEWEST, transaction }),
                        await MeetingMinutesSubmission.findAll({ where: { id_minutes: id }, order: NEWEST, transaction, lock: transaction.LOCK.UPDATE }),
                        await clubOfTeam(idTeam, transaction),
                    ];
                    const problem = TM.sendProblem({ minutes, meeting, versions, submissions, idClub });
                    if (problem) throw refuse(problem, "INVALID_STATE");
                    const [version] = versions;
                    if (!same(version.id, idVersion)) throw refuse("صدرت نسخةٌ أحدث من هذا المحضر — حدّث الصفحة قبل إرساله", "STALE");
                    // ما لم يقرّر فيه النادي من نسخةٍ سابقة تحلّ هذه محلّه.
                    for (const row of submissions.filter(TM.isOpen)) await row.update({ status: "superseded" }, { transaction });
                    const doc = MM.readSnapshot(version) || {};
                    return MeetingMinutesSubmission.create({
                        id_minutes: id, id_version: version.id, id_meeting: meeting.id, id_team: idTeam, id_club: idClub,
                        version: version.version, reference: minutes.reference, team_name: teamName, subject: doc.title || meeting.subject,
                        type_name: doc.typeName || null, meeting_date: doc.date || M.effectiveDate(meeting),
                        status: "sent", sent_at: new Date(), sender_name: name, id_user_sent: caller.idUser,
                    }, { transaction });
                });
                await auditMinutes(context, meeting, { id }, "minutes_send_club", `إرسال ${submission.reference} إلى النادي — النسخة ${submission.version}`);
                // حسابات النادي التي ترى المحاضر الواردة من هذا النوع — لا موجز النادي العام.
                await notifyAccountsOf({ type: "club", id: String(submission.id_club) }, meeting, TM.sentNotice(submission), { except: [caller.idUser] });
                return await reload(context, id);
            } catch (error) { rethrow("sendMinutesToClub", error); }
        },

        // بلا رفضٍ إن سبقه غيره: فتحه اثنان معاً، أو فُتح من قبل.
        receiveTeamMinutes: async (obj, { id }, context) => {
            try {
                const { submission, caller } = await received(context, id);
                const name = await callerName(context);
                const now = new Date();
                const [changed] = await MeetingMinutesSubmission.update(
                    { status: "received", received_at: now, receiver_name: name, id_user_received: caller.idUser },
                    { where: { id, status: { [Op.in]: TM.CLUB_ACTIONS.receive.from } } },
                );
                if (changed) await auditClub(context, submission, "receive");
                return asTeamMinutes(await MeetingMinutesSubmission.findByPk(id));
            } catch (error) { rethrow("receiveTeamMinutes", error); }
        },

        reviewTeamMinutes: async (obj, { id }, context) => {
            try {
                return asTeamMinutes(await clubAction(context, id, "review"));
            } catch (error) { rethrow("reviewTeamMinutes", error); }
        },

        approveTeamMinutes: async (obj, { id }, context) => {
            try {
                const submission = await clubAction(context, id, "approve");
                await notifyTeam(submission, TM.clubApprovedNotice(submission));
                return asTeamMinutes(submission);
            } catch (error) { rethrow("approveTeamMinutes", error); }
        },

        returnTeamMinutes: async (obj, { id, note }, context) => {
            try {
                const submission = await clubAction(context, id, "return", { note });
                await notifyTeam(submission, TM.clubReturnedNotice(submission, note));
                return asTeamMinutes(submission);
            } catch (error) { rethrow("returnTeamMinutes", error); }
        },
    },
};
