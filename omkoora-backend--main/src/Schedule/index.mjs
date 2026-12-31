import cron from 'node-cron';
import {cleanUp as cleanUpExpiredLoan} from "./loanCleanup.mjs"
import {cleanUp as cleanUpExpiredSanctions} from "./sanctionCleanup.mjs"
import {cleanUp as stopTeamsWhoseRegistrationEnded} from "./teamRegistrationExpiry.mjs"
import { sendDueReminders as remindUpcomingMeetings } from "./meetingReminders.mjs"
import { sendDecisionNotices as remindDecisionOwners } from "./decisionReminders.mjs"
import { openMissingMemberFlows } from "./memberFlowRepair.mjs"
import { cleanUp as removeOldImportFiles } from "./importFilesCleanup.mjs"
import {cleanUp as refreshAgeClasses} from "./ageClassRefresh.mjs"
import { sendRenewalNotices } from "./renewalNotices.mjs"

// A stand-by instance (started during a zero-downtime deploy) must not run the
// nightly clean-up as well, or expired loans/sanctions get processed twice.
if (process.env.DISABLE_CRON === "true") {
    console.info("Scheduled jobs disabled (DISABLE_CRON=true)")
} else {
    cron.schedule('0 0 * * *', () => {
        cleanUpExpiredSanctions();
        cleanUpExpiredLoan();
    });
    // A registration period ends at midnight in Oman, whatever the server's
    // own clock says. Sign-in already refuses the team from that minute; this
    // turns its card «متوقف» and tells the club.
    cron.schedule('5 0 * * *', () => {
        stopTeamsWhoseRegistrationEnded();
    }, { timezone: 'Asia/Muscat' });
    // عضوٌ «بانتظار النادي» بلا طلب (2026-12-29): يُفتح طلبه مرةً بعد قيام الخادم، حين تستقرّ القاعدة.
    setTimeout(() => { void openMissingMemberFlows(); }, 60 * 1000);
    // تذكير الاجتماعات القادمة خلال 24 ساعة — مرةً لكل اجتماع.
    cron.schedule('*/15 * * * *', () => {
        remindUpcomingMeetings();
        // وقرارات الاجتماعات: اقتراب الاستحقاق، والتأخير.
        remindDecisionOwners();
    });
    // اللاعب الذي أكمل سنته اليوم ينتقل إلى فئته العمرية التالية.
    cron.schedule('10 0 * * *', () => {
        refreshAgeClasses();
    }, { timezone: 'Asia/Muscat' });
}

// ملفات استيراد Excel الأصلية: تُحذف بعد 12 شهراً، ويبقى سجلّ الاستيراد (2026-12-30). في 03:40 بتوقيت
// مسقط — بعيداً عن مهام منتصف الليل. ولا يُحذف إلا ما يعرفه جدول sheet_imports.
if (process.env.DISABLE_CRON !== "true") {
    cron.schedule('40 3 * * *', () => {
        void removeOldImportFiles();
    }, { timezone: 'Asia/Muscat' });
}

// مهلة تجديد انتساب الفرق (2026-12-31): إشعارات قبل 7 أيام وقبل يوم وعند القفل، في 00:20 بتوقيت مسقط —
// بعد بدء القفل بدقائق. والقفل نفسه لا ينتظرها: كل طلبٍ يقارن التاريخ بنفسه.
if (process.env.DISABLE_CRON !== "true") {
    cron.schedule('20 0 * * *', () => {
        void sendRenewalNotices();
    }, { timezone: 'Asia/Muscat' });
}
