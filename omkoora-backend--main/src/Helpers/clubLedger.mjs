// أرصدة الأندية من الدفع الإلكتروني (2026-12-25، وضُبطت 2026-12-29).
//
// رسوم الأندية تُدفع مبدئياً إلى حساب المنصة في Paymob (قرار صاحب المنصة 2026-12-29: «مبدئيا كلش في حساب
// الاستاذ»)، ثم تحوّل إدارة المنصة لكل نادٍ ما تحصّل له. هنا الحساب: ما دُفع إلكترونياً لمطالبات النادي، وما
// حُوّل إليه، وما خُصم (عمولة البوابة أو رسوم البنك)، والمتبقي له.
//
//   - للأندية وحدها: تحصيلات الفرق إلى حساب الفريق وحده (شرط العميل 2026-12-24)، فلا مال للفرق في حساب المنصة.
//   - ما دُفع إلى حساب المنصة وحده (payment_transactions.id_account: paymob-test / paymob-live). وما دُفع إلى
//     حساب نادٍ ربطه (حين يُفعَّل «ربط حسابات الأندية») قبضه النادي نفسه: لا يدخل.
//   - التجريبي منفصل (mode)، والمسترجع لا يُحتسب فيُنقص الرصيد (isCounted).
//
// كل الجمع بالبيسة (أعدادٌ صحيحة): الريال ألف بيسة، وجمع الكسور العشرية يخطئ.
// والقرارات هنا محضة، يختبرها tests/test-club-balances.mjs بلا قاعدة.

import { muscatDate } from "./omanTime.mjs";
import { MODES, PROVIDER } from "./paymob.mjs";

/** حسابا المنصة بمعرّفيهما الثابتين (paymentAccounts.platformAccountId). */
export const PLATFORM_ACCOUNT_IDS = MODES.map((mode) => `${PROVIDER}-${mode}`);

/** مالٌ وصل إلى حساب المنصة — لا إلى حساب نادٍ ربطه. */
export const isPlatformMoney = (tx) => PLATFORM_ACCOUNT_IDS.includes(String(tx?.id_account ?? ""));

/** تحصيل فريق: إلى حساب الفريق، فليس من أرصدة الأندية أبداً. */
export const isCollection = (tx) => tx?.purpose === "collection";

/** مالٌ في حساب المنصة لمطالبة رسومٍ من نادٍ — وحده يدخل أرصدة الأندية. */
export const isClubMoney = (tx) => isPlatformMoney(tx) && !isCollection(tx);

export const BAISA = 1000;

export const PAYOUT_RECORDED = "recorded";
export const PAYOUT_CANCELLED = "cancelled";

/** المبلغ بالبيسة، أو null لما ليس مبلغاً (سالب، أو بأكثر من ثلاث خانات). */
export const toBaisa = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return null;
    const baisa = Math.round(number * BAISA);
    // 1.2345 ليس مبلغاً بالريال: الريال ثلاث خانات.
    if (Math.abs(baisa - number * BAISA) > 1e-6) return null;
    return baisa;
};

export const fromBaisa = (baisa) => Number(baisa || 0) / BAISA;

/** مبلغ المعاملة بالبيسة: amount_minor كما أُرسل إلى البوابة، وإلا من amount. */
const txBaisa = (tx) => {
    const minor = Number(tx?.amount_minor);
    if (Number.isInteger(minor) && minor > 0) return minor;
    return toBaisa(tx?.amount) || 0;
};

// ما يُعلَّم على معاملةٍ مدفوعة ليُنظر فيه (Helpers/onlinePayments.mjs settle).
export const ATTENTION_LABEL = {
    claim_not_waiting: "وصل المال والمطالبة لم تعد تنتظر الدفع — لم يُحتسب عليها، فيُردّ للفريق أو يُسوّى",
    reversed: "استُرجع المبلغ من لوحة Paymob",
    second_charge: "خُصم من الفريق مرةً ثانية على الطلب نفسه — الأولى محسوبة للنادي، والثانية تُردّ للفريق",
};

export const attentionLabel = (attention) =>
    (attention ? ATTENTION_LABEL[attention] || "عمليةٌ تحتاج نظراً قبل احتسابها" : null);

/**
 * هل هذه المعاملة مالٌ للنادي؟ المدفوعة وحدها، وبلا علامة — إلا الدفعة الثانية: الأولى
 * سدّدت المطالبة فهي له، والثانية مالٌ زائد يُردّ للفريق ولا يدخل الرصيد.
 */
export const isCounted = (tx) =>
    tx?.status === "paid" && (!tx.attention || tx.attention === "second_charge");

/** مدفوعةٌ عليها علامة: تُعرض في «تحتاج نظراً». */
export const needsReview = (tx) => tx?.status === "paid" && Boolean(tx.attention);

const isRecorded = (payout) => (payout?.status || PAYOUT_RECORDED) === PAYOUT_RECORDED;

/**
 * رصيد نادٍ واحد من معاملاته وتحويلاته — بالبيسة.
 *
 * @returns {{collected:number, payments:number, transferred:number, fees:number, balance:number,
 *            review:number, last_payment_at:Date|null, last_payout_at:string|null}}
 */
export const ledgerOf = (txs = [], payouts = []) => {
    let collected = 0, payments = 0, transferred = 0, fees = 0, review = 0;
    let lastPayment = null, lastPayout = null;
    for (const tx of txs) {
        if (needsReview(tx)) review += 1;
        if (!isCounted(tx)) continue;
        collected += txBaisa(tx);
        payments += 1;
        const at = tx.paid_at ? new Date(tx.paid_at) : null;
        if (at && (!lastPayment || at > lastPayment)) lastPayment = at;
    }
    for (const payout of payouts) {
        if (!isRecorded(payout)) continue;
        transferred += toBaisa(payout.amount) || 0;
        fees += toBaisa(payout.fees) || 0;
        const day = payout.transferred_at ? String(payout.transferred_at).slice(0, 10) : null;
        if (day && (!lastPayout || day > lastPayout)) lastPayout = day;
    }
    return {
        collected, payments, transferred, fees, balance: collected - transferred - fees, review,
        last_payment_at: lastPayment, last_payout_at: lastPayout,
    };
};

/** الرصيد بالريال كما يُعرض. */
export const ledgerView = (ledger) => ({
    ...ledger,
    collected: fromBaisa(ledger.collected),
    transferred: fromBaisa(ledger.transferred),
    fees: fromBaisa(ledger.fees),
    balance: fromBaisa(ledger.balance),
});

/** يجمع المعاملات والتحويلات بناديها. */
export const groupByClub = (txs = [], payouts = []) => {
    const clubs = new Map();
    const slot = (id) => {
        const key = String(id);
        if (!clubs.has(key)) clubs.set(key, { txs: [], payouts: [] });
        return clubs.get(key);
    };
    for (const tx of txs) if (tx?.id_club && isClubMoney(tx)) slot(tx.id_club).txs.push(tx);
    for (const payout of payouts) if (payout?.id_club) slot(payout.id_club).payouts.push(payout);
    return clubs;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** يومٌ صحيح بصيغة yyyy-MM-dd، أو null. */
export const normalizeDay = (value) => {
    const text = String(value ?? "").trim().slice(0, 10);
    if (!DAY.test(text)) return null;
    const date = new Date(`${text}T00:00:00Z`);
    return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text ? null : text;
};

/**
 * تحويلٌ يُسجَّل لنادٍ: ما الخطأ فيه؟ null حين يصحّ.
 *
 * لا يُسجَّل أكبر من المتبقي للنادي: زيادة صفرٍ في المبلغ (1000 مكان 100) تُكشف هنا
 * لا في كشف حساب النادي بعد شهر.
 *
 * @param {object} input       ما أُدخل
 * @param {number} balance     المتبقي للنادي الآن، بالبيسة
 * @param {string} [today]     اليوم بتوقيت عُمان (للاختبار)
 * @returns {{code:string, message:string}|null}
 */
export const payoutProblem = (input, balance, today = muscatDate()) => {
    const amount = toBaisa(input?.amount ?? 0);
    const fees = toBaisa(input?.fees ?? 0);
    if (amount === null) return { code: "AMOUNT_INVALID", message: "المبلغ المحوَّل غير صحيح — بالريال وحتى ثلاث خانات عشرية" };
    if (fees === null) return { code: "FEES_INVALID", message: "المخصوم غير صحيح — بالريال وحتى ثلاث خانات عشرية" };
    if (amount + fees <= 0) return { code: "AMOUNT_REQUIRED", message: "أدخل المبلغ المحوَّل أو المخصوم" };
    if (amount + fees > balance) {
        return {
            code: "PAYOUT_EXCEEDS_BALANCE",
            message: `المتبقي لهذا النادي ${fromBaisa(Math.max(balance, 0)).toFixed(3)} ر.ع — لا يُسجَّل تحويلٌ ومخصومٌ أكبر منه`,
        };
    }
    const day = normalizeDay(input?.transferred_at);
    if (!day) return { code: "DATE_INVALID", message: "تاريخ التحويل غير صحيح" };
    if (day > today) return { code: "DATE_IN_FUTURE", message: "تاريخ التحويل بعد اليوم — سجّل التحويل بعد أن يتم" };
    if (String(input?.bank_reference ?? "").trim().length > 64) {
        return { code: "REFERENCE_TOO_LONG", message: "رقم الحوالة أطول من 64 حرفاً" };
    }
    if (String(input?.note ?? "").trim().length > 255) {
        return { code: "NOTE_TOO_LONG", message: "الملاحظة أطول من 255 حرفاً" };
    }
    return null;
};

/** ما يُحفظ من تحويلٍ صحّ (بعد payoutProblem). */
export const payoutRecord = (input) => ({
    amount: fromBaisa(toBaisa(input?.amount ?? 0)).toFixed(3),
    fees: fromBaisa(toBaisa(input?.fees ?? 0)).toFixed(3),
    transferred_at: normalizeDay(input.transferred_at),
    bank_reference: String(input?.bank_reference ?? "").trim() || null,
    note: String(input?.note ?? "").trim() || null,
});

/** إلغاء تحويلٍ مسجَّل: ما الخطأ فيه؟ */
export const cancelProblem = (payout, reason) => {
    if (!payout) return { code: "PAYOUT_NOT_FOUND", message: "التحويل غير موجود" };
    if (!isRecorded(payout)) return { code: "PAYOUT_CANCELLED", message: "هذا التحويل أُلغي من قبل" };
    const why = String(reason ?? "").trim();
    if (why.length < 3) return { code: "REASON_REQUIRED", message: "اكتب سبب الإلغاء — يبقى في السجلّ" };
    if (why.length > 255) return { code: "REASON_TOO_LONG", message: "السبب أطول من 255 حرفاً" };
    return null;
};

/** نصّ المبلغ للإشعار: 12.5 → «12.500 ر.ع». */
export const omr = (value) => `${Number(value || 0).toFixed(3)} ر.ع`;
