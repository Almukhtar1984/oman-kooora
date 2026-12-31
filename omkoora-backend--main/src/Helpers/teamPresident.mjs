// رئيس الفريق: من هو، وما اسمه — مصدرٌ واحد لكل ما يعرضه (العميل، 2026-12-31).
//
// «في صفحة الفريق يطلع الرئيس الأولي، ونحن مغيرينه من الشهر الماضي». رئيسية الفريق كانت
// تعرض teams.manager_name، نصّاً يُكتب يوم إنشاء الفريق ولا يتغيّر بعده. وصفحة الفريق عند
// النادي تعرض Team.admin، وكان أوّل حسابٍ يجده findOne بلا ترتيب — وقد يكون حساباً فرعياً
// من «الصلاحيات».
//
// والرئيس هنا صاحب حساب رأس الفريق الحيّ (TEAM_HEADS في accessScope.mjs):
//
//   1. حسابٌ صفة صاحبه «رئيس» — يعيّنه النادي (setMemberRole).
//   2. الحساب الأساسي الذي يُنشأ مع الفريق (classification «manager»).
//   3. وفريقٌ قديم لم يعرف صفة الرأس قطّ (أُنشئ حسابه قبل «manager» فحمل صفته في المجلس):
//      أقدم حسابٍ فيه، وهو الذي أُنشئ معه. أمّا فريقٌ كان له رأسٌ ثم حُذف، فما بقي فيه
//      حساباتٌ فرعية، ولا يُعرض صاحب أيٍّ منها رئيساً.
//   ولا حساب: teams.manager_name كما كُتب.
//
// والمحذوف لا يُحسب: لا الحساب ولا سطر العضوية ولا الشخص. وفي الرتبة الواحدة أحدث تعيين
// (سطر العضوية الأحدث تعديلاً)؛ وفي الفرق القديمة الأقدم إنشاءً.
//
// قراءةٌ فقط: لا يُكتب شيء في قاعدة البيانات.

import { Members, Person, User } from "../Models/index.mjs";
import { TEAM } from "./accessScope.mjs";

const HEAD_RANK = { "رئيس": 0, manager: 1 };
const LEGACY_RANK = 2;

/** رتبة الصفة: 0 رئيس، 1 الحساب الأساسي، 2 غيرهما. */
export const headRank = (classification) => {
    const value = String(classification ?? "").trim();
    return HEAD_RANK[value] ?? HEAD_RANK[value.toLowerCase()] ?? LEGACY_RANK;
};

const time = (value) => {
    const at = value ? new Date(value).getTime() : NaN;
    return Number.isNaN(at) ? 0 : at;
};

/**
 * يختار حساب رأس الفريق من حسابات الفريق. قرارٌ محض.
 *
 * @param {Array<{user: object, member: object}>} accounts حسابات الفريق الحيّة وسطر عضوية كلٍّ منها فيه
 * @param {boolean} [options.hadHead] هل عرف الفريق سطر عضويةٍ بصفة رأس، حيّاً أو محذوفاً؟
 * @returns {{user: object, member: object}|null}
 */
export const pickTeamHead = (accounts = [], { hadHead = false } = {}) => {
    const live = accounts.filter((one) => one?.user && one?.member);
    if (!live.length) return null;
    const best = Math.min(...live.map(({ member }) => headRank(member.classification)));
    if (best === LEGACY_RANK && hadHead) return null;
    const ranked = live.filter(({ member }) => headRank(member.classification) === best);
    const sorted = best === LEGACY_RANK
        ? ranked.sort((a, b) => time(a.user.createdAt) - time(b.user.createdAt))
        : ranked.sort((a, b) => time(b.member.updatedAt) - time(a.member.updatedAt)
            || time(b.user.createdAt) - time(a.user.createdAt));
    return sorted[0];
};

/** الاسم الكامل كما يُكتب في اللوحتين. */
export const personName = (person) =>
    [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
        .map((part) => String(part ?? "").trim()).filter(Boolean).join(" ");

/** اسم الرئيس: صاحب حساب الرأس، وإلا manager_name، وإلا null. */
export const presidentNameOf = ({ person, managerName } = {}) =>
    personName(person) || String(managerName ?? "").trim() || null;

/**
 * حساب رأس الفريق وشخصه، أو null.
 *
 * @param {object} [context] سياق الطلب: يُحفظ فيه الجواب، فيسأل admin وpresident_name مرةً واحدة.
 * @returns {Promise<{user: object, person: object, member: object}|null>}
 */
export const teamHeadAccount = async (idTeam, context) => {
    if (!idTeam) return null;
    const cache = context ? (context.__teamHead ||= new Map()) : null;
    const key = String(idTeam);
    if (cache?.has(key)) return cache.get(key);

    const found = (async () => {
        const everyRow = await Members.findAll({
            where: { id_team: idTeam }, paranoid: false,
            attributes: ["id", "id_person", "classification", "updatedAt", "deletedAt"],
        });
        const hadHead = everyRow.some((row) => headRank(row.classification) < LEGACY_RANK);
        const members = everyRow.filter((row) => !row.deletedAt);
        const ids = [...new Set(members.map((row) => row.id_person).filter(Boolean))];
        if (!ids.length) return null;
        const [users, persons] = await Promise.all([
            User.findAll({ where: { id_person: ids, role: TEAM } }),
            Person.findAll({ where: { id: ids } }),
        ]);
        const personOf = new Map(persons.map((row) => [String(row.id), row]));
        const memberOf = new Map();
        for (const row of members) {
            const at = String(row.id_person);
            // سطرا عضوية للشخص في الفريق نفسه: الأعلى رتبة.
            if (!memberOf.has(at) || headRank(row.classification) < headRank(memberOf.get(at).classification)) memberOf.set(at, row);
        }
        const head = pickTeamHead(users
            .filter((user) => personOf.has(String(user.id_person)))
            .map((user) => ({ user, member: memberOf.get(String(user.id_person)) })), { hadHead });
        return head ? { ...head, person: personOf.get(String(head.user.id_person)) } : null;
    })();
    cache?.set(key, found);
    return found;
};

/** اسم رئيس الفريق: صاحب حساب الرأس، وإلا teams.manager_name. */
export const teamPresidentName = async (team, context) => {
    if (!team) return null;
    const head = await teamHeadAccount(team.id, context);
    return presidentNameOf({ person: head?.person, managerName: team.manager_name });
};
