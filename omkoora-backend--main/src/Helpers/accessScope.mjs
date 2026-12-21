// من يحقّ له أن يكتب في هذا السجلّ؟ — حارس الدور، وحارس النطاق.
//
// @auth(requires: user) يسأل سؤالاً واحداً: هل دخلت؟ ولا يسأل من أنت ولا ما لك. وهذا
// الملف يسأل السؤالين، ويجيب كل resolver بالقاعدة نفسها:
//
//   السوبر أدمن (1)     كل سجلّ
//   النادي (2)          ناديه وفرقه ودوريّاته
//   الفريق (3)          فريقه هو، حيث يُسمح للفريق
//   مسؤول الدوري (4)    دوريّه هو، حيث يُسمح له
//   غيرهم               لا شيء
//
// ومن لا نطاق له يُرفض. هذا هو الفرق عن clubScope.mjs: isForeignTeam هناك يسأل «أهو
// نادٍ آخر؟» فيمرّ من لا نادي له أصلاً، وcallerClubId يعيد للفريق ناديه. ولهما
// مستدعون بُنوا على ذلك، فبقيا كما هما، والقاعدة الجديدة هنا.
//
// الحسابات الفرعية (من «الصلاحيات») دورها 2 أو 3 كحساب ناديها أو فريقها، فتمرّ مثله.
//
// تُستدعى قبل try: أغلب الـ catch يلفّ الخطأ في ApolloError جديد فيُسقط رمزه.

import { ApolloError } from "apollo-server-express";

import { ClubManagement, League, Members, Players, Team, TechnicalApparatus } from "../Models/index.mjs";
import { callerClubId, callerTeamId } from "./clubScope.mjs";

export const SUPER_ADMIN = "1";
export const CLUB = "2";
export const TEAM = "3";
export const LEAGUE_ADMIN = "4";
export const MATCH_OFFICIAL = "5";

/** معرّفان متساويان فعلاً — والفارغ لا يساوي فارغاً. */
export const sameId = (a, b) =>
    a !== null && a !== undefined && a !== "" && b !== null && b !== undefined && String(a) === String(b);

/** دور المستدعي نصّاً، أو null بلا دخول. */
export const callerRole = (context) =>
    (context?.isAuth && context?.user?.role ? String(context.user.role) : null);

export const forbid = (message, code = "FORBIDDEN") => { throw new ApolloError(message, code); };

/** @returns {string} دور المستدعي إن كان من المسموح لهم. */
export const assertRole = (context, roles, message = "هذه العملية ليست من صلاحيات حسابك") => {
    const role = callerRole(context);
    if (!role || !roles.includes(role)) forbid(message);
    return role;
};

/**
 * النادي الذي يتصرّف المستدعي باسمه — لحساب النادي وحده.
 *
 * callerClubId يعيد لحساب الفريق نادي فريقه، وهو صحيح حيث يُسأل «إلى أي نادٍ ينتمي»،
 * وخطأ حيث يُسأل «أهو النادي؟»: به كان الفريق يعتمد طلباً باسم ناديه.
 */
export const actingClubId = async (context) =>
    (callerRole(context) === CLUB ? callerClubId(context) : null);

// الفريق المحذوف ما زال له نادٍ: سجلّاته القديمة تبقى لناديه.
const clubIdOfTeam = async (idTeam) =>
    (idTeam ? (await Team.findByPk(idTeam, { paranoid: false }))?.id_club ?? null : null);

export const mayManageClub = async (context, idClub) => {
    const role = callerRole(context);
    if (role === SUPER_ADMIN) return true;
    return role === CLUB && sameId(await callerClubId(context), idClub);
};

/** @param {boolean} [options.team] هل يُسمح لحساب الفريق بفريقه هو؟ */
export const mayManageTeam = async (context, idTeam, { team = false } = {}) => {
    const role = callerRole(context);
    if (role === SUPER_ADMIN) return true;
    if (!idTeam) return false;
    if (role === CLUB) {
        const mine = await callerClubId(context);
        return Boolean(mine) && sameId(mine, await clubIdOfTeam(idTeam));
    }
    return team && role === TEAM && sameId(await callerTeamId(context), idTeam);
};

/**
 * @param {object|string} league السجلّ أو معرّفه
 * @param {boolean} [options.leagueAdmin] هل يُسمح لمسؤول الدوري بدوريّه هو؟
 */
export const mayManageLeague = async (context, league, { leagueAdmin = true } = {}) => {
    const role = callerRole(context);
    if (role === SUPER_ADMIN) return true;
    if (role !== CLUB && !(leagueAdmin && role === LEAGUE_ADMIN)) return false;
    const row = league && typeof league === "object" ? league : await League.findByPk(league);
    if (!row) return false;
    if (role === LEAGUE_ADMIN) return sameId(row.id_user, context.user.id);
    return sameId(await callerClubId(context), row.id_club);
};

/**
 * شخصٌ له سجلٌّ في نطاق المستدعي: عضو أو لاعب أو جهاز فني في فرقه، أو إداري في ناديه.
 *
 * الشخص نفسه لا نادي له ولا فريق؛ ما يربطه بهما سجلّاته، فهي ما يُسأل عنه.
 */
export const mayManagePerson = async (context, idPerson) => {
    const role = callerRole(context);
    if (role === SUPER_ADMIN) return true;
    if (!idPerson || (role !== CLUB && role !== TEAM)) return false;

    const where = { id_person: idPerson };
    if (role === CLUB) {
        const mine = await callerClubId(context);
        if (!mine) return false;
        if (await ClubManagement.findOne({ where: { ...where, id_club: mine } })) return true;
    }
    const records = await Promise.all([
        Members.findAll({ where }), Players.findAll({ where }), TechnicalApparatus.findAll({ where }),
    ]);
    for (const { id_team } of records.flat()) {
        if (await mayManageTeam(context, id_team, { team: true })) return true;
    }
    return false;
};

export const assertClubScope = async (context, idClub, message = "هذا السجلّ لا يخصّ ناديك") => {
    if (!(await mayManageClub(context, idClub))) forbid(message);
};

export const assertTeamScope = async (context, idTeam, options = {}, message = "هذا الفريق لا يتبع ناديك") => {
    if (!(await mayManageTeam(context, idTeam, options))) forbid(message);
};

export const assertLeagueScope = async (context, league, options = {}, message = "هذا الدوري لا يخصّ ناديك") => {
    if (!(await mayManageLeague(context, league, options))) forbid(message);
};

export const assertPersonScope = async (context, idPerson, message = "هذا الشخص ليس مسجّلاً في ناديك أو فريقك") => {
    if (!(await mayManagePerson(context, idPerson))) forbid(message);
};

/**
 * النادي الذي يُكتب في سجلٍّ جديد: ما يسمّيه السوبر أدمن، وناديُ حساب النادي نفسه.
 *
 * حساب النادي لا يُسأل عن ناديه، فإن سمّى غيره رُفض ولم يُحوَّل بصمت إلى ناديه.
 */
export const clubForNewRecord = async (context, requested, message = "هذا النادي ليس ناديك") => {
    const role = assertRole(context, [SUPER_ADMIN, CLUB]);
    if (role === SUPER_ADMIN) return requested ?? null;
    const mine = await callerClubId(context);
    if (!mine) forbid("حسابك غير مرتبط بنادٍ");
    if (requested && !sameId(requested, mine)) forbid(message);
    return mine;
};

// ── حسابات الدخول ──

/** الفريق الذي يعمل له حسابٌ ما، أو ناديه — بالقاعدة نفسها التي يُسأل بها المستدعي. */
export const teamOfAccount = (user) => callerTeamId({ isAuth: true, user });
export const clubOfAccount = (user) => callerClubId({ isAuth: true, user });
