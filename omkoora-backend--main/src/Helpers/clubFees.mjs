// رسوم الطلبات ومدفوعاتها.
//
// Registering a player, moving one, lending one or registering a team costs
// money, and the amount differs from club to club. The clubs were settling it
// off the platform: a team transfers 100 ريال for several requests at once and
// the club is left guessing which request each part paid for — "ويصير خربطة",
// as the owner put it, especially in competition season when thirty teams send
// requests in a week.
//
// So the club writes its own price list, and every request that costs money
// carries its own payment: what it is for, how much is due, the receipt and its
// reference number. One payment, one request — that is the whole point.
//
// The owner's rules: the club sets the prices, payment is in full (no part
// payments), and the receipt is an image plus the transfer's reference number.
//
// Pure decisions only — no DB, no IO.

// قائمة الأسعار. «في تسجيل اللاعب حالتين: فوق 18 سنة وتحت 18 سنة… إعارة اللاعب
// الداخلي وإعارة اللاعب الخارجي، مبلغ مختلف» (العميل، 2026-11-05).
//
// label اسمها في قائمة الأسعار، و bill اسمها في المطالبة حيث يختلف: المطالبات
// القديمة بنوع «إعارة» لم تكن تفرّق بين داخلية وخارجية، فتبقى «إعارة لاعب» ولا
// تُنسب إلى ما لم تكنه.
export const FEE_TYPES = [
    { type: "player_registration",         label: "تسجيل لاعب — فوق 18 سنة", bill: "تسجيل لاعب" },
    { type: "player_registration_under18", label: "تسجيل لاعب — تحت 18 سنة", bill: "تسجيل لاعب تحت 18 سنة" },
    { type: "transfer",                    label: "انتقال لاعب — داخلي",     bill: "انتقال لاعب" },
    { type: "transfer_external",           label: "انتقال لاعب — خارجي",     bill: "انتقال لاعب خارجي" },
    { type: "loan",                        label: "إعارة لاعب — داخلية",     bill: "إعارة لاعب" },
    { type: "loan_external",               label: "إعارة لاعب — خارجية",     bill: "إعارة لاعب خارجية" },
    // «انتساب فريق للنادي» لا «تسجيل فريق» (العميل، 2026-12-20): رسومٌ يدفعها الفريق
    // لناديه كل سنة. تغيّر الاسم وحده، والمفتاح باقٍ؛ فالمطالبات القديمة تُسمّى به
    // تلقائياً لأن الاسم يُحسب ولا يُخزَّن.
    { type: "team_registration",           label: "انتساب فريق للنادي" },
    { type: "player_release",              label: "استقالة لاعب" },
    { type: "competition_registration",    label: "تسجيل في المسابقات" },
    // «هذا العضو يدفع سنوياً للنادي» (العميل، 2026-11-08) — يُطلب مع «تسجيل عضو جديد».
    { type: "member_registration",         label: "رسوم العضوية السنوية",   bill: "رسوم العضوية" },
    // «للعضو تحت 18 سنة سعرٌ آخر» (موظف نادٍ، 2026-12-27): كان يصحّح كل مطالبة بيده.
    { type: "member_registration_under18", label: "رسوم العضوية السنوية — تحت 18 سنة", bill: "رسوم العضوية تحت 18 سنة" },
    // «غرامات» (العميل، 2026-12-21): لا سعر ثابت لها، فليست في قائمة الأسعار (PRICED_TYPES)
    // — يكتب النادي مبلغها وسببها كل مرة (fineProblem).
    { type: "fine",                        label: "غرامات",                bill: "غرامة" },
];

export const FINE = "fine";

/** رسوم العضوية بنوعيها — حيث يُسأل «أهذه رسوم عضوية؟». */
export const MEMBER_FEE_TYPES = ["member_registration", "member_registration_under18"];

/**
 * سعرٌ يُقترح لنوعٍ لم يسعّره النادي بعد: رسوم العضوية تحت 18 تأخذ سعر العضوية العام حتى
 * يسعّرها، فلا يقف النادي بلا اقتراح يوم يظهر النوع الجديد. وما سعّره ولو أوقفه فقراره.
 */
export const FEE_FALLBACK = { member_registration_under18: "member_registration" };

/** ما يُسعَّر في قائمة أسعار النادي. */
export const PRICED_TYPES = FEE_TYPES.filter((f) => f.type !== FINE);

const FEE_KEYS = FEE_TYPES.map((f) => f.type);

const feeOf = (type) => FEE_TYPES.find((f) => f.type === type);

/** اسم الرسوم في المطالبة والإشعار والإيصال. */
export const feeLabel = (type) => feeOf(type)?.bill || feeOf(type)?.label || "";

/** اسمها في قائمة أسعار النادي. */
export const priceLabel = (type) => feeOf(type)?.label || "";

export const isFeeType = (type) => FEE_KEYS.includes(type);

/**
 * «رسوم انتقال لاعب» — أو «غرامة»: لا تُسمّى الغرامة رسوماً. واسمٌ يبدأ بـ«رسوم» (رسوم
 * العضوية) لا تُكرَّر قبله: كانت المطالبة تُسمّى «رسوم رسوم العضوية».
 */
export const claimName = (type) => {
    const label = feeLabel(type);
    return type === FINE || label.startsWith("رسوم") ? label : `رسوم ${label}`;
};

/** بيان المطالبة كما يُقرأ في الإشعار: وبيان الغرامة سببها. */
export const claimNote = ({ fee_type, note } = {}) =>
    (note && fee_type === FINE ? `سبب الغرامة: ${note}` : note || null);

const toAsciiDigits = (text) => text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/**
 * العمر بالسنوات يوم الطلب، أو null حين لا يُقرأ التاريخ.
 *
 * تاريخ الميلاد حقلٌ نصّي: تكتبه النماذج YYYY-MM-DD، وفي الصفوف القديمة والمستوردة
 * DD/MM/YYYY وأرقام عربية.
 */
export const ageOn = (birth, now = new Date()) => {
    if (birth === null || birth === undefined || birth === "") return null;
    const text = toAsciiDigits(birth instanceof Date ? birth.toISOString() : String(birth)).trim();
    let parts = text.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T\s])/);
    let [year, month, day] = parts ? [+parts[1], +parts[2], +parts[3]] : [];
    if (!parts) {
        parts = text.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
        if (!parts) return null;
        [day, month, year] = +parts[2] > 12 ? [+parts[2], +parts[1], +parts[3]] : [+parts[1], +parts[2], +parts[3]];
    }
    if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return null;
    const before = now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day);
    return now.getFullYear() - year - (before ? 1 : 0);
};

/** انتقالٌ أو إعارة تخرج من النادي إلى نادٍ آخر؟ */
export const isExternalMove = (transfer) => Boolean(transfer) && (
    transfer.type === "external"
    || Boolean(transfer.id_club_from && transfer.id_club_to && transfer.id_club_from !== transfer.id_club_to)
);

/**
 * أيّ سعر يخصّ هذا الطلب بعينه. وعمرٌ لا يُقرأ يبقى على السعر العام: المبلغ اقتراح
 * يراه النادي قبل أن يطالب، ولا يُفترض أن اللاعب قاصر.
 */
export const feeTypeFor = (requestType, { birth = null, external = false, now = new Date() } = {}) => {
    if (requestType === "player_registration" || requestType === "member_registration") {
        const age = ageOn(birth, now);
        return age !== null && age < 18 ? `${requestType}_under18` : requestType;
    }
    if (requestType === "transfer" || requestType === "loan") {
        return external ? `${requestType}_external` : requestType;
    }
    return requestType;
};

export const PAYMENT_WAITING = "waiting";       // صدر الطلب وينتظر دفع الفريق
export const PAYMENT_SUBMITTED = "submitted";   // الفريق دفع ورفع الإيصال
export const PAYMENT_ACCEPTED = "accepted";     // النادي اعتمد الإيصال
export const PAYMENT_REJECTED = "rejected";     // النادي رفض الإيصال

export const PAYMENT_STATUSES = [
    PAYMENT_WAITING, PAYMENT_SUBMITTED, PAYMENT_ACCEPTED, PAYMENT_REJECTED,
];

// ——— المدفوع إلكترونياً (2026-12-21) ———
//
// مطالبةٌ سدّدتها بوابة الدفع: المال وصل ورقم عمليته معه، فلا إيصال يُرفع عليها ولا
// إيصال يُردّ. لو عادت «بانتظار الدفع» لدفعها الفريق مرتين.
//
// والوضع التجريبي بطاقاته منشورة ولا مال فيه: دفعته تُعلَّم «تجريبي» للنادي، وتُردّ
// كما يُردّ الإيصال.
export const METHOD_ONLINE = "online";
export const METHOD_ONLINE_TEST = "online_test";

export const isPaidOnline = (payment) => payment?.payment_method === METHOD_ONLINE;

export const paidOnlineRefusal = (payment) => ({
    ok: false,
    code: "PAID_ONLINE",
    message: `هذه المطالبة مدفوعة إلكترونياً (رقم العملية ${payment?.gateway_txn_id || "—"}) — لا إيصال يُردّ، واسترجاع المبلغ من إدارة المنصة`,
});

/** هل يدفع هذا الفريق هذه المطالبة إلكترونياً الآن؟ */
export const canPayOnline = (payment, { idTeam } = {}) => {
    if (!payment) {
        return { ok: false, code: "PAYMENT_NOT_FOUND", message: "المطالبة غير موجودة" };
    }
    if (!idTeam || String(payment.id_team) !== String(idTeam)) {
        return { ok: false, code: "FORBIDDEN_PAYMENT", message: "هذا الدفع لا يخصّ فريقك" };
    }
    if (payment.status !== PAYMENT_WAITING) {
        return { ok: false, code: "PAYMENT_NOT_WAITING", message: "هذه المطالبة سُدّدت أو بانتظار اعتماد النادي" };
    }
    if (!(normalizeAmount(payment.amount) > 0)) {
        return { ok: false, code: "AMOUNT_INVALID", message: "لا مبلغ على هذه المطالبة يُدفع" };
    }
    return { ok: true };
};

/** A price the club may store: a number, not negative, with two decimals. */
export const normalizeAmount = (value) => {
    const amount = Number(value);
    if (!Number.isFinite(amount) || amount < 0) return null;
    return Math.round(amount * 100) / 100;
};

// عمود البيان في request_payments.
const NOTE_MAX = 255;

/**
 * لماذا لا تُسجَّل هذه الغرامة، أو null: مبلغها يكتبه النادي فوق الصفر، وسببها مطلوب.
 * وهي مطالبةٌ مستقلة: لا تُربط بطلبٍ على المسار فتحرّكه.
 */
export const fineProblem = ({ amount, note, entity_id } = {}) => {
    if (entity_id) return { code: "FINE_NOT_ON_ROAD", message: "الغرامة مطالبةٌ مستقلة، لا تُربط بطلب" };
    if (!normalizeAmount(amount)) return { code: "FINE_AMOUNT_REQUIRED", message: "اكتب مبلغ الغرامة، أكبر من صفر" };
    const reason = String(note ?? "").trim();
    if (!reason) return { code: "FINE_REASON_REQUIRED", message: "اكتب سبب الغرامة" };
    if (reason.length > NOTE_MAX) return { code: "FINE_REASON_TOO_LONG", message: `سبب الغرامة أطول من ${NOTE_MAX} حرفاً` };
    return null;
};

/**
 * May the team submit a receipt for this payment, and is what it sent complete?
 *
 * Payment is in full, so a receipt that admits to paying less than the due
 * amount is refused here rather than discovered later by the club.
 */
export const canSubmitReceipt = (payment, { reference_number, amount } = {}) => {
    if (!payment) {
        return { ok: false, code: "PAYMENT_NOT_FOUND", message: "طلب الدفع غير موجود" };
    }
    if (payment.status === PAYMENT_ACCEPTED) {
        return { ok: false, code: "PAYMENT_ALREADY_ACCEPTED", message: "هذا الدفع معتمد مسبقاً" };
    }
    if (isPaidOnline(payment)) {
        return { ok: false, code: "PAID_ONLINE", message: "هذه المطالبة مدفوعة إلكترونياً — لا يلزمها إيصال" };
    }
    if (!String(reference_number ?? "").trim()) {
        return { ok: false, code: "REFERENCE_REQUIRED", message: "أدخل الرقم المرجعي للتحويل" };
    }

    const paid = normalizeAmount(amount ?? payment.amount);
    const due = normalizeAmount(payment.amount);
    if (paid === null) {
        return { ok: false, code: "AMOUNT_INVALID", message: "المبلغ غير صحيح" };
    }
    if (due !== null && paid < due) {
        return {
            ok: false,
            code: "PARTIAL_PAYMENT",
            message: `المبلغ المدفوع أقل من المطلوب (${due}) — الدفع يكون كاملاً`,
        };
    }
    return { ok: true };
};

/**
 * What the club's decision does to a payment.
 *
 * A rejected payment goes back to waiting, not to a dead end: the team fixes
 * the receipt and sends it again, exactly as with a rejected registration.
 */
export const paymentDecision = (currentStatus, decision) => {
    if (currentStatus === PAYMENT_ACCEPTED) {
        return { status: currentStatus, settles: false, valid: false };
    }
    if (decision === PAYMENT_ACCEPTED) {
        return { status: PAYMENT_ACCEPTED, settles: true, valid: true };
    }
    if (decision === PAYMENT_REJECTED) {
        return { status: PAYMENT_WAITING, settles: false, valid: true, rejected: true };
    }
    return { status: currentStatus, settles: false, valid: false };
};

/**
 * إيصالٌ واحد لعدّة مطالبات — هل يجوز، وكم مجموعها؟
 *
 * موسم المسابقات: «الفريق يسوّي ثلاث إعارات وانتقال… يرسل مية ريال مرة واحدة…
 * المشكلة النادي ما يعرف هذا مال مين» (العميل). المطالبة واحدة لكل طلب أصلاً، فيكفي
 * أن يختار الفريق مطالباته ويرفع عليها إيصاله الواحد: كل مطالبة تحمل الإيصال
 * ورقمه، فيرى النادي أن العشرين لمحمد والثلاثين لمعاوية.
 *
 * الدفع كامل هنا أيضاً: التحويل لا يقلّ عن مجموع ما اختير.
 */
export const canSubmitBatchReceipt = (payments, { reference_number, amount } = {}) => {
    const list = (payments || []).filter(Boolean);
    if (!list.length) {
        return { ok: false, code: "PAYMENTS_REQUIRED", message: "اختر المطالبات التي يسدّدها الإيصال" };
    }
    const settled = list.filter((payment) => payment.status === PAYMENT_ACCEPTED || payment.status === PAYMENT_SUBMITTED);
    if (settled.length) {
        return {
            ok: false,
            code: "PAYMENT_NOT_OPEN",
            message: "بين المختار مطالبةٌ سُدّدت أو بانتظار مراجعة إيصالها",
        };
    }
    const teams = new Set(list.map((payment) => payment.id_team));
    if (teams.size > 1) {
        return { ok: false, code: "PAYMENTS_MIXED", message: "الإيصال الواحد لفريقٍ واحد" };
    }
    if (!String(reference_number ?? "").trim()) {
        return { ok: false, code: "REFERENCE_REQUIRED", message: "أدخل الرقم المرجعي للتحويل" };
    }

    const total = Math.round(list.reduce((sum, payment) => sum + (normalizeAmount(payment.amount) || 0), 0) * 100) / 100;
    const paid = normalizeAmount(amount ?? total);
    if (paid === null) return { ok: false, code: "AMOUNT_INVALID", message: "المبلغ غير صحيح" };
    if (paid < total) {
        return {
            ok: false,
            code: "PARTIAL_PAYMENT",
            message: `المبلغ المحوَّل أقل من مجموع المطالبات (${total}) — الدفع يكون كاملاً`,
        };
    }
    return { ok: true, total };
};

// ——— مطالبة عدّة فرق دفعةً واحدة، وسحب المطالبة (العميل، 2026-12-20) ———
//
// نادٍ يطالب فرقه كلها برسوم «انتساب فريق للنادي» لعام قادم كان يكرر النافذة
// فريقاً فريقاً، فضغط مرتين على فريقٍ فطالبه مرتين، ولم يجد ما يحذف به المكررة.

// المطالبة «القائمة»: تنتظر الدفع، أو رُفع إيصالها، أو اعتُمد. والمحذوفة لا تُعدّ
// (الحذف ناعم، والاستعلام لا يرى المحذوف).
export const OPEN_CLAIM_STATUSES = [PAYMENT_WAITING, PAYMENT_SUBMITTED, PAYMENT_ACCEPTED];

// ——— سنة الانتساب (العميل، 2026-12-20: شهادة الانتساب) ———
//
// رسوم «انتساب فريق للنادي» سنوية، والشهادة تُصدَر لسنةٍ بعينها. المطالبة الجديدة
// تحمل سنتها (request_payments.year)، والقديمة كُتبت سنتها في بيانها: «رسوم انتساب
// الفريق للنادي لعام 2027م».

export const TEAM_REGISTRATION = "team_registration";

/** سنةٌ تُقبل في مطالبة: عددٌ صحيح بين 2000 و2100، وإلا null. */
export const normalizeClaimYear = (value) => {
    if (value === null || value === undefined || value === "") return null;
    const year = Number(toAsciiDigits(String(value)).trim());
    return Number.isInteger(year) && year >= 2000 && year <= 2100 ? year : null;
};

/** أول سنةٍ من أربعة أرقام 20xx في البيان — «لعام 2027م» أو «٢٠٢٧» — وإلا null. */
export const yearFromNote = (note) => {
    const match = toAsciiDigits(String(note ?? "")).match(/(?<!\d)(20\d{2})(?!\d)/);
    return match ? Number(match[1]) : null;
};

/** سنة مطالبة الانتساب: سنتها المخزّنة، وإلا المكتوبة في بيانها، وإلا null. */
export const claimYearOf = (claim) => {
    if (!claim || claim.fee_type !== TEAM_REGISTRATION) return null;
    return normalizeClaimYear(claim.year) ?? yearFromNote(claim.note);
};

/**
 * السنة المقترحة في نافذة المطالبة: القادمة في نوفمبر وديسمبر — موسم مطالبات السنة
 * الجديدة — وإلا الحالية. بتوقيت مسقط.
 */
export const defaultClaimYear = (now = new Date()) => {
    const muscat = new Date(new Date(now).getTime() + 4 * 60 * 60 * 1000);
    const year = muscat.getUTCFullYear();
    return muscat.getUTCMonth() >= 10 ? year + 1 : year;
};

/**
 * سنة شهادة الانتساب المعتمد على المسار: سنة مطالبته إن عُرفت، وإلا القاعدة نفسها التي
 * تقترحها نافذة المطالبة يوم الاعتماد — فريقٌ اعتُمد في 28 ديسمبر شهادته للسنة القادمة،
 * لا لثلاثة أيام باقية من سنته.
 */
export const roadCertificateYear = (payment, approvedAt = new Date()) =>
    claimYearOf(payment) ?? defaultClaimYear(approvedAt);

const noteKey = (note) => String(note ?? "").trim();
const entityKey = (claim) => (claim?.entity_id ? `${claim.entity_type || ""}:${claim.entity_id}` : "");

/**
 * هل هذه مطالبةٌ قائمة بالرسوم نفسها؟ النوع نفسه والبيان نفسه (بلا مسافات الطرفين)،
 * وللطلب نفسه — أو كلتاهما مستقلة. فمطالبة طلبٍ على المسار لا تحجب مطالبةً
 * مستقلة، ولا مطالبةُ لاعبٍ مطالبةَ لاعبٍ آخر.
 *
 * ومطالبة انتسابٍ لها سنة: المكررة هي مطالبة الانتساب القائمة للسنة نفسها، أيّاً كان
 * بيانها — وسنة القديمة من بيانها. فلا يُطالَب فريقٌ برسوم 2027 مرتين لأن البيان
 * كُتب مرةً بغير ما كُتب في الأخرى.
 *
 * والغرامة تتكرر بتكرر سببها: لا يحجبها إلا مثلها ما لم تُدفع. فريقٌ دفع غرامة تأخّره
 * ثم تأخّر ثانيةً يُغرَّم ثانيةً بالسبب نفسه.
 */
export const isSameOpenClaim = (existing, wanted) => {
    if (!existing || !wanted || !OPEN_CLAIM_STATUSES.includes(existing.status)) return false;
    if (existing.fee_type !== wanted.fee_type) return false;
    if (wanted.fee_type === FINE && existing.status === PAYMENT_ACCEPTED) return false;
    const year = wanted.fee_type === TEAM_REGISTRATION ? normalizeClaimYear(wanted.year) : null;
    if (year) return claimYearOf(existing) === year;
    return noteKey(existing.note) === noteKey(wanted.note)
        && entityKey(existing) === entityKey(wanted);
};

/**
 * أيّ الفرق تُطالَب، وأيّها يُتخطّى لأن عليه المطالبة نفسها قائمة.
 * الفريق المكرر في القائمة يُطالَب مرة واحدة، والترتيب كما اختاره النادي.
 */
export const splitDuplicateClaims = (idTeams, existing, wanted) => {
    const owing = new Set((existing || [])
        .filter((claim) => isSameOpenClaim(claim, wanted))
        .map((claim) => String(claim.id_team)));
    const bill = [], skipped = [], seen = new Set();
    for (const id of idTeams || []) {
        const key = String(id ?? "").trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        (owing.has(key) ? skipped : bill).push(key);
    }
    return { bill, skipped };
};

/** «فريق واحد، فريقان، ٣ فرق، ١٨ فريقاً» — العدد مع معدوده. */
export const teamsCount = (n) => {
    if (n === 1) return "فريق واحد";
    if (n === 2) return "فريقان";
    const tail = n % 100;
    if (tail >= 3 && tail <= 10) return `${n} فرق`;
    if (tail >= 11) return `${n} فريقاً`;
    return `${n} فريق`;
};

/** «بالرسوم نفسها والبيان نفسه» — أو «لعام 2027» حين تُقارَن المطالبات بسنتها. */
export const sameClaimPhrase = ({ year } = {}) => (year ? `بالرسوم نفسها لعام ${year}` : "بالرسوم نفسها والبيان نفسه");

/** ما يُقال للنادي بعد المطالبة: كم طولب، وكم تُخطّي ولماذا. */
export const billingSummary = (billed, skipped, { year = null, fine = false } = {}) => {
    const claim = fine ? "غرامة لم تُدفع" : "مطالبة قائمة";
    const why = skipped === 1 ? `عليه ${claim}` : skipped === 2 ? `عليهما ${claim}` : `عليها ${claim}`;
    const same = fine ? "للسبب نفسه" : sameClaimPhrase({ year });
    if (!billed && !skipped) return "لم يُطالَب أي فريق";
    if (!billed) {
        return skipped === 1
            ? `لم يُطالَب الفريق: ${why} ${same}`
            : `لم يُطالَب أي فريق: الفرق المختارة كلها عليها ${claim} ${same}`;
    }
    if (!skipped) {
        return billed === 1
            ? "تمت مطالبة الفريق — وصله إشعار بالمبلغ"
            : `طولب ${teamsCount(billed)} — وصل كلَّ فريق إشعارٌ بالمبلغ`;
    }
    return `طولب ${teamsCount(billed)}، وتُخطّي ${teamsCount(skipped)} ${why} ${same}`;
};

const CLUB_ADMIN = "2";
const SUPER_ADMIN = "1";

/**
 * هل يسحب هذا المستدعي هذه المطالبة؟ — { ok } أو { ok:false, code, message }.
 *
 * الصلاحية صلاحيةُ اعتماد الإيصال نفسها: النادي صاحب المطالبة، أو السوبر أدمن.
 * ولا يُسحب إلا ما لم يُدفع: ما رُفع إيصاله يُرفض إيصاله أولاً، والمعتمد سجلٌّ لا
 * يُمحى. ومطالبة طلبٍ على المسار تُسحب بإلغاء طلبها، وإلا بقي الطلب عالقاً عند
 * «بانتظار السداد» بلا مطالبة.
 */
/**
 * تعديل مبلغ مطالبةٍ خاطئة (موظف نادٍ، 2026-12-27) — للنادي صاحبها وحده، بسببٍ يُكتب.
 *
 * في «بانتظار الدفع» يُرفع المبلغ أو يُخفض. وبعد رفع الإيصال الخفض وحده، والإيصال يبقى:
 * رفعُه بعد أن دفع الفريق يجعل إيصاله ناقصاً بلا ذنب. والمعتمدة لا تُمسّ، ولا ما دُفع
 * إلكترونياً — حقيقياً كان أو تجريبياً — فمبلغه مبلغ البوابة.
 */
export const amountChangeVerdict = (payment, { role, idClub, amount, reason } = {}) => {
    if (!payment) return { ok: false, code: "PAYMENT_NOT_FOUND", message: "المطالبة غير موجودة" };
    if (String(role) !== CLUB_ADMIN || !idClub || String(idClub) !== String(payment.id_club)) {
        return { ok: false, code: "FORBIDDEN_PAYMENT_AMOUNT", message: "تعديل المبلغ من صلاحية النادي صاحب المطالبة" };
    }
    if (payment.status === PAYMENT_ACCEPTED) {
        return { ok: false, code: "PAYMENT_ACCEPTED", message: "اعتُمدت هذه المطالبة — لا يُعدَّل مبلغها" };
    }
    if (payment.status !== PAYMENT_WAITING && payment.status !== PAYMENT_SUBMITTED) {
        return { ok: false, code: "PAYMENT_NOT_EDITABLE", message: "لا يُعدَّل مبلغ هذه المطالبة في حالتها" };
    }
    if (payment.payment_method === METHOD_ONLINE || payment.payment_method === METHOD_ONLINE_TEST) {
        return { ok: false, code: "PAID_ONLINE", message: "دُفعت هذه المطالبة إلكترونياً — مبلغها مبلغ البوابة ولا يُعدَّل" };
    }
    if (!String(reason ?? "").trim()) {
        return { ok: false, code: "REASON_REQUIRED", message: "اكتب سبب تعديل المبلغ — يراه الفريق" };
    }
    const next = normalizeAmount(amount);
    if (!(next > 0)) return { ok: false, code: "AMOUNT_INVALID", message: "اكتب مبلغاً صحيحاً أكبر من صفر" };
    const current = Number(payment.amount);
    if (next === current) return { ok: false, code: "AMOUNT_UNCHANGED", message: "المبلغ هو نفسه — لا تعديل" };
    if (payment.status === PAYMENT_SUBMITTED && next > current) {
        return {
            ok: false, code: "INCREASE_AFTER_RECEIPT",
            message: "رفع الفريق إيصاله — يُخفض المبلغ فقط، أو ارفض الإيصال ثم عدّل",
        };
    }
    return { ok: true, amount: next };
};

export const withdrawVerdict = (payment, { role, idClub } = {}) => {
    if (!payment) {
        return { ok: false, code: "PAYMENT_NOT_FOUND", message: "المطالبة غير موجودة" };
    }
    const owningClub = String(role) === CLUB_ADMIN && Boolean(idClub) && String(idClub) === String(payment.id_club);
    if (!owningClub && String(role) !== SUPER_ADMIN) {
        return { ok: false, code: "FORBIDDEN_PAYMENT_WITHDRAW", message: "حذف المطالبة من صلاحية النادي صاحبها" };
    }
    if (payment.entity_id) {
        return {
            ok: false,
            code: "PAYMENT_ON_ROAD",
            message: "هذه المطالبة تخصّ طلباً على المسار — ألغِ الطلب من مسار الطلبات فتُسحب معه",
        };
    }
    if (payment.status === PAYMENT_SUBMITTED) {
        return {
            ok: false,
            code: "PAYMENT_NOT_WAITING",
            message: "رفع الفريق إيصال هذه المطالبة — ارفض الإيصال أولاً ثم احذفها",
        };
    }
    if (payment.status !== PAYMENT_WAITING) {
        return { ok: false, code: "PAYMENT_NOT_WAITING", message: "هذه المطالبة سُدّدت واعتُمد إيصالها — لا تُحذف" };
    }
    return { ok: true };
};
