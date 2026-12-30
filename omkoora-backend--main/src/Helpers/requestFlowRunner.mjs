// تشغيل مسار الطلب: ما يحدث في قاعدة البيانات حين ينتقل الطلب من مرحلة لأخرى.
//
// The decisions live in requestFlow.mjs and stay pure. This file is the hands:
// it opens a flow when a request is created, moves it when someone acts, keeps
// the request's own legacy `status` column in step, raises the fee the club
// bills when the road reaches payment, performs the request's effect at the
// final approval (requestOutcomes.mjs), and tells the other side what happened.
//
// كل ما هنا «أفضل جهد»: فتح المسار أو تسجيل حدث لا يجوز أن يُسقط تسجيل لاعب.
// الطلب نفسه هو الأصل، والخط خدمةٌ فوقه — فإن تعثّر الخط سُجّل الخطأ ومضى
// الطلب. أما الانتقال بين المراحل فيردّ نتيجته للمستدعي، لأنه هو الإجراء.

import logger from "../Config/logger.mjs";
import sequelize from "sequelize";
import {
    Assembly, ClubFee, PaymentTransaction, Person, PlayerRelease, Players, RequestFlow, RequestFlowEvent, RequestPayment,
    Transfer,
} from "../Models/index.mjs";
import { CreateDirectNotification } from "./Notification.mjs";
import {
    FEE_FALLBACK, feeTypeFor, isExternalMove, isPaidOnline, normalizeAmount, paidOnlineRefusal, roadCertificateYear,
    PAYMENT_WAITING, PAYMENT_SUBMITTED, PAYMENT_ACCEPTED,
} from "./clubFees.mjs";
import { createPendingCertificate } from "./certificateIssuer.mjs";
import { restartFlowForms, syncFlowForms } from "./eFormDocuments.mjs";
import { CANCEL_REASONS } from "./eForms.mjs";
import {
    canAdvance, suggestedFee, legacyStatusFor, legacyDecisionMove, outcomeOf, stageLabelFor,
    requestTypeInfo, requestTypeLabel, drivesFlow, isDone,
    SUBMITTED, REJECTED_INITIAL, CLUB_PROCESSING, AWAITING_PAYMENT, PAID_REVIEW,
    APPROVED, REJECTED_FINAL, CANCELLED,
} from "./requestFlow.mjs";

const { Op } = sequelize;
import { outcomeBlocker, performOutcome } from "./requestOutcomes.mjs";
import { permanentMove, prepareTransferMember } from "./transferMembership.mjs";

// السجلّ الذي يحمل الحالة القديمة لكل نوع طلب.
const ENTITY_MODELS = {
    player:         Players,
    transfer:       Transfer,
    player_release: PlayerRelease,
    assembly:       Assembly,
};

/**
 * لماذا لا يُضاف لاعبٌ إلى هذا الفريق — أو null إن جاز.
 *
 * فريقٌ تسجيله على الطريق لم يُعتمد بعد يُقال له ذلك، لا «أوقفها النادي». ويسري
 * على كل باب يدخل منه لاعب: الإضافة واحداً واحداً، والاستيراد من ملف.
 *
 * @param {{id:string, enableAddPlayer?:boolean}|null} team
 */
export const addPlayerRefusal = async (team) => {
    if (!team || team.enableAddPlayer !== false) return null;
    const registration = await RequestFlow.findOne({
        where: { entity_type: "team", entity_id: team.id, stage: { [Op.notIn]: [APPROVED, REJECTED_FINAL, CANCELLED] } },
        attributes: ["id"],
    });
    return registration
        ? "انتساب فريقك للنادي بانتظار الرسوم والاعتماد — تُفتح إضافة اللاعبين عند اعتماده (تابعه من «الطلبات»)"
        : "إضافة اللاعبين متوقفة لهذا الفريق من قبل النادي";
};

/** مسار طلب بعينه، ومعه خطّه مرتباً من الأقدم للأحدث. */
export const flowFor = async (entity_type, entity_id, { withEvents = true } = {}) => {
    if (!entity_type || !entity_id) return null;
    return RequestFlow.findOne({
        where: { entity_type, entity_id },
        include: withEvents
            ? [{ model: RequestFlowEvent, as: "events", required: false }]
            : [],
        order: withEvents ? [[{ model: RequestFlowEvent, as: "events" }, "createdAt", "ASC"]] : undefined,
    });
};

const addEvent = async (flow, { stage, note = null, actor = "system", id_user = null }) => {
    try {
        await RequestFlowEvent.create({ id_flow: flow.id, stage, note, actor, id_user });
    } catch (error) {
        logger.error(`requestFlow.addEvent: ${error?.message || error}`);
    }
};

/**
 * يفتح مساراً للطلب حين يُنشأ — ولا يفتح ثانياً إن كان مفتوحاً.
 *
 * الجدول يمنع التكرار بمفتاح فريد على (entity_type, entity_id)، وهذه الدالة
 * تحترمه بدل أن تصطدم به: الطلب الواحد مسار واحد.
 */
export const openFlow = async ({
    request_type, entity_type, entity_id, id_club = null, id_team = null,
    stage = SUBMITTED, actor = "team", id_user = null, note = null,
    // طلبٌ يُفتح معتمداً بلا رسوم (استيراد النادي من Excel)، وبلا إشعارٍ لكل سطر.
    fee_waived = false, quiet = false,
    // معاملة المستدعي (2026-12-29): الطلب وسجلّه يُكتبان معاً أو لا يُكتب شيء — كان عضوٌ يُكتب
    // «بانتظار النادي» بلا طلبٍ يراه النادي. داخلها يرمي الخطأ (فتُلغى المعاملة) بدل أن يُبتلع،
    // ولا تُولَّد الاستمارة: يولّدها المستدعي بعد الالتزام. وللطلب «المقدَّم» وحده — أو المعتمد
    // سلفاً المعفى بلا إشعار (استيراد النادي من Excel في معاملته، 2026-12-30): لا مطالبة له ولا إعلان.
    transaction = null,
}) => {
    const inside = transaction ? { transaction } : undefined;
    try {
        const importedApproved = stage === APPROVED && fee_waived && quiet;
        if (transaction && stage !== SUBMITTED && !importedApproved) {
            throw new Error("openFlow: a transaction opens a submitted (or imported approved) flow only");
        }
        if (!requestTypeInfo(request_type) || !entity_type || !entity_id) return null;

        const existing = await RequestFlow.findOne({ where: { entity_type, entity_id }, ...inside });
        if (existing) return existing;

        const flow = await RequestFlow.create({
            request_type, entity_type, entity_id, stage, id_club, id_team, fee_waived: Boolean(fee_waived),
        }, inside);
        if (transaction) await RequestFlowEvent.create({ id_flow: flow.id, stage, note, actor, id_user }, inside);
        else await addEvent(flow, { stage, note, actor, id_user });
        // استمارات الطلب الموقّعة تُولَّد معه (eFormDocuments.mjs) — أفضل جهد لا يوقف شيئاً.
        // opening: الطلب يُفتح الآن، فتُولَّد معها استمارة العضوية (لا أثر رجعي لها). وداخل معاملة
        // المستدعي يولّدها هو بعد الالتزام، بـ opening نفسه.
        if (!transaction) void syncFlowForms(flow, { opening: true });
        // طلبٌ فتحه النادي بنفسه يبدأ «مقبولاً مبدئياً»، فسجلّه يتبعه من الآن،
        // ويُخبَر الفريق الذي سيسدّد — وبسعر النادي يُطالَب فوراً (autoBillAmount).
        if (stage !== SUBMITTED && transaction) {
            await mirrorLegacy(flow, { transaction });
            return flow;
        }
        if (stage !== SUBMITTED) {
            await mirrorLegacy(flow);
            const amount = await autoBillAmount(flow);
            if (amount) {
                const billed = await autoBill(flow, { amount, id_user });
                if (billed?.ok) return flow;
            }
            if (!quiet) void announce(flow);
        }
        return flow;
    } catch (error) {
        // الطلب أهمّ من خطّه: يُسجَّل الخطأ ويمضي الإنشاء — إلا داخل معاملة المستدعي: تُلغى كلها.
        logger.error(`requestFlow.openFlow: ${error?.message || error}`);
        if (transaction) throw error;
        return null;
    }
};

/** يكتب الحالة القديمة في سجلّ الطلب نفسه — إن كانت لنوعه حالة تُكتب. */
// وداخل معاملة المستدعي يُكتب فيها، ويرمي الخطأ فتُلغى كلها.
const mirrorLegacy = async (flow, { transaction = null } = {}) => {
    try {
        const status = legacyStatusFor(flow.entity_type, flow.stage);
        if (!status) return;
        const Model = ENTITY_MODELS[flow.entity_type];
        if (!Model) return;
        await Model.update({ status }, { where: { id: flow.entity_id }, ...(transaction ? { transaction } : {}) });
    } catch (error) {
        logger.error(`requestFlow.mirrorLegacy: ${error?.message || error}`);
        if (transaction) throw error;
    }
};

/** نوع الرسوم الذي يخصّ هذا الطلب: عمر لاعبه أو عضوه، وداخلية الإعارة أو خارجيتها. */
export const feeTypeOf = async (flow, { transfer } = {}) => {
    if (flow.entity_type === "player") {
        const player = await Players.findByPk(flow.entity_id, {
            attributes: ["id"],
            include: [{ model: Person, as: "person", attributes: ["date_birth"] }],
        });
        return feeTypeFor(flow.request_type, { birth: player?.person?.date_birth });
    }
    // العضو: تاريخ ميلاده في سجلّ عضويته (نصٌّ تقرؤه ageOn). وعمرٌ لا يُقرأ يبقى على السعر العام.
    if (flow.entity_type === "assembly") {
        const member = await Assembly.findByPk(flow.entity_id, { attributes: ["id", "date_birth"], paranoid: false });
        return feeTypeFor(flow.request_type, { birth: member?.date_birth });
    }
    if (flow.entity_type === "transfer") {
        const row = transfer || await Transfer.findByPk(flow.entity_id, { paranoid: false });
        return feeTypeFor(flow.request_type, { external: isExternalMove(row) });
    }
    return feeTypeFor(flow.request_type);
};

/**
 * المبلغ الذي يقترحه سعر النادي لهذا الطلب، أو null إن لم يسعّره. وfees: أسعار النادي
 * محمّلةً سلفاً (قائمة المسارات) — فلا يُسأل الجدول لكل سطر.
 */
export const suggestedAmountFor = async (flow, options = {}) => (await suggestedFeeFor(flow, options))?.amount ?? null;

/**
 * سعر هذا الطلب ومن أين جاء: { amount, feeType, fallback } أو null لطلبٍ بلا رسوم.
 *
 * fallback: نوع السعر العام الذي أُخذ (FEE_FALLBACK) لأن النادي لم يسعّر نوع الطلب بعد —
 * «رسوم العضوية تحت 18» غير المسعّرة تأخذ سعر العضوية العام. كان ذلك بصمت: طولب قاصرٌ بـ5
 * والنادي سعّر «تسجيل لاعب — تحت 18» بـ2 فظنّه سعره (موظف نادٍ، 2026-12-28). الآن يُقال.
 */
export const suggestedFeeFor = async (flow, { transfer, fees = null } = {}) => {
    if (!requestTypeInfo(flow?.request_type)?.fee || !flow?.id_club) return null;
    const feeType = await feeTypeOf(flow, { transfer });
    const priceOf = async (type) => (fees
        ? fees.find((fee) => fee.fee_type === type && String(fee.id_club) === String(flow.id_club)) || null
        : ClubFee.findOne({ where: { id_club: flow.id_club, fee_type: type } }));
    let fee = await priceOf(feeType);
    let fallback = null;
    // نوعٌ لم يسعّره النادي بعد يُقترح له سعر نوعه العام (FEE_FALLBACK).
    if (!fee && FEE_FALLBACK[feeType]) {
        fee = await priceOf(FEE_FALLBACK[feeType]);
        if (fee) fallback = FEE_FALLBACK[feeType];
    }
    const amount = suggestedFee({ type: flow.request_type, fee });
    return { amount, feeType, fallback: amount === null ? null : fallback };
};

/**
 * المطالبة تلقائياً عند القبول المبدئي (موظف نادٍ، 2026-12-27): كان يقبل ستين طلب عضوية ثم
 * يطالب بكلٍّ منها واحداً واحداً بالمبلغ نفسه. فطلبٌ يصل «مقبولاً مبدئياً» وللنادي سعرٌ
 * مفعّل أكبر من صفر لنوعه يُطالَب به فوراً. وبلا سعر يبقى كما كان: النادي يطالب أو يُعفي.
 * والمعفى سلفاً (استيراد Excel) والمطالَب من قبل لا يُطالَبان.
 */
export const autoBillAmount = async (flow, { fees = null } = {}) => {
    if (!flow || flow.stage !== CLUB_PROCESSING || flow.fee_waived || flow.id_payment) return null;
    if (!requestTypeInfo(flow.request_type)?.fee) return null;
    const amount = await suggestedAmountFor(flow, { fees });
    return amount > 0 ? amount : null;
};

/**
 * الخطوة الثانية من القبول: المطالبة بسعر النادي، بحدثها في الخط وإشعارٍ واحد بالمبلغ. وchosen:
 * مبلغٌ كتبه النادي عند القبول (2026-12-29) — فالمطالبة قراره هو، لا «تلقائية».
 */
const autoBill = async (flow, { amount, id_user = null, chosen = false }) => {
    const billed = await advanceFlow({
        flow, to: AWAITING_PAYMENT, by: "club", amount, id_user, eventActor: chosen ? "club" : "system", acceptedNow: true,
        note: chosen ? `مطالبة بالمبلغ الذي حدّده النادي عند القبول: ${amount} ر.ع` : `مطالبة تلقائية بسعر النادي: ${amount} ر.ع`,
    });
    if (!billed.ok) logger.error(`requestFlow.autoBill(${flow.id}): ${billed.code}`);
    return billed;
};

/**
 * يرفع مطالبة الرسوم بالمبلغ الذي سمّاه النادي.
 *
 * وأخيراً يُملأ العمودان entity_type/entity_id في جدول المدفوعات: كانا موجودين
 * منذ البداية ولا يملؤهما أحد، فكانت الدفعة تشير إلى طلبها بنصّ حرّ يكتبه
 * موظف. الآن الدفعة تعرف طلبها، والطلب يعرف دفعته.
 */
const raiseFee = async (flow, { amount, id_user = null } = {}) => {
    const feeType = await feeTypeOf(flow);
    const payment = await RequestPayment.create({
        fee_type: feeType,
        amount: normalizeAmount(amount),
        entity_type: flow.entity_type,
        entity_id: flow.entity_id,
        status: PAYMENT_WAITING,
        note: requestTypeLabel(flow.request_type),
        id_club: flow.id_club,
        id_team: flow.id_team,
        id_requested_by: id_user,
    });
    await flow.update({ id_payment: payment.id });
    return payment;
};

// نصّ الإشعار لكل مرحلة، ولمن يُرسل.
const announce = async (flow, { payment = null, acceptedNow = false, withdrawn = null, returned = false, reopened = false, note = null } = {}) => {
    const what = requestTypeLabel(flow.request_type);
    // سبب إعادة الفتح يُمرَّر هنا: لا يُحفظ على الطلب (انظر reopenFlow).
    const why = note ?? flow.reason;
    const reason = why ? ` — ${why}` : "";

    const toTeam = (body) => CreateDirectNotification({ id_team: flow.id_team, body });
    const toClub = (body) => CreateDirectNotification({ id_club: flow.id_club, body });

    switch (flow.stage) {
        case SUBMITTED:
            return reopened
                ? toTeam(`أعاد النادي فتح طلب ${what}${reason} — بانتظار مراجعته المبدئية`)
                : toClub(`طلب ${what} بانتظار مراجعتك المبدئية`);
        case REJECTED_INITIAL:
            return toTeam(returned
                ? `أعاد النادي طلب ${what} إليك للتعديل${reason}${withdrawn ? ` — وسُحبت مطالبته (${Number(withdrawn.amount)} ر.ع)` : ""} — عدّله وأعد إرساله`
                : `رُفض طلب ${what} مبدئياً${reason} — عدّله وأعد إرساله`);
        case CLUB_PROCESSING:
            return toTeam(`قُبل طلب ${what} مبدئياً — النادي يستكمل الإجراءات`);
        case AWAITING_PAYMENT:
            // قبولٌ ومطالبةٌ في لحظةٍ واحدة: إشعارٌ واحد يقول الاثنين.
            if (acceptedNow && payment) {
                return toTeam(`قُبل طلب ${what} مبدئياً — مطلوب سداد ${Number(payment.amount)} ر.ع لاستكمال الاعتماد`);
            }
            return toTeam(payment
                ? `طلب ${what}: مطلوب سداد ${Number(payment.amount)} ر.ع لاستكمال الاعتماد`
                : `طلب ${what}: بانتظار سداد الرسوم`);
        case PAID_REVIEW:
            return flow.fee_waived
                ? toTeam(`أُعفي طلب ${what} من الرسوم${reason}${withdrawn ? ` وسُحبت مطالبته (${Number(withdrawn.amount)} ر.ع)` : ""} — بانتظار الاعتماد النهائي`)
                : toClub(`سُدّدت رسوم طلب ${what} — بانتظار اعتمادك النهائي`);
        case APPROVED:
            // والفريق المعتمد تسجيله يُقال له ما انفتح له، في الإشعار نفسه.
            return toTeam(flow.request_type === "team_registration"
                ? "اعتُمد انتساب فريقك للنادي — إضافة اللاعبين مفتوحة الآن"
                : flow.request_type === "member_registration"
                    ? "اعتُمدت عضوية عضوٍ جديد — اختر تصنيفه (لاعب، جهاز فني، مجلس إدارة) من بطاقته في «العضوية»"
                    : `اعتُمد طلب ${what} نهائياً`);
        case REJECTED_FINAL:
            return toTeam(`رُفض طلب ${what} نهائياً${reason}`);
        case CANCELLED:
            return toTeam(`أُلغي طلب ${what}`);
        default:
            return null;
    }
};

/**
 * شهادة انتساب الفريق (العميل، 2026-12-20): الاعتماد النهائي لـ«انتساب فريق للنادي» —
 * بإيصالٍ أو بإعفاءٍ مكتوب — يُنشئ شهادة السنة «بانتظار التوقيع». سنتها سنة مطالبتها إن
 * عُرفت، وإلا القادمة في نوفمبر وديسمبر والحالية في غيرهما (roadCertificateYear). أفضل
 * جهد: تعثّرها لا يُسقط اعتماد الفريق، ويُسجَّل.
 */
const certifyRegistration = async (flow, { payment = null, id_user = null } = {}) => {
    try {
        const id_team = flow.entity_id || flow.id_team;
        if (!flow.id_club || !id_team) return null;
        return await createPendingCertificate({
            id_club: flow.id_club,
            id_team,
            year: roadCertificateYear(payment, new Date()),
            source: "road",
            id_payment: payment?.id || null,
            id_flow: flow.id,
            fee_waived: Boolean(flow.fee_waived),
            id_user,
        });
    } catch (error) {
        logger.error(`requestFlow.certifyRegistration: ${error?.message || error}`);
        return null;
    }
};

/**
 * ينقل الطلب إلى مرحلته التالية — بعد التأكد من جوازه ومن صاحب الحق فيه، ومن
 * أن أثره ممكن التنفيذ.
 *
 * المطالبة بالرسوم تأخذ مبلغ النادي، أو سعره المعلن إن لم يسمِّ مبلغاً — ولا
 * تمضي بلا مبلغ: لا يُعتمد طلبٌ بغياب سعرٍ، بل بإعفاءٍ مكتوب.
 */
export const advanceFlow = async ({
    flow, entity_type, entity_id, to, by, reason = null, id_user = null, note = null,
    viaReceipt = false, viaGateway = false, amount = null,
    // eventActor: فاعل الحدث في الخط حين يختلف عن صاحب الحق (المطالبة التلقائية: «النظام»).
    // acceptedNow: قبولٌ ومطالبةٌ معاً — إشعارٌ واحد. noAutoBill: قبولٌ لا يُطالَب بعده.
    eventActor = null, acceptedNow = false, noAutoBill = false,
}) => {
    try {
        const current = flow || await flowFor(entity_type, entity_id, { withEvents: false });
        if (!current) {
            return { ok: false, code: "FLOW_NOT_FOUND", message: "مسار الطلب غير موجود" };
        }

        const from = current.stage;
        const billing = to === AWAITING_PAYMENT && from === CLUB_PROCESSING;
        // والإعفاء بعد المطالبة (2026-12-27): من «بانتظار السداد» بقرار النادي، فتُسحب المطالبة.
        const waivingBilled = to === PAID_REVIEW && from === AWAITING_PAYMENT && by === "club";
        const waiving = (to === PAID_REVIEW && from === CLUB_PROCESSING) || waivingBilled;
        const billAmount = billing ? (amount ?? await suggestedAmountFor(current)) : null;
        const why = String(reason ?? "").trim() || null;

        const allowed = canAdvance(current, {
            to, by, reason, type: current.request_type, viaReceipt, viaGateway, amount: billAmount,
        });
        if (!allowed.ok) return allowed;
        // مبلغٌ يكتبه النادي عند القبول المبدئي (2026-12-29): يُطالَب به بدل السعر المقترح. ويُتحقق
        // منه هنا قبل أي كتابة — كان المخطط يقبله ويُهمَل، فيُطالَب بالسعر المقترح أياً كان المكتوب.
        const acceptAmount = to === CLUB_PROCESSING && from === SUBMITTED && amount !== null && amount !== undefined && amount !== "";
        let chosenAmount = null;
        if (acceptAmount) {
            if (!requestTypeInfo(current.request_type)?.fee || current.fee_waived) {
                return { ok: false, code: "FEE_NOT_APPLICABLE", message: "هذا الطلب بلا رسوم — اقبله بلا مبلغ" };
            }
            chosenAmount = normalizeAmount(amount);
            if (!(chosenAmount > 0)) {
                return {
                    ok: false, code: "AMOUNT_INVALID",
                    message: "المبلغ يجب أن يكون أكبر من صفر — وللإعفاء اقبل الطلب ثم اعفِه بسببٍ يُكتب في الخط",
                };
            }
        }
        // إعادة فتح المغلق (2026-12-27): طريقٌ مستقلّ ضيّق.
        if (allowed.reopen) return reopenFlow(current, { reason: why, id_user });
        // إرجاعٌ للفريق بعد القبول المبدئي: يعود الطلب «مرفوضاً مبدئياً» وتُسحب مطالبته.
        const returning = to === REJECTED_INITIAL && [CLUB_PROCESSING, AWAITING_PAYMENT].includes(from) && by === "club";

        const outcome = outcomeOf(current.entity_type, to);
        const blocked = outcome ? await outcomeBlocker(current, outcome) : null;
        if (blocked) return { ok: false, ...blocked };

        let payment = null;
        if (billing) {
            payment = await raiseFee(current, { amount: billAmount, id_user });
        } else if (current.id_payment) {
            payment = await RequestPayment.findByPk(current.id_payment);
        }

        // «ردّ الإيصال» لما دُفع إلكترونياً يطالب الفريق بما دفعه: لا إيصال يُردّ.
        if (to === AWAITING_PAYMENT && from === PAID_REVIEW && isPaidOnline(payment)) {
            return paidOnlineRefusal(payment);
        }

        // الإعفاء بعد المطالبة والإرجاع للفريق يسحبانها — ما لم يكن الفريق قد دفع أو بدأ يدفع.
        let withdrawn = null;
        if ((waivingBilled || returning) && payment) {
            const refused = await waiverRefusal(payment, returning ? "الإرجاع" : "الإعفاء");
            if (refused) return refused;
            withdrawn = payment;
        }

        // والدفعة تتبع قرار الطريق، فلا تقول صفحة المدفوعات غير ما يقوله الخط:
        // الاعتماد النهائي يعتمد إيصاله، وردّ الإيصال يعيد المطالبة قائمةً بسببه.
        if (payment && payment.status === PAYMENT_SUBMITTED) {
            if (to === APPROVED) {
                await payment.update({ status: PAYMENT_ACCEPTED, decided_at: new Date(), id_decided_by: id_user });
            } else if (to === AWAITING_PAYMENT) {
                await payment.update({
                    status: PAYMENT_WAITING, decision_note: why, decided_at: new Date(), id_decided_by: id_user,
                    receipt: null, reference_number: null, paid_at: null,
                    payment_method: null, gateway_txn_id: null,
                });
            }
        }

        await current.update({
            stage: to,
            // السبب يخصّ الرفض والإعفاء، ولا يُترك معلّقاً على مرحلة لاحقة.
            reason: why,
            ...(waiving ? { fee_waived: true } : {}),
            ...(withdrawn ? { id_payment: null } : {}),
        });
        // المطالبة المسحوبة حذفٌ ناعم يُسترجع، كسحبها من «المدفوعات».
        if (withdrawn) await withdrawn.destroy();

        try {
            if (outcome) await performOutcome(current, outcome, { id_user, reason: why });
        } catch (error) {
            // الطلب لا يُعتمد على الورق واللاعبُ لم ينتقل: يعود إلى مرحلته.
            await current.update({ stage: from });
            return { ok: false, code: "OUTCOME_FAILED", message: "تعذّر تنفيذ الطلب — لم يتغيّر شيء" };
        }

        // انتقالٌ دائم بين ناديين اعتُمد: عضويته في النادي المستقبِل على الطريق. لا ترمي، وفشلها
        // لا يُسقط الاعتماد — تبقى الشارة، وللنادي «فتح طلب عضوية».
        const membership = outcome === "finalize"
            ? await membershipAfterMove(current.entity_id, { id_user })
            : null;

        if (to === APPROVED && current.request_type === "team_registration") {
            await certifyRegistration(current, { payment, id_user });
        }

        // طلبٌ أُغلق بلا اعتماد لا يُطالَب برسومه: ما لم يُسدَّد من مطالباته — رسومه
        // ورسوم النادي المُرسِل — يُسحب، فلا يبقى في صفحة المدفوعات ديناً يُدفع خطأً.
        // وما رُفع إيصاله يبقى أمام ناديه يقرّر فيه. والسحب حذفٌ ناعم يُسترجع.
        if (to === CANCELLED || to === REJECTED_FINAL) {
            await RequestPayment.destroy({
                where: { entity_type: current.entity_type, entity_id: current.entity_id, status: PAYMENT_WAITING },
            });
        }

        await addEvent(current, {
            stage: to,
            note: waiving
                ? `أُعفي من الرسوم: ${why}${withdrawn ? ` — وسُحبت مطالبته (${Number(withdrawn.amount)} ر.ع)` : ""}`
                : returning
                    ? `أُرجع للفريق للتعديل: ${why}${withdrawn ? ` — وسُحبت مطالبته (${Number(withdrawn.amount)} ر.ع)` : ""}`
                    : (why || note || null),
            actor: eventActor || by || "system",
            id_user,
        });
        await mirrorLegacy(current);
        // وتتبعه استمارته: خانةٌ تُفتح، أو إصدارٌ جديد بعد إعادته للتعديل. قبل المطالبة التلقائية،
        // فخروجها المبكّر لا يفوّت القبول المبدئي.
        void syncFlowForms(current, { moved: true });

        // قبولٌ مبدئي وللنادي سعرٌ لنوعه: يُطالَب فوراً، وإشعار المطالبة وحده يُرسل.
        if (to === CLUB_PROCESSING && !noAutoBill) {
            const autoAmount = chosenAmount && !current.id_payment ? chosenAmount : await autoBillAmount(current);
            if (autoAmount) {
                const billed = await autoBill(current, { amount: autoAmount, id_user, chosen: Boolean(chosenAmount) });
                if (billed.ok) return { ...billed, autoBilled: autoAmount };
            }
        }

        void announce(current, { payment: withdrawn ? null : payment, acceptedNow, withdrawn, returned: returning });

        return { ok: true, flow: current, payment, stage: to, label: stageLabelFor(to, current), membership };
    } catch (error) {
        logger.error(`requestFlow.advanceFlow: ${error?.message || error}`);
        return { ok: false, code: "FLOW_FAILED", message: "تعذّر تنفيذ الإجراء" };
    }
};

const fullNameOf = (row) => [row?.first_name, row?.second_name, row?.third_name, row?.tribe]
    .filter((part) => String(part ?? "").trim()).join(" ");

/**
 * العضوية بعد الانتقال الدائم (2026-12-27): سجلّه في النادي المستقبِل (transferMembership)،
 * وطلب «تسجيل عضو جديد» على الطريق العادي — أو طلبه القديم من جديد إن عاد إلى ناديه.
 * يُستدعى بعد الاعتماد النهائي، ومن زرّ النادي «فتح طلب عضوية» للانتقالات القديمة.
 * لا يرمي أبداً.
 * @returns {Promise<{ok:boolean, code?:string, message?:string, reactivated?:boolean, flow?:object}>}
 */
export const openTransferMembership = async (transfer, { id_user = null, actor = "system" } = {}) => {
    let created = null;
    try {
        const move = transfer?.status === "accepted" ? await permanentMove(transfer) : null;
        if (!move) {
            return { ok: false, code: "NOT_PERMANENT_MOVE", message: "ليس انتقالاً دائماً معتمداً إلى ناديك — لا يفتح عضوية" };
        }
        const prepared = await prepareTransferMember(transfer, move);
        if (!prepared.ok) return prepared;
        const { member, reactivated } = prepared;
        if (prepared.created) created = member;

        const note = reactivated
            ? "عاد بانتقالٍ دائم — تعود عضويته برقمه نفسه بعد اعتماد طلبه"
            : "عضويةٌ بعد انتقالٍ دائم من نادٍ آخر — يُكمل الفريق استمارة العضوية والمستندات";
        let flow = await RequestFlow.findOne({ where: { entity_type: "assembly", entity_id: member.id } });
        if (flow) {
            // طلبه القديم نفسه من أوله: طلبٌ واحد لكل سجلّ، وخطّه يحفظ ما مضى.
            await flow.update({
                request_type: "member_registration", stage: SUBMITTED, id_club: move.to, id_team: transfer.id_team_to,
                reason: null, fee_waived: false, id_payment: null,
            });
            await addEvent(flow, { stage: SUBMITTED, note, actor, id_user });
            await mirrorLegacy(flow);
            // واستمارته (موافقة ولي الأمر) لعضويته الأولى لا تُحسب للجديدة: تُلغى، ويصدر
            // إصدارٌ بلا توقيعات إن كان ما زال قاصراً (eFormDocuments.mjs: restartFlowForms).
            await restartFlowForms(flow, { reason: CANCEL_REASONS.rejoined });
        } else {
            flow = await openFlow({
                request_type: "member_registration", entity_type: "assembly", entity_id: member.id,
                id_club: move.to, id_team: transfer.id_team_to, actor, id_user, note,
            });
            if (!flow) throw new Error("FLOW_NOT_OPENED");
        }

        const name = fullNameOf(member);
        void CreateDirectNotification({
            id_team: transfer.id_team_to,
            body: `انتقل ${name} إلى فريقك انتقالاً دائماً — فُتح له طلب عضوية في النادي: أكمل استمارة العضوية والمستندات من «الطلبات»`,
        });
        void CreateDirectNotification({
            id_club: move.to,
            body: `طلب عضوية بعد انتقالٍ دائم: ${name}${reactivated ? " (عائدٌ برقم عضويته)" : ""} — يُكمل فريقه المستندات، ثم مراجعتك`,
        });
        return { ok: true, flow, reactivated: Boolean(reactivated) };
    } catch (error) {
        logger.error(`requestFlow.openTransferMembership: ${error?.message || error}`);
        // سجلٌّ بلا طلب لا يراه أحد: لا يُترك.
        if (created) await created.destroy({ force: true }).catch(() => {});
        return { ok: false, code: "MEMBERSHIP_FAILED", message: "تعذّر فتح طلب العضوية — أعد المحاولة بـ«فتح طلب عضوية»" };
    }
};

/** بعد الاعتماد النهائي لطلب انتقال: عضويته إن كان انتقالاً دائماً بين ناديين، وإلا null. */
const membershipAfterMove = async (idTransfer, { id_user }) => {
    try {
        const transfer = await Transfer.findByPk(idTransfer);
        if (!transfer || !(await permanentMove(transfer))) return null;
        return await openTransferMembership(transfer, { id_user });
    } catch (error) {
        logger.error(`requestFlow.membershipAfterMove: ${error?.message || error}`);
        return { ok: false, code: "MEMBERSHIP_FAILED", message: "تعذّر فتح طلب العضوية" };
    }
};

/**
 * لماذا لا يُعاد فتح هذا الطلب — أو null. سجلّه محذوف، أو لصاحب رقمه المدني سجلٌّ آخر فعّال
 * (عضوية أو لاعب): فتحه يُنشئ شخصاً مكرراً.
 */
const reopenBlocker = async (flow) => {
    const ACTIVE = ["accepted", "waiting", "waiting_club", "suspended", null, undefined];
    if (flow.entity_type === "assembly") {
        const row = await Assembly.findByPk(flow.entity_id);
        if (!row) return { code: "RECORD_DELETED", message: "سجلّ العضو محذوف — لا يُعاد فتح طلبه" };
        const card = String(row.card_number || "").trim();
        if (card) {
            const twins = await Assembly.findAll({ where: { card_number: card }, attributes: ["id", "status", "id_club", "left_at"] });
            // والسجلّ «السابق» في نادٍ انتقل منه ليس عضويةً فعّالة.
            if (twins.some((other) => other.id !== row.id && !other.left_at && ACTIVE.includes(other.status))) {
                return { code: "CARD_ACTIVE_ELSEWHERE", message: "لصاحب هذا الرقم المدني عضويةٌ أخرى فعّالة — لا يُعاد فتح طلبه" };
            }
        }
        return null;
    }
    if (flow.entity_type === "player") {
        const row = await Players.findByPk(flow.entity_id, { include: [{ model: Person, as: "person", attributes: ["card_number"] }] });
        if (!row) return { code: "RECORD_DELETED", message: "سجلّ اللاعب محذوف — لا يُعاد فتح طلبه" };
        const card = String(row.person?.card_number || "").trim();
        if (card) {
            const people = await Person.findAll({ where: { card_number: card }, attributes: ["id"] });
            const others = people.length ? await Players.findAll({ where: { id_person: people.map((p) => p.id) }, attributes: ["id", "status"] }) : [];
            if (others.some((other) => other.id !== row.id && other.status !== "rejected")) {
                return { code: "CARD_ACTIVE_ELSEWHERE", message: "لصاحب هذا الرقم المدني سجلّ لاعبٍ آخر فعّال — لا يُعاد فتح طلبه" };
            }
        }
        return null;
    }
    return { code: "REOPEN_NOT_ALLOWED", message: "لا يُعاد فتح هذا النوع من الطلبات" };
};

/**
 * «إعادة فتح الطلب» (2026-12-27): الملغى أو المرفوض نهائياً من تسجيل اللاعب والعضو يعود
 * «مقدّماً» بسببٍ يُكتب، وتعود حالة سجلّه (mirrorLegacy)، ويُبلَّغ الفريق. ومطالبته المسحوبة
 * تبقى مسحوبة: القبول المبدئي يطالب من جديد.
 */
const reopenFlow = async (flow, { reason, id_user = null }) => {
    const blocked = await reopenBlocker(flow);
    if (blocked) return { ok: false, ...blocked };
    // السبب في الخط وفي إبلاغ الفريق؛ ولا يبقى على البطاقة «السبب» بلون الرفض — والطلب ليس مرفوضاً.
    await flow.update({ stage: SUBMITTED, reason: null, fee_waived: false, id_payment: null });
    await addEvent(flow, { stage: SUBMITTED, note: `أُعيد فتح الطلب: ${reason}`, actor: "club", id_user });
    await mirrorLegacy(flow);
    // والاستمارة الملغاة بإغلاقه تصدر نسخةً جديدة بلا توقيعاتٍ قديمة (eFormDocuments.mjs).
    void syncFlowForms(flow, { moved: true });
    void announce(flow, { reopened: true, note: reason });
    return { ok: true, flow, payment: null, stage: SUBMITTED, label: stageLabelFor(SUBMITTED, flow), reopened: true };
};

// دفعةٌ إلكترونية بدأت ولم يصل إشعارها: ساعة صفحة الدفع وربع ساعة لتأخّر الإشعار.
const ONLINE_IN_FLIGHT_MS = (60 + 15) * 60 * 1000;

/** لماذا لا تُسحب هذه المطالبة بالإعفاء أو الإرجاع — أو null. */
const waiverRefusal = async (payment, what = "الإعفاء") => {
    if (payment.status !== PAYMENT_WAITING || payment.receipt || isPaidOnline(payment)) {
        return {
            ok: false, code: "RECEIPT_SUBMITTED",
            message: `رفع الفريق إيصال هذه المطالبة أو دفعها — راجعها من «المدفوعات» بدل ${what}`,
        };
    }
    const pending = await PaymentTransaction.findAll({ where: { id_payment: payment.id, status: "pending" } });
    if (pending.some((tx) => Date.now() - new Date(tx.createdAt).getTime() < ONLINE_IN_FLIGHT_MS)) {
        return {
            ok: false, code: "PAYMENT_IN_PROGRESS",
            message: `الفريق يدفع هذه المطالبة إلكترونياً الآن — انتظر نتيجتها قبل ${what}`,
        };
    }
    return null;
};

/**
 * قبول أو رفض من صفحةٍ قديمة (بطاقة اللاعب، الإعارات، إخلاء الطرف) — على
 * الطريق نفسه لا بجانبه.
 *
 * طلبٌ بلا مسار — قُدّم قبل أن يوجد الخط — يُفتح له مساره عند قبوله، مقبولاً
 * مبدئياً، فيمرّ بالرسوم كغيره. ورفضه بلا مسار يبقى للصفحة كما كان.
 *
 * @returns {Promise<null | {ok:boolean, code?:string, message:string, stage?:string}>}
 *          null حين لا مسار ولا شيء يُفعل هنا — فتمضي الصفحة على عادتها.
 */
export const decideOnRoad = async ({
    entity_type, entity_id, decision, reason = null, id_user = null, open = null,
}) => {
    const flow = await flowFor(entity_type, entity_id, { withEvents: false });

    if (!flow) {
        if (decision !== "accepted" || !open) return null;
        const opened = await openFlow({
            ...open, entity_type, entity_id, stage: CLUB_PROCESSING, actor: "club", id_user,
            note: "قُبل من صفحة النادي",
        });
        if (!opened) return { ok: false, code: "FLOW_FAILED", message: "تعذّر فتح مسار الطلب" };
        return opened.stage === AWAITING_PAYMENT
            ? { ok: true, stage: AWAITING_PAYMENT, message: "قُبل الطلب مبدئياً وطولب الفريق برسومه بسعر ناديك" }
            : { ok: true, stage: CLUB_PROCESSING, message: "قُبل الطلب مبدئياً — طالِب بالرسوم أو اعفِه منها من مسار الطلبات" };
    }

    const move = legacyDecisionMove(flow.stage, decision);
    if (!move.to) return { ok: false, code: move.code, message: move.message };

    const result = await advanceFlow({
        flow, to: move.to, by: "club",
        reason: reason || (decision === "rejected" ? "رُفض الطلب" : null),
        id_user,
    });
    if (!result.ok) return result;
    return {
        ok: true,
        stage: result.stage,
        message: result.autoBilled
            ? `قُبل الطلب مبدئياً وطولب الفريق بـ ${result.autoBilled} ر.ع`
            : result.stage === CLUB_PROCESSING
                ? "قُبل الطلب مبدئياً — طالِب بالرسوم أو اعفِه منها من مسار الطلبات"
                : `الطلب الآن: ${result.label}`,
    };
};

/**
 * الفريق رفع إيصاله، فالطلب ينتقل إلى مراجعة النادي.
 *
 * تُستدعى من مسار الدفع نفسه: المالك يريد السداد مرحلةً في الطلب لا سجلّاً
 * بجانبه، فرفع الإيصال يحرّك الطلب كما يحرّكه أي إجراء آخر.
 */
export const onReceiptSubmitted = async (payment, { id_user = null } = {}) => {
    const flow = await flowFor(payment?.entity_type, payment?.entity_id, { withEvents: false });
    if (!flow || flow.stage !== AWAITING_PAYMENT || !drivesFlow(payment, flow)) return null;
    // الإيصال هو ما يملك هذا الانتقال — ومن هنا وحده يُمنح.
    return advanceFlow({ flow, to: PAID_REVIEW, by: "team", id_user, viaReceipt: true });
};

/**
 * بوابة الدفع أكّدت السداد، فالطلب ينتقل إلى مراجعة النادي كما ينقله الإيصال — ولا
 * يُعتمد: الاعتماد النهائي للنادي. وتُستدعى ثانيةً بلا أثر إن كان قد انتقل.
 */
export const onGatewayPaid = async (payment) => {
    const flow = await flowFor(payment?.entity_type, payment?.entity_id, { withEvents: false });
    if (!flow || flow.stage !== AWAITING_PAYMENT || !drivesFlow(payment, flow)) return null;
    return advanceFlow({
        flow, to: PAID_REVIEW, by: "system", viaGateway: true,
        note: `${isPaidOnline(payment) ? "سُدّدت إلكترونياً" : "دفعة تجريبية بلا مال"} — رقم العملية ${payment.gateway_txn_id}`,
    });
};

/**
 * طلبٌ أُلغي من صفحته القديمة — «إلغاء» في الإعارات والانتقالات — يُغلق خطّه
 * «ملغى» على الطريق نفسه: يعود اللاعب فاعلاً، وتُسحب مطالباته غير المسدّدة.
 * كان السجلّ يُحذف والخطّ قائماً، فيبقى اللاعب «بانتظار النادي» والرسوم ديناً.
 * وخطٌّ انتهى لا يُمسّ: إعارةٌ اعتُمدت ثم أُعيد لاعبها ليست طلباً أُلغي.
 */
export const withdrawFlow = async ({ entity_type, entity_id, by, id_user = null }) => {
    const flow = await flowFor(entity_type, entity_id, { withEvents: false });
    if (!flow || isDone(flow.stage)) return null;
    return advanceFlow({ flow, to: CANCELLED, by, id_user, note: "أُلغي من صفحة الإعارات والانتقالات" });
};

/** النادي ردّ الإيصال، فيعود الطلب إلى السداد لا إلى طريق مسدود. */
export const onReceiptRejected = async (payment, { reason = null, id_user = null } = {}) => {
    const flow = await flowFor(payment?.entity_type, payment?.entity_id, { withEvents: false });
    if (!flow || flow.stage !== PAID_REVIEW || !drivesFlow(payment, flow)) return null;
    return advanceFlow({ flow, to: AWAITING_PAYMENT, by: "club", reason, id_user });
};
