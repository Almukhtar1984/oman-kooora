// تجديد انتساب الفريق السنوي بمهلةٍ وقفل (العميل، فيديو 2026-12-31).
//
// «الفريق يدفع للنادي كل سنة»: النادي يرسل من «الطلبات» تذكيراً — «الرجاء تجديد شهادة
// الانتساب» — فيظهر للفريق شريطٌ أحمر بمهلةٍ يحدّدها كل نادٍ لنفسه (30 يوماً، 25 يوماً).
// وبعدها «ينغلق النظام كامل»: يدخل الفريق باسمه وكلمة مروره فلا يرى إلا صفحة «تجديد شهادة
// الانتساب»، يدفع إلكترونياً أو يرفع الإيصال.
//
// التذكير ليس شيئاً جديداً بجوار المطالبة: هو مطالبة «انتساب فريق للنادي» لسنةٍ (clubFees.mjs)
// ومعها آخر موعد (due_date) وخيار «قفل لوحة الفريق بعد الموعد» (lock_after_due). فالدفع
// والإيصال والاعتماد والشهادة كلها ما بُني من قبل.
//
// قواعد:
//   - لا قفل بمجرد النشر: المطالبة بلا موعد، أو بموعدٍ بلا خيار القفل، لا تقفل شيئاً.
//   - آخر يومٍ داخلٌ في المهلة، بتوقيت مسقط: موعد 2027-01-30 يقفل من 00:00 يوم 31.
//   - يفتح القفلَ اعتمادُ النادي، أو دفعٌ إلكتروني حقيقي أكّده المزوّد. والدفعة التجريبية لا
//     تفتحه ولا تمنعه (لا مال فيها).
//   - الإيصال الحقيقي المرفوع في يوم آخر موعد أو قبله (بتوقيت مسقط) لا يقفل اللوحة ما دام عند
//     النادي: الفريق دفع في الموعد، وتأخّر الاعتماد ليس ذنبه (مراجعة 2026-12-31). وإن رفضه النادي
//     بعد الموعد عادت المطالبة تنتظر الدفع فتُقفل فوراً. والإيصال المرفوع بعد الموعد يُبقي القفل
//     حتى يُعتمد. واستبدال صورة الإيصال لا يغيّر يوم رفعه الأول (submitPaymentReceipt).
//   - هذا غير مدة تسجيل الفريق (teamRegistration.mjs): تلك تمنع الدخول كله، وهذا يُدخل
//     الفريق إلى صفحة التجديد وحدها.
//
// قرارات محضة: لا قاعدة بيانات.

import { METHOD_ONLINE, METHOD_ONLINE_TEST, PAYMENT_ACCEPTED, PAYMENT_SUBMITTED, PAYMENT_WAITING, TEAM_REGISTRATION } from "./clubFees.mjs";
import { dayOf, omanToday } from "./teamRegistration.mjs";

export { omanToday };

export const RENEWAL_DUE_CODE = "TEAM_RENEWAL_DUE";
export const RENEWAL_PAY_FORBIDDEN_CODE = "RENEWAL_PAY_FORBIDDEN";

// المهلة الافتراضية حين لم يحفظ النادي مدّته، وحدّاها.
export const RENEWAL_DEFAULT_DAYS = 30;
export const RENEWAL_MIN_DAYS = 1;
export const RENEWAL_MAX_DAYS = 365;

// نصّ التذكير كما قاله العميل.
export const RENEWAL_NOTE = "الرجاء تجديد شهادة الانتساب";

// إعفاءٌ مكتوب من النادي: المطالبة «معتمدة» بلا مال، وسببه في decision_note.
export const METHOD_WAIVED = "waived";

/** مدةٌ بالأيام يقبلها النادي (1 إلى 365)، وإلا null. */
export const normalizeRenewalDays = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const days = Number(String(value).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).trim());
    return Number.isInteger(days) && days >= RENEWAL_MIN_DAYS && days <= RENEWAL_MAX_DAYS ? days : null;
};

/** مدة النادي المحفوظة، وإلا الافتراضية. */
export const clubRenewalDays = (club) => normalizeRenewalDays(club?.renewal_days) ?? RENEWAL_DEFAULT_DAYS;

const asUtc = (day) => new Date(`${day}T00:00:00Z`);

/** اليوم YYYY-MM-DD بعد n يوماً (والتقويم وحده يُعدّ: لا ساعات). */
export const addDays = (day, n) => {
    const base = dayOf(day);
    if (!base) return null;
    const next = asUtc(base);
    next.setUTCDate(next.getUTCDate() + Number(n || 0));
    return next.toISOString().slice(0, 10);
};

/** كم يوماً من from إلى to — سالبٌ إن كان to قبله. */
export const daysBetween = (from, to) => {
    const a = dayOf(from), b = dayOf(to);
    if (!a || !b) return null;
    return Math.round((asUtc(b).getTime() - asUtc(a).getTime()) / 86400000);
};

/** الأيام الباقية حتى آخر موعد: 0 يوم آخر موعد نفسه، وسالبٌ بعده. */
export const renewalDaysLeft = (claim, today = omanToday()) => daysBetween(today, claim?.due_date);

/** مطالبة تجديد: انتسابٌ مستقل (لا طلب على المسار) له آخر موعد. */
export const isRenewalClaim = (claim) => Boolean(claim)
    && claim.fee_type === TEAM_REGISTRATION && !claim.entity_id && Boolean(dayOf(claim.due_date));

/** هل جدّد الفريق؟ اعتمادٌ من النادي (والإعفاء اعتماد)، أو دفعٌ إلكتروني حقيقي وصل. */
export const isRenewed = (claim) => claim?.status === PAYMENT_ACCEPTED
    || (claim?.status === PAYMENT_SUBMITTED && claim?.payment_method === METHOD_ONLINE);

/** يوم لحظةٍ بتوقيت مسقط، YYYY-MM-DD — أو null. */
export const omanDayOf = (moment) => {
    if (!moment) return null;
    const at = moment instanceof Date ? moment : new Date(moment);
    return Number.isNaN(at.getTime()) ? null : omanToday(at);
};

/**
 * إيصالٌ حقيقي (لا دفعة بوابة) ينتظر النادي، رُفع في يوم آخر موعد أو قبله بتوقيت مسقط.
 * paid_at يوم رفعه الأول: يُمحى إن رُفض، ولا يتغيّر إن استُبدلت صورته.
 */
export const receiptInTime = (claim) => claim?.status === PAYMENT_SUBMITTED && !claim?.payment_method
    && Boolean(dayOf(claim?.due_date)) && Boolean(omanDayOf(claim?.paid_at))
    && omanDayOf(claim.paid_at) <= dayOf(claim.due_date);

/** مضى آخر موعدٍ ولم يجدّد — بتوقيت مسقط، وآخر يومٍ داخل المهلة. */
export const isPastDue = (claim, today = omanToday()) => {
    const due = dayOf(claim?.due_date);
    return Boolean(due) && due < today;
};

/** هل تقفل هذه المطالبة لوحة فريقها الآن؟ */
export const locksTeam = (claim, today = omanToday()) => isRenewalClaim(claim)
    && Boolean(claim.lock_after_due) && !claim.deletedAt
    && [PAYMENT_WAITING, PAYMENT_SUBMITTED].includes(claim.status)
    && !isRenewed(claim) && !receiptInTime(claim) && isPastDue(claim, today);

/** المطالبات التي تقفل الفريق الآن، أقدمها موعداً أولاً. */
export const lockingClaims = (claims, today = omanToday()) => (claims || [])
    .filter((claim) => locksTeam(claim, today))
    .sort((a, b) => String(dayOf(a.due_date)).localeCompare(String(dayOf(b.due_date))));

/**
 * حال التجديد كما يُعرض للنادي والفريق:
 *   renewed  جدّد (اعتُمد، أو دُفع إلكترونياً دفعاً حقيقياً)
 *   waived   أعفاه النادي بسببٍ مكتوب
 *   review   رفع إيصالاً، أو دفع دفعةً تجريبية — بانتظار النادي. وبعد الموعد: إيصالٌ رُفع في الموعد
 *   locked   مضى الموعد ولوحته مقفلة — ومعه إيصالٌ رُفع بعد الموعد، أو دفعةٌ تجريبية
 *   overdue  مضى الموعد بلا قفل
 *   due      ما زال في المهلة
 *   open     مطالبة انتسابٍ بلا موعد
 */
export const renewalStage = (claim, today = omanToday()) => {
    if (!claim) return null;
    if (claim.status === PAYMENT_ACCEPTED) return claim.payment_method === METHOD_WAIVED ? "waived" : "renewed";
    if (isRenewed(claim)) return "renewed";
    if (locksTeam(claim, today)) return "locked";
    if (claim.status === PAYMENT_SUBMITTED) return "review";
    if (!dayOf(claim.due_date)) return "open";
    return isPastDue(claim, today) ? "overdue" : "due";
};

// ——— ما يُسمح به للوحةٍ مقفلة ———
//
// القفل في الخادم لا في الواجهة وحدها: كل Query وMutation من حساب فريقٍ مقفول يُرفض برمز
// TEAM_RENEWAL_DUE، إلا هذه القائمة القصيرة. ما تحتاجه صفحة التجديد وحدها.

/** لكل حسابات الفريق المقفول: بياناته، والتجديد، ونتيجة الدفع، والدخول والخروج وتجديد الجلسة. */
export const RENEWAL_OPEN_FIELDS = [
    "currentUser", "teamRenewal", "onlinePayment",
    "authenticateUser", "refreshToken", "logOut",
];

/** ولمن يملك المالية منها (رأس الفريق، أو من له «إضافة» في المصروفات): رفع الإيصال وبدء الدفع ومتابعته. */
export const RENEWAL_PAY_FIELDS = ["submitPaymentReceipt", "startOnlinePayment", "refreshOnlinePayment"];

/** المطالبة التي تمسّها عملية الدفع، لتُقاس على مطالبات القفل — أو null لما لا يسمّي مطالبة. */
export const claimIdOfPayment = (field, args = {}) => {
    if (field === "submitPaymentReceipt") return args.id ?? null;
    if (field === "startOnlinePayment") return args.idPayment ?? null;
    return null;
};

/** ما يُقال لحساب الفريق المقفول على كل طلبٍ خارج القائمة. */
export const lockMessage = (claim) => {
    const year = claim?.year ? ` لعام ${claim.year}` : "";
    const due = dayOf(claim?.due_date);
    return `انتهت مهلة تجديد انتساب الفريق${year}${due ? ` في \u2066${due}\u2069` : ""}`
        + " — لوحة الفريق مقفلة حتى التجديد: ادفع إلكترونياً أو ارفع الإيصال من صفحة «تجديد شهادة الانتساب»";
};

export const PAY_FORBIDDEN_MESSAGE = "تجديد الانتساب ودفعه لرئيس الفريق أو لمن له صلاحية المالية في حساب الفريق";

// ——— الإشعارات ———
//
// عند الإرسال، وقبل 7 أيام، وقبل يوم (أو يومه)، وعند القفل — كلٌّ مرةً واحدة. ما أُرسل
// يُحفظ في due_notices: «sent,7,1,locked». والتمديد يمحو ما بعد الإرسال فيُعاد على الموعد الجديد.

export const NOTICE_SENT = "sent";
export const NOTICE_WEEK = "7";
export const NOTICE_DAY = "1";
export const NOTICE_LOCKED = "locked";

export const parseNotices = (stored) => String(stored ?? "").split(",").map((key) => key.trim()).filter(Boolean);
export const serializeNotices = (keys) => {
    const clean = [...new Set((keys || []).filter(Boolean))];
    return clean.length ? clean.join(",") : null;
};

/**
 * ما يُرسل عند وضع الموعد: «sent»، ومعه ما لا معنى لإرساله بعده — مهلة 5 أيام لا يأتيها
 * تذكير «بقي 7 أيام»، ومهلة يومٍ لا يأتيها «غداً آخر موعد».
 */
export const noticesAtStart = (daysLeft) => serializeNotices([
    NOTICE_SENT,
    daysLeft <= 7 ? NOTICE_WEEK : null,
    daysLeft <= 1 ? NOTICE_DAY : null,
]);

/**
 * أيّ إشعارٍ يُرسل الليلة لهذه المطالبة، أو null.
 * الإيصال المرفوع لا يأتيه تذكير بالدفع؛ ويأتيه إشعار القفل إن مضى الموعد ولم يُعتمد.
 */
export const dueNoticeFor = (claim, today = omanToday()) => {
    if (!isRenewalClaim(claim) || isRenewed(claim) || claim.deletedAt) return null;
    if (![PAYMENT_WAITING, PAYMENT_SUBMITTED].includes(claim.status)) return null;
    const sent = parseNotices(claim.due_notices);
    const left = renewalDaysLeft(claim, today);
    if (left === null) return null;
    // والإيصال المرفوع في الموعد لا يقفل، فلا إشعار قفلٍ له ولا للنادي عنه.
    if (left < 0) return locksTeam(claim, today) && !sent.includes(NOTICE_LOCKED) ? NOTICE_LOCKED : null;
    if (claim.status === PAYMENT_SUBMITTED) return null;
    if (left <= 1) return sent.includes(NOTICE_DAY) ? null : NOTICE_DAY;
    if (left <= 7) return sent.includes(NOTICE_WEEK) ? null : NOTICE_WEEK;
    return null;
};

// نصّ الإشعار عمودٌ من 255 حرفاً.
const NOTICE_MAX = 255;
const fit = (text) => String(text).slice(0, NOTICE_MAX);
const yearOf = (claim) => (claim?.year ? ` لعام ${claim.year}` : "");
const dateOf = (claim) => `\u2066${dayOf(claim?.due_date)}\u2069`;
const lockLine = (claim) => (claim?.lock_after_due ? " — وبعده تُقفل لوحة الفريق حتى التجديد" : "");

/** «30 يوماً»، «يومان»، «يوم واحد». */
export const daysText = (n) => {
    if (n === 1) return "يوم واحد";
    if (n === 2) return "يومان";
    const tail = n % 100;
    if (tail >= 3 && tail <= 10) return `${n} أيام`;
    return `${n} يوماً`;
};

/** إشعار الفريق حين يصله التذكير. */
export const reminderNotice = (claim, today = omanToday()) => fit(
    `${RENEWAL_NOTE}${yearOf(claim)}: رسوم ${Number(claim.amount)} ر.ع، آخر موعد ${dateOf(claim)}`
    + ` (${daysText(Math.max(0, renewalDaysLeft(claim, today)))})${lockLine(claim)}`,
);

/** إشعار الفريق الليلي. */
export const dueNoticeText = (kind, claim, today = omanToday()) => {
    const left = renewalDaysLeft(claim, today);
    if (kind === NOTICE_WEEK) {
        return fit(`بقي ${daysText(left)} على آخر موعد لتجديد شهادة الانتساب${yearOf(claim)} (${dateOf(claim)})${lockLine(claim)}`);
    }
    if (kind === NOTICE_DAY) {
        return fit(`${left === 0 ? "اليوم" : "غداً"} آخر موعد لتجديد شهادة الانتساب${yearOf(claim)} (${dateOf(claim)})${lockLine(claim)}`);
    }
    if (kind === NOTICE_LOCKED) {
        return fit(claim.status === PAYMENT_SUBMITTED
            ? `انتهت مهلة تجديد الانتساب${yearOf(claim)} وإيصالك عند النادي للمراجعة — لوحة الفريق مقفلة حتى يعتمده`
            : `انتهت مهلة تجديد الانتساب${yearOf(claim)} — لوحة الفريق مقفلة حتى التجديد: ادفع إلكترونياً أو ارفع الإيصال من صفحة «تجديد شهادة الانتساب»`);
    }
    return null;
};

/**
 * الإيصال المرفوض يعيد المطالبة تنتظر الدفع: بعد الموعد يُقفل الفريق في الحال — فيُقال له ذلك في
 * إشعار الرفض نفسه، ويُكتب «locked» فلا تكرره المهمة الليلية.
 */
export const locksOnRejection = (claim, today = omanToday()) => locksTeam(
    { ...claim, status: PAYMENT_WAITING, payment_method: null, paid_at: null }, today);

export const rejectionLockLine = "مضت مهلة التجديد فأُقفلت لوحة الفريق حتى ترفع إيصالاً جديداً أو تدفع إلكترونياً";

/** إشعار النادي عند القفل. */
export const clubLockNotice = (claim, teamName) => fit(claim.status === PAYMENT_SUBMITTED
    ? `انقفلت لوحة ${teamName || "فريق"}: انتهت مهلة تجديد انتسابه${yearOf(claim)} وإيصاله بانتظار اعتمادك`
    : `انقفلت لوحة ${teamName || "فريق"}: لم يجدّد انتسابه${yearOf(claim)} حتى ${dateOf(claim)}`);

/** ما يُقال للنادي بعد الإرسال. */
export const remindersSummary = ({ created = 0, attached = 0, skipped = 0 } = {}) => {
    const parts = [];
    if (created) parts.push(`أُرسل التذكير إلى ${created === 1 ? "فريق واحد" : created === 2 ? "فريقين" : `${created} فرق`}`);
    if (attached) parts.push(`وأُضيف الموعد إلى ${attached === 1 ? "مطالبة قائمة" : `${attached} مطالبات قائمة`}`);
    if (skipped) parts.push(`وتُخطّي ${skipped === 1 ? "فريق" : `${skipped} فرق`} جدّد أو عليه تذكيرٌ قائم لهذه السنة`);
    return parts.length ? parts.join("، ") : "لم يُرسل أي تذكير";
};

/** المطالبة تُضاف إليها مهلةٌ؟ انتسابٌ مستقل لم يُجدَّد ولم يُعفَ. */
export const deadlineTarget = (claim) => Boolean(claim) && claim.fee_type === TEAM_REGISTRATION && !claim.entity_id
    && [PAYMENT_WAITING, PAYMENT_SUBMITTED].includes(claim.status) && !isRenewed(claim);

export { METHOD_ONLINE, METHOD_ONLINE_TEST };
