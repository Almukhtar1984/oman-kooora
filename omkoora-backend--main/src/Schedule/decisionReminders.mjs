// تنبيهات تنفيذ القرارات (وثيقة العميل، القسم 15): «عند اقتراب موعد تنفيذ القرار» للمسؤول،
// و«عند تأخر تنفيذ القرار» له ولصندوق النادي أو الفريق صاحب الاجتماع. كلٌّ مرةً لكل موعد،
// وفي ساعات النهار بمسقط. «متأخر» نفسها لا تنتظر هذه المهمة: تُحسب من تاريخ الاستحقاق.

import sequelize from "sequelize";

import { Meeting, MeetingDecision, Notification } from "../Models/index.mjs";
import { muscatDate } from "../Helpers/meetings.mjs";
import {
    DUE_SOON_DAYS, dueNotice, dueReminderDue, isDaytime, lateNotice, lateNoticeDue,
} from "../Helpers/meetingDecisions.mjs";
import { notifyMeetingViewers, pushToUser } from "../Helpers/meetingNotify.mjs";
import { sendPushToPerson } from "../Config/firebase.mjs";

const { Op } = sequelize;

const DAY_MS = 24 * 60 * 60 * 1000;

const tell = async (decision, body) => {
    if (!decision.id_user_responsible && !decision.id_person_responsible) return 0;
    const notification = await Notification.create({ body, id_user: decision.id_user_responsible || null, id_person: decision.id_person_responsible || null });
    if (decision.id_user_responsible) await pushToUser(decision.id_user_responsible, notification);
    if (decision.id_person_responsible) {
        Promise.resolve(sendPushToPerson(decision.id_person_responsible, { title: "متابعة القرارات", body, data: { category: "meeting" } })).catch(() => {});
    }
    return 1;
};

export const sendDecisionNotices = async (now = new Date()) => {
    const sent = { due: 0, late: 0 };
    if (!isDaytime(now)) return sent;
    try {
        const rows = await MeetingDecision.findAll({
            where: {
                status: { [Op.in]: ["new", "in_progress"] },
                issued_at: { [Op.ne]: null },
                closure_requested_at: null,
                due_date: { [Op.ne]: null, [Op.lte]: muscatDate(new Date(now.getTime() + DUE_SOON_DAYS * DAY_MS)) },
                [Op.or]: [{ due_reminder_sent_at: null }, { late_notice_sent_at: null }],
            },
        });
        if (!rows.length) return sent;
        // اجتماعٌ حُذف لا يُنبَّه على قراراته.
        const living = new Map((await Meeting.findAll({
            where: { id: { [Op.in]: rows.map((row) => row.id_meeting) } },
        })).map((meeting) => [String(meeting.id), meeting]));
        for (const decision of rows.filter((row) => living.has(String(row.id_meeting)))) {
            const late = lateNoticeDue(decision, now);
            if (!late && !dueReminderDue(decision, now)) continue;
            const column = late ? "late_notice_sent_at" : "due_reminder_sent_at";
            // يُعلَّم أولاً: مهمّتان متزامنتان لا تُنبّهان مرتين.
            const [claimed] = await MeetingDecision.update({ [column]: now }, { where: { id: decision.id, [column]: null } });
            if (!claimed) continue;
            if (late) {
                const body = lateNotice(decision);
                await tell(decision, body);
                // ولحسابات صاحب الاجتماع التي تراه — لا موجز النادي أو الفريق العام (2026-12-28).
                await notifyMeetingViewers(living.get(String(decision.id_meeting)), body, {
                    except: [decision.id_user_responsible, decision.id_person_responsible],
                });
                sent.late += 1;
            } else {
                sent.due += await tell(decision, dueNotice(decision, now));
            }
        }
    } catch (error) {
        console.error("decisionReminders error:", error?.message || error);
    }
    return sent;
};
