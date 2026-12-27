// إشعارات الاجتماعات لمن يرى الاجتماع وحده (وثيقة الاجتماعات، القسم 15: «مع مراعاة صلاحيات
// المستخدمين»، 2026-12-28).
//
// كان «إشعار صاحب الاجتماع» يُكتب في موجز النادي أو الفريق العام (id_club / id_team)، وكل
// حسابات النادي تقرؤه — ومنها من لا صلاحية له في الاجتماعات، أو مقيَّدٌ بلجنةٍ أخرى. فصار
// يُرسل لكل حسابٍ يرى ذلك الاجتماع بعينه (id_user): يظهر في جرس لوحته (allNotificationUser
// تدمجه اللوحتان مع موجزهما)، ويصله فوراً إن كانت لوحته مفتوحة (sendToUser).
//
// ولا يضيع: إن لم يوجد حسابٌ مؤهَّل فإلى منشئ الاجتماع. ولا يتكرر: من أُبلغ في الحدث نفسه
// (المدعوّ، ورئيس الاجتماع، والفاعل) يُستثنى.

import { ClubManagement, MeetingType, Members, Notification, Permission, User } from "../Models/index.mjs";
import * as M from "./meetings.mjs";
import { getSocketServerInstance } from "../Socket/index.mjs";

const CLUB_HEAD_ROLE = "1";
const TEAM_HEAD = "رئيس";

/** يدفع الإشعار إلى لوحات الحساب المفتوحة الآن. لا خادم socket (الاختبارات): يبقى في الجرس. */
export const pushToUser = async (idUser, notification) => {
    if (!idUser) return;
    try {
        await getSocketServerInstance()?.sendToUser?.(String(idUser), notification);
    } catch { /* الإشعار محفوظ، ويُقرأ من الجرس */ }
};

/** إشعارٌ لحسابٍ واحد: يُحفظ ويُدفع. */
export const notifyUser = async (idUser, body) => {
    if (!idUser) return null;
    const notification = await Notification.create({ body, id_user: String(idUser) });
    await pushToUser(idUser, notification);
    return notification;
};

/** معرّفات نوع «اجتماع لجنة» — اجتماعه يطابق بلجنته لا بنوعه. */
const committeeTypes = async () => new Set((await MeetingType.findAll({
    where: { code: "committee" }, attributes: ["id"], paranoid: false, raw: true,
})).map((row) => String(row.id)));

/**
 * حسابات نادٍ أو فريق بما يحدّد وصولها إلى الاجتماعات: رأسٌ، ورموز، ونطاق.
 * @param {{type:"club"|"team", id:string}} scope
 */
export const ownerAccounts = async (scope) => {
    if (!scope?.id) return [];
    const club = scope.type === "club";
    const people = club
        ? await ClubManagement.findAll({ where: { id_club: scope.id }, attributes: ["id_person", "role"], raw: true })
        : await Members.findAll({ where: { id_team: scope.id }, attributes: ["id_person", "classification"], raw: true });
    const heads = new Set(people.filter((row) => (club ? String(row.role) === CLUB_HEAD_ROLE : row.classification === TEAM_HEAD))
        .map((row) => String(row.id_person)));
    const persons = [...new Set(people.map((row) => row.id_person).filter(Boolean).map(String))];
    if (!persons.length) return [];
    const users = await User.findAll({ where: { id_person: persons, role: club ? "2" : "3" }, attributes: ["id", "id_person"], raw: true });
    if (!users.length) return [];
    const permissions = await Permission.findAll({
        where: { id_user: users.map((user) => user.id) }, attributes: ["id_user", "meeting", "meeting_scope"], raw: true,
    });
    const byUser = new Map(permissions.map((row) => [String(row.id_user), row]));
    return users.map((user) => {
        const isHead = heads.has(String(user.id_person));
        const permission = byUser.get(String(user.id));
        return {
            idUser: String(user.id), idPerson: user.id_person ? String(user.id_person) : null, isHead,
            codes: M.permissionCodes(permission?.meeting),
            meetingScope: isHead ? null : M.parseMeetingScope(permission?.meeting_scope),
        };
    });
};

/** هل يرى الحساب هذا الاجتماع من باب صلاحياته (لا من دعوته)؟ */
const seesByCode = (meeting, account, committeeTypeIds) => account.isHead || (
    M.hasMeetingPermission({ kind: "club", isHead: false, codes: account.codes }, M.MEETING_PERMISSIONS.view)
    && M.meetingInScope(meeting, account.meetingScope, committeeTypeIds));

/** من أُبلغ في الحدث نفسه: أشخاصٌ ({id_user, id_person}) أو معرّفات. */
export const exceptOf = (...groups) => groups.flat().flatMap((one) => {
    if (!one) return [];
    if (typeof one !== "object") return [String(one)];
    return [one.id_user, one.id_person, one.idUser, one.idPerson].filter(Boolean).map(String);
});

/**
 * يُبلغ حسابات نطاقٍ (نادٍ أو فريق) التي ترى هذا الاجتماع: رأسه، ومن له «عرض» في نطاقه.
 * fallbackUser: من يُبلَّغ إن لم يوجد حسابٌ مؤهَّل.
 * @returns {Promise<number>} كم حساباً أُبلغ
 */
export const notifyAccountsOf = async (scope, meeting, body, { except = [], fallbackUser = null } = {}) => {
    try {
        const skip = new Set(exceptOf(except));
        const accounts = await ownerAccounts(scope);
        const types = accounts.some((account) => account.meetingScope) ? await committeeTypes() : new Set();
        let targets = accounts.filter((account) => seesByCode(meeting, account, types)).map((account) => ({ id_user: account.idUser, id_person: account.idPerson }));
        if (!targets.length && fallbackUser) targets = [{ id_user: String(fallbackUser), id_person: null }];
        const seen = new Set();
        let sent = 0;
        for (const target of targets) {
            if (seen.has(target.id_user) || skip.has(target.id_user) || (target.id_person && skip.has(target.id_person))) continue;
            seen.add(target.id_user);
            await notifyUser(target.id_user, body);
            sent += 1;
        }
        return sent;
    } catch (error) {
        console.error("meetingNotify:", error?.message || error);
        return 0;
    }
};

/** إشعارٌ لمن يرى الاجتماع من حسابات صاحبه — وإلا فلمنشئه. */
export const notifyMeetingViewers = (meeting, body, { except = [] } = {}) =>
    notifyAccountsOf(M.parseScopeKey(M.meetingScopeKey(meeting)), meeting, body, { except, fallbackUser: meeting?.id_user_created || null });
