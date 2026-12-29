// ما تفعله نهاية الطريق بالطلب نفسه — الجانب الذي يلمس قاعدة البيانات.
//
// The decision of WHICH outcome a stage carries is pure (requestFlow.outcomeOf);
// this file performs it. A transfer moves its player only here, at the final
// approval — never at the moment the two clubs agree — because the owner's rule
// is that nothing passes without the club's approval AND its fee.

import logger from "../Config/logger.mjs";
import db from "../Config/DBContact.mjs";
import { Assembly, PlayerRelease, Players, RequestPayment, Team, TechnicalApparatus, Transfer } from "../Models/index.mjs";
import { unsettledCounterFees } from "./requestFlow.mjs";
import { CreateNotificationTeam } from "./Notification.mjs";
import { nextMembershipNumber } from "./membershipNumber.mjs";
import { muscatDate } from "./omanTime.mjs";
import { loanApprovalProblem } from "./loanDates.mjs";
import { markMemberLeft, movedPerson, permanentMove } from "./transferMembership.mjs";

/** اللاعب أو عضو الجهاز الفني الذي يخصّه الانتقال. */
const subjectOf = (transfer) => {
    const isTech = !transfer.id_player && !!transfer.id_technical_apparatus;
    return {
        Model: isTech ? TechnicalApparatus : Players,
        id: isTech ? transfer.id_technical_apparatus : transfer.id_player,
        type: isTech ? "technical" : "player",
    };
};

/**
 * هل يمكن تنفيذ هذا الأثر الآن؟ يُسأل قبل نقل الطلب، كي لا يُعتمد طلبٌ لا يمكن
 * تنفيذه — لاعبٌ يُعتمد انتقاله ولا فريق ينتقل إليه.
 */
export const outcomeBlocker = async (flow, outcome) => {
    if (outcome !== "finalize") return null;
    const transfer = await Transfer.findByPk(flow.entity_id);
    if (!transfer) return { code: "TRANSFER_NOT_FOUND", message: "سجلّ الانتقال غير موجود" };
    if (!transfer.id_team_to) {
        return {
            code: "TRANSFER_TEAM_REQUIRED",
            message: "اختر الفريق الذي سينضم إليه اللاعب في ناديك قبل الاعتماد النهائي",
        };
    }
    // والإعارة لا تُعتمد بنهايةٍ غائبة أو مضت (بتوقيت عُمان): يعود لاعبها في الجولة الليلية نفسها،
    // أو لا يعود أبداً. والمنع هنا قبل أي كتابة: الطلب يبقى «مراجعة المدفوع» بدفعه أو إعفائه، ويُعدَّل
    // التاريخ من صفحة الإعارات ← تمديد (updateLoan) ثم يُعتمد.
    if (transfer.transition_type === "loan") {
        const late = loanApprovalProblem(transfer, muscatDate());
        if (late) return late;
    }
    // ورسوم النادي المُرسِل — إن طالب بها — تُعتمد قبل أن يتحرّك اللاعب.
    const payments = await RequestPayment.findAll({ where: { entity_type: "transfer", entity_id: transfer.id } });
    const pending = unsettledCounterFees(payments, flow.id_club);
    if (pending.length) {
        const total = pending.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
        return {
            code: "COUNTER_FEE_PENDING",
            message: `رسوم النادي المُرسِل (${total} ر.ع) لم تُعتمد بعد — يعتمد إيصالها النادي المُرسِل من مدفوعاته`,
        };
    }
    return null;
};

const finalizeTransfer = async (flow) => {
    const transfer = await Transfer.findByPk(flow.entity_id);
    if (!transfer) return;
    const subject = subjectOf(transfer);

    // الانتقال الدائم بين ناديين: سجلّ عضويته في النادي المُرسِل يصير «سابقاً» في المعاملة
    // نفسها التي ينتقل فيها (2026-12-27). وطلب عضويته في النادي المستقبِل يُفتح بعدها
    // (openTransferMembership)، وفشله لا يُسقط الاعتماد.
    const move = await permanentMove(transfer);
    const card = move ? (await movedPerson(transfer)).card : null;
    const today = muscatDate();

    await db.transaction(async (transaction) => {
        // تاريخ الانتقال هو تاريخ اعتماده — لا يكتبه أحد.
        await transfer.update({ status: "accepted", date_start: transfer.date_start || today }, { transaction });
        await subject.Model.update(
            { status: "accepted", id_team: transfer.id_team_to },
            { where: { id: subject.id }, transaction },
        );
        if (move && card) await markMemberLeft({ card, from: move.from, to: move.to, today, transaction });
    });
    if (transfer.transition_type === "loan" && transfer.id_team_from) {
        void CreateNotificationTeam("loan", "accepted", transfer.id_team_from, subject.id, subject.type);
    }
};

const abandonTransfer = async (flow) => {
    const transfer = await Transfer.findByPk(flow.entity_id);
    if (!transfer) return;
    const subject = subjectOf(transfer);

    await transfer.update({ status: "rejected" });
    // اللاعب باقٍ في فريقه، ويعود فاعلاً كما كان قبل الطلب.
    await subject.Model.update(
        { status: "accepted" },
        { where: { id: subject.id, status: "waiting_club" } },
    );
    if (transfer.transition_type === "loan" && transfer.id_team_from) {
        void CreateNotificationTeam("loan", "rejected", transfer.id_team_from, subject.id, subject.type);
    }
};

const releasePlayer = async (flow, { id_user }) => {
    const release = await PlayerRelease.findByPk(flow.entity_id);
    if (!release) return;
    await release.update({ status: "accepted", decided_at: new Date(), id_decided_by: id_user || null });
    // الغاية كلها: يخرج من فريقه ويصير قابلاً للتسجيل في غيره. وسجلّه وسجلّ
    // الاستقالة يحفظان من أين جاء.
    await Players.update({ id_team: null }, { where: { id: release.id_player } });
    if (release.id_team) {
        void CreateNotificationTeam("player", "accepted", release.id_team, release.id_player, "player");
    }
};

const refuseRelease = async (flow, { id_user, reason }) => {
    const release = await PlayerRelease.findByPk(flow.entity_id);
    if (!release) return;
    await release.update({
        status: "rejected", note: reason || release.note || null,
        decided_at: new Date(), id_decided_by: id_user || null,
    });
    if (release.id_team) {
        void CreateNotificationTeam("player", "rejected", release.id_team, release.id_player, "player");
    }
};

// الفريق المعتمد تُفتح له إضافة اللاعبين؛ ومن رُفض تسجيله تبقى مغلقة. وإشعاره
// إشعار الاعتماد نفسه (requestFlowRunner.mjs)، لا إشعارٌ ثانٍ للحدث الواحد.
const openTeam = async (flow) => {
    await Team.update({ enableAddPlayer: true }, { where: { id: flow.entity_id } });
};

const closeTeam = async (flow) => {
    await Team.update({ enableAddPlayer: false }, { where: { id: flow.entity_id } });
};

// العضو المعتمد: عضويته تبدأ يوم اعتماده، واشتراك سنته قائم — سدّد رسومه أو
// أعفاه النادي. وما كتبه الفريق من تاريخٍ يبقى. ورقم عضويته يأخذه الآن: من لم
// يُعتمد لا رقم له، ومن اعتُمد مرةً لا يتغيّر رقمه.
const admitMember = async (flow) => db.transaction(async (transaction) => {
    const member = await Assembly.findByPk(flow.entity_id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!member) return;
    const today = muscatDate();
    const idClub = member.id_club || flow.id_club;
    await member.update({
        membership_date: member.membership_date || today,
        subscription_date: today,
        id_club: idClub,
        membership_number: member.membership_number || await nextMembershipNumber(db, idClub, transaction),
    }, { transaction });
});

const PERFORM = {
    admit_member: admitMember,
    finalize: finalizeTransfer,
    abandon: abandonTransfer,
    release: releasePlayer,
    refuse: refuseRelease,
    open_team: openTeam,
    close_team: closeTeam,
};

/** ينفّذ الأثر. يرمي عند الفشل، كي يُعاد الطلب إلى مرحلته ولا يُعتمد على الورق وحده. */
export const performOutcome = async (flow, outcome, context = {}) => {
    const perform = PERFORM[outcome];
    if (!perform) return;
    try {
        await perform(flow, context);
    } catch (error) {
        logger.error(`requestOutcomes.${outcome}: ${error?.message || error}`);
        throw error;
    }
};
