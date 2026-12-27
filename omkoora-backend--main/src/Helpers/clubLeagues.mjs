// دورات النادي وفرقه (العميل، 2026-12-27: «أي نادٍ يفتح بطولة تصل لجميع الفرق التابعة
// لذلك النادي فقط»).
//
// كانت «المسابقات» في لوحة الفريق لا تعرض إلا دورةً للفريق فيها سطر مشاركة — دعوةٌ من
// «إضافة فرق». فالدورة التي ينشئها النادي لا يراها أي فريق منه حتى يدعوه، ولا يعرف أحدٌ
// أنها فُتحت. الآن: دورة النادي تظهر لكل فرقه، ويصل كل فريقٍ إشعارٌ حين تُنشأ. وفرق
// الأندية الأخرى لا تراها إلا إذا أُضيفت إليها فرقاً مشاركة.

import { Op } from "sequelize";

import logger from "../Config/logger.mjs";
import { League, ParticipatingTeams, ParticipatingTechnicalStaff, Team, TechnicalApparatus } from "../Models/index.mjs";
import { CreateDirectNotification } from "./Notification.mjs";
import { forbid } from "./accessScope.mjs";

// نصّ الإشعار عمودٌ من 255 حرفاً: نصٌّ أطول يُسقط الإشعار كله بصمت.
const NOTICE_MAX = 255;

/**
 * «دورة جديدة من ناديك: … — التسجيل من … إلى …». والفريق المدعوّ يُقال له إنه دُعي، وأين
 * يردّ.
 */
export const leagueNotice = ({ name, inscriptionStartDate, inscriptionExpiryDate } = {}, { invited = false } = {}) => {
    const title = String(name ?? "").trim().slice(0, 150) || "دورة";
    const window = inscriptionStartDate && inscriptionExpiryDate
        ? ` — التسجيل من ${inscriptionStartDate} إلى ${inscriptionExpiryDate}`
        : inscriptionExpiryDate ? ` — آخر موعد للتسجيل ${inscriptionExpiryDate}` : "";
    return (invited
        ? `دُعي فريقك إلى دورة من ناديك: «${title}»${window} — ردّ من «المسابقات» ← «المشاركة»`
        : `دورة جديدة من ناديك: «${title}»${window} — تجدها في «المسابقات»`).slice(0, NOTICE_MAX);
};

/** يُبلَّغ كل فريقٍ في نادي الدورة — ولا فريقٌ من نادٍ آخر. أفضل جهد: لا يُسقط الإنشاء. */
export const notifyClubTeams = async (league, { invited = false } = {}) => {
    try {
        if (!league?.id_club) return 0;
        const teams = await Team.findAll({ where: { id_club: league.id_club }, attributes: ["id"] });
        const body = leagueNotice(league, { invited });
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

// ——— دعوة فرقٍ إلى الدورة (العميل، 2026-12-27: «بطولة الشباب ما فيها خيار مشاركة») ———
//
// الدورة صارت تظهر لفرق ناديها، ومن لم يُدعَ لا يجد زرّاً. والنادي صاحب القرار: لا
// انضمام ذاتي. فعند الإنشاء يدعو النادي فرقه كلها بخيارٍ واحد، والفريق يقبل أو يرفض.

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** المجموعة التي يُوضع فيها الفريق رقم index: A ثم B… بالتناوب على عدد المجموعات. */
export const defaultGroup = (index, numberGroups) =>
    LETTERS[index % Math.min(Math.max(Number(numberGroups) || 1, 1), LETTERS.length)];

/**
 * يسجّل الفرق في الدورة «بانتظار ردّها» — الطريق الواحد لـ«إضافة فرق» ولدعوة فرق النادي:
 * لا يُدعى فريقٌ إلى الدورة نفسها مرتين، ويُستورد جهازه الفني المقبول.
 *
 * @returns {Promise<object[]>} الأسطر الجديدة.
 */
export const enrollTeams = async (rows) => {
    const leagueIds = [...new Set(rows.map((row) => row.id_league))];
    const existing = await ParticipatingTeams.findAll({
        where: { id_league: { [Op.in]: leagueIds } },
        attributes: ["id_league", "id_team"],
        raw: true,
    });
    const seen = new Set(existing.map((entry) => `${entry.id_league}::${entry.id_team}`));
    const fresh = rows.filter((row) => {
        const key = `${row.id_league}::${row.id_team}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    if (!fresh.length) return [];
    const created = await ParticipatingTeams.bulkCreate(fresh);

    // جهاز الفريق الفني المقبول يُستورد مع دعوته، فلا تفتح «عرض جهاز فني» فارغة. وتعثّره
    // لا يُسقط الدعوة.
    try {
        const teamIds = [...new Set(created.map((entry) => entry.id_team).filter(Boolean))];
        const staff = teamIds.length
            ? await TechnicalApparatus.findAll({ where: { id_team: { [Op.in]: teamIds }, status: "accepted" }, attributes: ["id", "id_team"] })
            : [];
        const byTeam = new Map();
        for (const member of staff) byTeam.set(member.id_team, [...(byTeam.get(member.id_team) || []), member.id]);
        const staffRows = created.flatMap((entry) => (byTeam.get(entry.id_team) || [])
            .map((id) => ({ id_participating_team: entry.id, id_technical_apparatus: id })));
        if (staffRows.length) await ParticipatingTechnicalStaff.bulkCreate(staffRows);
    } catch (error) {
        logger.error(`clubLeagues.enrollTeams: auto-import technical staff failed: ${error?.message || error}`);
    }
    return created;
};

/**
 * فرق النادي التي تُدعى إلى دورته الجديدة. عدد فرق الدورة إن كان فوق الصفر حدٌّ لا تُتجاوز:
 * لا تُختار بعض الفرق دون بعضٍ بصمت، بل يُقال للنادي.
 */
export const clubTeamsToInvite = async (id_club, numberTeams) => {
    if (!id_club) return [];
    const teams = await Team.findAll({ where: { id_club }, attributes: ["id"] });
    const limit = Number(numberTeams) || 0;
    if (limit > 0 && teams.length > limit) {
        forbid(`في ناديك ${teams.length} فريقاً وعدد فرق الدورة ${limit} — زد عدد الفرق، أو ألغِ «دعوة كل فرق النادي» وادعُ الفرق من «إضافة فرق»`,
            "TOO_MANY_TEAMS");
    }
    return teams.map((team) => team.id);
};

// ——— الدورة المكررة ———
//
// في الإنتاج دوراتٌ بالاسم والتواريخ نفسها أُنشئت في الثانية نفسها (ضغطتان على «تأكيد»)،
// فصارت الفرق ترى نسخاً فارغة.

export const TWIN_WINDOW_MS = 2 * 60 * 1000;
const TWIN_FIELDS = ["name", "startDate", "expiryDate", "inscriptionStartDate", "inscriptionExpiryDate"];

const twinKey = (id_club, content) =>
    [id_club ?? "", ...TWIN_FIELDS.map((field) => String(content?.[field] ?? "").trim())].join("|");

// ما يُنشأ الآن: طلبان متزامنان لا يمرّان كلاهما قبل أن يُكتب الأول. الخادم عمليةٌ واحدة.
const creating = new Set();

/**
 * يمنع دورةً تطابق دورةً للنادي نفسه — الاسم والتواريخ — أُنشئت خلال آخر دقيقتين، أو تُنشأ
 * الآن. ويعيد دالّةً تُستدعى بعد الإنشاء.
 */
const DUPLICATE = "أُنشئت هذه الدورة قبل لحظات بالاسم والتواريخ نفسها — حدّث الصفحة";

export const holdLeagueCreation = async (id_club, content, now = Date.now()) => {
    const key = twinKey(id_club, content);
    // يُحجز قبل أي انتظار: الطلب الثاني في اللحظة نفسها يجده محجوزاً.
    if (creating.has(key)) forbid(DUPLICATE, "LEAGUE_DUPLICATE");
    creating.add(key);
    const release = () => creating.delete(key);
    try {
        const twin = await League.findOne({
            where: {
                id_club: id_club ?? null,
                ...Object.fromEntries(TWIN_FIELDS.map((field) => [field, content?.[field] ?? null])),
                createdAt: { [Op.gte]: new Date(now - TWIN_WINDOW_MS) },
            },
            attributes: ["id"],
        });
        if (twin) forbid(DUPLICATE, "LEAGUE_DUPLICATE");
    } catch (error) {
        release();
        throw error;
    }
    return release;
};

