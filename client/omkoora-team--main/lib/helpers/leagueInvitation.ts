// دعوة الفريق إلى دورة: «المشاركة» ← «الانضمام» أو «الرفض».
//
// يُرسل إلى الخادم معرّف سطر المشاركة (participatingTeams[].id)، لا معرّف الدورة — كانت
// بطاقة الجوال ترسل الدورة فيرفضها الخادم: «فشل قبول الانضمام» (العميل، 2026-12-27).

/** سطر مشاركة هذا الفريق في الدورة، أو undefined. */
export const invitationOf = (league: any, idTeam: any) =>
    (league?.participatingTeams ?? []).find((entry: any) => entry?.team?.id === idTeam);

/**
 * انتهت الدورة؟ — قاعدة الخادم نفسها (isLeagueEnded في Resolvers/League.mjs): بعد آخر يوم
 * فيها لا تُقبل دعوةٌ ولا تُرفض. وانتهاء التسجيل وحده لا يمنعهما.
 */
export const leagueEnded = (league: any, now = new Date()) => {
    const raw = league?.expiryDate;
    if (!raw) return false;
    const expiry = new Date(raw);
    if (isNaN(expiry.getTime())) return false;
    expiry.setHours(23, 59, 59, 999);
    return now > expiry;
};

/** «المشاركة» تظهر لدعوةٍ تنتظر، في دورةٍ يقبل الخادم الردّ فيها. */
export const canAnswerInvitation = (league: any, idTeam: any) =>
    invitationOf(league, idTeam)?.status === "waiting" && !leagueEnded(league);
