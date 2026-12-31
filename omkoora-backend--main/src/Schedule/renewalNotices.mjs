// إشعارات مهلة تجديد الانتساب (العميل، 2026-12-31 — Helpers/teamRenewal.mjs): قبل 7 أيام، وقبل يوم
// (أو يومه)، وعند القفل — كلٌّ مرةً واحدة. كل يومٍ في 00:20 بتوقيت مسقط (Schedule/index.mjs)، بعد
// أول دقائق القفل. والقفل نفسه لا ينتظر هذه المهمة: كل طلبٍ يقارن التاريخ بنفسه (teamRenewalAccess.mjs).
//
// ما أُرسل يُكتب في due_notices بشرطٍ على قيمته السابقة: نسختان من الخادم تعملان معاً لا ترسلان
// الإشعار مرتين.

import sequelize from "sequelize";

import logger from "../Config/logger.mjs";
import { Club, RequestPayment, Team } from "../Models/index.mjs";
import { CreateDirectNotification } from "../Helpers/index.mjs";
import { isModuleEnabled } from "../Helpers/clubModules.mjs";
import { PAYMENT_SUBMITTED, PAYMENT_WAITING, TEAM_REGISTRATION } from "../Helpers/clubFees.mjs";
import {
    clubLockNotice, dueNoticeFor, dueNoticeText, NOTICE_LOCKED, omanToday, parseNotices, serializeNotices,
} from "../Helpers/teamRenewal.mjs";

const { Op } = sequelize;

export const sendRenewalNotices = async (today = omanToday()) => {
    try {
        const claims = await RequestPayment.findAll({
            where: {
                fee_type: TEAM_REGISTRATION, entity_id: null,
                due_date: { [Op.ne]: null }, status: [PAYMENT_WAITING, PAYMENT_SUBMITTED],
            },
        });
        const clubs = new Map();
        const teamsOn = async (idClub) => {
            if (!clubs.has(idClub)) {
                const club = await Club.findByPk(idClub, { attributes: ["id", "disabled_modules"] });
                clubs.set(idClub, !club || isModuleEnabled(club.disabled_modules, "teams"));
            }
            return clubs.get(idClub);
        };

        let sent = 0;
        for (const claim of claims) {
            const kind = dueNoticeFor(claim, today);
            // نادٍ أُطفئ قسم «الفرق» له: لا تذكير ولا قفل.
            if (!kind || !(await teamsOn(claim.id_club))) continue;
            const [changed] = await RequestPayment.update(
                { due_notices: serializeNotices([...parseNotices(claim.due_notices), kind]) },
                { where: { id: claim.id, due_notices: claim.due_notices ?? null } },
            );
            if (!changed) continue;
            await CreateDirectNotification({ id_team: claim.id_team, body: dueNoticeText(kind, claim, today) });
            if (kind === NOTICE_LOCKED) {
                const team = await Team.findByPk(claim.id_team, { attributes: ["id", "name"], paranoid: false });
                await CreateDirectNotification({ id_club: claim.id_club, body: clubLockNotice(claim, team?.name) });
            }
            sent += 1;
        }
        if (sent) logger.info(`renewalNotices: ${sent} notice(s) sent`);
        return sent;
    } catch (error) {
        logger.error(`renewalNotices: ${error?.message || error}`);
        return 0;
    }
};
