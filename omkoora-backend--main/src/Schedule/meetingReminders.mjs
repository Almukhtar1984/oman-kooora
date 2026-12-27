// تذكير «قبل موعد الاجتماع» (وثيقة العميل، القسم 15): مرةً واحدة في الساعات الـ24
// السابقة له، لمن دُعي ولم يعتذر. يجري كل ربع ساعة؛ وreminder_sent_at يمنع التكرار
// ولو جرت المهمة مرتين.

import sequelize from "sequelize";

import { Meeting, MeetingParticipant, Notification } from "../Models/index.mjs";
import { pushToUser } from "../Helpers/meetingNotify.mjs";
import { muscatDate, notifiable, reminderDue, reminderNotice } from "../Helpers/meetings.mjs";
import { sendPushToPerson } from "../Config/firebase.mjs";

const { Op } = sequelize;

const DAY_MS = 24 * 60 * 60 * 1000;

export const sendDueReminders = async (now = new Date()) => {
    let sent = 0;
    try {
        const today = muscatDate(now);
        const tomorrow = muscatDate(new Date(now.getTime() + DAY_MS));
        const meetings = await Meeting.findAll({
            where: {
                status: "scheduled",
                invitations_sent_at: { [Op.ne]: null },
                reminder_sent_at: null,
                meeting_date: { [Op.in]: [today, tomorrow] },
            },
        });
        for (const meeting of meetings.filter((m) => reminderDue(m, now))) {
            // يُعلَّم أولاً: مهمّتان متزامنتان لا تذكّران مرتين.
            const [claimed] = await Meeting.update({ reminder_sent_at: now }, { where: { id: meeting.id, reminder_sent_at: null } });
            if (!claimed) continue;
            const participants = await MeetingParticipant.findAll({ where: { id_meeting: meeting.id, invited_at: { [Op.ne]: null } } });
            const body = reminderNotice(meeting);
            for (const p of participants.filter((row) => notifiable(row, { onlyAccepted: true }))) {
                const notification = await Notification.create({ body, id_user: p.id_user || null, id_person: p.id_person || null });
                if (p.id_user) await pushToUser(p.id_user, notification);
                if (p.id_person) {
                    Promise.resolve(sendPushToPerson(p.id_person, { title: "تذكير بالاجتماع", body, data: { category: "meeting" } }))
                        .catch(() => {});
                }
                sent += 1;
            }
        }
    } catch (error) {
        console.error("meetingReminders error:", error?.message || error);
    }
    return sent;
};
