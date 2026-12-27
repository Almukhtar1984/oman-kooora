// مَن يلمس سجلّ العضوية.
//
// كانت createAssembly وupdateAssembly وdeleteAssembly تكتفي بأن يكون المستدعي
// مسجّلاً دخوله: أيّ حساب — نادٍ آخر، فريقٌ آخر، حكم مباراة — يعدّل عضواً أو
// يحذفه بمعرّفه، والأرقام المدنية والهواتف فيها. الآن:
//
//   - مدير النظام (1): كل سجل.
//   - النادي (2): أعضاء ناديه — ومنهم من سجّله فريقٌ من فرقه بلا id_club
//     (314 سجلاً على الخادم يوم كُتب هذا)، فناديه نادي فريقه.
//   - الفريق (3): أعضاء فريقه وحدهم — وهم ما تعرضه له «العضوية».
//   - ما سواها (الدوري، الحكام، الملاعب، الأكاديميات، المتاجر): لا شيء.
//
// قرارات محضة: الـresolver يجلب نادي المستدعي وفريقه، وسجلّ العضو ونادي فريقه.

export const SUPER_ADMIN_ROLE = "1";
export const CLUB_ADMIN_ROLE = "2";
export const TEAM_ADMIN_ROLE = "3";

const same = (a, b) => Boolean(a && b && String(a) === String(b));

const forbidden = (message) => ({ code: "FORBIDDEN_MEMBER", message });
const NO_ROLE = { code: "FORBIDDEN_ROLE", message: "لا يملك هذا الحساب تعديل العضوية" };

/**
 * لماذا لا يعدّل هذا المستدعي هذا العضو أو يحذفه — أو null إن جاز.
 *
 * @param {object} caller  { role, idClub, idTeam } — نادي المستدعي وفريقه
 * @param {object} member  { id_club, id_team, teamClub } — teamClub: نادي فريق العضو
 */
export const memberAccessProblem = (caller = {}, member = null) => {
    if (!member) return { code: "MEMBER_NOT_FOUND", message: "العضو غير موجود" };
    const role = String(caller?.role ?? "");
    if (role === SUPER_ADMIN_ROLE) return null;
    if (role === CLUB_ADMIN_ROLE) {
        return same(caller.idClub, member.id_club || member.teamClub) ? null : forbidden("هذا العضو لا يتبع ناديك");
    }
    if (role === TEAM_ADMIN_ROLE) {
        return same(caller.idTeam, member.id_team) ? null : forbidden("هذا العضو ليس في فريقك");
    }
    return NO_ROLE;
};

const NO_READ_ROLE = { code: "FORBIDDEN_ROLE", message: "لا يملك هذا الحساب الاطلاع على العضوية" };

/**
 * لماذا لا يطّلع هذا المستدعي على سجلّ هذا العضو — أو null إن جاز.
 *
 * كان assembly(id) عامّاً بلا توكن: أيّ متصفّح يقرأ أيّ عضو بمعرّفه، برقمه المدني
 * وهاتفه وأسماء ملفات بطاقته (2026-12-08). القراءة الآن على قاعدة التعديل نفسها:
 * مدير النظام الكل، والنادي أعضاء ناديه، والفريق أعضاء فريقه.
 *
 * @param {object} caller  { role, idClub, idTeam }
 * @param {object} member  { id_club, id_team, teamClub }
 */
export const memberReadProblem = (caller = {}, member = null) => {
    const problem = memberAccessProblem(caller, member);
    return problem?.code === NO_ROLE.code ? NO_READ_ROLE : problem;
};

/**
 * لماذا لا يطّلع هذا المستدعي على قائمة عضوية هذا النادي أو هذا الفريق — أو null.
 *
 * allAssemblyClub(idClub) وallAssemblyTeam(idTeam) كانتا عامّتين: allClub يعطي
 * معرّفات الأندية كلها، ثم allAssemblyClub يعطي كل عضو في الجمعية العمومية برقمه
 * المدني وهاتفه وملفات بطاقته — بلا حساب (2026-12-08). الآن:
 *
 *   - مدير النظام (1): كل نادٍ وكل فريق.
 *   - النادي (2): ناديه، وفرق ناديه.
 *   - الفريق (3): فريقه وحده — لا قائمة النادي كلها.
 *   - ما سواها: لا شيء.
 *
 * @param {object} caller  { role, idClub, idTeam }
 * @param {object} target  { idClub } لقائمة النادي، أو { idTeam, teamClub } لقائمة الفريق
 */
export const assemblyListProblem = (caller = {}, target = {}) => {
    const role = String(caller?.role ?? "");
    const byTeam = Boolean(target?.idTeam);
    if (role === SUPER_ADMIN_ROLE) return null;
    if (role === CLUB_ADMIN_ROLE) {
        if (byTeam) return same(caller.idClub, target.teamClub) ? null : forbidden("هذا الفريق لا يتبع ناديك");
        return same(caller.idClub, target?.idClub) ? null : forbidden("هذا ليس ناديك");
    }
    if (role === TEAM_ADMIN_ROLE) {
        if (byTeam) return same(caller.idTeam, target.idTeam) ? null : forbidden("هذا ليس فريقك");
        return forbidden("عضوية النادي كاملةً يطّلع عليها النادي");
    }
    return NO_READ_ROLE;
};

/**
 * لماذا لا يُنشئ هذا المستدعي عضواً بهذا النادي وهذا الفريق — أو null إن جاز.
 *
 * @param {object} caller  { role, idClub, idTeam }
 * @param {object} target  { id_club, id_team, teamClub } — ما في الطلب، ونادي فريقه
 */
export const memberCreateProblem = (caller = {}, target = {}) => {
    const role = String(caller?.role ?? "");
    if (role === SUPER_ADMIN_ROLE) return null;
    if (role === CLUB_ADMIN_ROLE) {
        if (!caller.idClub) return forbidden("حسابك غير مرتبط بنادٍ");
        if (target.id_club && !same(target.id_club, caller.idClub)) return forbidden("لا تُسجَّل العضوية في نادٍ آخر");
        if (target.id_team && !same(target.teamClub, caller.idClub)) return forbidden("الفريق المختار لا يتبع ناديك");
        return null;
    }
    if (role === TEAM_ADMIN_ROLE) {
        if (!caller.idTeam) return forbidden("حسابك غير مرتبط بفريق");
        if (target.id_team && !same(target.id_team, caller.idTeam)) return forbidden("لا تُسجَّل العضوية في فريقٍ آخر");
        if (target.id_club && caller.idClub && !same(target.id_club, caller.idClub)) return forbidden("لا تُسجَّل العضوية في نادٍ آخر");
        return null;
    }
    return NO_ROLE;
};

/** إضافة أهل النادي إلى العضوية دفعةً واحدة: ناديه هو، أو مدير النظام. */
export const clubBulkProblem = (caller = {}, idClub = null) => {
    const role = String(caller?.role ?? "");
    if (role === SUPER_ADMIN_ROLE) return null;
    if (role === CLUB_ADMIN_ROLE) return same(caller.idClub, idClub) ? null : forbidden("هذا ليس ناديك");
    return NO_ROLE;
};

/**
 * ما لا يُغيَّر بالتعديل إلا من مدير النظام: نادي العضو وفريقه.
 * الانتقال بين الفرق له طريقه، لا «تعديل» يكتب id_team آخر.
 */
export const ownershipFieldsFor = (caller = {}, fields = {}) => {
    if (String(caller?.role ?? "") === SUPER_ADMIN_ROLE) return fields;
    const { id_club, id_team, ...rest } = fields;
    return rest;
};

/**
 * لماذا لا يُضمّ عضو الجمعية العمومية إلى هذا الفريق — أو null إن جاز.
 *
 * عضوٌ في جمعية النادي بلا فريق (رُفع بالعضوية، أو حُذف من فريقه) يبحث عنه النادي
 * ليضعه في فريق: «مفروض يظهر إن هذا تابع لأي فريق أو غير… نريده في الضفتين»
 * (العميل، 2026-12-05). الضمّ أول فريقٍ له — أما من في فريقٍ فنقله بطلب انتقال،
 * لا بضمٍّ يكتب id_team آخر.
 *
 * @param {object} caller     { role, idClub }
 * @param {object} member     { id_club, id_team, teamClub, status }
 * @param {object} team       { id, id_club, name }
 * @param {object[]} liveTeams فرقٌ هو فيها الآن لاعباً أو جهازاً فنياً أو إدارياً: [{ id, name }]
 */
export const attachToTeamProblem = (caller = {}, member = null, team = null, liveTeams = []) => {
    if (!member) return { code: "MEMBER_NOT_FOUND", message: "العضو غير موجود" };
    if (!team) return { code: "TEAM_NOT_FOUND", message: "الفريق غير موجود" };
    const role = String(caller?.role ?? "");
    const memberClub = member.id_club || member.teamClub;
    if (role === CLUB_ADMIN_ROLE) {
        if (!same(caller.idClub, memberClub)) return forbidden("هذا العضو لا يتبع ناديك");
        if (!same(caller.idClub, team.id_club)) return forbidden("الفريق المختار لا يتبع ناديك");
    } else if (role === SUPER_ADMIN_ROLE) {
        if (memberClub && team.id_club && !same(memberClub, team.id_club)) return forbidden("الفريق من نادٍ غير نادي العضو");
    } else {
        return { code: "FORBIDDEN_ROLE", message: "ضمّ العضو إلى فريق من صلاحية النادي" };
    }
    // عضوٌ سابق انتقل انتقالاً دائماً (2026-12-27): ليس عضواً في هذا النادي ليُضمّ إلى فرقه.
    if (member.left) return { code: "MEMBER_LEFT_CLUB", message: "عضوٌ سابق انتقل إلى نادٍ آخر — تعود عضويته إن عاد بانتقالٍ دائم" };
    if (same(member.id_team, team.id)) return { code: "ALREADY_IN_TEAM", message: "العضو في هذا الفريق أصلاً" };
    if (member.id_team) return { code: "IN_ANOTHER_TEAM", message: "العضو في فريقٍ آخر — النقل بين الفرق بطلب انتقال" };
    const other = (liveTeams || []).find((t) => t && !same(t.id, team.id));
    if (other) return { code: "IN_ANOTHER_TEAM", message: `العضو مسجّل في «${other.name}» — النقل بين الفرق بطلب انتقال` };
    if (member.status === "waiting_club" || member.status === "rejected") {
        return { code: "NOT_APPROVED", message: "عضويته لم يعتمدها النادي بعد" };
    }
    return null;
};
