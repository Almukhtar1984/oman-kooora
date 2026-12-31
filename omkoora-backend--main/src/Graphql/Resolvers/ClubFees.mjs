import { ApolloError } from 'apollo-server-express';

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { savePrivateUpload } from "../../Helpers/privateFiles.mjs";
import {
    ActionLog, Assembly, Club, ClubFee, PaymentTransaction, Person, PlayerRelease, Players, RequestFlowEvent, RequestPayment, Team,
    TechnicalApparatus, Transfer,
} from '../../Models/index.mjs';
import { canReadPii } from "../../Helpers/piiScope.mjs";
import { callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import { flowFor, onReceiptSubmitted, onReceiptRejected } from "../../Helpers/requestFlowRunner.mjs";
import { drivesFlow } from "../../Helpers/requestFlow.mjs";
import { CreateDirectNotification } from "../../Helpers/index.mjs";
import {
    ageOn, FINE, PRICED_TYPES, claimName, claimNote, feeLabel, fineProblem, priceLabel, isFeeType, normalizeAmount,
    canSubmitReceipt, canSubmitBatchReceipt, paymentDecision,
    OPEN_CLAIM_STATUSES, splitDuplicateClaims, billingSummary, withdrawVerdict, sameClaimPhrase,
    TEAM_REGISTRATION, claimYearOf, normalizeClaimYear, isPaidOnline, paidOnlineRefusal,
    PAYMENT_WAITING, PAYMENT_SUBMITTED, PAYMENT_ACCEPTED,
    amountChangeVerdict, FEE_FALLBACK,
} from "../../Helpers/clubFees.mjs";
import {
    announceIssued, createPendingCertificate, issueCertificates, logCertificateAction,
} from "../../Helpers/certificateIssuer.mjs";
import {
    CERTIFICATE_ISSUED, CERTIFICATE_PENDING, DATA_MISSING_CODE, certificateDataProblem,
} from "../../Helpers/teamCertificate.mjs";
import { prepareCertificateSign, recordCertificateSign } from "./Signature.mjs";
import { locksOnRejection, NOTICE_LOCKED, parseNotices, rejectionLockLine, serializeNotices } from "../../Helpers/teamRenewal.mjs";
import { forgetRenewalLocks } from "../../Helpers/teamRenewalAccess.mjs";

const CLUB_ADMIN_ROLE = "2";
const SUPER_ADMIN_ROLE = "1";

const RECEIPT_TYPES = ["JPEG", "JPG", "PNG", "PDF"];

const storeReceipt = async (upload) => {
    const { filename } = await upload;
    const parts = String(filename || "").split(".");
    const type = parts[parts.length - 1].toUpperCase();

    if (!RECEIPT_TYPES.includes(type)) {
        throw new ApolloError("صيغة الإيصال غير مدعومة (صورة أو PDF)", "RECEIPT_TYPE_UNSUPPORTED");
    }

    return savePrivateUpload(upload, { allowed: RECEIPT_TYPES });
};

// الشخص الذي تخصّه المطالبة — يُقرأ مرة لكل مطالبة في الطلب الواحد، وإن طُلب اسمه ورقمه وعمره معاً.
const paymentPerson = (payment, context) => {
    if (!payment?.entity_id) return Promise.resolve(null);
    const cache = context ? (context.__paymentPeople ||= new Map()) : new Map();
    const key = `${payment.entity_type}:${payment.entity_id}`;
    if (!cache.has(key)) cache.set(key, readPaymentPerson(payment));
    return cache.get(key);
};

const PERSON_FIELDS = ["id", "first_name", "second_name", "third_name", "tribe", "card_number", "date_birth"];

/** شخص سجلٍّ يحمل id_person (لاعب، جهاز فني) — بلا include: كل صفٍّ بمعرّفه. */
const personOf = async (Model, id) => {
    if (!id) return null;
    const row = await Model.findByPk(id, { attributes: ["id", "id_person"], paranoid: false });
    return row?.id_person ? Person.findByPk(row.id_person, { attributes: PERSON_FIELDS }) : null;
};

/**
 * { name, card, birth, type, record } — type وrecord السجلّ الذي يحمل البيانات (Person أو Assembly)،
 * يُسأل عنه نطاق البيانات الشخصية (@pii) كما يُسأل حين يُقرأ مباشرة.
 *
 * كان لا يقرأ إلا اللاعب: مطالبة العضوية (assembly) والجهاز الفني في انتقالٍ أو إعارة تخرج بلا اسم ولا
 * رقم، فتتشابه مطالبتان للفريق نفسه بالتاريخ والرقم المرجعي ولا يُعرف أيّهما لمن (موظف نادٍ، 2026-12-29).
 */
const readPaymentPerson = async ({ entity_type, entity_id }) => {
    let record = null;
    let type = "Person";
    if (entity_type === "player") {
        record = await personOf(Players, entity_id);
    } else if (entity_type === "transfer") {
        const move = await Transfer.findByPk(entity_id, { paranoid: false });
        record = move?.id_player
            ? await personOf(Players, move.id_player)
            : await personOf(TechnicalApparatus, move?.id_technical_apparatus);
    } else if (entity_type === "player_release") {
        const release = await PlayerRelease.findByPk(entity_id, { paranoid: false });
        record = await personOf(Players, release?.id_player);
    } else if (entity_type === "assembly") {
        record = await Assembly.findByPk(entity_id, { paranoid: false });
        type = "Assembly";
    }
    if (!record) return null;
    return {
        name: [record.first_name, record.second_name, record.third_name, record.tribe].filter(Boolean).join(" ").trim() || null,
        card: record.card_number || null,
        birth: record.date_birth || null,
        type,
        record,
    };
};

/** ما هو شخصيٌّ من صاحب المطالبة (رقمه وميلاده وعمره): لمن يقرأ سجلّه بنطاق @pii نفسه، وإلا null. */
const paymentPii = async (payment, context, pick) => {
    const person = await paymentPerson(payment, context);
    if (!person) return null;
    const allowed = await canReadPii(context, person.type, person.record);
    return allowed ? pick(person) ?? null : null;
};

const withLabel = (payment) => ({ ...payment.get({ plain: true }), label: feeLabel(payment.fee_type) });

// نصّ الإشعار عمودٌ من 255 حرفاً: نصٌّ أطول يُسقط الإشعار كله بصمت.
const NOTICE_MAX = 255;

// دفعةٌ إلكترونية بدأت ولم يصل إشعارها: ساعة صفحة الدفع وربع ساعة لتأخّر الإشعار.
const ONLINE_IN_FLIGHT_MS = (60 + 15) * 60 * 1000;

/**
 * مطالبة فريقٍ أو عدّة فرق بالرسوم نفسها — الطريق الواحد للمطالبة اليدوية.
 *
 * كل فريق يتبع نادي المستدعي، والمطالبات كلها في معاملة واحدة: تُنشأ كلها أو لا
 * شيء. ومن عليه المطالبة نفسها قائمةً — النوع والبيان نفساهما، ولم تُرفض ولم
 * تُحذف — يُتخطّى: ضغطتان على «إرسال» لا تُطالبان فريقاً مرتين (العميل، 2026-12-20).
 *
 * @returns {{created: object[], skipped: object[]}} المطالبات المنشأة، والفرق المتخطّاة.
 */
const billTeams = async (context, content, idTeams, { entity_type = null, entity_id = null } = {}) => {
    const role = context?.user?.role;
    const idClub = await callerClubId(context);
    if (!idClub || (role !== CLUB_ADMIN_ROLE && role !== SUPER_ADMIN_ROLE)) {
        throw new ApolloError("مطالبة الفريق بالرسوم من صلاحية النادي", "FORBIDDEN_FEES");
    }
    const fee_type = content?.fee_type;
    if (!isFeeType(fee_type)) {
        throw new ApolloError("نوع رسوم غير معروف", "FEE_TYPE_UNKNOWN");
    }

    const ids = [...new Set((idTeams || []).map((id) => String(id ?? "").trim()).filter(Boolean))];
    if (!ids.length) throw new ApolloError("اختر فريقاً واحداً على الأقل", "TEAMS_REQUIRED");

    // الغرامة بلا سعرٍ محفوظ: مبلغها وسببها يكتبهما النادي، والخادم يشترطهما كما يشترطهما النموذج.
    const fine = fee_type === FINE;
    const refused = fine ? fineProblem({ amount: content.amount, note: content.note, entity_id }) : null;
    if (refused) throw new ApolloError(refused.message, refused.code);

    // The club's own price unless it overrides it for this request.
    const stored = fine ? null : await ClubFee.findOne({ where: { id_club: idClub, fee_type } });
    const amount = normalizeAmount(content.amount ?? stored?.amount ?? 0);
    if (amount === null) throw new ApolloError("المبلغ غير صحيح", "AMOUNT_INVALID");

    const note = String(content.note ?? "").trim() || null;
    const entity = entity_id ? { entity_type: entity_type || null, entity_id } : { entity_type: null, entity_id: null };

    // سنة الانتساب (العميل، 2026-12-20): تُحفظ لمطالبة «انتساب فريق للنادي» وحدها، وبها
    // تُعرف المكررة — المطالبة القائمة للسنة نفسها، أيّاً كان بيانها.
    let year = null;
    if (fee_type === TEAM_REGISTRATION && content.year !== null && content.year !== undefined && content.year !== "") {
        year = normalizeClaimYear(content.year);
        if (!year) throw new ApolloError("سنة الانتساب غير صحيحة", "YEAR_INVALID");
    }

    const result = await DB.transaction(async (transaction) => {
        // قفل صفوف الفرق يجعل مطالبتين متزامنتين للفرق نفسها — ضغطتين على «إرسال»
        // — تمرّان واحدةً بعد الأخرى، فترى الثانية ما أنشأته الأولى وتتخطّاه.
        const teams = await Team.findAll({ where: { id: ids }, transaction, lock: transaction.LOCK.UPDATE });
        const byId = new Map(teams.map((team) => [String(team.id), team]));
        if (ids.some((id) => byId.get(id)?.id_club !== idClub)) {
            throw new ApolloError(
                ids.length === 1 ? "هذا الفريق لا يتبع ناديك" : "بين المختار فريقٌ لا يتبع ناديك",
                "TEAM_NOT_IN_CLUB"
            );
        }

        const existing = await RequestPayment.findAll({
            where: { id_team: ids, fee_type, status: OPEN_CLAIM_STATUSES },
            attributes: ["id", "id_team", "fee_type", "note", "year", "status", "entity_type", "entity_id"],
            transaction,
        });
        const { bill, skipped } = splitDuplicateClaims(ids, existing, { fee_type, note, year, ...entity });

        const created = [];
        for (const id_team of bill) {
            created.push(await RequestPayment.create({
                fee_type,
                amount,
                ...entity,
                note,
                year,
                status: PAYMENT_WAITING,
                id_club: idClub,
                id_team,
                id_requested_by: context?.user?.id || null,
            }, { transaction }));
        }
        return { created, skipped: skipped.map((id) => byId.get(id)), year };
    });

    // The team is told what it owes and for what — a fee nobody announced is a
    // fee nobody pays. After the commit: a rolled-back claim announces nothing.
    for (const payment of result.created) {
        void CreateDirectNotification({
            id_team: payment.id_team,
            body: (`${claimName(fee_type)}: مطلوب دفع ${amount} ر.ع`
                + (note ? ` — ${claimNote({ fee_type, note })}` : year ? ` — لعام ${year}م` : "")).slice(0, NOTICE_MAX),
        });
    }
    return result;
};

/** ما يُقال للنادي عن شهادة الانتساب بعد اعتماد الإيصال. */
const certificateMessage = ({ certificate, created, issued }) => {
    if (!certificate) return null;
    const year = certificate.year;
    if (issued.length) return `اعتُمد الإيصال، وصدرت شهادة انتساب الفريق لعام ${year} (${issued[0].serial}) — وأُبلغ الفريق`;
    if (certificate.status === CERTIFICATE_ISSUED) return `اعتُمد الإيصال — وللفريق شهادة انتساب لعام ${year} صادرة من قبل`;
    return created
        ? `اعتُمد الإيصال — وشهادة انتساب الفريق لعام ${year} بانتظار التوقيع في «شهادات الانتساب»`
        : `اعتُمد الإيصال — وشهادة انتساب الفريق لعام ${year} ما تزال بانتظار التوقيع في «شهادات الانتساب»`;
};

/** سطرٌ في سجل عمليات النادي — وفشله لا يُفشل العملية نفسها. */
const logClubAction = async (context, fields) => {
    try {
        await ActionLog.create({
            success: true,
            id_user: context?.user?.id || null,
            level: String(context?.user?.role || "4"),
            ...fields,
        });
    } catch (error) {
        logger.error(`ClubFees action log: ${error?.message || error}`);
    }
};

/**
 * المطالبات التي يراها المستدعي: السوبر أدمن كلها، والنادي مطالبات ناديه، والفريق مطالباته.
 *
 * null لمن لا نطاق له — لاعب، أو مالك ملعبٍ أو متجر، أو حساب نادٍ أو فريقٍ لا يرتبط بشيء.
 * ولا يُعاد له شرطٌ فارغ: الشرط الفارغ في الاستعلام يعني مطالبات الأندية كلها.
 */
const paymentsScope = async (context) => {
    const role = context?.user?.role;
    if (role === SUPER_ADMIN_ROLE) return {};
    if (role === CLUB_ADMIN_ROLE) {
        const id_club = await callerClubId(context);
        return id_club ? { id_club } : null;
    }
    const id_team = await callerTeamId(context); // null لكل دورٍ غير حساب الفريق
    return id_team ? { id_team } : null;
};

export const resolvers = {
    Query: {
        clubFees: async (obj, args, context) => {
            try {
                const idClub = await callerClubId(context);
                if (!idClub) return [];

                const stored = await ClubFee.findAll({ where: { id_club: idClub } });
                const byType = new Map(stored.map((fee) => [fee.fee_type, fee]));

                // Every type is returned, priced or not: a club setting its
                // prices needs to see what it has not priced yet. والغرامات ليست منها: لا سعر لها.
                return PRICED_TYPES.map(({ type, label }) => {
                    const fee = byType.get(type);
                    // غير المسعَّر ذو النوع العام يُطالَب الآن بسعر ذلك النوع — يُقال صراحةً في الصفحة،
                    // لا «لا رسوم على هذا الطلب» (2026-12-29). والمسعَّر ولو موقوفاً فقرار النادي.
                    const general = !fee && FEE_FALLBACK[type] ? byType.get(FEE_FALLBACK[type]) : null;
                    return {
                        id: fee?.id || null,
                        fee_type: type,
                        label,
                        amount: fee ? Number(fee.amount) : 0,
                        active: fee ? Boolean(fee.active) : false,
                        fallbackLabel: !fee && FEE_FALLBACK[type] ? priceLabel(FEE_FALLBACK[type]) : null,
                        fallbackAmount: general?.active && Number(general.amount) > 0 ? Number(general.amount) : null,
                    };
                });
            } catch (error) {
                logger.error(`ClubFees.clubFees: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        requestPayments: async (obj, { status, idTeam }, context) => {
            try {
                const scope = await paymentsScope(context);
                if (!scope) return [];

                // المرشّحان يضيّقان النطاق ولا يوسّعانه: idTeam لا يُخرج الفريق إلى غيره،
                // والنادي الذي يسمّي فريق نادٍ آخر يبقى مقيّداً بناديه فلا يرى شيئاً.
                const where = { ...scope };
                if (idTeam && !scope.id_team) where.id_team = idTeam;
                if (status) where.status = status;

                const rows = await RequestPayment.findAll({ where, order: [["createdAt", "DESC"]] });
                return rows.map((row) => ({ ...row.get({ plain: true }), label: feeLabel(row.fee_type) }));
            } catch (error) {
                logger.error(`ClubFees.requestPayments: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },
    },

    Mutation: {
        saveClubFee: async (obj, { fee_type, amount, active }, context) => {
            try {
                const role = context?.user?.role;
                const idClub = await callerClubId(context);
                if (!idClub || (role !== CLUB_ADMIN_ROLE && role !== SUPER_ADMIN_ROLE)) {
                    throw new ApolloError("ضبط الرسوم من صلاحية النادي", "FORBIDDEN_FEES");
                }
                if (!isFeeType(fee_type)) {
                    throw new ApolloError("نوع رسوم غير معروف", "FEE_TYPE_UNKNOWN");
                }
                if (fee_type === FINE) {
                    throw new ApolloError("الغرامات بلا سعر ثابت — يُكتب مبلغها عند المطالبة", "FEE_NOT_PRICED");
                }

                const value = normalizeAmount(amount ?? 0);
                if (value === null) throw new ApolloError("المبلغ غير صحيح", "AMOUNT_INVALID");

                const [fee] = await ClubFee.findOrCreate({
                    where: { id_club: idClub, fee_type },
                    defaults: { id_club: idClub, fee_type, amount: value, active: active ?? true },
                });
                await fee.update({ amount: value, active: active ?? fee.active });

                return {
                    id: fee.id,
                    fee_type,
                    label: priceLabel(fee_type),
                    amount: Number(fee.amount),
                    active: Boolean(fee.active),
                };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`ClubFees.saveClubFee: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        createRequestPayment: async (obj, { content }, context) => {
            try {
                const { created } = await billTeams(context, content, [content?.id_team], {
                    entity_type: content?.entity_type,
                    entity_id: content?.entity_id,
                });
                if (!created.length) {
                    const year = content?.fee_type === TEAM_REGISTRATION ? normalizeClaimYear(content?.year) : null;
                    throw new ApolloError(
                        content?.fee_type === FINE
                            ? "على هذا الفريق غرامة لم تُدفع للسبب نفسه — إن كانت غرامةً أخرى فاكتب لها سبباً يميّزها"
                            : year
                                ? `على هذا الفريق مطالبة قائمة ${sameClaimPhrase({ year })}`
                                : "على هذا الفريق مطالبة قائمة بالرسوم نفسها والبيان نفسه — إن كانت مطالبةً أخرى فاكتب لها بياناً يميّزها",
                        "PAYMENT_DUPLICATE"
                    );
                }
                return withLabel(created[0]);
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`ClubFees.createRequestPayment: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        createRequestPayments: async (obj, { content, idTeams }, context) => {
            try {
                const { created, skipped, year } = await billTeams(context, content, idTeams);
                return {
                    created: created.map(withLabel),
                    skipped,
                    message: billingSummary(created.length, skipped.length, { year, fine: content?.fee_type === FINE }),
                };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`ClubFees.createRequestPayments: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        // سحب مطالبةٍ لم تُدفع: مكررة أو أُرسلت خطأً. حذفٌ ناعم يُسترجع، والفريق
        // يُبلَّغ فلا يبحث عن دينٍ اختفى، ويبقى في سجل العمليات من سحبها.
        withdrawRequestPayment: async (obj, { id, reason }, context) => {
            try {
                const payment = await RequestPayment.findByPk(id);
                const idClub = await callerClubId(context);
                const verdict = withdrawVerdict(payment, { role: context?.user?.role, idClub });
                if (!verdict.ok) throw new ApolloError(verdict.message, verdict.code);

                // الشرط في الحذف نفسه: إيصالٌ رُفع بين القراءة والحذف يُبقي المطالبة.
                const removed = await RequestPayment.destroy({
                    where: { id: payment.id, status: PAYMENT_WAITING, entity_id: null },
                });
                if (!removed) {
                    throw new ApolloError("تغيّرت حال هذه المطالبة للتوّ — حدّث الصفحة", "PAYMENT_NOT_WAITING");
                }

                const why = String(reason ?? "").trim() || null;
                void CreateDirectNotification({
                    id_team: payment.id_team,
                    body: (`سُحبت مطالبة ${claimName(payment.fee_type)} (${Number(payment.amount)} ر.ع) فلا يلزمك سدادها`
                        + (payment.note ? ` — ${claimNote(payment)}` : "")
                        + (why ? ` — السبب: ${why}` : "")).slice(0, NOTICE_MAX),
                });
                await logClubAction(context, {
                    action_name: "withdrawRequestPayment",
                    action_type: "Delete",
                    entity_type: "RequestPayment",
                    entity_id: payment.id,
                    id_team: payment.id_team,
                    id_club: payment.id_club,
                    action_variables: [feeLabel(payment.fee_type), payment.note, why].filter(Boolean).join(" — ").slice(0, 255),
                });

                return { status: true, message: "حُذفت المطالبة — وأُبلغ الفريق أنها سُحبت" };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`ClubFees.withdrawRequestPayment: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        // تعديل مبلغ مطالبةٍ خاطئة (موظف نادٍ، 2026-12-27): للنادي صاحبها، بسببٍ يُكتب.
        updateRequestPaymentAmount: async (obj, { id, amount, reason }, context) => {
            try {
                const payment = await RequestPayment.findByPk(id);
                const idClub = await callerClubId(context);
                const verdict = amountChangeVerdict(payment, { role: context?.user?.role, idClub, amount, reason });
                if (!verdict.ok) throw new ApolloError(verdict.message, verdict.code);

                // دفعٌ إلكتروني بدأ بالمبلغ القديم ولم يصل إشعاره: لا يُعدَّل تحته.
                const pending = await PaymentTransaction.findAll({ where: { id_payment: payment.id, status: "pending" } });
                if (pending.some((tx) => Date.now() - new Date(tx.createdAt).getTime() < ONLINE_IN_FLIGHT_MS)) {
                    throw new ApolloError("الفريق يدفع هذه المطالبة إلكترونياً الآن — انتظر نتيجتها", "PAYMENT_IN_PROGRESS");
                }

                // الشرط في التحديث نفسه: إيصالٌ رُفع أو اعتمادٌ وقع بين القراءة والكتابة لا يُدهس.
                const before = Number(payment.amount);
                const [changed] = await RequestPayment.update(
                    { amount: verdict.amount },
                    { where: { id: payment.id, status: payment.status, amount: payment.amount, payment_method: null } },
                );
                if (!changed) throw new ApolloError("تغيّرت حال هذه المطالبة للتوّ — حدّث الصفحة", "PAYMENT_CHANGED");

                const why = String(reason).trim();
                const line = `عُدّل مبلغ ${claimName(payment.fee_type)} من ${before} إلى ${verdict.amount} ر.ع — ${why}`;
                const flow = payment.entity_id ? await flowFor(payment.entity_type, payment.entity_id, { withEvents: false }) : null;
                if (flow && drivesFlow(payment, flow)) {
                    await RequestFlowEvent.create({ id_flow: flow.id, stage: flow.stage, actor: "club", id_user: context?.user?.id || null, note: line.slice(0, 255) });
                }
                void CreateDirectNotification({ id_team: payment.id_team, body: line.slice(0, NOTICE_MAX) });
                await logClubAction(context, {
                    action_name: "updateRequestPaymentAmount",
                    action_type: "Update",
                    entity_type: "RequestPayment",
                    entity_id: payment.id,
                    id_team: payment.id_team,
                    id_club: payment.id_club,
                    action_variables: `${before} → ${verdict.amount} — ${why}`.slice(0, 255),
                });
                return {
                    status: true,
                    message: payment.status === "submitted"
                        ? `خُفض المبلغ إلى ${verdict.amount} ر.ع — والإيصال المرفوع باقٍ، وأُبلغ الفريق`
                        : `صار المبلغ ${verdict.amount} ر.ع — وأُبلغ الفريق`,
                };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`ClubFees.updateRequestPaymentAmount: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        submitPaymentReceipt: async (obj, { id, reference_number, receipt, amount }, context) => {
            try {
                const payment = await RequestPayment.findByPk(id);
                const myTeam = await callerTeamId(context);
                const idClub = await callerClubId(context);

                if (payment && myTeam && payment.id_team !== myTeam) {
                    throw new ApolloError("هذا الدفع لا يخصّ فريقك", "FORBIDDEN_PAYMENT");
                }
                // ومن لا فريق له ولا نادي لا يسدّد عن أحد — كما في submitPaymentsReceipt.
                if (!myTeam && (!idClub || (payment && payment.id_club !== idClub))) {
                    throw new ApolloError("هذا الدفع لا يخصّ ناديك", "FORBIDDEN_PAYMENT");
                }

                const verdict = canSubmitReceipt(payment, { reference_number, amount });
                if (!verdict.ok) throw new ApolloError(verdict.message, verdict.code);

                const stored = receipt ? await storeReceipt(receipt) : payment.receipt;
                // استبدال صورة إيصالٍ حقيقي لم يُرفض: يبقى يوم رفعه الأول — به يُعرف أنه رُفع في موعد
                // تجديد الانتساب فلا تُقفل اللوحة (Helpers/teamRenewal.mjs). والرفض يمحوه، ودفعةٌ تجريبية لا تُحسب.
                const replacing = payment.status === PAYMENT_SUBMITTED && !payment.payment_method && payment.paid_at;

                await payment.update({
                    reference_number: String(reference_number).trim(),
                    receipt: stored,
                    status: PAYMENT_SUBMITTED,
                    paid_at: replacing ? payment.paid_at : new Date(),
                    // The previous rejection is answered by this receipt.
                    decision_note: null,
                    // وإيصالٌ حقيقي يحلّ محلّ دفعةٍ تجريبية.
                    payment_method: null,
                    gateway_txn_id: null,
                });

                const team = payment.id_team ? await Team.findByPk(payment.id_team) : null;
                void CreateDirectNotification({
                    id_club: payment.id_club,
                    body: `${team?.name || "فريق"} رفع إيصال ${claimName(payment.fee_type)}`
                        + ` (${Number(payment.amount)} ر.ع) بانتظار اعتمادك`,
                });

                // والطلب الذي تسدّده هذه الدفعة ينتقل معها إلى مراجعة النادي:
                // المالك أراد السداد مرحلةً في الطلب لا سجلّاً إلى جواره.
                await onReceiptSubmitted(payment, { id_user: context?.user?.id || null });

                return { status: true };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`ClubFees.submitPaymentReceipt: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        submitPaymentsReceipt: async (obj, { ids, reference_number, receipt, amount }, context) => {
            try {
                const myTeam = await callerTeamId(context);
                const idClub = await callerClubId(context);
                const payments = await RequestPayment.findAll({ where: { id: ids || [] } });

                const foreign = payments.some((payment) => (myTeam
                    ? payment.id_team !== myTeam
                    : !idClub || payment.id_club !== idClub));
                if (foreign || payments.length !== new Set(ids || []).size) {
                    throw new ApolloError("بين المختار مطالبةٌ لا تخصّك", "FORBIDDEN_PAYMENT");
                }

                const verdict = canSubmitBatchReceipt(payments, { reference_number, amount });
                if (!verdict.ok) throw new ApolloError(verdict.message, verdict.code);

                // إيصالٌ واحد يُحفظ مرة، وتحمله كل مطالبة سدّدها — فيرى النادي
                // كل جزءٍ عند طلبه، ويرى أنها تحويلٌ واحد برقمه.
                const stored = receipt ? await storeReceipt(receipt) : null;
                const reference = String(reference_number).trim();
                for (const payment of payments) {
                    await payment.update({
                        reference_number: reference,
                        receipt: stored,
                        status: PAYMENT_SUBMITTED,
                        paid_at: new Date(),
                        decision_note: null,
                    });
                    await onReceiptSubmitted(payment, { id_user: context?.user?.id || null });
                }

                const team = payments[0]?.id_team ? await Team.findByPk(payments[0].id_team) : null;
                void CreateDirectNotification({
                    id_club: payments[0].id_club,
                    body: `${team?.name || "فريق"} رفع إيصالاً واحداً (${reference}) يسدّد ${payments.length}`
                        + ` مطالبات بمجموع ${verdict.total} ر.ع — بانتظار اعتمادك`,
                });

                return { status: true, message: `سُدّدت ${payments.length} مطالبات بإيصال واحد (${verdict.total} ر.ع)` };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`ClubFees.submitPaymentsReceipt: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        decidePayment: async (obj, { id, status, note, year, pin }, context) => {
            try {
                const payment = await RequestPayment.findByPk(id);
                if (!payment) throw new ApolloError("طلب الدفع غير موجود", "PAYMENT_NOT_FOUND");

                const role = context?.user?.role;
                const idClub = await callerClubId(context);
                const isOwningClub = role === CLUB_ADMIN_ROLE && idClub && idClub === payment.id_club;
                if (!isOwningClub && role !== SUPER_ADMIN_ROLE) {
                    throw new ApolloError("اعتماد الإيصال من صلاحية النادي", "FORBIDDEN_PAYMENT_DECISION");
                }

                const decision = paymentDecision(payment.status, status);
                if (!decision.valid) {
                    throw new ApolloError(
                        payment.status === PAYMENT_ACCEPTED
                            ? "هذا الدفع معتمد مسبقاً"
                            : "قرار غير مفهوم — اعتماد أو رفض",
                        "PAYMENT_DECISION_INVALID"
                    );
                }
                // ما دُفع عبر البوابة وصل مالُه: ردّه يعيد المطالبة فيدفعها الفريق مرتين.
                if (decision.rejected && isPaidOnline(payment)) {
                    const refusal = paidOnlineRefusal(payment);
                    throw new ApolloError(refusal.message, refusal.code);
                }

                // تجديد الانتساب (2026-12-31): إيصالٌ رُفع في الموعد ورُفض بعده يُقفل الفريق في الحال — يُقال في
                // إشعار الرفض نفسه، ويُكتب «locked» فلا تكرّره المهمة الليلية.
                const lockedByRejection = decision.rejected && locksOnRejection(payment.get({ plain: true }));
                const changes = {
                    status: decision.status,
                    decision_note: note || null,
                    decided_at: new Date(),
                    id_decided_by: context?.user?.id || null,
                    // A rejected receipt leaves the payment owed, and the
                    // previous receipt is cleared so the team sends a new one.
                    ...(decision.rejected ? {
                        receipt: null, reference_number: null, paid_at: null, payment_method: null, gateway_txn_id: null,
                    } : {}),
                    ...(lockedByRejection ? { due_notices: serializeNotices([...parseNotices(payment.due_notices), NOTICE_LOCKED]) } : {}),
                };

                // شهادة الانتساب (العميل، 2026-12-20): إيصال مطالبةٍ مستقلة بـ«انتساب فريق للنادي»
                // يُعتمد فتُنشأ شهادة السنة «بانتظار التوقيع» — وتُوقَّع الآن إن أرسل المعتمِد رمزه.
                // ومطالبة طلبٍ على المسار تُنشئ شهادتها عند الاعتماد النهائي (requestFlowRunner).
                const certifies = payment.fee_type === TEAM_REGISTRATION && !payment.entity_id
                    && decision.status === PAYMENT_ACCEPTED && !decision.rejected;
                let cert = { certificate: null, created: false, issued: [] };
                if (certifies) {
                    // سنتها المخزّنة، وإلا المكتوبة في بيانها، وإلا ما اختاره المعتمِد.
                    const certYear = claimYearOf(payment) ?? normalizeClaimYear(year);
                    if (!certYear) {
                        throw new ApolloError("حدّد سنة الانتساب التي يسدّدها هذا الإيصال — تُصدَر الشهادة لها", "CERTIFICATE_YEAR_REQUIRED");
                    }
                    // الرمز وبيانات الإشهار قبل أن يُكتب شيء: إمّا إيصالٌ معتمد وشهادةٌ موقّعة، وإمّا لا شيء.
                    let signer = null;
                    if (pin) {
                        const problem = certificateDataProblem(await Club.findByPk(payment.id_club));
                        if (problem) throw new ApolloError(problem, DATA_MISSING_CODE);
                        signer = await prepareCertificateSign(context, { pin });
                    }
                    await DB.transaction(async (transaction) => {
                        await payment.update({ ...changes, year: certYear }, { transaction });
                        const made = await createPendingCertificate({
                            id_club: payment.id_club, id_team: payment.id_team, year: certYear, source: "payment",
                            id_payment: payment.id, id_user: context?.user?.id || null,
                        }, { transaction });
                        let issued = [];
                        if (signer && made.certificate.status === CERTIFICATE_PENDING) {
                            issued = await issueCertificates({ signer, ids: [made.certificate.id], id_club: payment.id_club }, transaction);
                            if (issued.length) await recordCertificateSign(context, signer, issued, transaction);
                        }
                        cert = { ...made, issued };
                    });
                } else {
                    await payment.update(changes);
                }

                if (decision.rejected) {
                    await onReceiptRejected(payment, {
                        reason: note || null,
                        id_user: context?.user?.id || null,
                    });
                }

                if (decision.rejected || payment.due_date) forgetRenewalLocks();
                void CreateDirectNotification({
                    id_team: payment.id_team,
                    body: (decision.rejected
                        // The reason travels with the rejection; otherwise the
                        // team resubmits the same receipt and nothing moves.
                        ? `تم رفض إيصال ${claimName(payment.fee_type)}${note ? ` — ${note}` : ""} — `
                            + (lockedByRejection ? rejectionLockLine : "أعد رفع الإيصال")
                        : `تم اعتماد إيصال ${claimName(payment.fee_type)} (${Number(payment.amount)} ر.ع)`).slice(0, NOTICE_MAX),
                });

                if (cert.created) {
                    await logCertificateAction(context, cert.certificate, { action_name: "createTeamCertificate", action_type: "Create" });
                }
                if (cert.issued.length) await announceIssued(context, cert.issued);

                return {
                    status: true,
                    message: lockedByRejection
                        ? "رُفض الإيصال — ومضت مهلة التجديد فأُقفلت لوحة الفريق حتى يرفع إيصالاً جديداً أو يدفع إلكترونياً"
                        : certificateMessage(cert),
                };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`ClubFees.decidePayment: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },
    },

    RequestPayment: {
        // اسم اللاعب الذي تسدّد عنه المطالبة، ورقمه المدني — بغيرهما تتشابه أربع
        // مطالبات «إعارة لاعب» في إيصالٍ واحد، وهو عين ما قال العميل: «ما يعرف
        // هذا مال مين». والرقم المدني يُبحث به: «هل ممكن بالرقم المدني…».
        subject: async (payment, args, context) => (await paymentPerson(payment, context))?.name || null,
        subject_card: (payment, args, context) => paymentPii(payment, context, (person) => person.card),
        // والعمر وتاريخ الميلاد (2026-12-29): «عضوان للفريق نفسه بالتاريخ نفسه — أيّهما لمن؟».
        subject_birth: (payment, args, context) => paymentPii(payment, context, (person) => (person.birth ? String(person.birth).slice(0, 10) : null)),
        subject_age: (payment, args, context) => paymentPii(payment, context, (person) => ageOn(person.birth)),
        team: async ({ id_team }) => (id_team ? await Team.findByPk(id_team) : null),
        club: async ({ id_club }) => (id_club ? await Club.findByPk(id_club) : null),
        label: ({ fee_type, label }) => label || feeLabel(fee_type),
        // سنة الشهادة لمطالبة الانتساب: سنتها، وإلا المكتوبة في بيانها — وإلا تسأل نافذة الاعتماد.
        certificate_year: (payment) => claimYearOf(payment),
    },
};
