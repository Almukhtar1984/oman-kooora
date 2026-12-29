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

import { ClubManagement, League, Members, Permission, Players, Team, TechnicalApparatus } from "../Models/index.mjs";
import { callerClubId, callerTeamId } from "./clubScope.mjs";
import { isLockedForCaller, LOCKED_CODE, LOCKED_MESSAGE } from "./memberLock.mjs";
import { clientIp, registrationThrottle } from "./authThrottle.mjs";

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

// ── سجلّات الفرق: لاعب، عضو، جهاز فني ──

/**
 * سجلٌّ في فريق: لمن فريقه في نطاقه. والفريق لا يمسّ ما اعتمده ناديه (memberLock.mjs)
 * حيث يُطلب القفل — التعديل والحذف وتغيير الحالة.
 */
export const assertRecordScope = async (context, row, { lock = true } = {}, message = "هذا السجلّ ليس في ناديك أو فريقك") => {
    await assertTeamScope(context, row?.id_team, { team: true }, message);
    if (lock && row && isLockedForCaller(callerRole(context), row.status)) forbid(LOCKED_MESSAGE, LOCKED_CODE);
};

/** مجموعة سجلّات: كلها في النطاق، أو لا يُكتب منها شيء. */
export const assertRecordsScope = async (context, rows, options = {}) => {
    for (const row of rows) await assertRecordScope(context, row, options);
};

/** الحالة التي يكتبها الفريق على أهله: يرفع إلى ناديه ويرفض، ولا يعتمد أحداً. */
export const assertStatusByCaller = (context, status) => {
    if (callerRole(context) === TEAM && status === "accepted") {
        forbid("الاعتماد للنادي — «قبول» من الفريق يرفع السجلّ إليه", "APPROVAL_IS_CLUBS");
    }
};

/**
 * نقل السجلّ إلى فريقٍ آخر بحقل id_team: طلب انتقالٍ له طريقه، لا تعديل. يُحذف الحقل إن
 * أُعيد كما هو (النماذج ترسله)، ويُرفض إن غيّر الفريق — إلا من السوبر أدمن.
 */
export const keepTeam = (context, content, row) => {
    if (!content || !("id_team" in content) || callerRole(context) === SUPER_ADMIN) return;
    if (content.id_team && !sameId(content.id_team, row?.id_team)) forbid("النقل إلى فريقٍ آخر بطلب انتقال", "MOVE_IS_A_TRANSFER");
    delete content.id_team;
};

/**
 * تسجيل شخصٍ في فريق — من لوحةٍ أو من نموذج الموقع العام بلا دخول.
 *
 * المسجَّل الدخول في نطاقه. والمجهول في فريقٍ قائم، بعددٍ محدود من كل عنوان، وسجلّه
 * يبدأ «منتظراً» حتى يقبله ناديه.
 */
export const assertMayRegisterInto = async (context, idTeam) => {
    if (context?.isAuth && context?.user) return assertTeamScope(context, idTeam, { team: true });
    if (registrationThrottle.attempt({ ip: clientIp(context) })) forbid("محاولات كثيرة — انتظر قليلاً ثم حاول مرة أخرى", "TOO_MANY_ATTEMPTS");
    if (!idTeam || !(await Team.findByPk(idTeam))) forbid("اختر الفريق من فرق النادي", "TEAM_REQUIRED");
};

/**
 * سجلٌّ يحمل ناديه وفريقه (مصروف، دفعة): في فريقٍ من فرق النادي أو في الفريق نفسه، أو
 * للنادي نفسه حين لا فريق له. وناديه وفريقه معاً يتّفقان.
 */
export const assertOwnersScope = async (context, { id_club, id_team } = {}, message = "هذا السجلّ ليس لناديك أو فريقك") => {
    if (!id_team) return assertClubScope(context, id_club, message);
    await assertTeamScope(context, id_team, { team: true }, message);
    if (id_club && callerRole(context) !== SUPER_ADMIN && !sameId(id_club, await clubIdOfTeam(id_team))) forbid(message);
};

/** كـ assertOwnersScope، جواباً لا رفضاً — للقراءة: ما خرج عن النطاق لا يُعاد. */
export const mayManageOwners = async (context, owners = {}) => {
    try { await assertOwnersScope(context, owners); return true; } catch { return false; }
};


/**
 * حسابٌ يقرأ المستدعي صلاحياته: حسابه، أو حسابٌ في ناديه (للنادي) أو في فريقه (للفريق)،
 * والسوبر أدمن كل حساب.
 */
export const mayReadAccount = async (context, account) => {
    const role = callerRole(context);
    if (!account || !role) return false;
    if (role === SUPER_ADMIN || sameId(account.id, context.user.id)) return true;
    if (role === CLUB) return sameId(await clubOfAccount(account), await clubOfAccount(context.user));
    if (role === TEAM) return sameId(await teamOfAccount(account), await teamOfAccount(context.user));
    return false;
};

// ── رأس الفريق، ومن يدير حسابات الفريق ──

// من يملك لوحة الفريق كلها بصفته، لا بسجلّ صلاحياته: رئيس الفريق (كما تقرّر اللوحة
// والمراسلات)، والحساب الأساسي الذي يُنشأ مع الفريق (classification «manager»).
export const TEAM_HEADS = ["رئيس", "manager"];
// صفحة «الصلاحيات» في لوحة الفريق: 2 إضافة، 3 تعديل (pages/powers.tsx، TeamManagement.tsx).
export const POWERS_KEY = { create: "2", update: "3" };

export const keysOf = (value) => String(value ?? "").split(",").filter(Boolean);

/** هل هذا الحساب رأسُ فريقه؟ — من سطر عضويته الذي يُقرأ منه فريقه (teamOfAccount). */
export const isTeamHead = async (account) => {
    if (!account?.id_person) return false;
    const member = await Members.findOne({ where: { id_person: account.id_person }, attributes: ["classification"] });
    return TEAM_HEADS.includes(String(member?.classification ?? ""));
};

/** مفاتيح سطر صلاحيات الحساب في قسمٍ واحد. */
export const ownKeys = async (account, section) =>
    keysOf((await Permission.findOne({ where: { id_user: account?.id } }))?.[section]);

/** مدير النادي (ClubManagement «1»)، لا الحساب الفرعي («2»). */
export const isClubDirector = async (account) => {
    if (!account?.id_person) return false;
    const row = await ClubManagement.findOne({ where: { id_person: account.id_person }, attributes: ["role"] });
    return String(row?.role ?? "") === "1";
};

// ── المصروفات ──

// مفاتيح قسم «المصروفات» كما تطلبها لوحة الفريق (pages/expenses.tsx، ExpenseTable): 1 عرض، 2 إضافة،
// 3 تعديل، 4 حذف.
export const EXPENSE_KEYS = { create: "2", update: "3", delete: "4" };
const EXPENSE_REFUSAL = {
    [EXPENSE_KEYS.create]: "إضافة المصروفات ليست من صلاحيات حسابك",
    [EXPENSE_KEYS.update]: "تعديل المصروفات ليس من صلاحيات حسابك",
    [EXPENSE_KEYS.delete]: "حذف المصروفات ليس من صلاحيات حسابك",
};

/**
 * يكتب المستدعي في المصروفات بهذا المفتاح؟ (2026-12-29) — كان الخادم يطلب النطاق وحده، فمن له العرض وحده
 * يضيف ويعدّل ويحذف. لا يُمنع من كان يعمل بحقّ: السوبر أدمن، ورأس الفريق (TEAM_HEADS) ومدير النادي بصفتهما كما
 * يملكان لوحتيهما؛ وغيرهما (حساب فريقٍ أو حساب نادٍ فرعي) بمفتاحه في سطر صلاحياته. والنطاق يُفحص على حدة
 * (assertOwnersScope): المفتاح لا يفتح نادياً أو فريقاً آخر.
 */
export const mayWriteExpenses = async (context, key) => {
    const role = callerRole(context);
    if (role === SUPER_ADMIN) return true;
    const { user } = context || {};
    if (role === TEAM && (await isTeamHead(user))) return true;
    if (role === CLUB && (await isClubDirector(user))) return true;
    if (role !== TEAM && role !== CLUB) return false;
    return (await ownKeys(user, "expenses")).includes(key);
};

export const assertExpenseKey = async (context, key) => {
    if (!(await mayWriteExpenses(context, key))) forbid(EXPENSE_REFUSAL[key] || "هذه العملية ليست من صلاحيات حسابك");
};

/**
 * حساب الفريق يعدّل بريد حسابٍ آخر من فريقه وكلمة مروره (صفحة «الصلاحيات»):
 * رأس الفريق لكل حسابات فريقه، وغيره بمفتاح «تعديل» في صفحة الصلاحيات، ولا يمسّ حساب
 * رأس الفريق — وإلا دخل بحسابه.
 */
export const mayEditTeamAccount = async (context, target) => {
    const { user } = context || {};
    if (callerRole(context) !== TEAM || String(target?.role) !== TEAM || sameId(target.id, user.id)) return false;
    if (!sameId(await teamOfAccount(target), await teamOfAccount(user))) return false;
    if (await isTeamHead(user)) return true;
    return (await ownKeys(user, "permissions")).includes(POWERS_KEY.update) && !(await isTeamHead(target));
};

