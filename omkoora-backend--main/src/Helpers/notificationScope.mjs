// أيّ إشعارات يقرؤها المستدعي أو يعلّمها مقروءة.
//
// كان `allNotificationClub(idClub)` و`allNotificationTeam(idTeam)` و
// `markNotificationsAsRead(idClub, idTeam)` تعمل على أيّ معرّف ترسله الواجهة،
// ولا تطلب إلا حساباً مسجَّلاً — فأيّ حساب يقرأ إشعارات نادٍ آخر أو فريق آخر
// (وفيها أسماء لاعبين وأعضاء واجتماعات) ويعلّمها مقروءة. ونداء التعليم بلا
// معرّفين كان يعلّم كلّ إشعارات المنصّة مقروءة.
//
// فالخادم يقرّر من الحساب نفسه، كما في المراسلات (scopedClub / scopedTeam):
//   - حساب النادي (٢): إشعارات ناديه وحده، أياً كان المعرّف المرسَل.
//   - حساب الفريق (٣): إشعارات فريقه وحده.
//   - المشرف العام (١): المعرّف الذي يرسله.
//   - وغيرهم: لا شيء.
//
// القرار هنا محض (بلا قاعدة بيانات) ليُختبر؛ ومعرفة نادي المستدعي وفريقه في
// clubScope.mjs.

export const SUPER_ADMIN_ROLE = "1";
export const CLUB_ADMIN_ROLE = "2";
export const TEAM_ADMIN_ROLE = "3";

const present = (id) => id !== undefined && id !== null && String(id).trim() !== "";

// المستدعي في كل الدوال أدناه: { role, idClub, idTeam } — idClub ناديه إن كان
// حساب نادٍ، وidTeam فريقه إن كان حساب فريق، كما يقرؤهما الخادم من حسابه.
const roleOf = (caller) => (caller?.role === undefined || caller?.role === null ? null : String(caller.role));

/** شرط إشعارات النادي التي يقرؤها المستدعي، أو null إن لم يكن له منها شيء. */
export const clubFeedWhere = (caller, idClub) => {
    const role = roleOf(caller);
    if (role === SUPER_ADMIN_ROLE) return present(idClub) ? { id_club: idClub } : null;
    if (role === CLUB_ADMIN_ROLE) return present(caller.idClub) ? { id_club: caller.idClub } : null;
    return null;
};

/** شرط إشعارات الفريق التي يقرؤها المستدعي، أو null إن لم يكن له منها شيء. */
export const teamFeedWhere = (caller, idTeam) => {
    const role = roleOf(caller);
    if (role === SUPER_ADMIN_ROLE) return present(idTeam) ? { id_team: idTeam } : null;
    if (role === TEAM_ADMIN_ROLE) return present(caller.idTeam) ? { id_team: caller.idTeam } : null;
    return null;
};

/**
 * شرط الإشعارات التي يعلّمها المستدعي مقروءة، أو null فلا يُعلَّم شيء.
 *
 * حساب النادي يعلّم صندوق ناديه وحساب الفريق صندوق فريقه — وهو ما تفعله
 * الواجهتان. المشرف العام يحدّد بالمعرّفين كما كان، لكن نداءً بلا معرّفين لا
 * يصير «علّم كلّ شيء».
 */
export const markReadWhere = (caller, { idClub, idTeam } = {}) => {
    const role = roleOf(caller);
    if (role === SUPER_ADMIN_ROLE) {
        const where = {};
        if (present(idClub)) where.id_club = idClub;
        if (present(idTeam)) where.id_team = idTeam;
        return Object.keys(where).length ? where : null;
    }
    if (role === CLUB_ADMIN_ROLE) return clubFeedWhere(caller, idClub);
    if (role === TEAM_ADMIN_ROLE) return teamFeedWhere(caller, idTeam);
    return null;
};
