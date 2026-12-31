// رئيس الفريق: من هو، وما اسمه — مصدرٌ واحد لكل ما يعرضه (العميل، 2026-12-31).
//
// «في صفحة الفريق يطلع الرئيس الأولي، ونحن مغيرينه من الشهر الماضي». رئيسية الفريق كانت
// تعرض teams.manager_name، نصّاً يُكتب يوم إنشاء الفريق ولا يتغيّر بعده. وصفحة الفريق عند
// النادي تعرض Team.admin، وكان أوّل حسابٍ يجده findOne بلا ترتيب — وقد يكون حساباً فرعياً
// من «الصلاحيات».
//
// سؤالان منفصلان:
//
// حساب رأس الفريق (Team.admin) — الحساب الحيّ بالرتبة (TEAM_HEADS في accessScope.mjs):
//   1. حسابٌ صفة صاحبه «رئيس» — يعيّنه النادي (setMemberRole).
//   2. الحساب الأساسي الذي يُنشأ مع الفريق (classification «manager»).
//   3. وفريقٌ قديم لم يعرف صفة الرأس قطّ (أُنشئ حسابه قبل «manager» فحمل صفته في المجلس):
//      أقدم حسابٍ فيه، وهو الذي أُنشئ معه. أمّا فريقٌ كان له رأسٌ ثم حُذف، فما بقي فيه
//      حساباتٌ فرعية، ولا يُعدّ أيٌّ منها رأساً.
//   وفي رتبتي «رئيس» والأساسي: صاحب «اسم الإنسان» أولاً (isHumanName)، ثم أحدث تعيين (سطر
//   العضوية الأحدث تعديلاً). وفي الفرق القديمة الأقدم إنشاءً وحده: كل حساباتها في رتبةٍ واحدة،
//   والأقدم هو الأساسي — وتقديم اسم الإنسان هناك يرفع حساباً فرعياً.
//
// اسم الرئيس المعروض (Team.president_name) — أوّل «اسم إنسان» يوجد بهذا الترتيب:
//   1. صاحب حسابٍ صفته «رئيس».
//   2. عضوٌ حيّ صفته «رئيس» بلا حساب، الأحدث تعديلاً: النادي سمّاه رئيساً.
//   3. صاحب الحساب الأساسي، ثم الحساب القديم (رأس الفريق القديم نفسه، لا حساباته الفرعية).
//   4. teams.manager_name.
//   5. وإن لم يوجد اسم إنسان: اسم صاحب حساب الرأس إن لم يكن فارغاً، وإلا manager_name — فلا
//      يصير السطر فارغاً لفريقٍ يعرض شيئاً.
// فكثيرٌ من حسابات الفرق شخصه مسمّى باسم الفريق («فريق … الثقافي»)، لا باسم من يرأسه.
//
// والمحذوف لا يُحسب: لا الحساب ولا سطر العضوية ولا الشخص. قراءةٌ فقط: لا يُكتب شيء.

import { Members, Person, Team, User } from "../Models/index.mjs";
import { TEAM } from "./accessScope.mjs";

const HEAD_RANK = { "رئيس": 0, manager: 1 };
const PRESIDENT = 0, MANAGER = 1, LEGACY_RANK = 2;

/** رتبة الصفة: 0 رئيس، 1 الحساب الأساسي، 2 غيرهما. */
export const headRank = (classification) => {
    const value = String(classification ?? "").trim();
    return HEAD_RANK[value] ?? HEAD_RANK[value.toLowerCase()] ?? LEGACY_RANK;
};

const time = (value) => {
    const at = value ? new Date(value).getTime() : NaN;
    return Number.isNaN(at) ? 0 : at;
};

/** الاسم كما يُعرض: مسافاته موحّدة. */
const squash = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

// للمقارنة وحدها: المسافات موحّدة، وبلا تشكيلٍ ولا تطويل — «نادٍ» و«ناد» و«فـريق» سواء.
const plain = (text) => String(text ?? "")
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * هل هذا اسم إنسان؟ — غير فارغ، ولا تبدأ كلمته الأولى بـ«فريق»، ولا هي «نادي» أو «نادٍ»، ولا
 * يساوي اسم الفريق. قرارٌ محض.
 *
 * «نادي» كلمةً تامّة لا بادئة: «نادية» و«نادر» اسمان.
 */
export const isHumanName = (name, teamName = null) => {
    const value = plain(name);
    if (!value) return false;
    const first = value.split(" ")[0];
    if (first.startsWith("فريق") || first === "نادي" || first === "ناد") return false;
    return !(teamName && value === plain(teamName));
};

/** الاسم الكامل كما يُكتب في اللوحتين. */
export const personName = (person) =>
    [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
        .map((part) => String(part ?? "").trim()).filter(Boolean).join(" ");

const newestFirst = (a, b) => time(b.member.updatedAt) - time(a.member.updatedAt)
    || time(b.user?.createdAt) - time(a.user?.createdAt);
const oldestAccountFirst = (a, b) => time(a.user.createdAt) - time(b.user.createdAt);

/**
 * يختار حساب رأس الفريق من حسابات الفريق. قرارٌ محض.
 *
 * @param {Array<{user: object, member: object, name?: string}>} accounts حسابات الفريق الحيّة،
 *        وسطر عضوية كلٍّ منها فيه، واسم صاحبه
 * @param {boolean} [options.hadHead] هل عرف الفريق سطر عضويةٍ بصفة رأس، حيّاً أو محذوفاً؟
 * @param {string}  [options.teamName] ليُعرف الحساب المسمّى باسم الفريق
 * @returns {{user: object, member: object, name?: string}|null}
 */
export const pickTeamHead = (accounts = [], { hadHead = false, teamName = null } = {}) => {
    const live = accounts.filter((one) => one?.user && one?.member);
    if (!live.length) return null;
    const best = Math.min(...live.map(({ member }) => headRank(member.classification)));
    if (best === LEGACY_RANK && hadHead) return null;
    const ranked = live.filter(({ member }) => headRank(member.classification) === best);
    if (best === LEGACY_RANK) return ranked.sort(oldestAccountFirst)[0];
    const human = (one) => (isHumanName(one.name, teamName) ? 0 : 1);
    return ranked.sort((a, b) => human(a) - human(b) || newestFirst(a, b))[0];
};

/**
 * اسم الرئيس المعروض ومصدره. قرارٌ محض.
 *
 * @param {object} input
 * @param {Array<{user, member, name}>} input.accounts حسابات الفريق الحيّة
 * @param {Array<{member, name}>}       input.members  أعضاؤه الأحياء بلا حساب
 * @param {string} input.managerName  teams.manager_name
 * @param {string} input.teamName
 * @param {boolean} input.hadHead
 * @returns {{name: string|null, source: "admin"|"account"|"member"|"manager_name"|null}}
 *   admin: صاحب حساب الرأس نفسه؛ account: صاحب حسابٍ آخر في الفريق؛ member: عضوٌ بلا حساب.
 */
export const presidentOf = ({ accounts = [], members = [], managerName = null, teamName = null, hadHead = false } = {}) => {
    const live = accounts.filter((one) => one?.user && one?.member);
    const head = pickTeamHead(live, { hadHead, teamName });
    const human = (one) => isHumanName(one.name, teamName);
    const fromAccount = (one) => ({
        name: squash(one.name), source: head && String(one.user.id) === String(head.user.id) ? "admin" : "account",
    });
    const ofRank = (list, rank, order) => list.filter(({ member }) => headRank(member.classification) === rank).sort(order);

    const president = ofRank(live, PRESIDENT, newestFirst).find(human);
    if (president) return fromAccount(president);
    const member = ofRank(members.filter((one) => one?.member), PRESIDENT, newestFirst).find(human);
    if (member) return { name: squash(member.name), source: "member" };
    const legacy = head && headRank(head.member.classification) === LEGACY_RANK ? head : null;
    const manager = ofRank(live, MANAGER, newestFirst).find(human) || (legacy && human(legacy) ? legacy : null);
    if (manager) return fromAccount(manager);
    if (isHumanName(managerName, teamName)) return { name: squash(managerName), source: "manager_name" };
    if (head && squash(head.name)) return { name: squash(head.name), source: "admin" };
    return squash(managerName) ? { name: squash(managerName), source: "manager_name" } : { name: null, source: null };
};

/**
 * حسابات الفريق وأعضاؤه كما يحتاجها السؤالان — مرةً في الطلب لكل فريق.
 * @param {object|string} team صفّ الفريق أو معرّفه
 */
const peopleOf = (team, context) => {
    const idTeam = team && typeof team === "object" ? team.id : team;
    if (!idTeam) return Promise.resolve(null);
    const cache = context ? (context.__teamPeople ||= new Map()) : null;
    const key = String(idTeam);
    if (cache?.has(key)) return cache.get(key);

    const found = (async () => {
        const known = team && typeof team === "object" && team.name !== undefined && team.manager_name !== undefined;
        const row = known ? team : await Team.findByPk(idTeam, { paranoid: false, attributes: ["id", "name", "manager_name"] });
        const everyRow = await Members.findAll({
            where: { id_team: idTeam }, paranoid: false,
            attributes: ["id", "id_person", "classification", "updatedAt", "deletedAt"],
        });
        const hadHead = everyRow.some((one) => headRank(one.classification) < LEGACY_RANK);
        const rows = everyRow.filter((one) => !one.deletedAt);
        const ids = [...new Set(rows.map((one) => one.id_person).filter(Boolean))];
        const [users, persons] = ids.length
            ? await Promise.all([User.findAll({ where: { id_person: ids, role: TEAM } }), Person.findAll({ where: { id: ids } })])
            : [[], []];
        const personOf = new Map(persons.map((one) => [String(one.id), one]));
        const memberOf = new Map();
        for (const one of rows) {
            const at = String(one.id_person);
            // سطرا عضوية للشخص في الفريق نفسه: الأعلى رتبة.
            if (!memberOf.has(at) || headRank(one.classification) < headRank(memberOf.get(at).classification)) memberOf.set(at, one);
        }
        const withAccount = new Set(users.map((user) => String(user.id_person)));
        const accounts = users
            .filter((user) => personOf.has(String(user.id_person)) && memberOf.has(String(user.id_person)))
            .map((user) => {
                const person = personOf.get(String(user.id_person));
                return { user, person, member: memberOf.get(String(user.id_person)), name: personName(person) };
            });
        const members = [...memberOf.entries()]
            .filter(([idPerson]) => personOf.has(idPerson) && !withAccount.has(idPerson))
            .map(([idPerson, member]) => ({ member, name: personName(personOf.get(idPerson)) }));
        return { accounts, members, hadHead, teamName: row?.name ?? null, managerName: row?.manager_name ?? null };
    })();
    cache?.set(key, found);
    return found;
};

/**
 * حساب رأس الفريق وشخصه، أو null.
 *
 * @param {object|string} team صفّ الفريق أو معرّفه
 * @param {object} [context] سياق الطلب: يُحفظ فيه الجواب، فيسأل admin وpresident_name مرةً واحدة.
 * @returns {Promise<{user: object, person: object, member: object}|null>}
 */
export const teamHeadAccount = async (team, context) => {
    const people = await peopleOf(team, context);
    return people ? pickTeamHead(people.accounts, people) : null;
};

/** اسم رئيس الفريق المعروض ومصدره: { name, source } (presidentOf). */
export const teamPresident = async (team, context) => {
    const people = await peopleOf(team, context);
    if (!people) {
        const managerName = String(team?.manager_name ?? "").trim();
        return managerName ? { name: managerName, source: "manager_name" } : { name: null, source: null };
    }
    return presidentOf(people);
};

/** اسم رئيس الفريق المعروض. */
export const teamPresidentName = async (team, context) => (team ? (await teamPresident(team, context)).name : null);
