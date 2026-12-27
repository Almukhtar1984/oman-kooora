// العضوية بعد الانتقال الدائم (طلبات النادي، 2026-12-27).
//
// اللاعب أو عضو الجهاز الفني ينتقل انتقالاً دائماً من نادٍ إلى آخر. كان الانتقال ينقله
// إلى فريقه الجديد ولا يمسّ العضوية: يبقى عضواً معتمداً في ناديه القديم، وفي الجديد
// «غير مسجّل» لا يستطيع فريقه تسجيله لأن رقمه المدني مسجَّل في نادٍ آخر. فصار:
//
// - في معاملة الاعتماد النهائي نفسها: سجلّه في النادي المُرسِل وحده يصير «سابقاً»
//   (left_at، left_to_club) — لا يُحذف، ولا يُعدّ في أعضائه ولا في رسومه.
// - بعدها، في النادي المستقبِل: سجلّ عضوية بالبيانات الأساسية والصورة الشخصية وحدها
//   (لا صور البطاقة المدنية ولا الاستمارات ولا المرفقات)، وطلب «تسجيل عضو جديد» على الطريق
//   العادي: يُكمل الفريق المستندات، ويقبله النادي ويطالب بسعره أو يعفي، ثم يعتمد.
// - ومن عاد إلى ناديه القديم يُعاد سجلّه نفسه برقمه، ويمرّ بطلب عضوية. لا سجلّ ثانٍ في النادي نفسه.
// - الإعارة والعودة منها والانتقال داخل النادي لا تفتح شيئاً. ولا أثر رجعي: الانتقالات
//   المعتمدة قبل اليوم يفتح النادي عضويتها بزرّ «فتح طلب عضوية»، حالةً بحالة.
//
// هذا الملف لا يفتح الطلب نفسه (ذلك openTransferMembership في requestFlowRunner)، كي لا
// يدور الاستيراد بين الملفين.

import sequelize from "sequelize";

import { Assembly, Person, Players, Team, TechnicalApparatus, Transfer } from "../Models/index.mjs";
import { cardNumberLookupValues } from "./PortalIdentity.mjs";
import { normalizeCardNumber } from "./memberRegistration.mjs";
import { toDateOnly } from "./memberSheet.mjs";

const { Op } = sequelize;

const clubOfTeam = async (idTeam) => (idTeam
    ? (await Team.findByPk(idTeam, { paranoid: false, attributes: ["id", "id_club"] }))?.id_club ?? null
    : null);

/** الانتقال الدائم بين ناديين: من أين وإلى أين — أو null للإعارة والعودة والانتقال الداخلي. */
export const permanentMove = async (transfer) => {
    if (!transfer || transfer.transition_type !== "transition") return null;
    const from = transfer.id_club_from || await clubOfTeam(transfer.id_team_from);
    const to = transfer.id_club_to || await clubOfTeam(transfer.id_team_to);
    if (!from || !to || String(from) === String(to)) return null;
    return { from, to };
};

/** من انتقل: سجلّه (لاعب أو جهاز فني)، وشخصه، ورقمه المدني إن كان له. */
export const movedPerson = async (transfer) => {
    const isTech = !transfer?.id_player && Boolean(transfer?.id_technical_apparatus);
    const Model = isTech ? TechnicalApparatus : Players;
    const id = isTech ? transfer.id_technical_apparatus : transfer?.id_player;
    const subject = id ? await Model.findByPk(id, { paranoid: false }) : null;
    const person = subject?.id_person ? await Person.findByPk(subject.id_person, { paranoid: false }) : null;
    return { subject, person, card: normalizeCardNumber(person?.card_number) || null, kind: isTech ? "technical" : "player" };
};

/**
 * يجعل سجلّ العضوية في النادي المُرسِل «سابقاً» — في معاملة الاعتماد النهائي نفسها.
 * @returns {Promise<number>} كم سجلاً
 */
export const markMemberLeft = async ({ card, from, to, today, transaction }) => {
    if (!card || !from || !to) return 0;
    const [count] = await Assembly.update(
        { left_at: today, left_to_club: to },
        { where: { card_number: cardNumberLookupValues(card), id_club: from, left_at: null }, transaction },
    );
    return count || 0;
};

const cap = (value) => String(value ?? "").trim().slice(0, 20);

/** ما يُقال حين يكون له في النادي المستقبِل سجلٌّ حالي. */
const alreadyMessage = (member) => {
    if (member.status === "waiting_club") return "له طلب عضوية في ناديك قيد المراجعة — تابعه من «مسار الطلبات»";
    if (member.status === "rejected") return "طلب عضويته في ناديك مرفوض — أعد فتحه من «مسار الطلبات»";
    return "عضوٌ معتمد في ناديك من قبل";
};

/**
 * سجلّ العضوية في النادي المستقبِل: يُعاد سجلّه القديم إن كان عائداً، أو يُنشأ — أو لا شيء
 * إن كان له فيه سجلٌّ حالي. لا يفتح الطلب.
 * @returns {Promise<{ok:boolean, code?:string, message?:string, member?:object, reactivated?:boolean, created?:boolean}>}
 */
export const prepareTransferMember = async (transfer, move) => {
    const { person, card } = await movedPerson(transfer);
    if (!person) return { ok: false, code: "SUBJECT_NOT_FOUND", message: "سجلّ اللاعب أو عضو الجهاز الفني غير موجود" };
    if (!card) {
        return { ok: false, code: "NO_CARD", message: "لا رقم مدني له — أضف رقمه المدني في بطاقته، ثم افتح طلب عضويته" };
    }

    const records = await Assembly.findAll({ where: { card_number: cardNumberLookupValues(card) } });
    const here = records.filter((row) => String(row.id_club) === String(move.to));
    const current = here.find((row) => !row.left_at);
    if (current) return { ok: false, code: "ALREADY_MEMBER", message: alreadyMessage(current), member: current };

    // عاد إلى ناديه القديم: سجلّه نفسه برقمه (رقم العضوية لا يتغيّر — قاعدة العميل).
    const former = here.find((row) => row.left_at);
    if (former) {
        await former.update({ left_at: null, left_to_club: null, id_team: transfer.id_team_to, status: "waiting_club" });
        return { ok: true, member: former, reactivated: true };
    }

    // البيانات الأساسية من سجلّه في النادي المُرسِل، وإلا من شخصه.
    const source = records.find((row) => String(row.id_club) === String(move.from)) || records[0] || null;
    const pick = (key) => {
        const own = source?.[key];
        return own !== undefined && own !== null && String(own).trim() !== "" ? own : person[key] ?? null;
    };
    const gender = pick("gender");
    const member = await Assembly.create({
        first_name: cap(pick("first_name")), second_name: cap(pick("second_name")),
        third_name: cap(pick("third_name")), tribe: cap(pick("tribe")),
        date_birth: toDateOnly(pick("date_birth")),
        card_number: card,
        phone: normalizeCardNumber(pick("phone")) || null,
        gender: ["male", "female"].includes(gender) ? gender : "male",
        personal_picture: pick("personal_picture") || null,
        status: "waiting_club",
        id_team: transfer.id_team_to, id_club: move.to,
    });
    return { ok: true, member, created: true };
};

/**
 * شارة «عضويته غير مكتملة» — تُشتق ولا تُخزَّن، ولا تمنع شيئاً.
 * @param {{transferredIn:boolean, card:?string, members:object[]}} input سجلّاته في النادي (برقمه المدني)
 * @returns {null|"no_card"|"missing"|"pending"|"rejected"}
 */
export const membershipGap = ({ transferredIn, card, members = [] }) => {
    if (!transferredIn) return null;
    if (!card) return "no_card";
    const current = members.filter((row) => !row.left_at);
    if (current.some((row) => !row.status || row.status === "accepted")) return null;
    if (current.some((row) => row.status === "waiting_club")) return "pending";
    if (current.some((row) => row.status === "rejected")) return "rejected";
    return "missing";
};

/**
 * انتقالاتٌ دائمة معتمدة إلى هذا النادي، لمن هم في فرقه الآن: آخرها لكل لاعب أو جهاز فني.
 * @param {string} idClub
 * @param {{players?:string[], technicals?:string[]}} subjects
 * @returns {Promise<Map<string, object>>} "player:<id>" | "technical:<id>" → الانتقال
 */
export const transfersInto = async (idClub, { players = [], technicals = [] } = {}) => {
    const found = new Map();
    if (!idClub || (!players.length && !technicals.length)) return found;
    const ors = [];
    if (players.length) ors.push({ id_player: players });
    if (technicals.length) ors.push({ id_technical_apparatus: technicals });
    const rows = await Transfer.findAll({
        where: { status: "accepted", transition_type: "transition", [Op.or]: ors },
        order: [["createdAt", "DESC"]],
    });
    for (const transfer of rows) {
        const move = await permanentMove(transfer);
        if (!move || String(move.to) !== String(idClub)) continue;
        const key = transfer.id_player ? `player:${transfer.id_player}` : `technical:${transfer.id_technical_apparatus}`;
        const known = found.get(key);
        if (!known || String(transfer.createdAt || "") > String(known.createdAt || "")) found.set(key, transfer);
    }
    return found;
};

/**
 * شارة «عضويته غير مكتملة» لأشخاص صفحةٍ من «العضوية الموحّدة»: من انتقل إلى النادي انتقالاً
 * دائماً — لاعباً أو جهازاً فنياً في فرقه الآن — وليس له فيه عضوية معتمدة. تُحسب لصفحةٍ واحدة.
 * @param {string} idClub
 * @param {{identity:string, kinds:string, card_number:?string}[]} persons صفوف «person» من الاستعلام
 * @returns {Promise<Map<string, {gap:string, transfer:string}>>} identity → الشارة وانتقالها
 */
export const transferGaps = async (idClub, persons = []) => {
    const out = new Map();
    const relevant = persons.filter((row) => String(row.kinds || "").split(",").some((kind) => kind === "player" || kind === "technical"));
    if (!idClub || !relevant.length) return out;
    const teamIds = (await Team.findAll({ where: { id_club: idClub }, attributes: ["id"] })).map((team) => team.id);
    if (!teamIds.length) return out;

    // صاحب الرقم المدني بشخصه؛ ومن لا رقم له هويته «player:<id>» في الاستعلام نفسه.
    const cardOf = (row) => normalizeCardNumber(row.card_number) || null;
    const identityByCard = new Map(relevant.filter(cardOf).map((row) => [cardOf(row), row.identity]));
    const bare = relevant.filter((row) => !cardOf(row)).map((row) => String(row.identity || ""));
    const bareOf = (prefix) => bare.filter((one) => one.startsWith(`${prefix}:`)).map((one) => one.slice(prefix.length + 1));

    const cards = [...identityByCard.keys()];
    const people = cards.length
        ? await Person.findAll({ where: { card_number: cards.flatMap(cardNumberLookupValues) }, attributes: ["id", "card_number"] })
        : [];
    const cardOfPerson = new Map(people.map((person) => [String(person.id), normalizeCardNumber(person.card_number)]));
    const subjectsOf = async (Model, ids) => {
        const ors = [];
        if (people.length) ors.push({ id_person: people.map((person) => person.id) });
        if (ids.length) ors.push({ id: ids });
        return ors.length ? Model.findAll({ where: { id_team: teamIds, [Op.or]: ors } }) : [];
    };
    const [players, technicals] = await Promise.all([subjectsOf(Players, bareOf("player")), subjectsOf(TechnicalApparatus, bareOf("technical"))]);

    const moves = await transfersInto(idClub, { players: players.map((row) => row.id), technicals: technicals.map((row) => row.id) });
    if (!moves.size) return out;

    const members = cards.length
        ? await Assembly.findAll({ where: { id_club: idClub, card_number: cards.flatMap(cardNumberLookupValues), left_at: null } })
        : [];
    const membersOf = (card) => members.filter((row) => normalizeCardNumber(row.card_number) === card);

    const subjects = [
        ...players.map((row) => ({ key: `player:${row.id}`, row })),
        ...technicals.map((row) => ({ key: `technical:${row.id}`, row })),
    ];
    for (const { key, row } of subjects) {
        const transfer = moves.get(key);
        if (!transfer) continue;
        const card = cardOfPerson.get(String(row.id_person)) || null;
        const identity = card ? identityByCard.get(card) : key;
        if (!identity || out.has(identity)) continue;
        const gap = membershipGap({ transferredIn: true, card, members: card ? membersOf(card) : [] });
        if (gap) out.set(identity, { gap, transfer: transfer.id });
    }
    return out;
};
