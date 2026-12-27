import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';

import logger from "../../Config/logger.mjs";
import DB from "../../Config/DBContact.mjs";
import { sendPushToPerson } from "../../Config/firebase.mjs";
import {
    Club, Team, Meeting, Attachment, Permission, ClubManagement, Members, Person, User, TechnicalApparatus,
    Committee, CommitteeMember, Assembly, Notification,
    MeetingType, MeetingParticipant, MeetingAgendaItem, MeetingFile, MeetingAuditLog,
    MeetingMinutes, MeetingMinutesVersion, MeetingDecision,
} from '../../Models/index.mjs';
import * as M from "../../Helpers/meetings.mjs";
import { exceptOf, notifyMeetingViewers, pushToUser } from "../../Helpers/meetingNotify.mjs";
import * as MM from "../../Helpers/meetingMinutes.mjs";
import { allocateSerial } from "../../Helpers/meetingCounter.mjs";
import {
    LINK_TTL_SECONDS, MEETING_FILES_PER_UPLOAD, isInlineType, meetingFileProblem, removeStoredFile,
    signedFilePath, storeMeetingFile,
} from "../../Helpers/meetingFiles.mjs";

const { Op } = sequelize;

// ───────────────────────── نظام الاجتماعات (وثيقة العميل 2026-12-10) ─────────────────────────
//
// القرارات في Helpers/meetings.mjs؛ وهنا الجلب والكتابة. كل عملية تبدأ بالمستدعي من
// حسابه (لا مما ترسله الواجهة)، وبالاجتماع ومشاركيه، ثم تسأل القرار.

export const refuse = (message, code = "FORBIDDEN") => new ApolloError(message, code);
const NOT_VISIBLE = "الاجتماع غير موجود أو ليس لديك الاطلاع عليه";

// رموز أخطاء الملفات التي كتبنا رسائلها بأنفسنا؛ وما سواها (أخطاء النظام بمساراتها) لا يُعرض.
const OWN_CODES = ["INVALID_UPLOAD", "INVALID_ATTACHMENT", "FILE_TOO_LARGE"];
export const rethrow = (where, error) => {
    if (error instanceof ApolloError) throw error;
    if (OWN_CODES.includes(error?.code)) throw new ApolloError(error.message, error.code);
    logger.error(`Meeting.${where}: ${error?.message || error}`);
    throw new ApolloError("تعذّرت العملية، حاول مرة أخرى");
};

const same = (a, b) => Boolean(a && b && String(a) === String(b));
const text = (value) => String(value ?? "").trim();
const orNull = (value) => (text(value) ? text(value) : null);

const CLUB_HEAD_ROLE = "1";
const TEAM_HEAD = "رئيس";

/**
 * المستدعي: { kind, idUser, idPerson, idClub, idTeam, isHead, codes } — يُقرأ مرةً في الطلب.
 * kind: admin (مدير المنصة)، club (حساب نادٍ)، team (حساب فريق)، أو null.
 */
export const meetingCaller = (context) => {
    if (!context) return Promise.resolve({ kind: null });
    if (!context.__meetingCaller) {
        context.__meetingCaller = (async () => {
            const user = context.user;
            if (!context.isAuth || !user) return { kind: null };
            const role = String(user.role);
            const base = { idUser: String(user.id), idPerson: user.id_person ? String(user.id_person) : null };
            if (role === "1") return { kind: "admin", ...base };
            if ((role !== "2" && role !== "3") || !base.idPerson) return { kind: null, ...base };

            const permission = await Permission.findOne({ where: { id_user: user.id }, attributes: ["meeting", "meeting_scope"], raw: true });
            const codes = M.permissionCodes(permission?.meeting);
            // نطاق رموزه (القسم 16) — ورئيس النادي أو الفريق بلا نطاق.
            const scoped = async (isHead) => {
                const meetingScope = isHead ? null : M.parseMeetingScope(permission?.meeting_scope);
                return { meetingScope, committeeTypeIds: meetingScope ? await committeeTypeIds() : new Set() };
            };
            if (role === "2") {
                const mgmt = await ClubManagement.findOne({ where: { id_person: base.idPerson }, attributes: ["id_club", "role"], raw: true });
                const isHead = String(mgmt?.role ?? "") === CLUB_HEAD_ROLE;
                return {
                    kind: mgmt?.id_club ? "club" : null, ...base, idClub: mgmt?.id_club || null,
                    isHead, codes, ...(await scoped(isHead)),
                };
            }
            const member = await Members.findOne({ where: { id_person: base.idPerson }, attributes: ["id_team", "classification"], raw: true });
            const team = member?.id_team ? await Team.findByPk(member.id_team, { attributes: ["id", "id_club"], raw: true }) : null;
            const isHead = member?.classification === TEAM_HEAD;
            return {
                kind: team?.id ? "team" : null, ...base, idTeam: team?.id || null, idClub: team?.id_club || null,
                isHead, codes, ...(await scoped(isHead)),
            };
        })();
    }
    return context.__meetingCaller;
};

/** معرّفات نوع «اجتماع لجنة» (العامّ وما أضافته الأندية): اجتماعه يطابق بلجنته لا بنوعه. */
export const committeeTypeIds = async () => new Set((await MeetingType.findAll({
    where: { code: "committee" }, attributes: ["id"], paranoid: false, raw: true,
})).map((row) => String(row.id)));

/**
 * شرط النطاق في استعلام الاجتماعات نفسه (لا بعده)، كي تصحّ الصفحات والعدّادات والتقارير.
 * null لمن لا نطاق له.
 */
export const scopeFilterWhere = (caller) => {
    const scope = caller?.meetingScope;
    if (!scope) return null;
    const committeeTypes = [...(caller.committeeTypeIds || [])];
    const or = [];
    if (scope.allCommittees) or.push({ id_committee: { [Op.ne]: null } });
    else if (scope.committees.size) or.push({ id_committee: { [Op.in]: [...scope.committees] } });
    const types = [...scope.types].filter((type) => !committeeTypes.includes(type));
    if (types.length) or.push({ id_committee: null, id_meeting_type: { [Op.in]: types } });
    if (scope.allCommittees && committeeTypes.length) or.push({ id_committee: null, id_meeting_type: { [Op.in]: committeeTypes } });
    // لا شيء من باب الرموز: نطاقٌ فارغ لا يصير «كل الاجتماعات».
    return or.length ? { [Op.or]: or } : { id: { [Op.in]: [] } };
};

/** اسم المستدعي كما يُكتب في السجل. */
export const callerName = async (context) => {
    if (context.__meetingCallerName === undefined) {
        const caller = await meetingCaller(context);
        const person = caller.idPerson ? await Person.findByPk(caller.idPerson, { attributes: ["first_name", "second_name", "third_name", "tribe"], raw: true }) : null;
        context.__meetingCallerName = M.personName(person) || (caller.kind === "admin" ? "مدير المنصة" : null);
    }
    return context.__meetingCallerName;
};

/** نطاق المستدعي حين يُنشئ أو يدير: النادي أو الفريق، وناديه. */
export const scopeOf = (caller) => caller.kind === "club"
    ? { type: "club", id: String(caller.idClub), idClub: String(caller.idClub) }
    : { type: "team", id: String(caller.idTeam), idClub: caller.idClub ? String(caller.idClub) : null };

/** شرط اجتماعات نطاقٍ: الجديدة بمفتاحها، والقديمة بعموديها. */
const scopeWhere = ({ type, id }) => type === "club"
    ? { [Op.or]: [{ scope_key: `club:${id}` }, { scope_key: null, id_club: id, id_team: null }] }
    : { [Op.or]: [{ scope_key: `team:${id}` }, { scope_key: null, id_team: id }] };

export const participantsOf = (idMeeting, transaction) => MeetingParticipant.findAll({
    where: { id_meeting: idMeeting },
    order: [["sort_order", "ASC"], ["createdAt", "ASC"]],
    transaction,
});

/** المشاركون لعدة اجتماعات باستعلامٍ واحد، مُلحَقين بكل اجتماع. */
export const attachParticipants = async (meetings) => {
    const ids = meetings.map((meeting) => meeting.id);
    const rows = ids.length
        ? await MeetingParticipant.findAll({ where: { id_meeting: { [Op.in]: ids } }, order: [["sort_order", "ASC"], ["createdAt", "ASC"]] })
        : [];
    const byMeeting = new Map(ids.map((id) => [String(id), []]));
    for (const row of rows) byMeeting.get(String(row.id_meeting))?.push(row);
    for (const meeting of meetings) meeting.__participants = byMeeting.get(String(meeting.id)) || [];
    return meetings;
};

export const participantsFor = async (meeting) => {
    if (!meeting.__participants) meeting.__participants = await participantsOf(meeting.id);
    return meeting.__participants;
};

/** كل الأنواع (المحذوفة كذلك) مرةً في الطلب: الاجتماع القديم يبقى يحمل اسم نوعه. */
export const typesById = (context) => {
    if (!context.__meetingTypes) {
        context.__meetingTypes = MeetingType.findAll({ paranoid: false, raw: true })
            .then((rows) => new Map(rows.map((row) => [String(row.id), row])));
    }
    return context.__meetingTypes;
};

/** الاجتماع لمن يملك الاطلاع، أو رفض — بالرسالة نفسها لما لا يوجد وما لا يُرى. */
export const viewable = async (context, id) => {
    const meeting = id ? await Meeting.findByPk(id) : null;
    const caller = await meetingCaller(context);
    if (!meeting) throw refuse(NOT_VISIBLE, "NOT_FOUND");
    const participants = await participantsFor(meeting);
    if (!M.canViewMeeting(meeting, caller, participants)) throw refuse(NOT_VISIBLE, "NOT_FOUND");
    return { meeting, caller, participants };
};

/** محضر الاجتماع (المرحلة الثانية) أو null — مرةً لكل اجتماع في الطلب. */
export const minutesOf = async (meeting) => {
    if (meeting.__minutes === undefined) meeting.__minutes = await MeetingMinutes.findOne({ where: { id_meeting: meeting.id } });
    return meeting.__minutes;
};

/** محاضر عدة اجتماعات باستعلامٍ واحد. */
export const attachMinutes = async (meetings) => {
    const ids = meetings.map((meeting) => meeting.id);
    const rows = ids.length ? await MeetingMinutes.findAll({ where: { id_meeting: { [Op.in]: ids } } }) : [];
    const byMeeting = new Map(rows.map((row) => [String(row.id_meeting), row]));
    for (const meeting of meetings) meeting.__minutes = byMeeting.get(String(meeting.id)) || null;
    return meetings;
};

/**
 * الاجتماع لمن يملك تعديله، وهو غير مقفل: محضرٌ قيد المراجعة أو معتمد يُبنى من
 * بيانات الاجتماع، فلا تتغيّر من تحته.
 */
const editable = async (context, id) => {
    const found = await viewable(context, id);
    if (!M.canEditMeeting(found.meeting, found.caller, found.participants)) {
        throw refuse("ليست لديك صلاحية تعديل هذا الاجتماع");
    }
    const locked = MM.meetingLockReason(await minutesOf(found.meeting));
    if (locked) throw refuse(locked, "MINUTES_LOCKED");
    return found;
};

export const audit = async (context, { meeting, entityType = "meeting", entityId = null, action, summary = null, details = null }, transaction) => {
    try {
        const caller = await meetingCaller(context);
        await MeetingAuditLog.create({
            id_meeting: meeting?.id || null,
            scope_key: M.meetingScopeKey(meeting),
            entity_type: entityType,
            entity_id: entityId,
            action,
            summary: summary ? String(summary).slice(0, 255) : null,
            details: details ? JSON.stringify(details) : null,
            id_user: caller.idUser || null,
            user_name: await callerName(context),
        }, { transaction });
    } catch (error) {
        // السجل لا يُسقط العملية، ولا يُبلع: يُكتب في سجل الخادم.
        logger.error(`Meeting.audit(${action}): ${error?.message || error}`);
    }
};

// ───────────────────────── الإشعارات ─────────────────────────

/** إشعارٌ لكل مشاركٍ يمكن إبلاغه: لحسابه (id_user) ولشخصه (بوابة الأعضاء)، وإلى هاتفه إن كان. */
export const notifyParticipants = async (participants, body, { onlyAccepted = false } = {}) => {
    const targets = (participants || []).filter((p) => M.notifiable(p, { onlyAccepted }));
    for (const p of targets) {
        try {
            const notification = await Notification.create({ body, id_user: p.id_user || null, id_person: p.id_person || null });
            // جرس لوحته المفتوحة الآن، لا عند التحديث وحده.
            if (p.id_user) await pushToUser(p.id_user, notification);
            if (p.id_person) {
                Promise.resolve(sendPushToPerson(p.id_person, { title: "الاجتماعات", body, data: { category: "meeting" } }))
                    .catch(() => {});
            }
        } catch (error) {
            logger.error(`Meeting.notify: ${error?.message || error}`);
        }
    }
    return targets.length;
};

/** يُبلَّغ المعنيّون مرةً لكل شخص، إلا من قام بالعملية. */
export const notifyPeople = async (caller, people, body) => {
    const seen = new Set([caller.idUser, caller.idPerson].filter(Boolean).map(String));
    const targets = [];
    for (const p of people.filter(Boolean)) {
        const keys = [p.id_user, p.id_person].filter(Boolean).map(String);
        if (!keys.length || keys.some((key) => seen.has(key))) continue;
        keys.forEach((key) => seen.add(key));
        targets.push(p);
    }
    await notifyParticipants(targets, body);
};

/**
 * إشعارٌ لصاحب الاجتماع: لكل حسابٍ من حساباته يرى هذا الاجتماع (رأسه، ومن له «عرض» في
 * نطاقه)، لا لموجز النادي أو الفريق العام الذي تقرؤه حساباته كلها (2026-12-28).
 * except: من أُبلغ في الحدث نفسه، فلا يتكرر.
 */
export const notifyOwner = (meeting, body, { except = [] } = {}) => notifyMeetingViewers(meeting, body, { except });

/** صاحب الاجتماع كما يظهر في رأس المحضر: النادي، والفريق إن كان الاجتماع له. */
export const ownerOf = async (meeting) => {
    const scope = M.parseScopeKey(M.meetingScopeKey(meeting));
    const team = scope?.type === "team" ? await Team.findByPk(scope.id, { attributes: ["name", "logo", "id_club"], raw: true }) : null;
    const idClub = scope?.type === "club" ? scope.id : team?.id_club;
    const club = idClub ? await Club.findByPk(idClub, { attributes: ["name", "logo"], raw: true }) : null;
    return {
        idClub: idClub || null, clubName: club?.name || null, clubLogo: club?.logo || null,
        teamName: team?.name || null, teamLogo: team?.logo || null,
    };
};

const ownerName = async (meeting) => {
    const scope = M.parseScopeKey(M.meetingScopeKey(meeting));
    if (!scope) return "";
    const row = scope.type === "club"
        ? await Club.findByPk(scope.id, { attributes: ["name"], raw: true })
        : await Team.findByPk(scope.id, { attributes: ["name"], raw: true });
    return row?.name || "";
};

/** يرسل الدعوة لمن لم تصله؛ وإن وصلت الجميع، يذكّر من لم يردّ بعد. */
const inviteParticipants = async (context, meeting) => {
    const participants = await participantsOf(meeting.id);
    const now = new Date();
    const fresh = participants.filter((p) => !p.invited_at);
    const targets = fresh.length ? fresh : participants.filter((p) => p.response === "pending");
    if (fresh.length) {
        await MeetingParticipant.update({ invited_at: now }, { where: { id: fresh.map((p) => p.id) } });
        fresh.forEach((p) => { p.invited_at = now; });
    }
    if (!meeting.invitations_sent_at) await meeting.update({ invitations_sent_at: now });
    const body = M.invitationNotice(meeting, { owner: await ownerName(meeting) });
    const notified = await notifyParticipants(targets, body);
    await audit(context, {
        meeting, action: fresh.length ? "invite" : "reinvite",
        summary: fresh.length ? `أُرسلت الدعوة إلى ${fresh.length}` : `أُعيد التذكير لـ${targets.length} لم يردّوا`,
    });
    meeting.__participants = participants;
    return { sent: targets.length, withoutAccount: targets.length - notified };
};

// ───────────────────────── من يُدعى: سجلات النادي أو الفريق ─────────────────────────

const PERSON_ATTRS = ["id", "first_name", "second_name", "third_name", "tribe"];
const CLUB_MANAGEMENT_TITLES = { "1": "مدير النادي", "2": "مشرف" };
const ASSEMBLY_LIMIT = 2000;

/** حسابات الأشخاص: id_person → id_user (حساب نادٍ أو فريق). */
export const accountsOf = async (personIds) => {
    const ids = [...new Set((personIds || []).filter(Boolean).map(String))];
    if (!ids.length) return new Map();
    const users = await User.findAll({ where: { id_person: { [Op.in]: ids }, role: { [Op.in]: ["2", "3"] } }, attributes: ["id", "id_person"], raw: true });
    const map = new Map();
    for (const user of users) if (!map.has(String(user.id_person))) map.set(String(user.id_person), String(user.id));
    return map;
};

const assemblyName = (row) => M.personName(row);

// من في السجل فعلاً: كل ما لم يُرفض. أغلب أعضاء إدارات الفرق «waiting» منذ إضافتهم،
// وسجلات الجمعية القديمة بلا حالة — فاشتراط «accepted» يُخفي أناساً حقيقيين. وطلب
// العضوية الذي لم يقبله النادي بعد (waiting_club) ليس عضواً في الجمعية.
const notRejected = (extra = []) => ({
    [Op.or]: [{ status: null }, { status: { [Op.notIn]: ["rejected", ...extra] } }],
});

/**
 * المرشّحون للدعوة في نطاق، أو (ids) المختارون منهم وحدهم.
 * يعيد [{ source, source_id, id_person, id_user, name, title }] — كلها من سجلات النطاق نفسه:
 * معرّفٌ من نادٍ آخر لا يُوجد هنا، فيُرفض.
 */
export const candidates = async (scope, wanted = null) => {
    const want = (source) => (wanted ? [...(wanted.get(source) || [])] : null);
    const idFilter = (source) => {
        const ids = want(source);
        return ids ? { id: { [Op.in]: ids.length ? ids : ["-"] } } : {};
    };
    const skip = (source) => wanted && !(wanted.get(source)?.size);
    const out = [];

    if (scope.type === "club") {
        if (!skip("club_management")) {
            const rows = await ClubManagement.findAll({
                where: { id_club: scope.id, ...idFilter("club_management") },
                include: [{ model: Person, attributes: PERSON_ATTRS }],
            });
            for (const row of rows) out.push({
                source: "club_management", source_id: String(row.id), id_person: row.id_person ? String(row.id_person) : null,
                name: M.personName(row.person), title: CLUB_MANAGEMENT_TITLES[String(row.role)] || "إدارة النادي",
            });
        }
        if (!skip("member")) {
            const teams = await Team.findAll({ where: { id_club: scope.id }, attributes: ["id", "name"], raw: true });
            const teamName = new Map(teams.map((t) => [String(t.id), t.name]));
            if (teams.length) {
                const rows = await Members.findAll({
                    where: { id_team: { [Op.in]: teams.map((t) => t.id) }, ...notRejected(), ...idFilter("member") },
                    include: [{ model: Person, attributes: PERSON_ATTRS }],
                });
                for (const row of rows) out.push({
                    source: "member", source_id: String(row.id), id_person: row.id_person ? String(row.id_person) : null,
                    name: M.personName(row.person), title: [M.roleTitle(row.classification), teamName.get(String(row.id_team))].filter(Boolean).join(" — "),
                });
            }
        }
        if (!skip("committee_member")) {
            const committees = await Committee.findAll({ where: { id_club: scope.id }, attributes: ["id", "name"], raw: true });
            if (committees.length) {
                const committeeName = new Map(committees.map((c) => [String(c.id), c.name]));
                const rows = await CommitteeMember.findAll({
                    where: { id_committee: { [Op.in]: committees.map((c) => c.id) }, ...idFilter("committee_member") },
                    attributes: ["id", "name", "id_committee"], raw: true,
                });
                for (const row of rows) out.push({
                    source: "committee_member", source_id: String(row.id), id_person: null,
                    name: text(row.name), title: committeeName.get(String(row.id_committee)) || "لجنة",
                });
            }
        }
    } else {
        if (!skip("member")) {
            const rows = await Members.findAll({
                where: { id_team: scope.id, ...notRejected(), ...idFilter("member") },
                include: [{ model: Person, attributes: PERSON_ATTRS }],
            });
            for (const row of rows) out.push({
                source: "member", source_id: String(row.id), id_person: row.id_person ? String(row.id_person) : null,
                name: M.personName(row.person), title: M.roleTitle(row.classification) || "إدارة الفريق",
            });
        }
        if (!skip("technical")) {
            const rows = await TechnicalApparatus.findAll({
                where: { id_team: scope.id, ...notRejected(), ...idFilter("technical") },
                include: [{ model: Person, attributes: PERSON_ATTRS }],
            });
            for (const row of rows) out.push({
                source: "technical", source_id: String(row.id), id_person: row.id_person ? String(row.id_person) : null,
                name: M.personName(row.person), title: M.roleTitle(row.classification) || "الجهاز الفني",
            });
        }
    }

    if (!skip("assembly")) {
        const where = scope.type === "club"
            ? { id_club: scope.id, id_team: null, ...notRejected(["waiting_club"]) }
            : { id_team: scope.id, ...notRejected(["waiting_club"]) };
        const rows = await Assembly.findAll({
            // العضو السابق (انتقل انتقالاً دائماً) لا يُدعى إلى اجتماعات ناديه القديم.
            where: { ...where, ...idFilter("assembly"), left_at: null },
            attributes: ["id", "first_name", "second_name", "third_name", "tribe", "type"],
            limit: ASSEMBLY_LIMIT, raw: true,
        });
        for (const row of rows) out.push({
            source: "assembly", source_id: String(row.id), id_person: null,
            name: assemblyName(row), title: text(row.type) || "عضو الجمعية العمومية",
        });
    }

    const accounts = await accountsOf(out.map((c) => c.id_person));
    return out
        .filter((c) => c.name)
        .map((c) => ({ ...c, id_user: c.id_person ? accounts.get(c.id_person) || null : null }));
};

/**
 * المشاركون كما أُرسلوا، مطابَقين بسجلات النطاق: الاسم والشخص والحساب من السجل نفسه.
 * ما لا يوجد في سجلات النطاق يُرفض باسمه — لا يُدعى أحدٌ من نادٍ آخر.
 */
const resolveParticipants = async (scope, inputs) => {
    const list = inputs || [];
    const wanted = new Map();
    for (const p of list) {
        if (p.source === "guest" || !p.source_id) continue;
        if (!wanted.has(p.source)) wanted.set(p.source, new Set());
        wanted.get(p.source).add(String(p.source_id));
    }
    const found = wanted.size ? await candidates(scope, wanted) : [];
    const byKey = new Map(found.map((c) => [`${c.source}:${c.source_id}`, c]));
    return list.map((p, index) => {
        const base = { role: p.role, source: p.source, sort_order: index };
        if (p.source === "guest") {
            return { ...base, source_id: null, id_person: null, id_user: null, name: text(p.name), title: orNull(p.title) };
        }
        const record = byKey.get(`${p.source}:${p.source_id}`);
        if (!record) {
            const allowed = M.PARTICIPANT_SOURCES[scope.type] || [];
            const why = allowed.includes(p.source) ? "غير موجود في سجلات" : "ليس من سجلات";
            throw refuse(`المدعوّ «${text(p.name) || p.source_id}» ${why} ${scope.type === "team" ? "الفريق" : "النادي"}`, "INVALID_PARTICIPANT");
        }
        return { ...base, ...record, title: orNull(p.title) || record.title || null };
    });
};

// ───────────────────────── الإدخال ─────────────────────────

const normalizeInput = (input = {}) => ({
    title: text(input.title),
    id_meeting_type: input.id_meeting_type ? String(input.id_meeting_type) : null,
    id_committee: input.id_committee ? String(input.id_committee) : null,
    meeting_date: text(input.meeting_date),
    start_time: M.normalizeTime(input.start_time) || text(input.start_time),
    end_time: input.end_time ? (M.normalizeTime(input.end_time) || text(input.end_time)) : null,
    location: orNull(input.location),
    mode: text(input.mode),
    remote_link: orNull(input.remote_link),
    notes: orNull(input.notes),
});

/** النوع: افتراضيٌّ، أو من أنواع نادي المستدعي، وفعّال. */
const assertType = async (idType, scope) => {
    const type = idType ? await MeetingType.findByPk(idType, { raw: true }) : null;
    const usable = type && type.is_active && (!type.id_club || same(type.id_club, scope.idClub));
    if (!usable) throw refuse("نوع الاجتماع غير متاح", "INVALID_INPUT");
    return type;
};

/** اللجنة (لاجتماع لجنة): من لجان نادي المستدعي. */
const assertCommittee = async (idCommittee, scope) => {
    if (!idCommittee) return null;
    const committee = await Committee.findByPk(idCommittee, { attributes: ["id", "id_club"], raw: true });
    if (!committee || !same(committee.id_club, scope.idClub)) throw refuse("اللجنة ليست من لجان النادي", "INVALID_INPUT");
    return committee;
};

/** الملفات المرفوعة، مفحوصةً كلها قبل كتابة شيء. */
export const readUploads = async (uploads) => {
    const files = await Promise.all(((await uploads) || []).map(async (upload) => await upload));
    if (files.length > MEETING_FILES_PER_UPLOAD) throw refuse(`${MEETING_FILES_PER_UPLOAD} ملفات على الأكثر في المرة الواحدة`, "INVALID_ATTACHMENT");
    for (const file of files) {
        const problem = meetingFileProblem(file?.filename);
        if (problem) throw refuse(problem, "INVALID_ATTACHMENT");
    }
    return files;
};

/** يكتب الملفات في المجلد الخاص؛ وإن فشل أحدها مُحي ما كُتب قبله. */
export const storeUploads = async (files) => {
    const stored = [];
    try {
        for (const file of files) stored.push(await storeMeetingFile(file));
    } catch (error) {
        await Promise.all(stored.map((row) => removeStoredFile(row.file_name)));
        throw error;
    }
    return stored;
};

const fileRows = (stored, { idMeeting, idAgendaItem = null, idUser = null }) =>
    stored.map((row) => ({ ...row, id_meeting: idMeeting, id_agenda_item: idAgendaItem, id_user: idUser }));

/** الحقول التي تغيّرت — للسجل ولإشعار المدعوّين بتغيّر الموعد أو المكان. */
const changedFields = (meeting, next) => {
    const now = {
        subject: meeting.subject, meeting_date: meeting.meeting_date ? String(meeting.meeting_date).slice(0, 10) : null,
        start_time: M.normalizeTime(meeting.start_time), end_time: M.normalizeTime(meeting.end_time),
        location: meeting.location || null, mode: meeting.mode || null, remote_link: meeting.remote_link || null,
        id_meeting_type: meeting.id_meeting_type || null, notes: meeting.notes || null,
    };
    return Object.keys(now).filter((key) => String(now[key] ?? "") !== String(next[key] ?? ""));
};

const TIME_FIELDS = ["meeting_date", "start_time", "location", "mode", "remote_link"];

/** المشاركون بعد التعديل: من بقي يحفظ ردّه وحضوره، ومن أُضيف جديد، ومن حُذف يُمحى. */
const syncParticipants = async (meeting, resolved, transaction) => {
    const existing = await participantsOf(meeting.id, transaction);
    const byKey = new Map(existing.map((p) => [M.participantKey(p), p]));
    const keep = new Set();
    const added = [];
    for (const p of resolved) {
        const key = M.participantKey(p);
        const current = byKey.get(key);
        if (current) {
            keep.add(current.id);
            await current.update({ role: p.role, title: p.title, sort_order: p.sort_order, name: p.name, id_user: p.id_user || current.id_user }, { transaction });
        } else {
            added.push(await MeetingParticipant.create({ ...p, id_meeting: meeting.id }, { transaction }));
        }
    }
    const removed = existing.filter((p) => !keep.has(p.id));
    if (removed.length) await MeetingParticipant.destroy({ where: { id: removed.map((p) => p.id) }, transaction });
    return { added, removed };
};

// ───────────────────────── الاستعلامات ─────────────────────────

/** اجتماعات نطاق المستدعي (أو نطاقٍ يحدّده مدير المنصة)، أو null لمن لا يملك الاطلاع. */
export const scopeForList = async (context, { idClub = null, idTeam = null } = {}) => {
    const caller = await meetingCaller(context);
    if (caller.kind === "admin") {
        if (idTeam) return { type: "team", id: String(idTeam) };
        if (idClub) return { type: "club", id: String(idClub) };
        return null;
    }
    if (caller.kind !== "club" && caller.kind !== "team") return null;
    if (!M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.view)) return null;
    // نطاق رموزه يمضي مع النطاق إلى الاستعلام (scopeMeetings).
    return { ...scopeOf(caller), filter: scopeFilterWhere(caller) };
};

export const scopeMeetings = async (scope) => {
    const where = scope.filter ? { [Op.and]: [scopeWhere(scope), scope.filter] } : scopeWhere(scope);
    const meetings = await Meeting.findAll({ where, order: [["createdAt", "DESC"]] });
    return attachMinutes(await attachParticipants(meetings));
};

/** الاجتماعات التي دُعي إليها المستدعي بشخصه؛ invitedOnly: false تضمّ ما لم تُرسل دعوته بعد. */
export const myInvitations = async (caller, { invitedOnly = true } = {}) => {
    if (!caller.idPerson && !caller.idUser) return [];
    const or = [];
    if (caller.idPerson) or.push({ id_person: caller.idPerson });
    if (caller.idUser) or.push({ id_user: caller.idUser });
    const rows = await MeetingParticipant.findAll({
        where: { [Op.or]: or, ...(invitedOnly ? { invited_at: { [Op.ne]: null } } : {}) }, attributes: ["id_meeting"], raw: true,
    });
    const ids = [...new Set(rows.map((row) => String(row.id_meeting)))];
    if (!ids.length) return [];
    return attachMinutes(await attachParticipants(await Meeting.findAll({ where: { id: { [Op.in]: ids } } })));
};

/** اجتماعات نطاق المستدعي وما يشارك فيه من غيره، كلٌّ مرةً واحدة. */
export const listMeetings = async (caller, scope) => {
    const own = scope ? await scopeMeetings(scope) : [];
    const ids = new Set(own.map((meeting) => String(meeting.id)));
    const others = caller.kind === "admin" ? [] : await myInvitations(caller, { invitedOnly: false });
    return [...own, ...others.filter((meeting) => !ids.has(String(meeting.id)))];
};

const isPendingInvitation = (meeting, caller, now = new Date()) => {
    const mine = M.participantOf(meeting.__participants, caller);
    return Boolean(mine?.invited_at) && mine.response === "pending" && M.isUpcoming(meeting, now);
};

const sortUpcomingFirst = (meetings, now = new Date()) => {
    const key = (meeting) => `${M.effectiveDate(meeting) || ""} ${M.normalizeTime(meeting.start_time) || ""} ${meeting.reference || ""}`;
    const upcoming = meetings.filter((m) => M.isUpcoming(m, now)).sort((a, b) => key(a).localeCompare(key(b)));
    const rest = meetings.filter((m) => !M.isUpcoming(m, now)).sort((a, b) => key(b).localeCompare(key(a)));
    return [...upcoming, ...rest];
};

/** هل الملف مرفقٌ في نسخةٍ معتمدة من محضر اجتماعه؟ */
export const inApprovedMinutes = async (file) => {
    const versions = await MeetingMinutesVersion.findAll({ where: { id_meeting: file.id_meeting }, attributes: ["snapshot"], raw: true });
    return versions.some((version) => MM.documentFileIds(MM.readSnapshot(version)).includes(String(file.id)));
};

/** هل المستدعي رئيسٌ أو مقررٌ لاجتماعٍ ما في نطاقه؟ (يحتاج قائمة الأشخاص ليعدّل مدعوّيه.) */
const leadsAnyMeeting = async (caller) => {
    if (!caller.idPerson) return false;
    const key = M.callerScopeKey(caller);
    const rows = await MeetingParticipant.findAll({
        where: { id_person: caller.idPerson, role: { [Op.in]: ["chair", "secretary"] } }, attributes: ["id_meeting"], raw: true,
    });
    if (!rows.length) return false;
    const count = await Meeting.count({ where: { id: { [Op.in]: rows.map((r) => r.id_meeting) }, scope_key: key } });
    return count > 0;
};

// ───────────────────────── المحلِّلات ─────────────────────────

export const resolvers = {
    Query: {
        meeting: async (obj, { id }, context) => {
            try {
                return (await viewable(context, id)).meeting;
            } catch (error) { rethrow("meeting", error); }
        },

        // القديم: اجتماعات نادي المستدعي وحده، أياً كان المعرّف المرسَل.
        allMeetingsClub: async (obj, { idClub }, context) => {
            try {
                const caller = await meetingCaller(context);
                const scope = await scopeForList(context, { idClub: caller.kind === "admin" ? idClub : null });
                return scope?.type === "club" ? scopeMeetings(scope) : [];
            } catch (error) { rethrow("allMeetingsClub", error); }
        },

        allMeetingsTeam: async (obj, { idTeam }, context) => {
            try {
                const caller = await meetingCaller(context);
                const scope = await scopeForList(context, { idTeam: caller.kind === "admin" ? idTeam : null });
                return scope?.type === "team" ? scopeMeetings(scope) : [];
            } catch (error) { rethrow("allMeetingsTeam", error); }
        },

        meetings: async (obj, { filter = {} }, context) => {
            try {
                const scope = await scopeForList(context, filter || {});
                if (!scope) return { total: 0, items: [] };
                const meetings = await scopeMeetings(scope);
                const types = await typesById(context);
                const rows = meetings.map((meeting) => ({
                    meeting, participants: meeting.__participants,
                    typeName: types.get(String(meeting.id_meeting_type))?.name || "",
                }));
                const filtered = M.filterMeetings(rows, {
                    tab: filter?.tab || "all", search: filter?.search || "", idType: filter?.idType || null,
                    from: filter?.from || null, to: filter?.to || null,
                });
                return { total: filtered.length, items: filtered.slice(0, 500).map((row) => row.meeting) };
            } catch (error) { rethrow("meetings", error); }
        },

        meetingDashboard: async (obj, args, context) => {
            try {
                const caller = await meetingCaller(context);
                const now = new Date();
                const scope = caller.kind === "admin" ? null : await scopeForList(context);
                const meetings = scope ? await scopeMeetings(scope) : [];
                const counts = M.dashboardCounts(meetings, now);
                const invitations = await myInvitations(caller);
                const next = sortUpcomingFirst(meetings.filter((m) => M.isUpcoming(m, now)), now)[0] || null;
                return {
                    ...counts,
                    // مؤشرات المحاضر تُحسب من هذه (Resolvers/MeetingMinutes.mjs).
                    __meetings: meetings,
                    pendingInvitations: invitations.filter((m) => isPendingInvitation(m, caller, now)).length,
                    canView: Boolean(scope),
                    canCreate: M.canCreateMeeting(caller),
                    canManageTypes: caller.kind === "club" && M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.edit) && !M.isScoped(caller),
                    nextMeeting: next,
                };
            } catch (error) { rethrow("meetingDashboard", error); }
        },

        myMeetingInvitations: async (obj, { pendingOnly }, context) => {
            try {
                const caller = await meetingCaller(context);
                const now = new Date();
                const list = await myInvitations(caller);
                return sortUpcomingFirst(pendingOnly ? list.filter((m) => isPendingInvitation(m, caller, now)) : list, now);
            } catch (error) { rethrow("myMeetingInvitations", error); }
        },

        meetingAccess: async (obj, args, context) => {
            try {
                const caller = await meetingCaller(context);
                if (caller.kind === "admin") return true;
                if (caller.kind !== "club" && caller.kind !== "team") return false;
                if (M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.view) || M.canCreateMeeting(caller)) return true;
                const mine = (person, user) => ({ [Op.or]: [{ [person]: caller.idPerson }, { [user]: caller.idUser }] });
                return Boolean(await MeetingParticipant.count({ where: { ...mine("id_person", "id_user"), invited_at: { [Op.ne]: null } } }))
                    || Boolean(await MeetingDecision.count({ where: { ...mine("id_person_responsible", "id_user_responsible"), issued_at: { [Op.ne]: null } } }));
            } catch (error) { rethrow("meetingAccess", error); }
        },

        meetingTypes: async (obj, { forCreate } = {}, context) => {
            try {
                const caller = await meetingCaller(context);
                const or = [{ id_club: null }];
                if (caller.idClub) or.push({ id_club: caller.idClub });
                const types = await MeetingType.findAll({
                    where: { [Op.or]: or, is_active: true },
                    order: [["sort_order", "ASC"], ["name", "ASC"]],
                });
                // «اجتماع جديد» لحسابٍ محدود: أنواع نطاقه، ونوع «اجتماع لجنة» إن كان في نطاقه لجنة.
                const scope = forCreate ? caller.meetingScope : null;
                if (!scope) return types;
                const committees = scope.allCommittees || scope.committees.size > 0;
                return types.filter((type) => (caller.committeeTypeIds.has(String(type.id)) ? committees : scope.types.has(String(type.id))));
            } catch (error) { rethrow("meetingTypes", error); }
        },

        meetingCommittees: async (obj, { forCreate } = {}, context) => {
            try {
                const caller = await meetingCaller(context);
                if (!caller.idClub) return [];
                const committees = await Committee.findAll({ where: { id_club: caller.idClub }, attributes: ["id", "name"], order: [["name", "ASC"]], raw: true });
                const scope = forCreate ? caller.meetingScope : null;
                if (!scope || scope.allCommittees) return committees;
                return committees.filter((committee) => scope.committees.has(String(committee.id)));
            } catch (error) { rethrow("meetingCommittees", error); }
        },

        meetingPeople: async (obj, args, context) => {
            try {
                const caller = await meetingCaller(context);
                if (caller.kind !== "club" && caller.kind !== "team") return [];
                const allowed = M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.add)
                    || M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.edit)
                    || await leadsAnyMeeting(caller);
                if (!allowed) throw refuse("ليست لديك صلاحية دعوة المشاركين");
                // الشخص الواحد سطرٌ واحد وإن كان في سجلّين (إدارة النادي وإدارة فريق): الأول بترتيب المصادر.
                const seen = new Set();
                const list = (await candidates(scopeOf(caller))).filter((c) => {
                    if (!c.id_person) return true;
                    if (seen.has(c.id_person)) return false;
                    seen.add(c.id_person);
                    return true;
                });
                return list.map((c) => ({
                    key: `${c.source}:${c.source_id}`, source: c.source, sourceLabel: M.SOURCE_LABELS[c.source] || c.source,
                    source_id: c.source_id, name: c.name, title: c.title || null, hasAccount: Boolean(c.id_user),
                }));
            } catch (error) { rethrow("meetingPeople", error); }
        },

        meetingFileLink: async (obj, { id }, context) => {
            try {
                // ملفٌّ حُذف من الاجتماع يبقى مفتوحاً من النسخة المعتمدة التي حملته: الأرشيف لا ينقص.
                const file = await MeetingFile.findByPk(id, { paranoid: false });
                // ملف القرار يُفتح من قراره (meetingDecisionFileLink): مستندات الإنجاز ليست لكل مدعوّ.
                if (!file || file.id_decision) throw refuse("الملف غير موجود", "NOT_FOUND");
                await viewable(context, file.id_meeting);
                if (file.deletedAt && !(await inApprovedMinutes(file))) throw refuse("الملف غير موجود", "NOT_FOUND");
                const link = signedFilePath(String(file.id));
                return { url: link.path, expiresIn: LINK_TTL_SECONDS };
            } catch (error) { rethrow("meetingFileLink", error); }
        },
    },

    Meeting: {
        team: async ({ id_team }, args, context) => (id_team ? context.loaders?.team?.load(id_team) ?? Team.findByPk(id_team) : null),
        club: async ({ id_club }) => (id_club ? Club.findByPk(id_club) : null),
        // المرفقات القديمة (عامة في /images) للسجلات السابقة وحدها.
        attachment: async ({ id }) => Attachment.findAll({ where: { id_meeting: id } }),

        reference: (meeting) => meeting.reference || null,
        isLegacy: (meeting) => M.isLegacyMeeting(meeting),
        ownerType: (meeting) => M.parseScopeKey(M.meetingScopeKey(meeting))?.type || null,
        meetingType: async (meeting, args, context) =>
            (meeting.id_meeting_type ? (await typesById(context)).get(String(meeting.id_meeting_type)) || null : null),
        committee: async ({ id_committee }) =>
            (id_committee ? Committee.findByPk(id_committee, { attributes: ["id", "name"], raw: true }) : null),
        meeting_date: (meeting) => M.effectiveDate(meeting),
        weekday: (meeting) => M.weekdayOf(M.effectiveDate(meeting)),
        start_time: (meeting) => M.normalizeTime(meeting.start_time),
        end_time: (meeting) => M.normalizeTime(meeting.end_time),
        modeLabel: (meeting) => M.meetingModeLabel(meeting.mode),
        notes: (meeting) => meeting.notes ?? meeting.description ?? null,
        status: (meeting) => M.effectiveStatus(meeting),
        statusLabel: (meeting) => M.meetingStatusLabel(M.effectiveStatus(meeting)),
        isUpcoming: (meeting) => M.isUpcoming(meeting),
        invitations_sent_at: (meeting) => M.muscatStamp(meeting.invitations_sent_at),

        participants: (meeting) => participantsFor(meeting),
        chairName: async (meeting) => (await participantsFor(meeting)).find((p) => p.role === "chair")?.name || null,
        secretaryName: async (meeting) => (await participantsFor(meeting)).find((p) => p.role === "secretary")?.name || null,
        attendance: async (meeting) => M.attendanceSummary(await participantsFor(meeting)),
        myParticipation: async (meeting, args, context) =>
            M.participantOf(await participantsFor(meeting), await meetingCaller(context)),

        agendaItems: async (meeting) => MeetingAgendaItem.findAll({
            where: { id_meeting: meeting.id }, order: [["sort_order", "ASC"], ["createdAt", "ASC"]],
        }),
        files: async (meeting) => MeetingFile.findAll({
            where: { id_meeting: meeting.id, id_agenda_item: null, id_decision: null }, order: [["createdAt", "ASC"]],
        }),
        permissions: async (meeting, args, context) => {
            const caller = await meetingCaller(context);
            const participants = await participantsFor(meeting);
            const lockReason = MM.meetingLockReason(await minutesOf(meeting));
            const mayEdit = M.canEditMeeting(meeting, caller, participants) && !M.isLegacyMeeting(meeting);
            const canEdit = mayEdit && !lockReason;
            const mine = M.participantOf(participants, caller);
            return {
                canEdit: canEdit || (M.isLegacyMeeting(meeting) && M.controlsMeeting(meeting, caller) && M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.edit)),
                canDelete: !M.deleteProblem(meeting, caller),
                canInvite: canEdit && !M.invitationProblem(meeting),
                canAttend: canEdit && !M.attendanceProblem(meeting, []),
                attendanceHint: M.attendanceHint(meeting, caller, participants),
                canRespond: Boolean(mine?.invited_at) && !M.responseProblem(meeting, mine, "accepted"),
                // لمن كان سيعدّل لولا القفل؛ والقارئ لا يعنيه.
                lockReason: mayEdit ? lockReason : null,
                // canCreateMinutes وminutesBlocker من هذا الاجتماع (Resolvers/MeetingMinutes.mjs).
                __meeting: meeting,
            };
        },
        // السجل لصاحب الاجتماع؛ والمدعوّ من خارجه لا يرى من فعل ماذا.
        log: async (meeting, args, context) => {
            const caller = await meetingCaller(context);
            if (caller.kind !== "admin" && !M.controlsMeeting(meeting, caller) && !M.canEditMeeting(meeting, caller, await participantsFor(meeting))) return [];
            return MeetingAuditLog.findAll({ where: { id_meeting: meeting.id }, order: [["createdAt", "DESC"]], limit: 200 });
        },
    },

    MeetingType: {
        isDefault: (type) => !type.id_club,
    },

    MeetingParticipant: {
        roleLabel: (p) => M.participantRoleLabel(p.role),
        sourceLabel: (p) => M.SOURCE_LABELS[p.source] || p.source,
        hasAccount: (p) => Boolean(p.id_user),
        isMe: async (p, args, context) => {
            const caller = await meetingCaller(context);
            return same(p.id_person, caller.idPerson) || same(p.id_user, caller.idUser);
        },
        responseLabel: (p) => M.responseLabel(p.response),
        attendanceLabel: (p) => M.attendanceLabel(p.attendance),
        check_in: (p) => M.normalizeTime(p.check_in),
        check_out: (p) => M.normalizeTime(p.check_out),
        invited_at: (p) => M.muscatStamp(p.invited_at),
        responded_at: (p) => M.muscatStamp(p.responded_at),
    },

    MeetingLogEntry: {
        createdAt: (entry) => M.muscatStamp(entry.createdAt),
    },

    MeetingAgendaItem: {
        updatedAt: (item) => M.muscatStamp(item.updatedAt),
        files: async (item) => MeetingFile.findAll({ where: { id_agenda_item: item.id }, order: [["createdAt", "ASC"]] }),
    },

    MeetingFile: {
        createdAt: (file) => M.muscatStamp(file.createdAt),
        isImage: (file) => isInlineType(file.file_name) && !/\.PDF$/i.test(file.file_name),
    },

    Mutation: {
        // ── القديم: سجلٌّ بموضوعٍ وأسماءٍ ووصف، محصورٌ الآن في نطاق المستدعي ──

        createMeeting: async (obj, { content }, context) => {
            try {
                const caller = await meetingCaller(context);
                if (!M.canCreateMeeting(caller)) throw refuse("ليست لديك صلاحية إضافة اجتماع");
                // السجلّ القديم بلا نوعٍ ولا لجنة: خارج كل نطاقٍ محدود.
                const outside = M.scopeProblem(caller, {});
                if (outside) throw refuse(outside, "OUT_OF_SCOPE");
                const scope = scopeOf(caller);
                const subject = text(content?.subject);
                if (!subject) throw refuse("اكتب موضوع الاجتماع", "INVALID_INPUT");
                const files = await readUploads(content?.attachment);
                const stored = await storeUploads(files);
                const meeting = await DB.transaction(async (transaction) => {
                    const row = await Meeting.create({
                        subject: subject.slice(0, 255),
                        names_attending: text(content?.names_attending).slice(0, 255) || "—",
                        description: orNull(content?.description)?.slice(0, 500) || null,
                        id_club: scope.type === "club" ? scope.id : null,
                        id_team: scope.type === "team" ? scope.id : null,
                        id_user_created: caller.idUser,
                    }, { transaction });
                    if (stored.length) await MeetingFile.bulkCreate(fileRows(stored, { idMeeting: row.id, idUser: caller.idUser }), { transaction });
                    return row;
                }).catch(async (error) => {
                    await Promise.all(stored.map((s) => removeStoredFile(s.file_name)));
                    throw error;
                });
                await audit(context, { meeting, action: "create", summary: `سجلّ «${subject}»` });
                return meeting;
            } catch (error) { rethrow("createMeeting", error); }
        },

        updateMeeting: async (obj, { id, content }, context) => {
            try {
                const { meeting, caller } = await viewable(context, id);
                if (!M.controlsMeeting(meeting, caller) || !M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.edit)) {
                    throw refuse("ليست لديك صلاحية تعديل هذا الاجتماع");
                }
                const locked = MM.meetingLockReason(await minutesOf(meeting));
                if (locked) throw refuse(locked, "MINUTES_LOCKED");
                const files = await readUploads(content?.attachment);
                const stored = await storeUploads(files);
                const changes = {};
                if (content?.subject !== undefined && text(content.subject)) changes.subject = text(content.subject).slice(0, 255);
                if (content?.names_attending !== undefined && M.isLegacyMeeting(meeting)) changes.names_attending = text(content.names_attending).slice(0, 255) || "—";
                if (content?.description !== undefined) changes.description = orNull(content.description)?.slice(0, 500) || null;
                await meeting.update({ ...changes, id_user_updated: caller.idUser });
                if (stored.length) await MeetingFile.bulkCreate(fileRows(stored, { idMeeting: meeting.id, idUser: caller.idUser }));
                await audit(context, { meeting, action: "update", summary: "تعديل السجل" });
                return { status: true };
            } catch (error) { rethrow("updateMeeting", error); }
        },

        deleteMeeting: async (obj, { id }, context) => {
            try {
                const { meeting, caller, participants } = await viewable(context, id);
                const problem = M.deleteProblem(meeting, caller);
                if (problem) throw refuse(problem);
                const wasUpcoming = M.isUpcoming(meeting) && meeting.invitations_sent_at;
                await meeting.destroy();
                await audit(context, { meeting, action: "delete", summary: `حذف «${meeting.subject}»` });
                if (wasUpcoming) {
                    await notifyParticipants(participants.filter((p) => p.invited_at), M.changeNotice(meeting, "cancelled"));
                }
                return { status: true };
            } catch (error) { rethrow("deleteMeeting", error); }
        },

        // ── نظام الاجتماعات ──

        scheduleMeeting: async (obj, { input, files: uploads, sendInvitations }, context) => {
            try {
                const caller = await meetingCaller(context);
                if (!M.canCreateMeeting(caller)) throw refuse("ليست لديك صلاحية إضافة اجتماع");
                const scope = scopeOf(caller);
                const data = normalizeInput(input);
                const participants = await resolveParticipants(scope, input?.participants);
                const problem = M.meetingInputProblem(data, participants, scope.type);
                if (problem) throw refuse(problem, "INVALID_INPUT");
                await assertType(data.id_meeting_type, scope);
                await assertCommittee(data.id_committee, scope);
                const outside = M.scopeProblem(caller, data);
                if (outside) throw refuse(outside, "OUT_OF_SCOPE");
                const files = await readUploads(uploads);
                const stored = await storeUploads(files);

                const scopeKey = M.scopeKeyOf(scope.type === "club" ? { idClub: scope.id } : { idTeam: scope.id });
                const year = M.meetingYear(data.meeting_date);
                const meeting = await DB.transaction(async (transaction) => {
                    const serial = await allocateSerial(DB, { kind: "meeting", scopeKey, year }, transaction);
                    const { title, ...fields } = data;
                    const row = await Meeting.create({
                        ...fields,
                        subject: title,
                        names_attending: M.legacyNamesAttending(participants),
                        reference: M.formatMeetingNumber(year, serial),
                        serial,
                        scope_key: scopeKey,
                        id_club: scope.type === "club" ? scope.id : null,
                        id_team: scope.type === "team" ? scope.id : null,
                        status: "scheduled",
                        id_user_created: caller.idUser,
                        id_user_updated: caller.idUser,
                    }, { transaction });
                    await MeetingParticipant.bulkCreate(participants.map((p) => ({ ...p, id_meeting: row.id })), { transaction });
                    if (stored.length) await MeetingFile.bulkCreate(fileRows(stored, { idMeeting: row.id, idUser: caller.idUser }), { transaction });
                    return row;
                }).catch(async (error) => {
                    await Promise.all(stored.map((s) => removeStoredFile(s.file_name)));
                    throw error;
                });

                await audit(context, {
                    meeting, action: "create",
                    summary: `إنشاء الاجتماع ${meeting.reference} — ${participants.length} مدعوّ`,
                });
                if (sendInvitations) await inviteParticipants(context, meeting);
                return meeting;
            } catch (error) { rethrow("scheduleMeeting", error); }
        },

        editMeeting: async (obj, { id, input, files: uploads }, context) => {
            try {
                const { meeting, caller } = await editable(context, id);
                if (M.isLegacyMeeting(meeting)) throw refuse("هذا سجلٌّ سابق — يُعدَّل موضوعه ووصفه فقط", "INVALID_INPUT");
                const blocked = M.editProblem(meeting);
                if (blocked) throw refuse(blocked, "INVALID_STATE");
                const scope = M.parseScopeKey(meeting.scope_key);
                const ownerScope = { ...scope, idClub: caller.idClub ? String(caller.idClub) : null };
                const data = normalizeInput(input);
                const participants = await resolveParticipants(ownerScope, input?.participants);
                const problem = M.meetingInputProblem(data, participants, scope.type);
                if (problem) throw refuse(problem, "INVALID_INPUT");
                if (!same(data.id_meeting_type, meeting.id_meeting_type)) await assertType(data.id_meeting_type, ownerScope);
                if (data.id_committee && !same(data.id_committee, meeting.id_committee)) await assertCommittee(data.id_committee, ownerScope);
                // لا يُنقل الاجتماع خارج نطاق من يعدّله.
                const outside = M.scopeProblem(caller, data);
                if (outside) throw refuse(outside, "OUT_OF_SCOPE");
                const files = await readUploads(uploads);
                const stored = await storeUploads(files);

                const changed = changedFields(meeting, { ...data, subject: data.title });
                const { added, removed } = await DB.transaction(async (transaction) => {
                    const { title, ...fields } = data;
                    await meeting.update({
                        ...fields,
                        subject: title,
                        names_attending: M.legacyNamesAttending(participants),
                        id_user_updated: caller.idUser,
                    }, { transaction });
                    const result = await syncParticipants(meeting, participants, transaction);
                    if (stored.length) await MeetingFile.bulkCreate(fileRows(stored, { idMeeting: meeting.id, idUser: caller.idUser }), { transaction });
                    return result;
                }).catch(async (error) => {
                    await Promise.all(stored.map((s) => removeStoredFile(s.file_name)));
                    throw error;
                });
                meeting.__participants = undefined;

                const parts = [];
                if (changed.length) parts.push(`تعديل: ${changed.join("، ")}`);
                if (added.length) parts.push(`إضافة ${added.length} مدعوّ`);
                if (removed.length) parts.push(`حذف ${removed.length} مدعوّ`);
                if (stored.length) parts.push(`${stored.length} مرفق`);
                await audit(context, { meeting, action: "update", summary: parts.join(" — ") || "حفظ بلا تغيير", details: { changed } });

                // الدعوات أُرسلت من قبل: المضاف الجديد يُدعى الآن، ومن دُعي يُبلَّغ بتغيّر الموعد أو المكان.
                if (meeting.invitations_sent_at) {
                    const timeChanged = changed.some((field) => TIME_FIELDS.includes(field));
                    if (timeChanged) {
                        const invited = (await participantsFor(meeting)).filter((p) => p.invited_at);
                        await notifyParticipants(invited, `تعديل موعد أو مكان الاجتماع: ${M.invitationNotice(meeting)}`.slice(0, 255));
                    }
                    if (added.length) await inviteParticipants(context, meeting);
                }
                return meeting;
            } catch (error) { rethrow("editMeeting", error); }
        },

        setMeetingStatus: async (obj, { id, status, reason }, context) => {
            try {
                const { meeting, caller, participants } = await editable(context, id);
                const hasAttendance = participants.some((p) => p.attendance);
                const problem = M.statusChangeProblem(meeting, status, { hasAttendance, reason });
                if (problem) throw refuse(problem, "INVALID_STATE");
                const previous = M.effectiveStatus(meeting);
                if (previous === status) return meeting;
                if (await minutesOf(meeting)) throw refuse("لهذا الاجتماع محضر — احذف مسودته قبل تغيير حالة الاجتماع", "INVALID_STATE");
                if (await MeetingDecision.count({ where: { id_meeting: meeting.id } })) {
                    throw refuse("سُجّلت لهذا الاجتماع قرارات — احذفها قبل تغيير حالة الاجتماع", "INVALID_STATE");
                }
                await meeting.update({
                    status,
                    status_reason: status === "cancelled" || status === "postponed" ? text(reason) : null,
                    id_user_updated: caller.idUser,
                });
                await audit(context, {
                    meeting, action: "status",
                    summary: `${M.meetingStatusLabel(previous)} ← ${M.meetingStatusLabel(status)}${text(reason) ? `: ${text(reason)}` : ""}`,
                });
                if (meeting.invitations_sent_at && status !== "held") {
                    await notifyParticipants(participants.filter((p) => p.invited_at), M.changeNotice(meeting, status));
                }
                return meeting;
            } catch (error) { rethrow("setMeetingStatus", error); }
        },

        sendMeetingInvitations: async (obj, { id }, context) => {
            try {
                const { meeting, participants } = await editable(context, id);
                const problem = M.invitationProblem(meeting);
                if (problem) throw refuse(problem, "INVALID_STATE");
                if (!participants.length) throw refuse("لا مدعوّين في هذا الاجتماع", "INVALID_STATE");
                const result = await inviteParticipants(context, meeting);
                return { ...result, meeting };
            } catch (error) { rethrow("sendMeetingInvitations", error); }
        },

        respondMeetingInvitation: async (obj, { idParticipant, response, note }, context) => {
            try {
                const participant = await MeetingParticipant.findByPk(idParticipant);
                if (!participant) throw refuse("الدعوة غير موجودة", "NOT_FOUND");
                const { meeting, caller, participants } = await viewable(context, participant.id_meeting);
                const canEdit = M.canEditMeeting(meeting, caller, participants);
                if (!M.canRespond(participant, caller, { canEdit })) throw refuse("هذه الدعوة ليست لك");
                const problem = M.responseProblem(meeting, participant, response, note);
                if (problem) throw refuse(problem, "INVALID_STATE");
                const self = same(participant.id_person, caller.idPerson) || same(participant.id_user, caller.idUser);
                await participant.update({
                    response, response_note: orNull(note), responded_at: new Date(), id_user_responded: caller.idUser,
                });
                await audit(context, {
                    meeting, entityType: "participant", entityId: participant.id, action: "respond",
                    summary: `${participant.name}: ${M.responseLabel(response)}${self ? "" : " (سجّله المنظّم)"}${text(note) ? ` — ${text(note)}` : ""}`,
                });
                if (self) await notifyOwner(meeting, M.responseNotice(meeting, participant), { except: exceptOf(caller) });
                return participant;
            } catch (error) { rethrow("respondMeetingInvitation", error); }
        },

        recordMeetingAttendance: async (obj, { id, entries }, context) => {
            try {
                const { meeting, caller, participants } = await editable(context, id);
                const problem = M.attendanceProblem(meeting, entries);
                if (problem) throw refuse(problem, "INVALID_STATE");
                const byId = new Map(participants.map((p) => [String(p.id), p]));
                for (const entry of entries) {
                    if (!byId.has(String(entry.idParticipant))) throw refuse("مشاركٌ ليس من هذا الاجتماع", "INVALID_INPUT");
                }
                const now = new Date();
                await DB.transaction(async (transaction) => {
                    for (const entry of entries) {
                        const present = entry.attendance === "present";
                        await byId.get(String(entry.idParticipant)).update({
                            attendance: entry.attendance || null,
                            check_in: present ? M.normalizeTime(entry.check_in) : null,
                            check_out: present ? M.normalizeTime(entry.check_out) : null,
                            attendance_note: orNull(entry.note),
                            attendance_at: now,
                            id_user_attendance: caller.idUser,
                        }, { transaction });
                    }
                    // من سُجّل حاضراً فقد انعقد الاجتماع.
                    const status = M.effectiveStatus(meeting);
                    if ((status === "scheduled" || status === "postponed") && entries.some((e) => e.attendance === "present")) {
                        await meeting.update({ status: "held", status_reason: null, id_user_updated: caller.idUser }, { transaction });
                    }
                });
                const summary = M.attendanceSummary(participants);
                await audit(context, {
                    meeting, action: "attendance",
                    summary: `الحضور: ${summary.present} حاضر، ${summary.absent} غائب، ${summary.excused} معتذر`,
                });
                return meeting;
            } catch (error) { rethrow("recordMeetingAttendance", error); }
        },

        saveMeetingAgendaItem: async (obj, { idMeeting, id, input, files: uploads }, context) => {
            try {
                const { meeting, caller } = await editable(context, idMeeting);
                if (M.isLegacyMeeting(meeting)) throw refuse("هذا سجلٌّ سابق بلا جدول أعمال", "INVALID_STATE");
                const blocked = M.editProblem(meeting);
                if (blocked) throw refuse(blocked, "INVALID_STATE");
                const count = await MeetingAgendaItem.count({ where: { id_meeting: meeting.id } });
                const problem = M.agendaItemProblem(input, count, { isNew: !id });
                if (problem) throw refuse(problem, "INVALID_INPUT");
                const existing = id ? await MeetingAgendaItem.findOne({ where: { id, id_meeting: meeting.id } }) : null;
                if (id && !existing) throw refuse("البند غير موجود", "NOT_FOUND");
                const files = await readUploads(uploads);
                const stored = await storeUploads(files);
                const values = { title: text(input.title), description: orNull(input.description), discussion: orNull(input.discussion), id_user_updated: caller.idUser };
                const item = await DB.transaction(async (transaction) => {
                    let row = existing;
                    if (row) await row.update(values, { transaction });
                    else {
                        const last = await MeetingAgendaItem.max("sort_order", { where: { id_meeting: meeting.id }, transaction });
                        row = await MeetingAgendaItem.create({
                            ...values, id_meeting: meeting.id, sort_order: (Number(last) || 0) + 1, id_user_created: caller.idUser,
                        }, { transaction });
                    }
                    if (stored.length) {
                        await MeetingFile.bulkCreate(fileRows(stored, { idMeeting: meeting.id, idAgendaItem: row.id, idUser: caller.idUser }), { transaction });
                    }
                    return row;
                }).catch(async (error) => {
                    await Promise.all(stored.map((s) => removeStoredFile(s.file_name)));
                    throw error;
                });
                await audit(context, {
                    meeting, entityType: "agenda_item", entityId: item.id, action: existing ? "agenda_update" : "agenda_add",
                    summary: `${existing ? "تعديل" : "إضافة"} البند «${item.title}»${stored.length ? ` (${stored.length} مرفق)` : ""}`,
                });
                return item;
            } catch (error) { rethrow("saveMeetingAgendaItem", error); }
        },

        deleteMeetingAgendaItem: async (obj, { id }, context) => {
            try {
                const item = await MeetingAgendaItem.findByPk(id);
                if (!item) throw refuse("البند غير موجود", "NOT_FOUND");
                const { meeting } = await editable(context, item.id_meeting);
                const blocked = M.editProblem(meeting);
                if (blocked) throw refuse(blocked, "INVALID_STATE");
                await DB.transaction(async (transaction) => {
                    await MeetingFile.destroy({ where: { id_agenda_item: item.id }, transaction });
                    // القرار يبقى، بلا بند.
                    await MeetingDecision.update({ id_agenda_item: null }, { where: { id_agenda_item: item.id }, transaction });
                    await item.destroy({ transaction });
                });
                await audit(context, { meeting, entityType: "agenda_item", entityId: item.id, action: "agenda_delete", summary: `حذف البند «${item.title}»` });
                return true;
            } catch (error) { rethrow("deleteMeetingAgendaItem", error); }
        },

        reorderMeetingAgenda: async (obj, { idMeeting, ids }, context) => {
            try {
                const { meeting } = await editable(context, idMeeting);
                const blocked = M.editProblem(meeting);
                if (blocked) throw refuse(blocked, "INVALID_STATE");
                const items = await MeetingAgendaItem.findAll({ where: { id_meeting: meeting.id } });
                const problem = M.reorderProblem(items.map((item) => item.id), ids);
                if (problem) throw refuse(problem, "INVALID_INPUT");
                const byId = new Map(items.map((item) => [String(item.id), item]));
                await DB.transaction(async (transaction) => {
                    for (const [index, itemId] of ids.entries()) {
                        await byId.get(String(itemId)).update({ sort_order: index + 1 }, { transaction });
                    }
                });
                await audit(context, { meeting, entityType: "agenda_item", action: "agenda_reorder", summary: "إعادة ترتيب جدول الأعمال" });
                return ids.map((itemId) => byId.get(String(itemId)));
            } catch (error) { rethrow("reorderMeetingAgenda", error); }
        },

        addMeetingFiles: async (obj, { idMeeting, idAgendaItem, files: uploads }, context) => {
            try {
                const { meeting, caller } = await editable(context, idMeeting);
                if (idAgendaItem) {
                    const item = await MeetingAgendaItem.findOne({ where: { id: idAgendaItem, id_meeting: meeting.id } });
                    if (!item) throw refuse("البند ليس من هذا الاجتماع", "INVALID_INPUT");
                }
                const files = await readUploads(uploads);
                if (!files.length) throw refuse("اختر ملفاً", "INVALID_INPUT");
                const stored = await storeUploads(files);
                const rows = await MeetingFile.bulkCreate(fileRows(stored, { idMeeting: meeting.id, idAgendaItem: idAgendaItem || null, idUser: caller.idUser }))
                    .catch(async (error) => {
                        await Promise.all(stored.map((s) => removeStoredFile(s.file_name)));
                        throw error;
                    });
                await audit(context, { meeting, entityType: "file", action: "file_add", summary: `إرفاق: ${stored.map((s) => s.label).join("، ")}` });
                return rows;
            } catch (error) { rethrow("addMeetingFiles", error); }
        },

        deleteMeetingFile: async (obj, { id }, context) => {
            try {
                const file = await MeetingFile.findByPk(id);
                if (!file || file.id_decision) throw refuse("الملف غير موجود", "NOT_FOUND");
                const { meeting } = await editable(context, file.id_meeting);
                // يبقى الملف في المجلد الخاص: الحذف من الاجتماع، والأثر في السجل.
                await file.destroy();
                await audit(context, { meeting, entityType: "file", entityId: file.id, action: "file_delete", summary: `حذف المرفق «${file.label || file.file_name}»` });
                return true;
            } catch (error) { rethrow("deleteMeetingFile", error); }
        },

        saveMeetingType: async (obj, { id, name }, context) => {
            try {
                const caller = await meetingCaller(context);
                if (caller.kind !== "club" || !M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.edit) || M.isScoped(caller)) {
                    throw refuse("أنواع الاجتماعات يديرها مدير النادي أو من له صلاحية التعديل");
                }
                const existing = id ? await MeetingType.findByPk(id) : null;
                if (id && (!existing || !same(existing.id_club, caller.idClub))) throw refuse("النوع ليس من أنواع ناديك");
                const others = await MeetingType.findAll({
                    where: { [Op.or]: [{ id_club: null }, { id_club: caller.idClub }], is_active: true, ...(id ? { id: { [Op.ne]: id } } : {}) },
                    attributes: ["name"], raw: true,
                });
                const problem = M.meetingTypeProblem(name, others.map((row) => row.name));
                if (problem) throw refuse(problem, "INVALID_INPUT");
                const type = existing
                    ? await existing.update({ name: text(name) })
                    : await MeetingType.create({ id_club: caller.idClub, name: text(name), sort_order: 100 });
                context.__meetingTypes = undefined;
                await audit(context, {
                    meeting: { scope_key: `club:${caller.idClub}` }, entityType: "meeting_type", entityId: type.id,
                    action: existing ? "type_update" : "type_add", summary: `نوع الاجتماع «${type.name}»`,
                });
                return type;
            } catch (error) { rethrow("saveMeetingType", error); }
        },

        // النوع يُعطَّل ولا يُحذف: الاجتماعات التي حملته تبقى تحمل اسمه.
        deleteMeetingType: async (obj, { id }, context) => {
            try {
                const caller = await meetingCaller(context);
                if (caller.kind !== "club" || !M.hasMeetingPermission(caller, M.MEETING_PERMISSIONS.edit) || M.isScoped(caller)) {
                    throw refuse("أنواع الاجتماعات يديرها مدير النادي أو من له صلاحية التعديل");
                }
                const type = await MeetingType.findByPk(id);
                if (!type || !same(type.id_club, caller.idClub)) throw refuse("النوع ليس من أنواع ناديك");
                await type.update({ is_active: false });
                await audit(context, {
                    meeting: { scope_key: `club:${caller.idClub}` }, entityType: "meeting_type", entityId: type.id,
                    action: "type_delete", summary: `إيقاف نوع الاجتماع «${type.name}»`,
                });
                return true;
            } catch (error) { rethrow("deleteMeetingType", error); }
        },
    },
};
