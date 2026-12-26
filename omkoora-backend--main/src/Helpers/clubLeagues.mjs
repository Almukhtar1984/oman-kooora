// دورات النادي وفرقه (العميل، 2026-12-27: «أي نادٍ يفتح بطولة تصل لجميع الفرق التابعة
// لذلك النادي فقط»).
//
// كانت «المسابقات» في لوحة الفريق لا تعرض إلا دورةً للفريق فيها سطر مشاركة — دعوةٌ من
// «إضافة فرق». فالدورة التي ينشئها النادي لا يراها أي فريق منه حتى يدعوه، ولا يعرف أحدٌ
// أنها فُتحت. الآن: دورة النادي تظهر لكل فرقه، ويصل كل فريقٍ إشعارٌ حين تُنشأ. وفرق
// الأندية الأخرى لا تراها إلا إذا أُضيفت إليها فرقاً مشاركة.

import { Op } from "sequelize";

import logger from "../Config/logger.mjs";
import { League, ParticipatingTeams, Team } from "../Models/index.mjs";
import { CreateDirectNotification } from "./Notification.mjs";
import { forbid } from "./accessScope.mjs";

// نصّ الإشعار عمودٌ من 255 حرفاً: نصٌّ أطول يُسقط الإشعار كله بصمت.
const NOTICE_MAX = 255;

/** «دورة جديدة من ناديك: … — التسجيل من … إلى …». */
export const leagueNotice = ({ name, inscriptionStartDate, inscriptionExpiryDate } = {}) => {
    const title = String(name ?? "").trim().slice(0, 150) || "دورة";
    const window = inscriptionStartDate && inscriptionExpiryDate
        ? ` — التسجيل من ${inscriptionStartDate} إلى ${inscriptionExpiryDate}`
        : inscriptionExpiryDate ? ` — آخر موعد للتسجيل ${inscriptionExpiryDate}` : "";
    return `دورة جديدة من ناديك: «${title}»${window} — تجدها في «المسابقات»`.slice(0, NOTICE_MAX);
};

/** يُبلَّغ كل فريقٍ في نادي الدورة — ولا فريقٌ من نادٍ آخر. أفضل جهد: لا يُسقط الإنشاء. */
export const notifyClubTeams = async (league) => {
    try {
        if (!league?.id_club) return 0;
        const teams = await Team.findAll({ where: { id_club: league.id_club }, attributes: ["id"] });
        const body = leagueNotice(league);
        await Promise.all(teams.map((team) => CreateDirectNotification({ id_team: team.id, body })));
        return teams.length;
    } catch (error) {
        logger.error(`clubLeagues.notifyClubTeams(${league?.id}): ${error?.message || error}`);
        return 0;
    }
};

/**
 * الدورات التي يراها فريقٌ في «المسابقات»: ما أُضيف إليه فريقاً مشاركاً (من أي نادٍ)،
 * ودورات ناديه كلها. كلٌّ مرةً واحدة، الأحدث أولاً.
 */
export const leaguesForTeam = async (idTeam) => {
    if (!idTeam) return [];
    const [team, entries] = await Promise.all([
        Team.findByPk(idTeam, { attributes: ["id", "id_club"] }),
        ParticipatingTeams.findAll({ where: { id_team: idTeam }, attributes: ["id_league"] }),
    ]);
    const joined = [...new Set(entries.map((entry) => entry.id_league).filter(Boolean))];
    const where = team?.id_club
        ? { [Op.or]: [{ id: { [Op.in]: joined } }, { id_club: team.id_club }] }
        : { id: { [Op.in]: joined } };
    if (!team?.id_club && !joined.length) return [];
    const leagues = await League.findAll({ where });
    return leagues.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
};

/**
 * الفرق المضافة إلى دورةٍ فرقٌ موجودة فعلاً — من النادي أو من خارجه، لكن لا معرّفٌ مكتوب
 * باليد لفريقٍ لا وجود له أو حُذف.
 */
export const assertTeamsExist = async (idTeams) => {
    const ids = [...new Set((idTeams || []).filter((id) => id && id !== ""))];
    if (!ids.length) return;
    const found = await Team.findAll({ where: { id: { [Op.in]: ids } }, attributes: ["id"] });
    if (found.length !== ids.length) forbid("بين الفرق المختارة فريقٌ غير موجود", "TEAM_NOT_FOUND");
};
