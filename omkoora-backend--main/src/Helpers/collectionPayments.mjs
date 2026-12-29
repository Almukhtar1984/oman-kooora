// تحصيلات الفريق على قاعدة البيانات (2026-12-27): الرابط العام، وبدء الدفع، والإيصال.
//
// الرابط هو الإذن: من معه رابط دافعٍ يرى اسم الفريق والسبب والمبلغ واسم ذلك الدافع وحده
// — لا هاتفه ولا رقمه المدني ولا أحداً غيره. والدفع إلى حساب الفريق في Paymob وحده (شرط العميل
// 2026-12-24)، ويُسوَّى بالطريق نفسه (onlinePayments.settle) حين يصل إشعار حساب الفريق. ووراء «ربط حسابات
// الفرق» (2026-12-29): مطفأً لا يبدأ الرابط دفعاً («متوقف مؤقتاً»)، والدفعة الجارية تكمل على حسابها.

import crypto from "crypto";
import { ApolloError } from "apollo-server-express";

import DB from "../Config/DBContact.mjs";
import logger from "../Config/logger.mjs";
import { appUrl } from "../Config/runtime.mjs";
import { createIntention } from "../Config/paymob.mjs";
import { PaymentTransaction, Team, TeamCollection, TeamCollectionPayer } from "../Models/index.mjs";
import { accountForTeam, accountKeys } from "./paymentAccounts.mjs";
import { inquire, TX_FAILED, TX_PENDING, webhookUrl } from "./onlinePayments.mjs";
import { checkoutUrl, CURRENCY, intentionBody, PROVIDER, toMinorUnits } from "./paymob.mjs";
import {
    COLLECTION_CANCELLED, isRealPaid, isTestPaid, isTokenShape, KIND_PUBLIC, newToken, normalizeCollectionAmount, paidFor,
    PAYER_REVERSED, PAYER_UNPAID, PUBLIC_OPEN_CAP, PUBLIC_STALE_MS, PURPOSE_COLLECTION, reasonLabel, supporterName,
} from "./teamCollections.mjs";

export const payUrl = (token, origin) => `${appUrl("landing", origin)}/pay/${token}`;

const refuse = (code, message) => { throw new ApolloError(message, code); };

/**
 * ما يفتحه الرابط: { payer, collection } لرابط دافع، أو { collection } للرابط المفتوح —
 * وإلا null. رابطٌ بغير شكله لا يُسأل عنه الجدول.
 */
export const openToken = async (token) => {
    if (!isTokenShape(token)) return null;
    const payer = await TeamCollectionPayer.findOne({ where: { token } });
    if (payer) {
        const collection = await TeamCollection.findByPk(payer.id_collection);
        return collection ? { payer, collection } : null;
    }
    const collection = await TeamCollection.findOne({ where: { public_token: token } });
    return collection ? { payer: null, collection } : null;
};

/** ما تعرضه الصفحة العامة — بلا هاتف ولا رقم مدني ولا دافعٍ آخر. */
export const publicView = async ({ payer, collection }) => {
    const [team, account] = await Promise.all([Team.findByPk(collection.id_team), accountForTeam(collection.id_team)]);
    // التجريبية «مدفوعة» ما دام الحساب تجريبياً، وإيصالها يقول إنها بلا مال. فإذا صار
    // الحساب حقيقياً دفع صاحبها حقاً.
    const paid = Boolean(payer) && paidFor(payer, account?.mode);
    const pending = payer && !paid
        ? await PaymentTransaction.findOne({ where: { purpose: PURPOSE_COLLECTION, id_payment: payer.id, status: TX_PENDING } })
        : null;
    const cancelled = collection.status === COLLECTION_CANCELLED;
    return {
        kind: payer ? "personal" : "open",
        team_name: team?.name || null,
        title: collection.title,
        reason: reasonLabel(collection.reason),
        note: collection.note || null,
        amount: collection.amount === null || collection.amount === undefined ? null : Number(collection.amount),
        open_amount: collection.amount === null || collection.amount === undefined,
        due_date: collection.due_date || null,
        status: collection.status,
        payer_name: payer?.name || null,
        paid,
        pending: Boolean(pending),
        payable: !paid && !cancelled && Boolean(account),
        test: account ? account.mode === "test" : false,
        // دفعته السابقة كانت تجريبية بلا مال، أو استُرجعت: يدفع الآن حقاً.
        previous_test: Boolean(payer) && !paid && isTestPaid(payer),
        reversed: payer?.status === PAYER_REVERSED,
        receipt: paid ? {
            receipt_no: payer.receipt_no,
            payer_name: payer.name,
            amount: Number(payer.paid_amount),
            paid_at: payer.paid_at,
            team_name: team?.name || null,
            title: collection.title,
            gateway_txn_id: payer.gateway_txn_id,
            test: Boolean(payer.test),
        } : null,
    };
};

/**
 * يفتح دفعةً بالرابط: لدافعٍ باسمه، أو لداعمٍ جديد من الرابط المفتوح (يُنشأ له دافعٌ
 * ورابطه هو، فإليه تعود صفحة Paymob بالإيصال). المبلغ من المطالبة، والمفتوح يختاره.
 */
export const startCollectionPayment = async ({ token, amount, name, origin }) => {
    const found = await openToken(token);
    if (!found) refuse("LINK_NOT_FOUND", "الرابط غير صحيح أو انتهى");
    const { collection } = found;
    if (collection.status === COLLECTION_CANCELLED) refuse("COLLECTION_CANCELLED", "أُلغيت هذه المطالبة — لا دفع بها");
    if (isRealPaid(found.payer)) refuse("ALREADY_PAID", "دُفعت هذه المطالبة من قبل — الإيصال في الصفحة");

    const account = await accountForTeam(collection.id_team);
    if (!account) refuse("TEAM_PAYMENT_OFF", "الدفع الإلكتروني متوقف مؤقتاً لهذا الفريق — تواصل معه");
    if (found.payer && paidFor(found.payer, account.mode)) refuse("ALREADY_PAID", "دُفعت هذه المطالبة تجريبياً — الإيصال في الصفحة");

    const fixed = collection.amount !== null && collection.amount !== undefined;
    const due = fixed ? Number(collection.amount) : normalizeCollectionAmount(amount);
    if (due === null) refuse("AMOUNT_INVALID", "اكتب مبلغاً صحيحاً");

    // داعمٌ من الرابط المفتوح: دافعٌ جديد برابطه هو — بعد تنظيف المتروك، وتحت السقف.
    if (!found.payer) await keepOpenLinkBounded(collection.id);
    const payer = found.payer || await TeamCollectionPayer.create({
        id: crypto.randomUUID(), id_collection: collection.id, id_team: collection.id_team, kind: KIND_PUBLIC,
        name: supporterName(name), token: newToken(), amount: due, status: PAYER_UNPAID,
    });

    // محاولةٌ سابقة قد تكون نجحت ولم يصل إشعارها: يُسأل عنها قبل أن يدفع ثانية.
    const previous = await PaymentTransaction.findOne({
        where: { purpose: PURPOSE_COLLECTION, id_payment: payer.id, status: [TX_PENDING, TX_FAILED] }, order: [["createdAt", "DESC"]],
    });
    if (previous) await inquire(previous);

    const tx = await DB.transaction(async (transaction) => {
        const row = await TeamCollectionPayer.findByPk(payer.id, { transaction, lock: transaction.LOCK.UPDATE });
        if (paidFor(row, account.mode)) refuse("ALREADY_PAID", "دُفعت هذه المطالبة من قبل — الإيصال في الصفحة");
        if (!fixed) await row.update({ amount: due }, { transaction });
        const id = crypto.randomUUID();
        return PaymentTransaction.create({
            id, purpose: PURPOSE_COLLECTION, id_payment: row.id, id_team: collection.id_team, id_club: collection.id_club,
            id_user: null, id_account: account.id, provider: PROVIDER, mode: account.mode,
            amount: due, amount_minor: toMinorUnits(due), currency: CURRENCY, special_reference: `omk-${id}`, status: TX_PENDING,
        }, { transaction });
    });

    const keys = accountKeys(account);
    try {
        const team = await Team.findByPk(collection.id_team);
        const intention = await createIntention(keys.secretKey, intentionBody({
            amountMinor: tx.amount_minor,
            integrationIds: keys.integrationIds,
            reference: tx.special_reference,
            label: collection.title,
            // الفاتورة باسم الدافع والفريق — بلا هاتفه ولا بريده.
            teamName: payer.name,
            clubName: team?.name,
            email: null,
            phone: null,
            notificationUrl: webhookUrl(account),
            redirectionUrl: `${payUrl(payer.token, origin)}/result`,
        }));
        await tx.update({ intention_id: intention.id, gateway_order_id: intention.orderId });
        return { id: tx.id, token: payer.token, checkout_url: checkoutUrl({ publicKey: keys.publicKey, clientSecret: intention.clientSecret }) };
    } catch (error) {
        logger.error(`paymob startCollectionPayment(${tx.id}): ${error?.message || error}`);
        await tx.update({ status: TX_FAILED, failure_reason: String(error?.message || "intention failed").slice(0, 255) });
        refuse("GATEWAY_UNAVAILABLE", "تعذّر فتح صفحة الدفع الآن — حاول بعد قليل");
    }
};

/**
 * الرابط المفتوح: كل ضغطة «ادفع» دافعٌ جديد غير مدفوع. ما تُرك منها يوماً يُحذف (صفحة
 * الدفع انتهت مهلتها بعد ساعة)، وإن بلغ الباقي السقف رُدّ الطلب: لا يملأ أحدٌ الجدول.
 */
const keepOpenLinkBounded = async (idCollection, now = Date.now()) => {
    const open = await TeamCollectionPayer.findAll({ where: { id_collection: idCollection, kind: KIND_PUBLIC, status: PAYER_UNPAID } });
    const stale = open.filter((p) => now - new Date(p.createdAt).getTime() > PUBLIC_STALE_MS).map((p) => p.id);
    if (stale.length) await TeamCollectionPayer.destroy({ where: { id: stale } });
    if (open.length - stale.length >= PUBLIC_OPEN_CAP) {
        refuse("OPEN_LINK_BUSY", "محاولات دفعٍ كثيرة على هذا الرابط الآن — حاول بعد قليل");
    }
};

/** صفحة النتيجة: دفعةٌ معلّقة يُسأل عنها Paymob مرةً (بمهلته)، ثم يُعاد الحال. */
export const refreshByToken = async (token) => {
    const found = await openToken(token);
    if (!found?.payer) return found;
    if (!isRealPaid(found.payer)) {
        const pending = await PaymentTransaction.findOne({
            where: { purpose: PURPOSE_COLLECTION, id_payment: found.payer.id, status: [TX_PENDING, TX_FAILED] }, order: [["createdAt", "DESC"]],
        });
        if (pending) await inquire(pending);
    }
    return openToken(token);
};
