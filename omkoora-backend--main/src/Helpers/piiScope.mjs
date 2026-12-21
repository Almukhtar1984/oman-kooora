// من يقرأ البيانات الشخصية من الحسابات: صاحبها، ومن هي في نطاقه.
//
// piiAccess.mjs يقرّر للمتصفّح المجهول ولصاحب البوّابة، وكان يفتح كل شيء لكل حسابٍ
// دخل — فيقرأ مالك المتجر الرقم المدني لأي لاعبٍ على المنصة. وهنا القاعدة للحسابات:
//
//   السوبر أدمن          كل شيء
//   النادي (2)           من في فرق ناديه، وإداريّو ناديه، وأعضاء جمعيته، ومن سُجّل في
//                        مسابقات ناديه، وحسابات مسؤولي دوريّاته
//   الفريق (3)           من في فريقه، وأعضاء الجمعية المسجّلون فيه
//   مسؤول الدوري (4)     من سُجّل في دوريّه
//   مسؤول المباراة (5)   من سُجّل في فريقَي مباراته
//   مالك الملعب (6)      هواتف حجوز ملاعبه
//   وكلٌّ يرى نفسه.
//
// وللنادي والفريق أيضاً صاحب كل انتقالٍ أو إعارةٍ أو إخلاء طرفٍ هما طرفٌ فيه، أيّاً كانت
// حاله ولو انتهى: جداول الانتقالات والإعارات والإخلاءات تعرض هاتفه ورقمه وتبحث بهما —
// للنادي المستقبِل قبل أن يصل اللاعب، وللنادي المُعير بعد أن يخرج إلى المستعير.
//
// وما سوى الأنواع المذكورة في SCOPED (التواقيع والأختام والشهادات) يحرسها محلِّلها،
// فتبقى لكل حسابٍ كما كانت.
//
// كل جوابٍ يُحسب مرة لكل طلب: نطاق المستدعي، وسجلّات كل شخص، بدفعاتٍ (DataLoader) —
// فقائمة خمسمئة لاعب تسأل القاعدة أسئلةً قليلة لا خمسمئة سؤال.

import DataLoader from "dataloader";
import sequelize from "sequelize";

import {
    Assembly, ClubManagement, League, Match, Members, ParticipatingPlayers, ParticipatingTeams,
    ParticipatingTechnicalStaff, PlayerRelease, Players, Stadium, Team, TechnicalApparatus, Transfer,
} from "../Models/index.mjs";
import { mayReadPii, recordOwner } from "./piiAccess.mjs";
import { callerClubId, callerTeamId } from "./clubScope.mjs";
import { normalizeCardNumber } from "./PortalIdentity.mjs";

const { Op } = sequelize;

const SUPER_ADMIN = "1", CLUB = "2", TEAM = "3", LEAGUE_ADMIN = "4", MATCH_OFFICIAL = "5", STADIUM_OWNER = "6";
const SCOPED = new Set(["Person", "Assembly", "Player", "TechnicalApparatus", "User", "Reservations"]);

const key = (value) => (value === null || value === undefined || value === "" ? null : String(value));
const ids = (rows, field = "id") => new Set(rows.map((row) => key(row[field])).filter(Boolean));

// صفوفٌ لكل مفتاح، بسؤالٍ واحدٍ للدفعة كلها.
const grouped = (find, field) => new DataLoader(async (keys) => {
    const rows = await find(keys);
    const by = new Map(keys.map((one) => [String(one), []]));
    for (const row of rows) by.get(String(row[field]))?.push(row);
    return keys.map((one) => by.get(String(one)) || []);
});

const requestState = new WeakMap();

const stateOf = (context) => {
    if (!requestState.has(context)) {
        const all = { paranoid: false };
        requestState.set(context, {
            reach: null,
            players: grouped((keys) => Players.findAll({ ...all, where: { id_person: keys } }), "id_person"),
            members: grouped((keys) => Members.findAll({ ...all, where: { id_person: keys } }), "id_person"),
            technicals: grouped((keys) => TechnicalApparatus.findAll({ ...all, where: { id_person: keys } }), "id_person"),
            managements: grouped((keys) => ClubManagement.findAll({ where: { id_person: keys } }), "id_person"),
            assemblies: grouped((keys) => Assembly.findAll({ where: { card_number: keys } }), "card_number"),
            enrolledPlayers: grouped((keys) => ParticipatingPlayers.findAll({ where: { id_player: keys } }), "id_player"),
            enrolledStaff: grouped((keys) => ParticipatingTechnicalStaff.findAll({ where: { id_technical_apparatus: keys } }), "id_technical_apparatus"),
            // كل الصفوف، والمنتهية منها (الإعارة المنتهية تُحذف حذفاً ناعماً وتبقى في جدولها).
            playerMoves: grouped((keys) => Transfer.findAll({ ...all, where: { id_player: keys } }), "id_player"),
            staffMoves: grouped((keys) => Transfer.findAll({ ...all, where: { id_technical_apparatus: keys } }), "id_technical_apparatus"),
            releases: grouped((keys) => PlayerRelease.findAll({ ...all, where: { id_player: keys } }), "id_player"),
            stadiums: new DataLoader(async (keys) => {
                const rows = await Stadium.findAll({ ...all, where: { id: keys } });
                return keys.map((one) => rows.find((row) => String(row.id) === String(one)) || null);
            }),
        });
    }
    return requestState.get(context);
};

const entriesOfLeagues = async (leagues) => (leagues.length
    ? ids(await ParticipatingTeams.findAll({ where: { id_league: leagues.map((league) => league.id) } }))
    : new Set());

/** ما يبلغه المستدعي: أنديته وفرقه ومشاركاته في المسابقات وملاعبه. */
const reachOf = (context) => {
    const state = stateOf(context);
    state.reach ||= (async () => {
        const role = String(context.user.role);
        const reach = { clubs: new Set(), teams: new Set(), entries: new Set(), stadiums: new Set(), accounts: new Set() };
        if (role === CLUB) {
            const club = await callerClubId(context);
            if (!club) return reach;
            reach.clubs.add(String(club));
            reach.teams = ids(await Team.findAll({ where: { id_club: club }, paranoid: false }));
            const leagues = await League.findAll({ where: { id_club: club } });
            reach.entries = await entriesOfLeagues(leagues);
            reach.accounts = ids(leagues, "id_user");
        } else if (role === TEAM) {
            const team = await callerTeamId(context);
            if (team) reach.teams.add(String(team));
        } else if (role === LEAGUE_ADMIN) {
            reach.entries = await entriesOfLeagues(await League.findAll({ where: { id_user: context.user.id } }));
        } else if (role === MATCH_OFFICIAL) {
            const match = await Match.findOne({ where: { id_user: context.user.id } });
            for (const side of [match?.first_team, match?.second_team]) if (key(side)) reach.entries.add(String(side));
        } else if (role === STADIUM_OWNER) {
            reach.stadiums = ids(await Stadium.findAll({ where: { id_user: context.user.id } }));
        }
        return reach;
    })();
    return state.reach;
};

const has = (set, value) => Boolean(key(value)) && set.has(String(value));

const enrolled = async (loader, id, reach) =>
    reach.entries.size > 0 && (await loader.load(id)).some((row) => has(reach.entries, row.id_participating_team));

// طرفٌ في الانتقال: نادي أيّ جهةٍ أو فريقها. والصفوف القديمة بلا نادٍ مكتوب: فرق النادي
// في reach.teams (للنادي كل فرقه)، فيُعرف طرفه من فريقه.
const partyTo = (reach, move) =>
    [move.id_club_from, move.id_club_to].some((club) => has(reach.clubs, club))
    || [move.id_team_from, move.id_team_to].some((team) => has(reach.teams, team));

const moved = async (loader, id, reach) =>
    (reach.clubs.size > 0 || reach.teams.size > 0) && (await loader.load(id)).some((move) => partyTo(reach, move));

const released = async (state, id, reach) =>
    (reach.clubs.size > 0 || reach.teams.size > 0)
    && (await state.releases.load(id)).some((row) => has(reach.clubs, row.id_club) || has(reach.teams, row.id_team));

const playerInReach = async (state, reach, player) =>
    has(reach.teams, player.id_team) || await enrolled(state.enrolledPlayers, player.id, reach)
    || await moved(state.playerMoves, player.id, reach) || released(state, player.id, reach);

const technicalInReach = async (state, reach, technical) =>
    has(reach.teams, technical.id_team) || await enrolled(state.enrolledStaff, technical.id, reach)
    || moved(state.staffMoves, technical.id, reach);

const assemblyInReach = (reach, assembly) => has(reach.clubs, assembly.id_club) || has(reach.teams, assembly.id_team);

/** شخصٌ في النطاق بأيٍّ من سجلّاته: لاعب، عضو، جهاز فني، إداري نادٍ، عضو جمعية. */
const personInReach = async (state, reach, idPerson, card) => {
    if (!key(idPerson)) return false;
    const [players, members, technicals, managements] = await Promise.all([
        state.players.load(idPerson), state.members.load(idPerson),
        state.technicals.load(idPerson), state.managements.load(idPerson),
    ]);
    if (managements.some((row) => has(reach.clubs, row.id_club))) return true;
    if (members.some((row) => has(reach.teams, row.id_team))) return true;
    for (const player of players) if (await playerInReach(state, reach, player)) return true;
    for (const technical of technicals) if (await technicalInReach(state, reach, technical)) return true;
    const number = key(card);
    return Boolean(number) && (await state.assemblies.load(number)).some((row) => assemblyInReach(reach, row));
};

/** سجلّ المستدعي نفسه: شخصه، وحسابه، وما يحمل شخصه. */
const isOwn = (context, typeName, source) => {
    const user = context.user;
    if (typeName === "User") return key(source?.id) === key(user.id);
    if (typeName === "Assembly") return false;   // يُقرأ ببطاقته في البوّابة، لا هنا
    return Boolean(key(user.id_person)) && recordOwner(typeName, source).idPerson === key(user.id_person);
};

/**
 * هل يُقرأ حقلٌ شخصي من هذا السجلّ في هذا الطلب؟ — للتوجيه @pii.
 *
 * @param {object} context  سياق GraphQL
 * @param {string} typeName نوع السجلّ في المخطّط
 * @param {object} source   السجلّ نفسه
 * @returns {Promise<boolean>|boolean}
 */
export const canReadPii = (context, typeName, source) => {
    if (!context?.isAuth || !context?.user) return mayReadPii(context, typeName, source);
    const role = String(context.user.role);
    if (role === SUPER_ADMIN || !SCOPED.has(typeName) || !source) return true;
    if (isOwn(context, typeName, source)) return true;
    return (async () => {
        const state = stateOf(context);
        const reach = await reachOf(context);
        switch (typeName) {
            case "Player": return playerInReach(state, reach, source);
            case "TechnicalApparatus": return technicalInReach(state, reach, source);
            case "Assembly": return assemblyInReach(reach, source);
            case "Person": return personInReach(state, reach, source.id, source.card_number);
            case "User": return has(reach.accounts, source.id) || personInReach(state, reach, source.id_person, null);
            case "Reservations": {
                if (has(reach.stadiums, source.id_stadium)) return true;
                const stadium = key(source.id_stadium) ? await state.stadiums.load(source.id_stadium) : null;
                return has(reach.teams, stadium?.id_team);
            }
            default: return false;
        }
    })();
};

/**
 * آخر أربعة أرقام من الرقم المدني — ما يُعرض من شخصٍ خارج النطاق في البحث (قرار المالك،
 * 2026-12-21): يكفي ليتعرّف الموظف على الشخص، ولا يكفي ليُدخل به أحدٌ بوّابته.
 */
export const cardLastDigits = (card) => {
    const digits = normalizeCardNumber(card ?? "");
    return digits ? digits.slice(-4) : null;
};
