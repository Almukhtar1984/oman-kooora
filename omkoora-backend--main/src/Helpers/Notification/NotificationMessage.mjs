// إشعار الرسالة الجديدة لمستقبِليها الحقيقيين.
//
// كان الإشعار يُبنى في LoggingPlugin من مدخلات الواجهة: `"id_team_receiver" in
// content` صحيحٌ دائماً لأن اللوحتين ترسلانه — null لـ«جميع الفرق» ولرسالة الفريق
// إلى ناديه — فيُكتب الإشعار بلا فريق ولا نادٍ ولا يصل أحداً. الآن يُبنى بعد
// الإرسال من الصفوف المكتوبة نفسها: كل فريقٍ مستقبِل، وكل فرق النادي للتعميم،
// ونادي الفريق لرسالته إليه (العميل، 2026-12-08: «الطلبات والإشعارات»).
//
// المسودة لا تُخبِر أحداً؛ تُخبِر حين تُرسل.

import { Team } from "../../Models/index.mjs";
import { CreateDirectNotification } from "../Notification.mjs";
import { messageNotice, notificationTargets } from "../messageTransactions.mjs";
import logger from "../../Config/logger.mjs";

/**
 * @param {object[]} rows   صفوف الإرسال الواحد (تحمل رقم المعاملة نفسه)
 * @param {object}   opts   { reply } — ردٌّ على معاملة قائمة
 */
export const notifyNewMessage = async (rows = [], { reply = false } = {}) => {
    try {
        const sent = (rows || []).filter((row) => row && !row.is_draft);
        if (!sent.length) return;
        const first = sent[0];

        const senderTeam = first.id_team_sender
            ? await Team.findByPk(first.id_team_sender, { attributes: ["id", "id_club"] })
            : null;
        const broadcast = sent.some((row) => !row.id_team_receiver && row.id_club_sender);
        const clubTeams = broadcast
            ? (await Team.findAll({ where: { id_club: first.id_club_sender }, attributes: ["id"] })).map((team) => team.id)
            : [];

        const targets = notificationTargets(sent, { clubTeams, senderTeamClub: senderTeam?.id_club || null });
        const body = messageNotice({ subject: first.subject, reference: first.reference, reply });
        await Promise.all(targets.map((target) => CreateDirectNotification({ ...target, body })));
    } catch (error) {
        logger.error(`notifyNewMessage: ${error?.message || error}`);
    }
};
