// رسوم الطلبات ومدفوعاتها — قواعد المالك: النادي يسعّر، والدفع كامل،
// والإيصال صورة مع رقمه المرجعي.

import {
    claimName, claimNote, fineProblem, PRICED_TYPES,
    FEE_TYPES, feeLabel, priceLabel, isFeeType, normalizeAmount, ageOn, feeTypeFor, isExternalMove,
    canSubmitReceipt, canSubmitBatchReceipt, paymentDecision,
    OPEN_CLAIM_STATUSES, isSameOpenClaim, splitDuplicateClaims, teamsCount, billingSummary, withdrawVerdict,
    yearFromNote, claimYearOf, normalizeClaimYear, defaultClaimYear, sameClaimPhrase,
    PAYMENT_WAITING, PAYMENT_SUBMITTED, PAYMENT_ACCEPTED, PAYMENT_REJECTED, PAYMENT_STATUSES,
} from "../src/Helpers/clubFees.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

// الأربعة الأولى من رسالته الأولى، والاستقالة لحقت بها حين عدّها نوعَ طلب رابعاً.
check("أنواع الرسوم", FEE_TYPES.map((f) => f.type),
    ["player_registration", "player_registration_under18", "transfer", "transfer_external", "loan", "loan_external", "team_registration", "player_release", "competition_registration", "member_registration", "member_registration_under18", "fine"]);
check("ولكل نوع اسم عربي", feeLabel("transfer"), "انتقال لاعب");
check("نوع مجهول يُرفض", isFeeType("donation"), false);

// قائمة الأسعار: «فوق 18 وتحت 18… إعارة داخلي وخارجي… تسجيل مسابقات» (العميل).
check("السعر يُسمّى في القائمة بحالته", priceLabel("loan_external"), "إعارة لاعب — خارجية");
check("والمطالبة القديمة لا تُنسب إلى ما لم تكنه", feeLabel("loan"), "إعارة لاعب");
check("والمطالبة الجديدة تقول حالتها", feeLabel("player_registration_under18"), "تسجيل لاعب تحت 18 سنة");
check("وما لا حالة له اسمه واحد", [priceLabel("team_registration"), feeLabel("team_registration")], ["انتساب فريق للنادي", "انتساب فريق للنادي"]);

// ── الغرامات (العميل، 2026-12-21): بلا سعر، ومبلغها وسببها مطلوبان ──
check("«غرامات» في القائمة، و«غرامة» على المطالبة", [priceLabel("fine"), feeLabel("fine")], ["غرامات", "غرامة"]);
check("وليست في قائمة الأسعار، وما سواها كله فيها", FEE_TYPES.map((f) => f.type).filter((type) => !PRICED_TYPES.some((f) => f.type === type)), ["fine"]);
check("ولا تُسمّى رسوماً، ويُقال سببها", [claimName("fine"), claimName("transfer"), claimNote({ fee_type: "fine", note: "تأخّر" }), claimNote({ fee_type: "transfer", note: "سالم" }), claimNote({ fee_type: "fine", note: null })],
    ["غرامة", "رسوم انتقال لاعب", "سبب الغرامة: تأخّر", "سالم", null]);
const fineCode = (content) => fineProblem(content)?.code ?? null;
check("المبلغ مطلوب فوق الصفر", [undefined, null, 0, -5, "عشرون", 0.004].map((amount) => fineCode({ amount, note: "تأخّر" })), Array(6).fill("FINE_AMOUNT_REQUIRED"));
check("والسبب مطلوب: لا فراغ ولا مسافات", [undefined, null, "", "   "].map((note) => fineCode({ amount: 10, note })), Array(4).fill("FINE_REASON_REQUIRED"));
check("وما زاد عن عمود البيان يُرفض، لا يُقصّ", [fineCode({ amount: 10, note: "س".repeat(256) }), fineCode({ amount: 10, note: "س".repeat(255) })], ["FINE_REASON_TOO_LONG", null]);
check("ولا تُربط بطلبٍ على المسار", fineCode({ amount: 10, note: "تأخّر", entity_id: "e1" }), "FINE_NOT_ON_ROAD");
const fineOf = (extra = {}) => ({ fee_type: "fine", note: "تأخّر", entity_id: null, ...extra });
check("المكررة: ما لم تُدفع وحدها — والمدفوعة لا تمنع غرامةً ثانية للسبب نفسه",
    ["waiting", "submitted", "accepted"].map((status) => isSameOpenClaim(fineOf({ status }), fineOf())), [true, true, false]);
check("وسببٌ آخر غرامةٌ أخرى", isSameOpenClaim(fineOf({ status: "waiting", note: "شغب" }), fineOf()), false);
check("وغير الغرامة كما كان: المدفوعة تمنع", isSameOpenClaim({ fee_type: "transfer", note: "أ", status: "accepted" }, { fee_type: "transfer", note: "أ" }), true);
check("وما يُقال بعد التغريم", [billingSummary(2, 1, { fine: true }), billingSummary(0, 1, { fine: true }), billingSummary(0, 2, { fine: true })], [
    "طولب فريقان، وتُخطّي فريق واحد عليه غرامة لم تُدفع للسبب نفسه",
    "لم يُطالَب الفريق: عليه غرامة لم تُدفع للسبب نفسه",
    "لم يُطالَب أي فريق: الفرق المختارة كلها عليها غرامة لم تُدفع للسبب نفسه",
]);

const today = new Date(2026, 10, 5);   // 5 نوفمبر 2026
check("العمر من التاريخ المخزَّن", ageOn("2010-01-15", today), 16);
check("ومن DD/MM/YYYY في الصفوف القديمة", ageOn("15/01/2010", today), 16);
check("ومن الأرقام العربية", ageOn("٢٠١٠-٠١-١٥", today), 16);
check("ولا يُحسب العام قبل يوم الميلاد", ageOn("2008-11-06", today), 17);
check("ويُحسب في يومه", ageOn("2008-11-05", today), 18);
check("والتاريخ الذي لا يُقرأ لا عمر له", [ageOn("", today), ageOn(null, today), ageOn("غير معروف", today)], [null, null, null]);

const reg = (birth) => feeTypeFor("player_registration", { birth, now: today });
check("تحت 18 سنة له سعره", reg("2008-11-06"), "player_registration_under18");
check("ومن بلغها فوقها", reg("2008-11-05"), "player_registration");
check("وعمرٌ لا يُقرأ لا يُفترض قاصراً", reg(null), "player_registration");
check("الإعارة الداخلية", feeTypeFor("loan"), "loan");
check("والخارجية", feeTypeFor("loan", { external: true }), "loan_external");
check("والانتقال مثلها", feeTypeFor("transfer", { external: true }), "transfer_external");
check("وما لا ينقسم يبقى نوعه", feeTypeFor("team_registration", { external: true }), "team_registration");
check("كل نوع يخرج من الدالة نوعٌ معروف",
    ["player_registration", "transfer", "loan", "team_registration", "player_release"]
        .flatMap((t) => [feeTypeFor(t), feeTypeFor(t, { external: true })]).every(isFeeType), true);

check("انتقال خارجي بنوعه", isExternalMove({ type: "external" }), true);
check("أو بين ناديين وإن لم يُسجَّل نوعه", isExternalMove({ id_club_from: "a", id_club_to: "b" }), true);
check("وداخل النادي داخلي", isExternalMove({ type: "internal", id_club_from: "a", id_club_to: "a" }), false);
check("ولا شيء بلا انتقال", isExternalMove(null), false);

// المبالغ
check("المبلغ يُقرّب لمنزلتين", normalizeAmount("20.456"), 20.46);
check("الصفر مبلغ صحيح", normalizeAmount(0), 0);
check("السالب مرفوض", normalizeAmount(-5), null);
check("والنص غير الرقمي مرفوض", normalizeAmount("عشرون"), null);

// رفع الإيصال — الدفع كامل، والرقم المرجعي لازم.
const due = { status: PAYMENT_WAITING, amount: 50 };
check("إيصال كامل مع رقم مرجعي يمر",
    canSubmitReceipt(due, { reference_number: "TRX-9", amount: 50 }).ok, true);
check("ودفع أكثر من المطلوب يمر", canSubmitReceipt(due, { reference_number: "TRX-9", amount: 60 }).ok, true);
check("الدفع الجزئي مرفوض",
    canSubmitReceipt(due, { reference_number: "TRX-9", amount: 30 }).code, "PARTIAL_PAYMENT");
check("ورسالته تذكر المطلوب",
    canSubmitReceipt(due, { reference_number: "TRX-9", amount: 30 }).message.includes("50"), true);
check("بلا رقم مرجعي مرفوض",
    canSubmitReceipt(due, { reference_number: "  ", amount: 50 }).code, "REFERENCE_REQUIRED");
check("دفعة معتمدة لا تُرفع مرة أخرى",
    canSubmitReceipt({ status: PAYMENT_ACCEPTED, amount: 50 }, { reference_number: "X", amount: 50 }).code,
    "PAYMENT_ALREADY_ACCEPTED");
check("دفعة غير موجودة", canSubmitReceipt(null, { reference_number: "X" }).code, "PAYMENT_NOT_FOUND");

// قرار النادي
check("الاعتماد يُنهي الدفع",
    paymentDecision(PAYMENT_SUBMITTED, PAYMENT_ACCEPTED), { status: "accepted", settles: true, valid: true });
check("الرفض يعيدها لانتظار الدفع لا إلى طريق مسدود",
    paymentDecision(PAYMENT_SUBMITTED, PAYMENT_REJECTED),
    { status: "waiting", settles: false, valid: true, rejected: true });
check("دفعة معتمدة لا يُعاد البتّ فيها",
    paymentDecision(PAYMENT_ACCEPTED, PAYMENT_REJECTED), { status: "accepted", settles: false, valid: false });
check("قرار غير مفهوم لا يغيّر شيئاً",
    paymentDecision(PAYMENT_SUBMITTED, "maybe"), { status: "submitted", settles: false, valid: false });

check("الحالات الأربع معلنة", PAYMENT_STATUSES, ["waiting", "submitted", "accepted", "rejected"]);

// ——— إيصال واحد لعدّة مطالبات (موسم المسابقات) ———
// «يرسل مية ريال مرة واحدة… النادي ما يعرف هذا مال مين».
const loanA = { id: "a", id_team: "t1", status: PAYMENT_WAITING, amount: 20 };
const loanB = { id: "b", id_team: "t1", status: PAYMENT_WAITING, amount: 30 };
const loanC = { id: "c", id_team: "t1", status: PAYMENT_WAITING, amount: 20 };
const move  = { id: "d", id_team: "t1", status: PAYMENT_WAITING, amount: 30 };
check("مئة ريال تسدّد ثلاث إعارات وانتقالاً",
    canSubmitBatchReceipt([loanA, loanB, loanC, move], { reference_number: "TR-100", amount: 100 }),
    { ok: true, total: 100 });
check("وبلا مبلغ يُفترض المجموع",
    canSubmitBatchReceipt([loanA, loanB], { reference_number: "TR-50" }).total, 50);
check("والأقل من المجموع مرفوض بالمجموع نفسه",
    canSubmitBatchReceipt([loanA, loanB, loanC, move], { reference_number: "TR", amount: 90 }).message,
    "المبلغ المحوَّل أقل من مجموع المطالبات (100) — الدفع يكون كاملاً");
check("والرقم المرجعي لازم",
    canSubmitBatchReceipt([loanA], { reference_number: " " }).code, "REFERENCE_REQUIRED");
check("ولا شيء يُسدَّد بلا اختيار", canSubmitBatchReceipt([], { reference_number: "x" }).code, "PAYMENTS_REQUIRED");
check("ولا مطالبة سُدّدت قبلُ",
    canSubmitBatchReceipt([loanA, { ...loanB, status: PAYMENT_ACCEPTED }], { reference_number: "x" }).code,
    "PAYMENT_NOT_OPEN");
check("ولا يجمع إيصالٌ فريقين",
    canSubmitBatchReceipt([loanA, { ...loanB, id_team: "t2" }], { reference_number: "x" }).code, "PAYMENTS_MIXED");
check("والمرفوض إيصالُه سابقاً عاد قائماً فيُسدَّد",
    canSubmitBatchReceipt([{ ...loanA, status: PAYMENT_WAITING }], { reference_number: "x", amount: 20 }).ok, true);

// ——— «تحديد الكل» ومنع التكرار (العميل، 2026-12-20) ———
// نادٍ يطالب فرقه كلها برسوم الانتساب، وفريقٌ طولب مرتين بضغطتين.
const annual = { fee_type: "team_registration", note: "رسوم انتساب الفريق للنادي لعام 2027م", entity_type: null, entity_id: null };
const claim = (over) => ({ id: "x", fee_type: "team_registration", note: annual.note, status: PAYMENT_WAITING, entity_type: null, entity_id: null, ...over });
check("المطالبة القائمة: تنتظر الدفع أو رُفع إيصالها أو اعتُمد", OPEN_CLAIM_STATUSES, ["waiting", "submitted", "accepted"]);
check("النوع والبيان نفساهما مطالبةٌ قائمة", isSameOpenClaim(claim({}), annual), true);
check("والبيان يُقارن بلا مسافات الطرفين", isSameOpenClaim(claim({ note: `  ${annual.note} ` }), annual), true);
check("وبيانٌ آخر مطالبةٌ أخرى", isSameOpenClaim(claim({ note: "رسوم انتساب لعام 2026م" }), annual), false);
check("ونوعٌ آخر كذلك", isSameOpenClaim(claim({ fee_type: "competition_registration" }), annual), false);
check("والبيان الفارغ يساوي الغائب", isSameOpenClaim(claim({ note: "" }), { ...annual, note: null }), true);
check("ومطالبة طلبٍ على المسار لا تحجب المستقلة",
    isSameOpenClaim(claim({ entity_type: "team", entity_id: "t2" }), annual), false);
check("ومطالبة لاعبٍ لا تحجب مطالبة لاعبٍ آخر",
    isSameOpenClaim(claim({ entity_type: "player", entity_id: "p1" }), { ...annual, entity_type: "player", entity_id: "p2" }), false);
check("ما رُفع إيصاله أو اعتُمد قائمٌ أيضاً",
    [PAYMENT_SUBMITTED, PAYMENT_ACCEPTED].map((status) => isSameOpenClaim(claim({ status }), annual)), [true, true]);
check("والمرفوض لا يحجب", isSameOpenClaim(claim({ status: PAYMENT_REJECTED }), annual), false);

const owing = [
    claim({ id: "c2", id_team: "t2" }),                                          // مطالبة قائمة
    claim({ id: "c3", id_team: "t3", note: "رسوم انتساب لعام 2026م" }),          // سنة أخرى
    claim({ id: "c4", id_team: "t4", entity_type: "team", entity_id: "t4" }),    // على المسار
];
check("المطالبة الجماعية تتخطّى من عليه المطالبة نفسها فقط",
    splitDuplicateClaims(["t1", "t2", "t3", "t4"], owing, annual), { bill: ["t1", "t3", "t4"], skipped: ["t2"] });
check("والفريق المكرر في الاختيار يُطالَب مرة",
    splitDuplicateClaims(["t1", "t1", " t5 ", "", null], [], annual), { bill: ["t1", "t5"], skipped: [] });
check("وإعادة الإرسال بعد نجاحه لا تُطالب أحداً مرتين",
    splitDuplicateClaims(["t1", "t2"], [claim({ id_team: "t1" }), claim({ id_team: "t2", status: PAYMENT_ACCEPTED })], annual),
    { bill: [], skipped: ["t1", "t2"] });

check("العدد ومعدوده", [1, 2, 3, 10, 11, 18, 100, 103].map(teamsCount),
    ["فريق واحد", "فريقان", "3 فرق", "10 فرق", "11 فريقاً", "18 فريقاً", "100 فريق", "103 فرق"]);
check("جملة النتيجة كما طلبها", billingSummary(18, 3),
    "طولب 18 فريقاً، وتُخطّي 3 فرق عليها مطالبة قائمة بالرسوم نفسها والبيان نفسه");
check("وفريقٌ واحد بلا تخطٍّ", billingSummary(1, 0), "تمت مطالبة الفريق — وصله إشعار بالمبلغ");
check("وحين لا يُطالَب أحد تقول لماذا", billingSummary(0, 2),
    "لم يُطالَب أي فريق: الفرق المختارة كلها عليها مطالبة قائمة بالرسوم نفسها والبيان نفسه");

// ——— سنة الانتساب (العميل، 2026-12-20: شهادة الانتساب) ———
check("السنة من البيان القديم", yearFromNote("رسوم انتساب الفريق للنادي لعام 2027م"), 2027);
check("وبالأرقام العربية", yearFromNote("لعام ٢٠٢٧م"), 2027);
check("ولا سنة في بيانٍ بلا سنة", [yearFromNote("رسوم الانتساب"), yearFromNote(null)], [null, null]);
check("سنة مطالبة الانتساب: المخزّنة، وإلا من بيانها",
    [claimYearOf({ fee_type: "team_registration", year: 2028, note: "2027" }), claimYearOf({ fee_type: "team_registration", note: "2027" })], [2028, 2027]);
check("ولغير الانتساب لا سنة", claimYearOf({ fee_type: "transfer", year: 2027 }), null);
check("السنة المقبولة", [normalizeClaimYear(2027), normalizeClaimYear("1999"), normalizeClaimYear("x")], [2027, null, null]);
check("المقترحة: القادمة في نوفمبر وديسمبر، وإلا الحالية",
    [defaultClaimYear(new Date("2026-12-20T09:00:00Z")), defaultClaimYear(new Date("2026-06-01T09:00:00Z"))], [2027, 2026]);
const yearly = { fee_type: "team_registration", year: 2027, note: "بيانٌ جديد" };
check("انتسابٌ له سنة: المكررة للسنة نفسها أيّاً كان البيان", isSameOpenClaim(claim({ year: 2027, note: "بيانٌ قديم" }), yearly), true);
check("والقديمة بلا سنة تُقرأ من بيانها", isSameOpenClaim(claim({ note: "رسوم انتساب الفريق للنادي لعام 2027م" }), yearly), true);
check("وسنةٌ أخرى ليست مكررة", isSameOpenClaim(claim({ year: 2026 }), yearly), false);
check("والملخص يقول السنة", [sameClaimPhrase({ year: 2027 }), billingSummary(2, 1, { year: 2027 })],
    ["بالرسوم نفسها لعام 2027", "طولب فريقان، وتُخطّي فريق واحد عليه مطالبة قائمة بالرسوم نفسها لعام 2027"]);

// ——— سحب المطالبة ———
const mine = { role: "2", idClub: "club-a" };
const waitingClaim = { id: "p1", id_club: "club-a", id_team: "t1", status: PAYMENT_WAITING, entity_id: null };
check("النادي يسحب مطالبته المنتظرة", withdrawVerdict(waitingClaim, mine), { ok: true });
check("والسوبر أدمن كذلك", withdrawVerdict(waitingClaim, { role: "1", idClub: null }).ok, true);
check("ولا يسحب نادٍ مطالبة نادٍ آخر",
    withdrawVerdict(waitingClaim, { role: "2", idClub: "club-b" }).code, "FORBIDDEN_PAYMENT_WITHDRAW");
check("ولا الفريق ولو من النادي نفسه",
    withdrawVerdict(waitingClaim, { role: "3", idClub: "club-a" }).code, "FORBIDDEN_PAYMENT_WITHDRAW");
check("ومطالبة طلبٍ على المسار تُسحب بإلغاء طلبها",
    withdrawVerdict({ ...waitingClaim, entity_type: "team", entity_id: "t1" }, mine).message.includes("ألغِ الطلب من مسار الطلبات"), true);
check("وما رُفع إيصاله يُرفض إيصاله أولاً",
    withdrawVerdict({ ...waitingClaim, status: PAYMENT_SUBMITTED }, mine),
    { ok: false, code: "PAYMENT_NOT_WAITING", message: "رفع الفريق إيصال هذه المطالبة — ارفض الإيصال أولاً ثم احذفها" });
check("والمعتمد لا يُحذف", withdrawVerdict({ ...waitingClaim, status: PAYMENT_ACCEPTED }, mine).code, "PAYMENT_NOT_WAITING");
check("ولا شيء يُسحب مما لا يوجد", withdrawVerdict(null, mine).code, "PAYMENT_NOT_FOUND");

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
