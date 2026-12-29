// تشغيل الدفع الإلكتروني: من ضغطة «ادفع إلكترونياً» إلى «مدفوعة بانتظار اعتماد النادي».
//
// القرارات المحضة في paymob.mjs وclubFees.mjs، والشبكة في Config/paymob.mjs، وهذا
// الملف يجمعها على قاعدة البيانات. وللسداد طريقٌ واحد: settle — يدخله إشعار البوابة
// بعد التحقق من توقيعه، ويدخله ردّ الاستعلام الذي سألناه نحن. ولا يدخله شيء من رابط
// العودة: ما في رابط المتصفح يُعرض ولا يُصدَّق.

import crypto from "crypto";
import { ApolloError } from "apollo-server-express";

import DB from "../Config/DBContact.mjs";
import logger from "../Config/logger.mjs";
import { appUrl } from "../Config/runtime.mjs";
import { createIntention, inquireByOrder } from "../Config/paymob.mjs";
import {
    Club, PaymentGatewayAccount, PaymentGatewayEvent, PaymentTransaction, RequestPayment, Team, TeamCollection,
    TeamCollectionPayer, User,
} from "../Models/index.mjs";
import { CreateDirectNotification } from "./Notification.mjs";
import { onGatewayPaid } from "./requestFlowRunner.mjs";
import { decryptSecret } from "./Secrets.mjs";
import {
    accountForClaim, accountForClub, accountKeys, isPlatformAccount, missingKeys, NO_ENTITY_ACCOUNT,
} from "./paymentAccounts.mjs";
import {
    canPayOnline, claimName, METHOD_ONLINE, METHOD_ONLINE_TEST, PAYMENT_SUBMITTED, PAYMENT_WAITING,
} from "./clubFees.mjs";
import {
    CHECKOUT_EXPIRES_SECONDS, checkoutUrl, CURRENCY, intentionBody, matchProblem, PROVIDER, readTransaction, toMinorUnits,
    verifyHmac,
} from "./paymob.mjs";
import {
    COLLECTION_CANCELLED, PAYER_PAID, PAYER_REVERSED, paidFor, PURPOSE_COLLECTION, receiptNumber,
} from "./teamCollections.mjs";

export const TX_PENDING = "pending";
export const TX_PAID = "paid";
export const TX_FAILED = "failed";

// بين استعلامين عن المعاملة نفسها: صفحة النتيجة تُحدَّث مراراً، ولا يُسأل Paymob كل مرة.
const INQUIRY_GAP_MS = 15000;

export const WEBHOOK_ROUTE = "/webhooks/paymob";
const apiBase = () => (process.env.PUBLIC_API_URL || "https://api.omkooora.com").replace(/\/+$/, "");

/**
 * رابط الإشعار. لحسابَي المنصة الرابط الأول كما هو، ولحساب كل جهة رابطه بمعرّفه في
 * المسار (2026-12-27): به يُتحقق من الإشعار بسرّ ذلك الحساب وحده. في المسار لا في
 * الاستعلام: Paymob تُلحق «?hmac=…» بالرابط.
 */
export const webhookUrl = (account = null) =>
    `${apiBase()}${WEBHOOK_ROUTE}${account && !isPlatformAccount(account) ? `/${account.id}` : ""}`;
export const redirectionUrl = (origin) => `${appUrl("team", origin)}/payment/result`;

// ——— الحساب ———
//
// لمن يُدفع: Helpers/paymentAccounts.mjs — رسوم الأندية إلى حساب المنصة، أو حساب النادي الذي أصدرها حين
// يُفعَّل «ربط حسابات الأندية» (2026-12-29). وتحصيلات الفرق إلى حساب الفريق وحده (collectionPayments.mjs).

export { accountKeys, missingKeys };

/** الحساب الذي تُدفع إليه مطالبات هذا النادي (المنصة أو النادي)، أو null: لا زرّ ولا دفع. */
export const activeAccount = accountForClub;

// ——— السجلّ ———

export const recordEvent = async ({ source, verified, payload, facts = null, type = null, ip = null }) =>
    PaymentGatewayEvent.create({
        provider: PROVIDER, source, verified, payload,
        event_type: type ? String(type).slice(0, 40) : null,
        gateway_txn_id: facts?.txnId?.slice(0, 40) || null,
        gateway_order_id: facts?.orderId?.slice(0, 40) || null,
        special_reference: facts?.reference?.slice(0, 64) || null,
        ip: ip ? String(ip).slice(0, 64) : null,
    });

/**
 * الحسابات التي يصحّ بسرّها توقيع هذا الإشعار — فارغةٌ حين لا يصحّ بأيّها.
 *
 * برقم حسابٍ (رابط الجهة): ذلك الحساب وحده. وبلا رقم (الرابط الأول): حسابا المنصة
 * وحدهما — سرّ جهةٍ لا يُجرَّب على رابطٍ ليس رابطها. والموقوف يُقبل إشعاره: مالٌ قُبض
 * قبل الإيقاف يُحتسب.
 */
export const signingAccounts = async (obj, hmac, { accountId = null } = {}) => {
    let accounts;
    if (accountId) {
        const one = await PaymentGatewayAccount.findByPk(String(accountId).slice(0, 36));
        accounts = one && one.provider === PROVIDER ? [one] : [];
    } else {
        accounts = (await PaymentGatewayAccount.findAll({ where: { provider: PROVIDER } })).filter(isPlatformAccount);
    }
    return accounts
        .filter((account) => verifyHmac(obj, hmac, decryptSecret(account.hmac_secret)))
        .map((account) => account.id);
};

// ——— التسوية ———

/**
 * يحتسب عمليةً موثوقة على معاملتها ومطالبتها — مرةً واحدة مهما تكرر الإشعار.
 *
 * قفلُ صفّ المعاملة يجعل إشعارين متزامنين يمرّان واحداً بعد الآخر، ورقمُ العملية فريدٌ
 * في الجدول. والمال الذي وصل لا يضيع: مطالبةٌ لم تعد تنتظر الدفع (رُفع إيصالها، أو
 * سُحبت، أو دُفعت من نافذةٍ أخرى) تبقى كما هي، وتُعلَّم المعاملة ويُبلَّغ النادي.
 *
 * @returns {{outcome: string, tx?: object, claim?: object}}
 */
export const settle = async (facts, { accountIds }) => {
    let result;
    try {
        result = await DB.transaction(async (transaction) => {
            const locked = { transaction, lock: transaction.LOCK.UPDATE };
            const tx = facts.orderId
                ? await PaymentTransaction.findOne({ where: { provider: PROVIDER, gateway_order_id: facts.orderId }, ...locked })
                : null;
            if (!tx) return { outcome: "unknown_order" };

            const problem = matchProblem(tx, facts, accountIds);
            if (problem) {
                // سرّ HMAC بيد كل جهة (2026-12-27): إشعارٌ موقّعٌ بحسابٍ غير حساب المعاملة لا يكتب
                // عليها شيئاً — يبقى في payment_gateway_events والسجلّ وحدهما. وما سواه موقّعٌ
                // بحسابها هي، فيُعلَّم لينظر فيه إنسان.
                if (problem !== "account_mismatch" && tx.status !== TX_PAID) await tx.update({ attention: problem }, { transaction });
                return { outcome: problem, tx };
            }
            if (tx.status === TX_PAID) {
                // بعد السداد: استرجاعٌ من لوحة Paymob، أو عمليةٌ ثانية ناجحة على الطلب نفسه.
                // كلاهما يُعلَّم مرةً ليُنظر فيه، ولا يمسّ المطالبة.
                const flag = facts.outcome === "reversed" ? "reversed"
                    : facts.outcome === "success" && tx.gateway_txn_id !== facts.txnId ? "second_charge" : null;
                if (!flag || tx.attention === flag) return { outcome: "duplicate", tx };
                await tx.update({ attention: flag }, { transaction });
                if (tx.purpose === PURPOSE_COLLECTION) {
                    // تحصيلٌ استُرجع: الدافع «مسترجع»، فلا يُحسب ويدفع ثانيةً إن شاء.
                    const payer = await TeamCollectionPayer.findByPk(tx.id_payment, locked);
                    if (flag === "reversed" && payer?.status === PAYER_PAID && String(payer.id_transaction) === String(tx.id)) {
                        await payer.update({ status: PAYER_REVERSED }, { transaction });
                    }
                    const collection = payer ? await TeamCollection.findByPk(payer.id_collection, { transaction }) : null;
                    return { outcome: flag, tx, payer, collection };
                }
                return { outcome: flag, tx };
            }
            if (facts.outcome === "failure") {
                // محاولةٌ فشلت، وللدافع أن يعيد في الصفحة نفسها: نجاحٌ بعدها يُحتسب.
                await tx.update({ status: TX_FAILED, failure_reason: facts.reason }, { transaction });
                return { outcome: "failed", tx };
            }
            if (facts.outcome !== "success") return { outcome: facts.outcome, tx };
            if (tx.purpose === PURPOSE_COLLECTION) return settleCollection(tx, facts, { transaction, locked });

            const claim = await RequestPayment.findByPk(tx.id_payment, { paranoid: false, ...locked });
            const paidAt = new Date();
            const open = Boolean(claim) && !claim.deletedAt && claim.status === PAYMENT_WAITING
                && toMinorUnits(claim.amount) === Number(tx.amount_minor);

            await tx.update({
                status: TX_PAID, gateway_txn_id: facts.txnId, paid_at: paidAt, failure_reason: null,
                attention: open ? null : "claim_not_waiting",
            }, { transaction });
            if (open) {
                await claim.update({
                    status: PAYMENT_SUBMITTED,
                    payment_method: tx.mode === "live" ? METHOD_ONLINE : METHOD_ONLINE_TEST,
                    gateway_txn_id: facts.txnId,
                    // به يبحث النادي في «المدفوعات» كما يبحث برقم التحويل.
                    reference_number: facts.txnId,
                    receipt: null,
                    paid_at: paidAt,
                    decision_note: null,
                }, { transaction });
            }
            return { outcome: open ? "paid" : "paid_unapplied", tx, claim };
        });
    } catch (error) {
        // رقم العملية احتُسب على معاملةٍ أخرى: القاعدة ترفضه ثانيةً.
        if (error?.name !== "SequelizeUniqueConstraintError") throw error;
        result = { outcome: "duplicate" };
    }

    await afterSettle(result, facts);
    return result;
};

/**
 * تحصيل فريق (2026-12-27): الدافع يُعلَّم مدفوعاً برقم إيصاله. والمال الذي وصل لا يضيع:
 * دافعٌ دفع من قبل، أو مطالبةٌ أُلغيت بعد أن فُتحت صفحة الدفع — يُحتسب الدافع ما أمكن،
 * وتُعلَّم المعاملة ليراها الفريق.
 */
const settleCollection = async (tx, facts, { transaction, locked }) => {
    const payer = await TeamCollectionPayer.findByPk(tx.id_payment, locked);
    const collection = payer ? await TeamCollection.findByPk(payer.id_collection, { transaction }) : null;
    const paidAt = new Date();
    // المبلغ الثابت يطابق ما طُلب؛ والمفتوح ما اختاره الداعم في هذه المعاملة نفسها.
    const fixed = collection && collection.amount !== null && collection.amount !== undefined;
    // دفعةٌ حقيقية بعد تجريبية تحلّ محلّها: التجريبية لم يكن فيها مال.
    const alreadyPaid = Boolean(payer) && paidFor(payer, tx.mode);
    const open = Boolean(payer) && !alreadyPaid
        && (!fixed || toMinorUnits(collection.amount) === Number(tx.amount_minor));
    const attention = !payer ? "payer_missing"
        : alreadyPaid ? "payer_already_paid"
            : !open ? "amount_changed"
                : collection?.status === COLLECTION_CANCELLED ? "collection_cancelled" : null;

    await tx.update({ status: TX_PAID, gateway_txn_id: facts.txnId, paid_at: paidAt, failure_reason: null, attention }, { transaction });
    if (open) {
        await payer.update({
            status: PAYER_PAID, paid_amount: tx.amount, paid_at: paidAt, gateway_txn_id: facts.txnId,
            receipt_no: receiptNumber(tx, paidAt), id_transaction: tx.id, test: tx.mode === "test",
        }, { transaction });
    }
    return { outcome: open ? "collected" : "collected_unapplied", tx, payer, collection };
};

// إشعارٌ مكرر بعد السداد بهذه المدة يُكمل مساراً توقّف. وقبلها قد يكون الأول ما زال
// يحرّكه: إشعاران في لحظةٍ واحدة كانا يكتبان الحدث في الخط مرتين.
const RESUME_AFTER_MS = 60000;

const QUIET = ["paid", "collected", "duplicate", "failed", "pending"];

/** ما بعد حفظ التسوية: الطريق والإشعارات. وتعثّرها لا يُضيع دفعةً حُفظت. */
const afterSettle = async ({ outcome, tx, claim, payer, collection }, facts) => {
    if (!QUIET.includes(outcome)) {
        logger.warn(`paymob: ${outcome} — order ${facts.orderId}, transaction ${facts.txnId}`);
    }
    try {
        if (outcome === "collected" || outcome === "collected_unapplied") {
            const sum = `${Number(tx.amount)} ر.ع`;
            void CreateDirectNotification({
                id_team: tx.id_team,
                body: ((tx.mode === "live" ? "" : "[تجريبي — بلا مال] ") + (outcome === "collected"
                    ? `${payer?.name || "دافع"} دفع ${sum} — «${collection?.title || "تحصيل"}» — إيصال ${payer?.receipt_no || "—"}`
                    : `وصلت دفعة إلكترونية (${sum}) على «${collection?.title || "تحصيل"}» لدافعٍ دفع من قبل أو مطالبةٍ تغيّرت — رقم العملية ${facts.txnId} — راجع «تحتاج نظراً»`)
                ).slice(0, 255),
            });
            return;
        }
        if (tx?.purpose === PURPOSE_COLLECTION) {
            // بعد السداد: عمليةٌ ثانية ناجحة، أو استرجاع — مالٌ يحتاج نظر الفريق.
            if (outcome === "second_charge" || outcome === "reversed") {
                void CreateDirectNotification({
                    id_team: tx.id_team,
                    body: ((tx.mode === "live" ? "" : "[تجريبي — بلا مال] ") + (outcome === "reversed"
                        ? `استُرجعت دفعة ${payer?.name || "دافع"} (${Number(tx.amount)} ر.ع) على «${collection?.title || "تحصيل"}» من لوحة Paymob — لم تعد تُحسب`
                        : `عمليةٌ ثانية ناجحة (${Number(tx.amount)} ر.ع) من ${payer?.name || "دافع"} على «${collection?.title || "تحصيل"}» — رقمها ${facts.txnId} — راجع «تحتاج نظراً»`)
                    ).slice(0, 255),
                });
            }
            return;
        }
        if (outcome === "duplicate" && tx) {
            // إشعارٌ مكرر: لا أثر له — إلا طلباً دُفع ولم ينتقل على مساره، فيُنقل الآن.
            if (Date.now() - new Date(tx.paid_at).getTime() < RESUME_AFTER_MS) return;
            const paid = await RequestPayment.findByPk(tx.id_payment);
            if (paid?.status === PAYMENT_SUBMITTED && paid.gateway_txn_id === tx.gateway_txn_id) await onGatewayPaid(paid);
            return;
        }
        if (outcome !== "paid" && outcome !== "paid_unapplied" && outcome !== "second_charge") return;

        const team = await Team.findByPk(tx.id_team);
        const what = claim ? claimName(claim.fee_type) : "رسوم";
        const sum = `${Number(tx.amount)} ر.ع`;
        void CreateDirectNotification({
            id_club: tx.id_club,
            body: ((tx.mode === "live" ? "" : "[تجريبي — بلا مال] ") + (outcome === "paid"
                ? `${team?.name || "فريق"} دفع ${what} إلكترونياً (${sum}) — رقم العملية ${facts.txnId} — بانتظار اعتمادك`
                : `وصلت دفعة إلكترونية من ${team?.name || "فريق"} (${sum}) على مطالبةٍ سُدّدت أو سُحبت — رقم العملية ${facts.txnId} — راجع إدارة المنصة`)
            ).slice(0, 255),
        });
        if (outcome === "paid") await onGatewayPaid(claim);
    } catch (error) {
        logger.error(`paymob afterSettle(${tx?.id}): ${error?.message || error}`);
    }
};

/**
 * يسأل Paymob عن معاملةٍ لم يصل إشعارها، ويسوّيها بالطريق نفسه. ولا يرمي: بلا مفتاح
 * API، أو قبل مضيّ المهلة، أو بلا ردّ — يبقى الحال كما هو.
 */
export const inquire = async (tx, { now = Date.now() } = {}) => {
    try {
        if (!tx || tx.status === TX_PAID || !tx.gateway_order_id) return null;
        if (tx.inquired_at && now - new Date(tx.inquired_at).getTime() < INQUIRY_GAP_MS) return null;
        const account = await PaymentGatewayAccount.findByPk(tx.id_account);
        const { apiKey } = accountKeys(account);
        if (!apiKey) return null;

        await tx.update({ inquired_at: new Date(now) });
        const obj = await inquireByOrder(apiKey, tx.gateway_order_id);
        if (!obj) return null;
        const facts = readTransaction(obj);
        await recordEvent({ source: "inquiry", verified: true, payload: JSON.stringify(obj), facts, type: "TRANSACTION" });
        return await settle(facts, { accountIds: [account.id] });
    } catch (error) {
        logger.error(`paymob inquire(${tx?.id}): ${error?.message || error}`);
        return null;
    }
};

// ——— تبديل المفاتيح ———
//
// دفعةٌ بدأت بالمفاتيح القديمة يصل إشعارها موقّعاً بالسرّ القديم، فلو بُدّلت المفاتيح
// قبله لرُفض الإشعار، ولسأل الاستعلامُ حساباً آخر (مراجعة 2026-12-27). فقبل التبديل
// يُسأل Paymob بالمفاتيح المحفوظة عن كل دفعةٍ معلّقة حديثة، ولا يُبدَّل ما بقي منها معلّقاً.
// «حديثة»: خلال مهلة صفحة الدفع (ساعة) وربع ساعةٍ لتأخّر الإشعار. وبعدها لا تُدفع.

export const IN_FLIGHT_MS = (CHECKOUT_EXPIRES_SECONDS + 15 * 60) * 1000;

export const inFlightTransactions = async (accountId, { now = Date.now() } = {}) =>
    (await PaymentTransaction.findAll({ where: { id_account: accountId, status: TX_PENDING } }))
        .filter((tx) => now - new Date(tx.createdAt).getTime() < IN_FLIGHT_MS);

/** يسوّي ما أمكن من الدفعات المعلّقة الحديثة بالمفاتيح الحالية، ويعيد ما بقي معلّقاً. */
export const settleInFlight = async (accountId, { now = Date.now() } = {}) => {
    for (const tx of await inFlightTransactions(accountId, { now })) await inquire(tx, { now });
    return inFlightTransactions(accountId, { now });
};

/** كم دقيقة حتى تخرج آخر دفعةٍ معلّقة من المهلة. */
export const minutesUntilSettled = (transactions, now = Date.now()) => Math.max(1, Math.ceil(
    Math.max(...transactions.map((tx) => IN_FLIGHT_MS - (now - new Date(tx.createdAt).getTime()))) / 60000));

// ——— البدء ———

const refuse = (verdict) => { throw new ApolloError(verdict.message, verdict.code); };

/**
 * يفتح دفعةً لمطالبةٍ واحدة: معاملةٌ برقمها، ثم طلب الدفع عند Paymob، ثم رابط صفحتها.
 * المبلغ من المطالبة في القاعدة، ولا يأخذ من الواجهة إلا رقمها.
 */
export const startPayment = async ({ idPayment, idTeam, idUser, origin }) => {
    const wanted = await RequestPayment.findByPk(idPayment);
    const seen = canPayOnline(wanted, { idTeam });
    if (!seen.ok) refuse(seen);

    // إلى حساب المنصة، أو حساب النادي الذي أصدرها حين يُفعَّل الربط (paymentAccounts.mjs). والمعاملة تحفظ
    // حسابها: الإشعار والاستعلام به وحده، أيّاً كان التوجيه بعدها.
    const account = await accountForClaim(wanted);
    if (!account) refuse({ code: "ONLINE_PAYMENT_OFF", message: NO_ENTITY_ACCOUNT });

    // محاولةٌ سابقة قد تكون نجحت ولم يصل إشعارها: يُسأل عنها قبل أن يدفع الفريق ثانية.
    const previous = await PaymentTransaction.findOne({
        where: { id_payment: idPayment, status: [TX_PENDING, TX_FAILED] }, order: [["createdAt", "DESC"]],
    });
    if (previous) await inquire(previous);

    const { tx, claim } = await DB.transaction(async (transaction) => {
        const row = await RequestPayment.findByPk(idPayment, { transaction, lock: transaction.LOCK.UPDATE });
        const verdict = canPayOnline(row, { idTeam });
        if (!verdict.ok) refuse(verdict);
        const id = crypto.randomUUID();
        const created = await PaymentTransaction.create({
            id,
            id_payment: row.id,
            id_team: row.id_team,
            id_club: row.id_club,
            id_user: idUser || null,
            id_account: account.id,
            provider: PROVIDER,
            mode: account.mode,
            amount: row.amount,
            amount_minor: toMinorUnits(row.amount),
            currency: CURRENCY,
            special_reference: `omk-${id}`,
            status: TX_PENDING,
        }, { transaction });
        return { tx: created, claim: row };
    });

    const keys = accountKeys(account);
    try {
        const [team, club, user] = await Promise.all([
            Team.findByPk(claim.id_team), Club.findByPk(claim.id_club), idUser ? User.findByPk(idUser) : null,
        ]);
        const intention = await createIntention(keys.secretKey, intentionBody({
            amountMinor: tx.amount_minor,
            integrationIds: keys.integrationIds,
            reference: tx.special_reference,
            label: claimName(claim.fee_type),
            teamName: team?.name,
            clubName: club?.name,
            email: user?.email,
            phone: team?.phone,
            notificationUrl: webhookUrl(account),
            // في المسار لا في الاستعلام: Paymob تُلحق معطياتها بعد «?».
            redirectionUrl: `${redirectionUrl(origin)}/${tx.id}`,
        }));
        await tx.update({ intention_id: intention.id, gateway_order_id: intention.orderId });
        return { id: tx.id, checkout_url: checkoutUrl({ publicKey: keys.publicKey, clientSecret: intention.clientSecret }) };
    } catch (error) {
        logger.error(`paymob startPayment(${tx.id}): ${error?.message || error}`);
        await tx.update({ status: TX_FAILED, failure_reason: String(error?.message || "intention failed").slice(0, 255) });
        throw new ApolloError("تعذّر فتح صفحة الدفع الآن — حاول بعد قليل، أو ارفع إيصال التحويل", "GATEWAY_UNAVAILABLE");
    }
};

/** معاملة هذا الفريق برقمها عندنا، أو برقمنا عند Paymob، أو برقم طلبها — وإلا null. */
export const findTeamTransaction = async (ref, idTeam) => {
    const value = String(ref ?? "").trim();
    if (!value || value.length > 64 || !idTeam) return null;
    for (const key of ["id", "special_reference", "gateway_order_id"]) {
        const tx = await PaymentTransaction.findOne({ where: { [key]: value, id_team: idTeam } });
        if (tx) return tx;
    }
    return null;
};
