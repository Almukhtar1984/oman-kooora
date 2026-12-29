import { ApolloError } from 'apollo-server-express';

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { ActionLog, Club, ClubPayout, PaymentTransaction, RequestPayment, Team, User } from '../../Models/index.mjs';
import { callerClubId } from "../../Helpers/clubScope.mjs";
import { assertRole, callerRole, CLUB, forbid, sameId, SUPER_ADMIN } from "../../Helpers/accessScope.mjs";
import { claimName } from "../../Helpers/clubFees.mjs";
import { CreateDirectNotification } from "../../Helpers/index.mjs";
import { MODES } from "../../Helpers/paymob.mjs";
import { savePrivateUpload } from "../../Helpers/privateFiles.mjs";
import {
    attentionLabel, cancelProblem, groupByClub, isClubMoney, isCounted, ledgerOf, ledgerView, omr, PAYOUT_CANCELLED,
    payoutProblem, payoutRecord, PLATFORM_ACCOUNT_IDS,
} from "../../Helpers/clubLedger.mjs";

// أرصدة الأندية من الدفع الإلكتروني (2026-12-25، وضُبطت 2026-12-29). لماذا هكذا: Helpers/clubLedger.mjs.
// ما دُفع إلى حساب المنصة لمطالبات النادي وحده: لا ما دُفع إلى حساب نادٍ ربطه، ولا تحصيلات الفرق.
//
// القراءة: السوبر أدمن كل الأندية، وحساب النادي كشف ناديه وحده. والكتابة (تسجيل
// تحويلٍ وإلغاؤه) للسوبر أدمن وحده: هو من يحوّل من حساب المنصة.

const ATTACHMENT_TYPES = ["JPEG", "JPG", "PNG", "PDF"];

const requireSuperAdmin = (context, message = "أرصدة الأندية لإدارة المنصة وحدها") => {
    if (!context?.isAuth || !context?.user) throw new ApolloError("يلزم تسجيل الدخول", "AUTH_REQUIRED");
    assertRole(context, [SUPER_ADMIN], message);
};

const modeOf = (mode) => {
    const value = mode || "live";
    if (!MODES.includes(value)) throw new ApolloError("وضعٌ غير معروف", "MODE_INVALID");
    return value;
};

/** خطأٌ متوقّع يصل بنصّه، وغيره يُسجَّل ويُقال عنه نصٌّ عام. */
const guarded = async (name, work) => {
    try {
        return await work();
    } catch (error) {
        if (error instanceof ApolloError) throw error;
        logger.error(`ClubBalance.${name}: ${error?.message || error}`);
        throw new ApolloError("تعذّر تنفيذ العملية — حاول بعد قليل", "CLUB_BALANCE_FAILED");
    }
};

/**
 * المعاملات المدفوعة في هذا الوضع، وكلٌّ بناديه. والمعاملة بلا نادٍ (لم يُكتب عند
 * إنشائها) تُنسب إلى نادي فريقها، فلا يضيع مالها من الحساب.
 */
const paidTransactions = async (mode, options = {}) => {
    // إلى حساب المنصة وحده، ولمطالبات الرسوم وحدها (isClubMoney).
    const txs = (await PaymentTransaction.findAll({ where: { status: "paid", mode, id_account: PLATFORM_ACCOUNT_IDS }, ...options }))
        .filter(isClubMoney);
    const orphans = [...new Set(txs.filter((tx) => !tx.id_club && tx.id_team).map((tx) => String(tx.id_team)))];
    if (orphans.length) {
        const teams = await Team.findAll({ where: { id: orphans }, paranoid: false, ...options });
        const clubOf = new Map(teams.map((team) => [String(team.id), team.id_club]));
        for (const tx of txs) if (!tx.id_club && tx.id_team) tx.id_club = clubOf.get(String(tx.id_team)) || null;
    }
    return txs;
};

const payoutsOf = (mode, idClub, options = {}) =>
    ClubPayout.findAll({ where: { mode, ...(idClub ? { id_club: idClub } : {}) }, ...options });

/** المتبقي لنادٍ الآن، بالبيسة. */
const balanceOf = async (idClub, mode, options = {}) => {
    const [txs, payouts] = await Promise.all([paidTransactions(mode, options), payoutsOf(mode, idClub, options)]);
    return ledgerOf(txs.filter((tx) => sameId(tx.id_club, idClub)), payouts).balance;
};

const namesOf = async (Model, ids, field = "name") => {
    const unique = [...new Set(ids.filter(Boolean).map(String))];
    if (!unique.length) return new Map();
    const rows = await Model.findAll({ where: { id: unique }, paranoid: false });
    return new Map(rows.map((row) => [String(row.id), row[field] || null]));
};

const newestFirst = (a, b) => new Date(b || 0) - new Date(a || 0);

/** النادي الذي يُقرأ كشفه: ما يسمّيه السوبر أدمن، ونادي حساب النادي نفسه. */
const statementClub = async (context, requested) => {
    const role = callerRole(context);
    if (role === SUPER_ADMIN) {
        if (!requested) throw new ApolloError("اختر النادي", "CLUB_REQUIRED");
        return requested;
    }
    if (role !== CLUB) forbid("كشف الدفع الإلكتروني للنادي ولإدارة المنصة");
    const mine = await callerClubId(context);
    if (!mine) forbid("حسابك غير مرتبط بنادٍ");
    if (requested && !sameId(requested, mine)) forbid("هذا الكشف لنادٍ آخر");
    return mine;
};

const payoutView = (payout, creators, { forClub }) => ({
    id: payout.id,
    amount: Number(payout.amount),
    fees: Number(payout.fees || 0),
    transferred_at: String(payout.transferred_at).slice(0, 10),
    bank_reference: payout.bank_reference || null,
    note: payout.note || null,
    attachment: payout.attachment || null,
    status: payout.status,
    cancel_reason: payout.cancel_reason || null,
    cancelled_at: payout.cancelled_at || null,
    // النادي يرى أن إدارة المنصة سجّلته، لا بريد من سجّله.
    created_by: forClub ? "إدارة المنصة" : creators.get(String(payout.id_created_by)) || null,
    createdAt: payout.createdAt || null,
});

const logAction = async (context, fields) => {
    try {
        await ActionLog.create({ success: true, id_user: context?.user?.id || null, level: "1", ...fields });
    } catch (error) {
        logger.error(`ClubBalance action log: ${error?.message || error}`);
    }
};

const storeAttachment = async (upload) => {
    const { filename } = await upload;
    const parts = String(filename || "").split(".");
    if (!ATTACHMENT_TYPES.includes(parts[parts.length - 1].toUpperCase())) {
        throw new ApolloError("صيغة المرفق غير مدعومة (صورة أو PDF)", "ATTACHMENT_TYPE_UNSUPPORTED");
    }
    return savePrivateUpload(upload, { allowed: ATTACHMENT_TYPES });
};

const raise = (problem) => { throw new ApolloError(problem.message, problem.code); };

export const resolvers = {
    Query: {
        clubBalances: (obj, { mode }, context) => guarded("clubBalances", async () => {
            requireSuperAdmin(context);
            const wanted = modeOf(mode);
            const [txs, payouts] = await Promise.all([paidTransactions(wanted), payoutsOf(wanted)]);
            const clubs = groupByClub(txs, payouts);
            const names = await namesOf(Club, [...clubs.keys()]);

            const rows = [...clubs.entries()].map(([idClub, slot]) => ({
                id_club: idClub,
                club_name: names.get(idClub) || null,
                ledger: ledgerOf(slot.txs, slot.payouts),
            }));
            // المتبقي الأكبر أولاً: ذاك ما ينتظر التحويل.
            rows.sort((a, b) => (b.ledger.balance - a.ledger.balance)
                || String(a.club_name || "").localeCompare(String(b.club_name || ""), "ar"));

            return {
                mode: wanted,
                totals: ledgerView(ledgerOf(txs.filter((tx) => tx.id_club), payouts)),
                clubs: rows.map((row) => ({ ...row, ledger: ledgerView(row.ledger) })),
            };
        }),

        clubStatement: (obj, { id_club, mode }, context) => guarded("clubStatement", async () => {
            const idClub = await statementClub(context, id_club);
            const wanted = modeOf(mode);
            const forClub = callerRole(context) !== SUPER_ADMIN;

            const [club, allTxs, payouts, testTxs, testPayouts] = await Promise.all([
                Club.findByPk(idClub, { paranoid: false }),
                paidTransactions(wanted),
                payoutsOf(wanted, idClub),
                wanted === "test" ? null : paidTransactions("test"),
                wanted === "test" ? null : payoutsOf("test", idClub),
            ]);
            if (!club) throw new ApolloError("النادي غير موجود", "CLUB_NOT_FOUND");
            const txs = allTxs.filter((tx) => sameId(tx.id_club, idClub));
            const hasTest = wanted === "test" ? true
                : testTxs.some((tx) => sameId(tx.id_club, idClub)) || testPayouts.length > 0;

            const claims = await RequestPayment.findAll({ where: { id: [...new Set(txs.map((tx) => String(tx.id_payment)))] }, paranoid: false });
            const claimOf = new Map(claims.map((claim) => [String(claim.id), claim]));
            const [teams, creators] = await Promise.all([
                namesOf(Team, txs.map((tx) => tx.id_team)),
                forClub ? new Map() : namesOf(User, payouts.map((payout) => payout.id_created_by), "email"),
            ]);

            const payments = txs
                .map((tx) => {
                    const claim = claimOf.get(String(tx.id_payment));
                    return {
                        id: tx.id,
                        paid_at: tx.paid_at || null,
                        amount: Number(tx.amount),
                        team_name: teams.get(String(tx.id_team)) || null,
                        label: claim ? claimName(claim.fee_type) : null,
                        note: claim?.note || null,
                        gateway_txn_id: tx.gateway_txn_id || null,
                        claim_status: claim ? (claim.deletedAt ? "deleted" : claim.status) : null,
                        counted: isCounted(tx),
                        attention: tx.attention || null,
                        attention_label: attentionLabel(tx.attention),
                    };
                })
                .sort((a, b) => newestFirst(a.paid_at, b.paid_at));

            return {
                id_club: idClub,
                club_name: club.name || null,
                mode: wanted,
                has_test: hasTest,
                ledger: ledgerView(ledgerOf(txs, payouts)),
                payments,
                payouts: [...payouts]
                    .sort((a, b) => String(b.transferred_at).localeCompare(String(a.transferred_at)) || newestFirst(a.createdAt, b.createdAt))
                    .map((payout) => payoutView(payout, creators, { forClub })),
            };
        }),
    },

    Mutation: {
        addClubPayout: (obj, { content }, context) => guarded("addClubPayout", async () => {
            requireSuperAdmin(context, "تسجيل التحويل لإدارة المنصة وحدها");
            const mode = modeOf(content?.mode);
            const idClub = String(content?.id_club || "").trim();
            const club = idClub ? await Club.findByPk(idClub, { paranoid: false }) : null;
            if (!club) throw new ApolloError("النادي غير موجود", "CLUB_NOT_FOUND");

            // يُفحص قبل حفظ المرفق، ثم ثانيةً تحت القفل: تحويلان معاً لا يتجاوزان الرصيد.
            const before = payoutProblem(content, await balanceOf(club.id, mode));
            if (before) raise(before);
            const attachment = content.attachment ? await storeAttachment(content.attachment) : null;

            const payout = await DB.transaction(async (transaction) => {
                await Club.findByPk(club.id, { transaction, lock: transaction.LOCK.UPDATE, paranoid: false });
                const problem = payoutProblem(content, await balanceOf(club.id, mode, { transaction }));
                if (problem) raise(problem);
                return ClubPayout.create({
                    ...payoutRecord(content),
                    id_club: club.id,
                    mode,
                    attachment,
                    status: "recorded",
                    id_created_by: context.user.id || null,
                }, { transaction });
            });

            const reference = payout.bank_reference ? ` — رقم الحوالة ${payout.bank_reference}` : "";
            const deducted = Number(payout.fees) > 0 ? `، وخُصم ${omr(payout.fees)}` : "";
            void CreateDirectNotification({
                id_club: club.id,
                body: `${mode === "test" ? "تجريبي: " : ""}حوّلت إدارة المنصة إلى ناديكم ${omr(payout.amount)}`
                    + ` من الدفع الإلكتروني${deducted}${reference} — التفاصيل في «كشف الدفع الإلكتروني»`,
            });
            await logAction(context, {
                action_name: "addClubPayout",
                action_type: "Create",
                entity_type: "ClubPayout",
                entity_id: payout.id,
                id_club: club.id,
                action_variables: [mode, omr(payout.amount), Number(payout.fees) > 0 ? `مخصوم ${omr(payout.fees)}` : null,
                    payout.transferred_at, payout.bank_reference].filter(Boolean).join(" — ").slice(0, 255),
            });

            const left = await balanceOf(club.id, mode);
            return { status: true, message: `سُجّل التحويل — المتبقي للنادي ${omr(left / 1000)}` };
        }),

        cancelClubPayout: (obj, { id, reason }, context) => guarded("cancelClubPayout", async () => {
            requireSuperAdmin(context, "إلغاء التحويل لإدارة المنصة وحدها");
            const payout = await ClubPayout.findByPk(id);
            const problem = cancelProblem(payout, reason);
            if (problem) raise(problem);

            const why = String(reason).trim();
            await payout.update({
                status: PAYOUT_CANCELLED, cancel_reason: why, cancelled_at: new Date(), id_cancelled_by: context.user.id || null,
            });

            void CreateDirectNotification({
                id_club: payout.id_club,
                body: `${payout.mode === "test" ? "تجريبي: " : ""}أُلغي تسجيل تحويل ${omr(payout.amount)}`
                    + ` بتاريخ ${String(payout.transferred_at).slice(0, 10)} — ${why}`,
            });
            await logAction(context, {
                action_name: "cancelClubPayout",
                action_type: "Update",
                entity_type: "ClubPayout",
                entity_id: payout.id,
                id_club: payout.id_club,
                action_variables: [payout.mode, omr(payout.amount), why].join(" — ").slice(0, 255),
            });

            const left = await balanceOf(payout.id_club, payout.mode);
            return { status: true, message: `أُلغي التحويل — المتبقي للنادي ${omr(left / 1000)}` };
        }),
    },
};
