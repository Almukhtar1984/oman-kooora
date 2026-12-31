// تجديد انتساب الفريق السنوي بمهلةٍ وقفل (العميل، 2026-12-31).
//
// القواعد المحضة (Helpers/teamRenewal.mjs)، ثم المخطط الحقيقي فوق قاعدةٍ في الذاكرة: أبواب العمليات
// الجديدة، والقفل في الخادم لكل طلبٍ من حساب الفريق المقفول، وما يفتحه، والمهمة الليلية.
//
//   node tests/test-team-renewal.mjs

import { memoryServer, reporter } from "./support/memoryServer.mjs";

const server = await memoryServer();
const { check, title, done } = reporter(server.say);

const R = await import("../src/Helpers/teamRenewal.mjs");
const { forgetRenewalLocks, renewalLockOfTeam } = await import("../src/Helpers/teamRenewalAccess.mjs");
const { settle } = await import("../src/Helpers/onlinePayments.mjs");
const { sendRenewalNotices } = await import("../src/Schedule/renewalNotices.mjs");
const { MODULE_MUTATIONS } = await import("../src/Helpers/clubModules.mjs");

const muscat = (iso) => R.omanToday(new Date(iso));

// ─────────────────────────────── القواعد ───────────────────────────────
title("القواعد: المهلة بالأيام وبتوقيت مسقط");

check("المهلة بين 1 و365، وبالأرقام العربية", [0, 1, 30, "٢٥", 365, 366, 2.5, "x", null].map(R.normalizeRenewalDays),
    [null, 1, 30, 25, 365, null, null, null, null]);
check("ومهلة النادي الافتراضية 30", [R.clubRenewalDays({}), R.clubRenewalDays({ renewal_days: 25 }), R.clubRenewalDays({ renewal_days: 900 })], [30, 25, 30]);
check("30 يوماً من 31 ديسمبر", R.addDays("2026-12-31", 30), "2027-01-30");
check("وعبر فبراير", [R.addDays("2027-02-27", 2), R.addDays("2028-02-28", 1)], ["2027-03-01", "2028-02-29"]);
check("والأيام الباقية: 0 يوم الموعد، وسالبٌ بعده", ["2027-01-29", "2027-01-30", "2027-01-31"].map((today) => R.renewalDaysLeft({ due_date: "2027-01-30" }, today)), [1, 0, -1]);

const lockable = { fee_type: "team_registration", entity_id: null, status: "waiting", due_date: "2027-01-30", lock_after_due: true, year: 2027 };
check("آخر يومٍ داخل المهلة: 23:59:59 بتوقيت مسقط لا قفل", R.locksTeam(lockable, muscat("2027-01-30T19:59:59Z")), false);
check("ومن 00:00 بتوقيت مسقط يُقفل", R.locksTeam(lockable, muscat("2027-01-30T20:00:00Z")), true);
check("ولو كانت ساعة الخادم في يومٍ آخر", [muscat("2027-01-30T20:30:00Z"), muscat("2027-01-30T19:30:00Z")], ["2027-01-31", "2027-01-30"]);
check("بلا خيار القفل لا قفل", R.locksTeam({ ...lockable, lock_after_due: false }, "2027-02-10"), false);
check("وبلا موعد لا قفل — كل المطالبات القديمة", R.locksTeam({ ...lockable, due_date: null }, "2027-02-10"), false);
check("ولا لمطالبة طلبٍ على المسار", R.locksTeam({ ...lockable, entity_id: "flow-x" }, "2027-02-10"), false);
check("ولا لغير الانتساب", R.locksTeam({ ...lockable, fee_type: "loan" }, "2027-02-10"), false);
check("والإيصال المرفوع يُبقيه مقفلاً حتى يُعتمد", R.locksTeam({ ...lockable, status: "submitted" }, "2027-02-10"), true);
check("والدفع الإلكتروني الحقيقي يفتحه", R.locksTeam({ ...lockable, status: "submitted", payment_method: "online" }, "2027-02-10"), false);
check("والدفعة التجريبية لا تفتحه — لا مال فيها", R.locksTeam({ ...lockable, status: "submitted", payment_method: "online_test" }, "2027-02-10"), true);
check("والاعتماد يفتحه", R.locksTeam({ ...lockable, status: "accepted" }, "2027-02-10"), false);

title("القواعد: الإيصال المرفوع في الموعد لا يقفل (مراجعة 2026-12-31)");
const receiptAt = (iso, patch = {}) => ({ ...lockable, status: "submitted", payment_method: null, paid_at: new Date(iso), ...patch });
check("رُفع 23:59 يوم الموعد بتوقيت مسقط: لا قفل بعده ما دام عند النادي",
    [R.receiptInTime(receiptAt("2027-01-30T19:59:00Z")), R.locksTeam(receiptAt("2027-01-30T19:59:00Z"), "2027-02-10")], [true, false]);
check("ورُفع 00:01 بعده: يُقفل حتى يُعتمد",
    [R.receiptInTime(receiptAt("2027-01-30T20:01:00Z")), R.locksTeam(receiptAt("2027-01-30T20:01:00Z"), "2027-02-10")], [false, true]);
check("وقبل الموعد بأيام: لا قفل", R.locksTeam(receiptAt("2027-01-10T08:00:00Z"), "2027-02-10"), false);
check("والدفعة التجريبية لا تمنع القفل ولو في الموعد", R.locksTeam(receiptAt("2027-01-20T08:00:00Z", { payment_method: "online_test" }), "2027-02-10"), true);
check("وحالها: قيد المراجعة، والمتأخر مقفول", [R.renewalStage(receiptAt("2027-01-30T19:59:00Z"), "2027-02-10"),
    R.renewalStage(receiptAt("2027-01-30T20:01:00Z"), "2027-02-10")], ["review", "locked"]);
check("ولا إشعار قفلٍ له، وللمتأخر نعم", [R.dueNoticeFor(receiptAt("2027-01-30T19:59:00Z", { due_notices: "sent,7,1" }), "2027-01-31"),
    R.dueNoticeFor(receiptAt("2027-01-30T20:01:00Z", { due_notices: "sent,7,1" }), "2027-01-31")], [null, "locked"]);
check("ورفضه بعد الموعد يقفل، وقبله لا", [R.locksOnRejection(receiptAt("2027-01-29T08:00:00Z"), "2027-02-01"),
    R.locksOnRejection(receiptAt("2027-01-29T08:00:00Z"), "2027-01-30")], [true, false]);

check("حال المطالبة لكل وضع", [
    R.renewalStage({ ...lockable }, "2027-01-20"),
    R.renewalStage({ ...lockable }, "2027-02-01"),
    R.renewalStage({ ...lockable, lock_after_due: false }, "2027-02-01"),
    R.renewalStage({ ...lockable, status: "submitted" }, "2027-01-20"),
    R.renewalStage({ ...lockable, status: "submitted", payment_method: "online_test" }, "2027-01-20"),
    R.renewalStage({ ...lockable, status: "submitted", payment_method: "online" }, "2027-02-01"),
    R.renewalStage({ ...lockable, status: "accepted" }, "2027-02-01"),
    R.renewalStage({ ...lockable, status: "accepted", payment_method: "waived" }, "2027-02-01"),
    R.renewalStage({ ...lockable, due_date: null }, "2027-02-01"),
], ["due", "locked", "overdue", "review", "review", "renewed", "renewed", "waived", "open"]);

title("القواعد: الإشعارات مرةً واحدة");
check("مهلة 30 يوماً: الإرسال وحده", R.noticesAtStart(30), "sent");
check("ومهلة 5 أيام لا يأتيها «بقي 7 أيام»", R.noticesAtStart(5), "sent,7");
check("ومهلة يومٍ لا يأتيها «غداً»", R.noticesAtStart(1), "sent,7,1");
const noticeAt = (today, patch = {}) => R.dueNoticeFor({ ...lockable, due_notices: "sent", ...patch }, today);
check("قبل 8 أيام لا شيء، وقبل 7 «7»، وبعد إرساله لا شيء", [noticeAt("2027-01-22"), noticeAt("2027-01-23"), noticeAt("2027-01-23", { due_notices: "sent,7" })], [null, "7", null]);
check("وقبل يوم «1»، ويوم الموعد «1» إن فات", [noticeAt("2027-01-29", { due_notices: "sent,7" }), noticeAt("2027-01-30", { due_notices: "sent,7" }), noticeAt("2027-01-30", { due_notices: "sent,7,1" })], ["1", "1", null]);
check("وبعده «القفل» مرةً واحدة", [noticeAt("2027-01-31", { due_notices: "sent,7,1" }), noticeAt("2027-02-05", { due_notices: "sent,7,1,locked" })], ["locked", null]);
check("وبلا قفل لا إشعار قفل", noticeAt("2027-01-31", { lock_after_due: false, due_notices: "sent,7,1" }), null);
check("والإيصال المرفوع لا يُذكَّر بالدفع، ويأتيه القفل", [noticeAt("2027-01-23", { status: "submitted" }), noticeAt("2027-01-31", { status: "submitted" })], [null, "locked"]);
check("والمجدَّد لا يأتيه شيء", noticeAt("2027-01-29", { status: "submitted", payment_method: "online" }), null);
check("ونصوص الإشعارات أقصر من عمودها", [
    R.reminderNotice({ ...lockable, amount: 50 }, "2026-12-31"), R.dueNoticeText("7", lockable, "2027-01-23"),
    R.dueNoticeText("1", lockable, "2027-01-29"), R.dueNoticeText("locked", lockable, "2027-01-31"), R.clubLockNotice(lockable, "فريق".repeat(80)),
].every((text) => text.length <= 255 && text.length > 20), true);
check("وإشعار الإرسال يقول المبلغ والموعد والقفل", ["50 ر.ع", "2027-01-30", "30 يوماً", "تُقفل لوحة الفريق"].every((part) => R.reminderNotice({ ...lockable, amount: 50 }, "2026-12-31").includes(part)), true);
check("وقبل يومٍ «غداً»، ويومه «اليوم»", [R.dueNoticeText("1", lockable, "2027-01-29").startsWith("غداً"), R.dueNoticeText("1", lockable, "2027-01-30").startsWith("اليوم")], [true, true]);

// ─────────────────────────────── العالم ───────────────────────────────
const A = "club-a", B = "club-b";
const TODAY = R.omanToday();
const day = (n) => R.addDays(TODAY, n);

const seed = (extra = {}) => ({
    Club: [{ id: A, name: "نادي أ" }, { id: B, name: "نادي ب" }],
    Team: [
        { id: "a1", id_club: A, name: "فريق أ1" }, { id: "a2", id_club: A, name: "فريق أ2" },
        { id: "b1", id_club: B, name: "فريق ب1" },
    ],
    Person: ["owner", "manager-a", "manager-b", "coach-a1", "helper-a1", "finance-a1", "coach-a2", "coach-b1"].map((id) => ({ id, first_name: id })),
    ClubManagement: [
        { id: "cm-a", id_club: A, id_person: "manager-a", role: "1" },
        { id: "cm-b", id_club: B, id_person: "manager-b", role: "1" },
    ],
    Members: [
        { id: "m-coach-a1", id_team: "a1", id_person: "coach-a1", classification: "manager" },
        { id: "m-helper-a1", id_team: "a1", id_person: "helper-a1" },
        { id: "m-finance-a1", id_team: "a1", id_person: "finance-a1" },
        { id: "m-coach-a2", id_team: "a2", id_person: "coach-a2", classification: "manager" },
        { id: "m-coach-b1", id_team: "b1", id_person: "coach-b1", classification: "manager" },
    ],
    User: [
        { id: "u-owner", role: "1", id_person: "owner" },
        { id: "u-manager-a", role: "2", id_person: "manager-a" },
        { id: "u-manager-b", role: "2", id_person: "manager-b" },
        { id: "u-coach-a1", role: "3", id_person: "coach-a1" },
        { id: "u-helper-a1", role: "3", id_person: "helper-a1" },
        { id: "u-finance-a1", role: "3", id_person: "finance-a1" },
        { id: "u-coach-a2", role: "3", id_person: "coach-a2" },
        { id: "u-coach-b1", role: "3", id_person: "coach-b1" },
    ].map((user) => ({ activation: true, email_verify: true, email: `${user.id}@x.test`, ...user })),
    Permission: [
        { id: "perm-helper-a1", id_user: "u-helper-a1", players: "1", expenses: "1" },
        { id: "perm-finance-a1", id_user: "u-finance-a1", expenses: "1,2" },
    ],
    ClubFee: [{ id: "fee-a", id_club: A, fee_type: "team_registration", amount: 50, active: true }],
    RequestPayment: [],
    TeamCertificate: [],
    PaymentTransaction: [],
    PaymentGatewayAccount: [],
    PaymentGatewayEvent: [],
    Notification: [],
    ActionLog: [],
    ...extra,
});

const who = (id) => {
    const user = seed().User.find((one) => one.id === `u-${id}`);
    return { isAuth: true, user: { ...user } };
};
const as = (id, source, variables) => server.ask(who(id), source, variables);
const notes = () => server.rows("Notification").map((row) => row.body);

/** مطالبة تجديدٍ لفريق أ1 — بموعدٍ أمس وقفلٍ: مقفولة. */
const renewal = (patch = {}) => ({
    id: "ren-a1", id_club: A, id_team: "a1", fee_type: "team_registration", amount: 50, status: "waiting",
    year: 2027, note: "الرجاء تجديد شهادة الانتساب لعام 2027", entity_id: null, entity_type: null,
    due_date: day(-1), lock_after_due: true, due_notices: "sent", createdAt: new Date(), ...patch,
});
const loan = { id: "loan-a1", id_club: A, id_team: "a1", fee_type: "loan", amount: 10, status: "waiting", entity_id: null };

const LOCKED = "TEAM_RENEWAL_DUE";
const PAYMENTS = "{ requestPayments { id } }";
const RENEWAL = "{ teamRenewal { locked canPay message claims { id due_date days_left renewal_stage online_payable status decision_note } } }";
const ME = "{ currentUser { id renewal_locked } }";
const RECEIPT = "mutation ($id: ID!) { submitPaymentReceipt(id: $id, reference_number: \"TR-77\") { status } }";
const LIST = "query ($year: Int) { clubRenewals(year: $year) { year days amount rows { stage team { id name } claim { id due_date days_left lock_after_due } } counts { renewed waived review locked overdue due open none } } }";
const SEND = "mutation ($content: contentRenewalReminder!, $idTeams: [ID!]!) { sendRenewalReminders(content: $content, idTeams: $idTeams) { created attached skipped due_date message } }";
const EXTEND = "mutation ($id: ID!, $days: Int!) { extendRenewal(id: $id, days: $days) { status message } }";
const WAIVE = "mutation ($id: ID!, $reason: String!) { waiveRenewal(id: $id, reason: $reason) { status message } }";
const WITHDRAW = "mutation ($id: ID!, $reason: String) { withdrawRenewalReminder(id: $id, reason: $reason) { status message } }";
const DAYS = "mutation ($days: Int!) { saveRenewalDays(days: $days) { status message } }";

const fresh = (extra) => { forgetRenewalLocks(); server.load(seed(extra)); };

// ─────────────────────────────── لا قفل بالنشر ───────────────────────────────
title("لا قفل بمجرد النشر");
fresh({ RequestPayment: [renewal({ due_date: null, lock_after_due: false }), renewal({ id: "old-2", due_date: day(-40), lock_after_due: false }), loan] });
{
    const r = await as("coach-a1", PAYMENTS);
    check("مطالبات بلا موعد أو بلا خيار القفل لا تقفل شيئاً", [r.error, r.data?.requestPayments?.length], [null, 3]);
    const me = await as("coach-a1", ME);
    check("وcurrentUser يقول: غير مقفول", me.data?.currentUser?.renewal_locked, false);
}

// ─────────────────────────────── الأبواب ───────────────────────────────
title("الأبواب: من يرسل التذكير ومن يرى القائمة");
fresh();
for (const [label, id, code] of [
    ["حساب الفريق لا يرسل", "coach-a1", "FORBIDDEN_RENEWAL"], ["ولا السوبر أدمن (لا نادي له يُرسل منه)", "owner", "FORBIDDEN_RENEWAL"],
    ["ولا نادٍ آخر على فرق النادي", "manager-b", "TEAM_NOT_IN_CLUB"],
]) {
    const r = await as(id, SEND, { content: { year: 2027, days: 30, lock: true }, idTeams: ["a1"] });
    check(label, [r.error?.code, r.writes], [code, []]);
}
{
    const mixed = await as("manager-a", SEND, { content: { year: 2027, days: 30, lock: true }, idTeams: ["a1", "b1"] });
    check("وفريقٌ من نادٍ آخر بين المختار يُسقط الإرسال كله", [mixed.error?.code, mixed.writes, notes()], ["TEAM_NOT_IN_CLUB", [], []]);
    for (const [label, id] of [["والقائمة لا يراها حساب الفريق", "coach-a1"], ["ولا السوبر أدمن", "owner"]]) {
        const r = await as(id, LIST, {});
        check(label, r.error?.code, "FORBIDDEN_RENEWAL");
    }
    const list = await as("manager-b", LIST, { year: 2027 });
    check("ونادي ب يرى فرقه وحدها", list.data?.clubRenewals?.rows.map((row) => row.team.id), ["b1"]);
}

title("الأبواب: أفعال المطالبة لصاحبها وحده");
fresh({ RequestPayment: [renewal({ due_date: day(10) }), { ...loan, id: "loan-b1", id_club: B, id_team: "b1" }] });
for (const [label, id, source, variables, code] of [
    ["نادٍ آخر لا يعفي", "manager-b", WAIVE, { id: "ren-a1", reason: "سبب" }, "PAYMENT_NOT_FOUND"],
    ["ولا يسحب التذكير", "manager-b", WITHDRAW, { id: "ren-a1" }, "PAYMENT_NOT_FOUND"],
    ["والفريق لا يعفي نفسه", "coach-a1", WAIVE, { id: "ren-a1", reason: "سبب" }, "FORBIDDEN_RENEWAL"],
    ["ولا يسحب تذكيره", "coach-a1", WITHDRAW, { id: "ren-a1" }, "FORBIDDEN_RENEWAL"],
    ["ولا يمدّد مهلته", "coach-a1", EXTEND, { id: "ren-a1", days: 30 }, "FORBIDDEN_RENEWAL"],
    ["ولا السوبر أدمن (من «المدفوعات» يقرّر الإيصال)", "owner", EXTEND, { id: "ren-a1", days: 30 }, "FORBIDDEN_RENEWAL"],
    ["والنادي لا يمدّد ما ليس مطالبة انتساب", "manager-a", EXTEND, { id: "loan-a1-missing", days: 3 }, "PAYMENT_NOT_FOUND"],
]) {
    const r = await as(id, source, variables);
    check(label, [r.error?.code, r.writes], [code, []]);
}
{
    server.load({ ...seed(), RequestPayment: [renewal({ due_date: day(10) }), loan] });
    const notRenewal = await as("manager-a", WAIVE, { id: "loan-a1", reason: "سبب" });
    check("ولا يعفي من غير الانتساب هنا", [notRenewal.error?.code, notRenewal.writes], ["NOT_RENEWAL", []]);
    const clubAsks = await as("manager-a", RENEWAL);
    check("وteamRenewal لحساب النادي: لا شيء", [clubAsks.error, clubAsks.data?.teamRenewal], [null, { locked: false, canPay: false, message: null, claims: [] }]);
    const otherTeam = await as("coach-b1", RENEWAL);
    check("ولفريق نادٍ آخر: مطالباته وحده", otherTeam.data?.teamRenewal?.claims, []);
}

title("إرسال التذكير");
fresh({ RequestPayment: [renewal({ id: "plain-a2", id_team: "a2", due_date: null, lock_after_due: false, due_notices: null })] });
{
    const r = await as("manager-a", SEND, { content: { year: 2027, days: 30, lock: true }, idTeams: ["a1", "a2"] });
    check("فريقٌ بلا مطالبة تُنشأ له، وفريقٌ عليه مطالبة بلا موعد يُضاف إليها الموعد",
        [r.error, r.data?.sendRenewalReminders?.created, r.data?.sendRenewalReminders?.attached, r.data?.sendRenewalReminders?.due_date],
        [null, 1, 1, day(30)]);
    const made = server.rows("RequestPayment").find((row) => row.id_team === "a1");
    check("بالمبلغ من قائمة النادي، والموعد والقفل والسنة والنص", [made.amount, made.due_date, made.lock_after_due, made.year, made.note, made.status],
        [50, day(30), true, 2027, "الرجاء تجديد شهادة الانتساب لعام 2027", "waiting"]);
    check("والمطالبة القائمة أخذت الموعد والقفل ولم تتكرر", [server.row("RequestPayment", "plain-a2").due_date, server.row("RequestPayment", "plain-a2").lock_after_due,
        server.rows("RequestPayment").filter((row) => row.id_team === "a2").length], [day(30), true, 1]);
    check("وكل فريقٍ وصله إشعار بالمبلغ والموعد", notes().filter((body) => body.includes(day(30)) && body.includes("50 ر.ع")).length, 2);
    const again = await as("manager-a", SEND, { content: { year: 2027, days: 30, lock: true }, idTeams: ["a1", "a2"] });
    check("والضغطة الثانية لا تطالب أحداً مرتين", [again.data?.sendRenewalReminders?.created, again.data?.sendRenewalReminders?.skipped, again.writes], [0, 2, []]);
    const next = await as("manager-a", SEND, { content: { year: 2028, days: 10 }, idTeams: ["a1"] });
    check("وسنةٌ أخرى تذكيرٌ آخر — بلا قفل ما لم يُطلب", [next.data?.sendRenewalReminders?.created,
        server.rows("RequestPayment").find((row) => row.year === 2028)?.lock_after_due], [1, false]);
    check("ومهلة 10 أيام سُجّل معها أنها دون الأسبوع؟ لا — 10 فوق السبعة", server.rows("RequestPayment").find((row) => row.year === 2028)?.due_notices, "sent");
}
{
    fresh({ ClubFee: [] });
    const r = await as("manager-a", SEND, { content: { year: 2027, days: 30, lock: true }, idTeams: ["a1"] });
    check("بلا سعرٍ ولا مبلغ لا تجديد يُطلب", [r.error?.code, r.writes], ["RENEWAL_AMOUNT_REQUIRED", []]);
    const priced = await as("manager-a", SEND, { content: { year: 2027, days: 30, lock: true, amount: 35 }, idTeams: ["a1"] });
    check("وبالمبلغ المكتوب يُرسل", [priced.error, server.rows("RequestPayment")[0]?.amount], [null, 35]);
    for (const days of [0, 366]) {
        const bad = await as("manager-a", SEND, { content: { year: 2027, days }, idTeams: ["a2"] });
        check(`ومهلة ${days} تُرفض`, bad.error?.code, "DAYS_INVALID");
    }
    const year = await as("manager-a", SEND, { content: { year: 1990, days: 5 }, idTeams: ["a2"] });
    check("وسنةٌ غير صحيحة تُرفض", year.error?.code, "YEAR_INVALID");
}
{
    fresh();
    const saved = await as("manager-a", DAYS, { days: 25 });
    check("النادي يحفظ مهلته", [saved.error, server.row("Club", A).renewal_days], [null, 25]);
    const r = await as("manager-a", SEND, { content: { year: 2027, lock: true }, idTeams: ["a1"] });
    check("وبلا مهلةٍ في الطلب تُؤخذ مهلته", r.data?.sendRenewalReminders?.due_date, day(25));
    const list = await as("manager-a", LIST, { year: 2027 });
    check("والقائمة تقول مهلته وسعره", [list.data?.clubRenewals?.days, list.data?.clubRenewals?.amount], [25, 50]);
    check("ولا يحفظها غير النادي، ولا خارج الحدّين", [(await as("coach-a1", DAYS, { days: 10 })).error?.code, (await as("manager-a", DAYS, { days: 0 })).error?.code],
        ["FORBIDDEN_RENEWAL", "DAYS_INVALID"]);
}

// ─────────────────────────────── القفل في الخادم ───────────────────────────────
title("القفل في الخادم: كل طلبٍ من حساب الفريق المقفول");
fresh({ RequestPayment: [renewal(), loan] });
{
    for (const [label, source, variables] of [
        ["قراءة المدفوعات", PAYMENTS],
        ["وقراءة اللاعبين — ولو كانت عامّة بلا دخول", "{ allPlayers(idTeam: \"a1\") { id } }"],
        ["وطلبات الفريق", "{ teamPendingRequests { total } }"],
        ["وإنشاء لاعب", "mutation { createPlayer(content: { id_team: \"a1\" }) { id } }"],
        ["وسداد مطالبةٍ أخرى من صفحة التجديد", RECEIPT, { id: "loan-a1" }],
        ["وإيصال واحد لعدّة مطالبات", "mutation { submitPaymentsReceipt(ids: [\"ren-a1\"], reference_number: \"TR\") { status } }"],
        ["وتغيير كلمة المرور", "mutation { updatePassword(oldPassword: \"a\", newPassword: \"b\") { status } }"],
    ]) {
        const r = await as("coach-a1", source, variables);
        check(`${label} → TEAM_RENEWAL_DUE`, [r.error?.code, r.writes], [LOCKED, []]);
    }
    const r = await as("coach-a1", PAYMENTS);
    check("والرسالة تقول السنة والموعد وأين يجدّد", ["2027", day(-1), "تجديد شهادة الانتساب"].every((part) => r.error?.message.includes(part)), true);

    const me = await as("coach-a1", ME);
    check("ويدخل ويقرأ بياناته: renewal_locked", [me.error, me.data?.currentUser?.renewal_locked], [null, true]);
    const page = await as("coach-a1", RENEWAL);
    check("ويقرأ صفحة التجديد: مقفول، يدفع، والمطالبة التي تقفله", [page.error, page.data?.teamRenewal?.locked, page.data?.teamRenewal?.canPay,
        page.data?.teamRenewal?.claims.map((c) => [c.id, c.renewal_stage, c.days_left])], [null, true, true, [["ren-a1", "locked", -1]]]);
    const out = await as("coach-a1", "mutation { logOut { status } }");
    check("ويخرج", out.error?.code === LOCKED, false);
    const result = await as("coach-a1", "{ onlinePayment(ref: \"nothing\") { id } }");
    check("ويقرأ نتيجة دفعه", result.error?.code === LOCKED, false);
}
{
    for (const [label, id] of [["حساب النادي لا يتأثر", "manager-a"], ["ولا السوبر أدمن", "owner"], ["ولا فريقٌ آخر من النادي نفسه", "coach-a2"], ["ولا فريق نادٍ آخر", "coach-b1"]]) {
        const r = await as(id, PAYMENTS);
        check(label, r.error, null);
    }
    const club = await as("manager-a", ME);
    check("وcurrentUser للنادي: غير مقفول", club.data?.currentUser?.renewal_locked, false);
}

title("الدفع في القفل: صاحب المالية وحده، ولمطالبة التجديد وحدها");
fresh({ RequestPayment: [renewal(), loan] });
{
    const helper = await as("helper-a1", RECEIPT, { id: "ren-a1" });
    check("الحساب الفرعي بلا «إضافة» في المالية لا يرفع الإيصال", [helper.error?.code, helper.writes], ["RENEWAL_PAY_FORBIDDEN", []]);
    const helperStart = await as("helper-a1", "mutation { startOnlinePayment(idPayment: \"ren-a1\") { id } }");
    check("ولا يبدأ الدفع", helperStart.error?.code, "RENEWAL_PAY_FORBIDDEN");
    const helperPage = await as("helper-a1", RENEWAL);
    check("ويرى صفحة القفل: canPay=false", [helperPage.data?.teamRenewal?.locked, helperPage.data?.teamRenewal?.canPay], [true, false]);
    const finance = await as("finance-a1", RENEWAL);
    check("ومن له «إضافة» في المالية يدفع", finance.data?.teamRenewal?.canPay, true);
    const start = await as("coach-a1", "mutation { startOnlinePayment(idPayment: \"ren-a1\") { id } }");
    check("ورأس الفريق يصل إلى بدء الدفع (فيرفضه غياب الحساب، لا القفل)", start.error?.code, "ONLINE_PAYMENT_OFF");

    const sent = await as("finance-a1", RECEIPT, { id: "ren-a1" });
    check("ويرفع الإيصال", [sent.error, server.row("RequestPayment", "ren-a1").status], [null, "submitted"]);
    const still = await as("coach-a1", PAYMENTS);
    check("والإيصال المرفوع يُبقي اللوحة مقفلة حتى يعتمده النادي", still.error?.code, LOCKED);
    const review = await as("coach-a1", RENEWAL);
    check("والصفحة تقول: قيد المراجعة", review.data?.teamRenewal?.claims.map((c) => c.renewal_stage), ["locked"]);

    const rejected = await as("manager-a", "mutation { decidePayment(id: \"ren-a1\", status: \"rejected\", note: \"الصورة غير واضحة\") { status } }");
    const afterReject = await as("coach-a1", RENEWAL);
    check("والمرفوض يظهر سببه ويُعاد رفعه", [rejected.error, afterReject.data?.teamRenewal?.claims[0]?.status, afterReject.data?.teamRenewal?.claims[0]?.decision_note],
        [null, "waiting", "الصورة غير واضحة"]);
    await as("coach-a1", RECEIPT, { id: "ren-a1" });
    const accepted = await as("manager-a", "mutation { decidePayment(id: \"ren-a1\", status: \"accepted\") { status message } }");
    const open = await as("coach-a1", PAYMENTS);
    check("واعتماد النادي يفتح اللوحة في الطلب التالي", [accepted.error, open.error], [null, null]);
    check("وتصدر الشهادة بانتظار التوقيع كما كانت", server.rows("TeamCertificate").map((row) => [row.year, row.status, row.fee_waived]), [[2027, "pending", false]]);
}

title("حدّ اليوم الأخير بالتاريخ الحقيقي");
fresh({ RequestPayment: [renewal({ due_date: TODAY })] });
{
    const r = await as("coach-a1", PAYMENTS);
    check("يوم الموعد نفسه لا قفل", r.error, null);
    const page = await as("coach-a1", RENEWAL);
    check("والشريط يقول: اليوم آخر يوم", page.data?.teamRenewal?.claims.map((c) => [c.renewal_stage, c.days_left]), [["due", 0]]);
    check("ومن الغد بتوقيت مسقط مقفول", (await renewalLockOfTeam("a1", { today: day(1) })).map((c) => c.id), ["ren-a1"]);
}

title("الإيصال المرفوع في الموعد، عبر الحارس في الخادم");
// آخر موعدٍ أمس بتوقيت مسقط، والإيصال رُفع 23:59 أو 00:01 منه.
const ON_TIME = new Date(`${day(-1)}T19:59:00Z`), LATE = new Date(`${day(-1)}T20:01:00Z`);
const inReview = (paid_at, patch = {}) => renewal({ status: "submitted", reference_number: "TR-1", receipt: "s/r.png", paid_at, due_notices: "sent,7,1", ...patch });
fresh({ RequestPayment: [inReview(ON_TIME)] });
{
    check("رُفع 23:59 يوم الموعد: اللوحة مفتوحة بعد الموعد", (await as("coach-a1", PAYMENTS)).error, null);
    const me = await as("coach-a1", ME);
    const page = await as("coach-a1", RENEWAL);
    check("وcurrentUser وصفحة التجديد يقولان: غير مقفول، قيد المراجعة", [me.data?.currentUser?.renewal_locked, page.data?.teamRenewal?.locked,
        page.data?.teamRenewal?.claims.map((c) => c.renewal_stage)], [false, false, ["review"]]);
    const list = (await as("manager-a", LIST, { year: 2027 })).data?.clubRenewals;
    check("وقائمة النادي: إيصال بانتظار اعتمادك، لا مقفول", [list?.rows.find((row) => row.team.id === "a1")?.stage, list?.counts.review, list?.counts.locked], ["review", 1, 0]);
    check("ولا إشعار قفلٍ له ولا للنادي عنه", [await sendRenewalNotices(TODAY), server.rows("Notification").length], [0, 0]);
}
fresh({ RequestPayment: [inReview(LATE)] });
{
    check("ورُفع 00:01 بعد الموعد: مقفول حتى يُعتمد", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
    const sent = await sendRenewalNotices(TODAY);
    check("ويأتيه إشعار القفل، والنادي يُبلَّغ", [sent, server.rows("Notification").filter((row) => row.id_club === A).length], [1, 1]);
}
fresh({ RequestPayment: [inReview(ON_TIME, { payment_method: "online_test", gateway_txn_id: "T-test" })] });
check("والدفعة التجريبية في الموعد لا تمنع القفل", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);

title("رفض الإيصال المرفوع في الموعد بعد الموعد: يُقفل في الحال ويُقال ذلك");
fresh({ RequestPayment: [inReview(ON_TIME)] });
{
    check("قبل الرفض مفتوحة (والذاكرة امتلأت)", (await as("coach-a1", PAYMENTS)).error, null);
    const r = await as("manager-a", "mutation { decidePayment(id: \"ren-a1\", status: \"rejected\", note: \"الصورة غير واضحة\") { status message } }");
    const row = server.row("RequestPayment", "ren-a1");
    check("الرفض يعيدها تنتظر الدفع ويمحو يوم الرفع", [r.error, row.status, row.paid_at, row.receipt], [null, "waiting", null, null]);
    check("ويقول للنادي إن اللوحة أُقفلت", r.data?.decidePayment?.message.includes("أُقفلت لوحة الفريق"), true);
    const notice = server.rows("Notification").find((n) => n.id_team === "a1")?.body || "";
    check("ويقول للفريق السبب، وإن لوحته أُقفلت حتى يرفع إيصالاً جديداً أو يدفع",
        [notice.includes("الصورة غير واضحة"), notice.includes(R.rejectionLockLine), notice.length <= 255], [true, true, true]);
    check("ويُكتب «locked» فلا يكرره الليل", row.due_notices, "sent,7,1,locked");
    check("والطلب التالي مقفول", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
    const before = server.rows("Notification").length;
    check("والمهمة الليلية لا تكرر الإشعار", [await sendRenewalNotices(TODAY), server.rows("Notification").length], [0, before]);
    const again = await as("coach-a1", RECEIPT, { id: "ren-a1" });
    check("وإيصالٌ جديد بعد الموعد يُبقيها مقفلة حتى يُعتمد", [again.error, (await as("coach-a1", PAYMENTS)).error?.code], [null, LOCKED]);
}
fresh({ RequestPayment: [inReview(ON_TIME)] });
{
    check("مفتوحة (والذاكرة امتلأت)", (await as("coach-a1", PAYMENTS)).error, null);
    // كأن عمليةً أخرى للخادم رفضت الإيصال: لا forgetRenewalLocks هنا.
    Object.assign(server.row("RequestPayment", "ren-a1"), { status: "waiting", paid_at: null, receipt: null, reference_number: null });
    check("والرفض في عمليةٍ أخرى يقفل في الطلب التالي، بلا انتظار نصف دقيقة", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
}
fresh({ RequestPayment: [inReview(new Date(), { due_date: day(5) })] });
{
    const r = await as("manager-a", "mutation { decidePayment(id: \"ren-a1\", status: \"rejected\", note: \"ناقص\") { status message } }");
    const notice = server.rows("Notification").find((n) => n.id_team === "a1")?.body || "";
    check("والرفض قبل الموعد لا يقفل ولا يقول قفلاً", [r.error, notice.includes("أعد رفع الإيصال"), notice.includes("أُقفلت"),
        server.row("RequestPayment", "ren-a1").due_notices, (await as("coach-a1", PAYMENTS)).error], [null, true, false, "sent,7,1", null]);
}

title("استبدال صورة الإيصال يحفظ يوم رفعه الأول");
fresh({ RequestPayment: [inReview(ON_TIME)] });
{
    const r = await as("coach-a1", RECEIPT, { id: "ren-a1" });
    const row = server.row("RequestPayment", "ren-a1");
    check("بدّل الإيصال بعد الموعد: يبقى يوم الرفع الأول", [r.error, row.status, new Date(row.paid_at).toISOString()], [null, "submitted", ON_TIME.toISOString()]);
    check("فلا يقفل نفسه", (await as("coach-a1", PAYMENTS)).error, null);
}
fresh({ RequestPayment: [inReview(ON_TIME, { payment_method: "online_test", gateway_txn_id: "T-test" })] });
{
    const r = await as("coach-a1", RECEIPT, { id: "ren-a1" });
    const row = server.row("RequestPayment", "ren-a1");
    check("وإيصالٌ حقيقي بعد دفعةٍ تجريبية يُحسب يوم رفعه هو", [r.error, row.payment_method, new Date(row.paid_at) > LATE], [null, null, true]);
    check("فيبقى القفل إن رُفع بعد الموعد", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
}

title("فريقٌ عليه مطالبتان");
fresh({ RequestPayment: [renewal(), renewal({ id: "ren-a1-2026", year: 2026, due_date: day(-20), note: null }), renewal({ id: "ren-a1-2028", year: 2028, due_date: day(40) })] });
{
    const page = await as("coach-a1", RENEWAL);
    check("الصفحة تعرض المقفلتين أولاً، أقدمهما موعداً، ثم القادمة", page.data?.teamRenewal?.claims.map((c) => [c.id, c.renewal_stage]),
        [["ren-a1-2026", "locked"], ["ren-a1", "locked"], ["ren-a1-2028", "due"]]);
    const otherRenewal = await as("coach-a1", RECEIPT, { id: "ren-a1-2028" });
    check("ولا تُسدَّد من القفل إلا المطالبة التي تقفله", otherRenewal.error?.code, LOCKED);
    await as("coach-a1", RECEIPT, { id: "ren-a1-2026" });
    await as("manager-a", "mutation { decidePayment(id: \"ren-a1-2026\", status: \"accepted\") { status } }");
    const half = await as("coach-a1", PAYMENTS);
    check("واعتماد إحداهما لا يفتح اللوحة ما دامت الأخرى", half.error?.code, LOCKED);
    await as("coach-a1", RECEIPT, { id: "ren-a1" });
    await as("manager-a", "mutation { decidePayment(id: \"ren-a1\", status: \"accepted\") { status } }");
    const both = await as("coach-a1", PAYMENTS);
    check("واعتماد الثانية يفتحها", both.error, null);
}

title("ما يفتح القفل بعد وقوعه: التمديد والإعفاء وسحب التذكير — فوراً");
fresh({ RequestPayment: [renewal()] });
{
    check("قبلها مقفول", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
    const other = await as("manager-b", EXTEND, { id: "ren-a1", days: 7 });
    check("نادٍ آخر لا يمدّد مطالبة نادٍ غيره", [other.error?.code, other.writes], ["PAYMENT_NOT_FOUND", []]);
    check("ولا الفريق نفسه", (await as("coach-a1", EXTEND, { id: "ren-a1", days: 7 })).error?.code, LOCKED);
    const r = await as("manager-a", EXTEND, { id: "ren-a1", days: 7 });
    check("التمديد سبعة أيام من اليوم (الموعد مضى)", [r.error, server.row("RequestPayment", "ren-a1").due_date], [null, day(7)]);
    check("ويُفتح القفل في الطلب التالي", (await as("coach-a1", PAYMENTS)).error, null);
    check("ويُعاد إشعار السابع واليوم الأخير للموعد الجديد", server.row("RequestPayment", "ren-a1").due_notices, "sent,7");
    check("ويُبلَّغ الفريق أن لوحته فُتحت", notes().some((body) => body.includes(day(7)) && body.includes("فُتحت")), true);
    const later = await as("manager-a", EXTEND, { id: "ren-a1", days: 10 });
    check("والتمديد قبل الموعد يُضاف إلى الموعد نفسه", [later.error, server.row("RequestPayment", "ren-a1").due_date], [null, day(17)]);
    check("وتمديدٌ خارج الحدّين يُرفض", (await as("manager-a", EXTEND, { id: "ren-a1", days: 400 })).error?.code, "DAYS_INVALID");
}
fresh({ RequestPayment: [renewal()] });
{
    check("مقفول", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
    const r = await as("manager-a", WITHDRAW, { id: "ren-a1", reason: "أُرسل خطأً" });
    const row = server.row("RequestPayment", "ren-a1");
    check("سحب التذكير يرفع الموعد والقفل، والمطالبة باقية", [r.error, row.due_date, row.lock_after_due, row.status, row.deletedAt ?? null], [null, null, false, "waiting", null]);
    check("ويُفتح القفل فوراً", (await as("coach-a1", PAYMENTS)).error, null);
    check("ولا تذكير يُسحب مرتين", (await as("manager-a", WITHDRAW, { id: "ren-a1" })).error?.code, "NO_DEADLINE");
}
fresh({ RequestPayment: [renewal()] });
{
    check("مقفول", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
    const empty = await as("manager-a", WAIVE, { id: "ren-a1", reason: "  " });
    check("الإعفاء بلا سببٍ مكتوب يُرفض", [empty.error?.code, empty.writes], ["REASON_REQUIRED", []]);
    const r = await as("manager-a", WAIVE, { id: "ren-a1", reason: "فريقٌ ناشئ هذا الموسم" });
    const row = server.row("RequestPayment", "ren-a1");
    check("الإعفاء المكتوب: معتمدة بلا مال، والسبب معها", [r.error, row.status, row.payment_method, row.decision_note], [null, "accepted", "waived", "فريقٌ ناشئ هذا الموسم"]);
    check("وشهادة السنة بانتظار التوقيع، وعليها الإعفاء", server.rows("TeamCertificate").map((c) => [c.year, c.status, c.fee_waived, c.id_payment]), [[2027, "pending", true, "ren-a1"]]);
    check("ويُفتح القفل فوراً", (await as("coach-a1", PAYMENTS)).error, null);
    const list = await as("manager-a", LIST, { year: 2027 });
    check("والقائمة تقول: أُعفي", list.data?.clubRenewals?.rows.find((row) => row.team.id === "a1")?.stage, "waived");
    check("ولا إعفاء بعد الاعتماد", (await as("manager-a", WAIVE, { id: "ren-a1", reason: "ثانية" })).error?.code, "ALREADY_RENEWED");
}
fresh({ RequestPayment: [renewal({ status: "submitted", reference_number: "TR-1" })] });
{
    const r = await as("manager-a", WAIVE, { id: "ren-a1", reason: "سبب" });
    check("وما رُفع إيصاله لا يُعفى منه قبل قرار الإيصال", [r.error?.code, r.writes], ["PAYMENT_NOT_WAITING", []]);
}
fresh({ RequestPayment: [renewal()], PaymentTransaction: [{ id: "tx-in-flight", id_payment: "ren-a1", status: "pending", createdAt: new Date() }] });
{
    const r = await as("manager-a", WAIVE, { id: "ren-a1", reason: "سبب" });
    check("ولا يُعفى منه والفريق يدفع إلكترونياً الآن", [r.error?.code, r.writes], ["PAYMENT_IN_PROGRESS", []]);
}

title("الذاكرة لا تُبقي القفل: تغييرٌ من عمليةٍ أخرى للخادم يفتحه في الطلب التالي");
fresh({ RequestPayment: [renewal()] });
{
    check("مقفول (والذاكرة امتلأت)", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
    // كأن عمليةً أخرى للخادم مدّدت المهلة: لا forgetRenewalLocks في هذه العملية.
    server.row("RequestPayment", "ren-a1").due_date = day(5);
    check("ومفتوحٌ في الطلب التالي بلا انتظار نصف دقيقة", (await as("coach-a1", PAYMENTS)).error, null);
    // والعكس (تعديلٌ يدويّ في القاعدة يقدّم الموعد): صفحة التجديد تقرأ القاعدة وتحدّث الذاكرة، فيتّفق الحارس معها.
    server.row("RequestPayment", "ren-a1").due_date = day(-3);
    const page = await as("coach-a1", RENEWAL);
    check("وصفحة التجديد تقرأ القاعدة لا الذاكرة", [page.data?.teamRenewal?.locked, page.data?.teamRenewal?.claims[0]?.renewal_stage], [true, "locked"]);
    check("والحارس يتبعها في الطلب التالي", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
}

title("إشعار البوابة يصل والفريق مقفول");
const gatewayWorld = (mode) => fresh({
    RequestPayment: [renewal()],
    PaymentTransaction: [{
        id: `tx-${mode}`, id_payment: "ren-a1", id_team: "a1", id_club: A, id_account: `paymob-${mode}`, provider: "paymob",
        mode, amount: 50, amount_minor: 50000, currency: "OMR", special_reference: `omk-tx-${mode}`, status: "pending",
        gateway_order_id: `ord-${mode}`, createdAt: new Date(),
    }],
});
const facts = (mode) => ({ txnId: `T-${mode}`, orderId: `ord-${mode}`, reference: `omk-tx-${mode}`, amountMinor: 50000, currency: "OMR", outcome: "success" });
{
    gatewayWorld("live");
    check("مقفول قبل الإشعار", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
    const settled = await settle(facts("live"), { accountIds: ["paymob-live"] });
    check("الدفع الحقيقي المؤكد يُحتسب على المطالبة", [settled.outcome, server.row("RequestPayment", "ren-a1").status, server.row("RequestPayment", "ren-a1").payment_method],
        ["paid", "submitted", "online"]);
    check("ويفتح اللوحة فوراً، قبل قرار النادي", (await as("coach-a1", PAYMENTS)).error, null);
    const list = await as("manager-a", LIST, { year: 2027 });
    check("والقائمة تقول: جدّد", list.data?.clubRenewals?.rows.find((row) => row.team.id === "a1")?.stage, "renewed");
}
{
    gatewayWorld("test");
    const settled = await settle(facts("test"), { accountIds: ["paymob-test"] });
    check("والدفعة التجريبية تُسجَّل تجريبية", [settled.outcome, server.row("RequestPayment", "ren-a1").payment_method], ["paid", "online_test"]);
    check("ولا تُحسب حقيقية: اللوحة تبقى مقفلة", (await as("coach-a1", PAYMENTS)).error?.code, LOCKED);
    const page = await as("coach-a1", RENEWAL);
    check("والصفحة تعرضها بانتظار النادي", page.data?.teamRenewal?.claims.map((c) => [c.status, c.renewal_stage]), [["submitted", "locked"]]);
}

title("نادٍ أُطفئ قسم «الفرق» له لا يقفل فرقه");
fresh({ RequestPayment: [renewal()], Club: [{ id: A, name: "نادي أ", disabled_modules: JSON.stringify(["teams"]) }, { id: B, name: "نادي ب" }] });
{
    const page = await as("coach-a1", RENEWAL);
    check("لا قفل ولا شريط", [page.data?.teamRenewal?.locked, page.data?.teamRenewal?.claims.length], [false, 0]);
    check("والطلبات تمرّ", (await as("coach-a1", PAYMENTS)).error, null);
    const send = await as("manager-a", SEND, { content: { year: 2027, days: 30, lock: true }, idTeams: ["a2"] });
    check("ولا يرسل النادي تذكيراً", send.error?.code, "MODULE_DISABLED");
}

title("قائمة النادي");
fresh({
    Team: [...seed().Team, { id: "a3", id_club: A, name: "فريق أ3" }, { id: "a4", id_club: A, name: "فريق أ4" }],
    RequestPayment: [
        renewal(),
        renewal({ id: "ren-a2", id_team: "a2", due_date: day(12) }),
        renewal({ id: "ren-a3", id_team: "a3", status: "accepted" }),
        renewal({ id: "ren-a1-2028", year: 2028, due_date: day(40) }),
    ],
});
{
    const list = (await as("manager-a", LIST, { year: 2027 })).data?.clubRenewals;
    check("كل فرق النادي: المقفول أولاً، ثم من في المهلة، ثم من لم يُذكَّر، ثم من جدّد",
        list?.rows.map((row) => [row.team.id, row.stage, row.claim?.days_left ?? null]),
        [["a1", "locked", -1], ["a2", "due", 12], ["a4", "none", null], ["a3", "renewed", -1]]);
    check("والأعداد", list?.counts, { renewed: 1, waived: 0, review: 0, locked: 1, overdue: 0, due: 1, open: 0, none: 1 });
    const other = (await as("manager-a", LIST, { year: 2028 })).data?.clubRenewals;
    check("وسنةٌ أخرى قائمتها", other?.rows.filter((row) => row.stage !== "none").map((row) => row.team.id), ["a1"]);
}

title("المهمة الليلية");
fresh({
    RequestPayment: [
        renewal({ id: "n-week", id_team: "a1", due_date: day(7), due_notices: "sent" }),
        renewal({ id: "n-day", id_team: "a2", due_date: day(1), due_notices: "sent,7" }),
        renewal({ id: "n-lock", id_team: "a1", year: 2026, due_date: day(-1), due_notices: "sent,7,1" }),
        renewal({ id: "n-far", id_team: "a2", year: 2028, due_date: day(20), due_notices: "sent" }),
        renewal({ id: "n-review", id_team: "a2", year: 2029, status: "submitted", due_date: day(3), due_notices: "sent" }),
        renewal({ id: "n-nolock", id_team: "a2", year: 2030, lock_after_due: false, due_date: day(-2), due_notices: "sent,7,1" }),
    ],
});
{
    const sent = await sendRenewalNotices(TODAY);
    check("قبل 7 أيام، وقبل يوم، وعند القفل — والبعيد والإيصال والقفل الغائب لا شيء", [sent,
        ["n-week", "n-day", "n-lock", "n-far", "n-review", "n-nolock"].map((id) => server.row("RequestPayment", id).due_notices)],
        [3, ["sent,7", "sent,7,1", "sent,7,1,locked", "sent", "sent", "sent,7,1"]]);
    check("والفريق يُبلَّغ، والنادي يُبلَّغ بالقفل", [
        server.rows("Notification").filter((row) => row.id_team).length,
        server.rows("Notification").filter((row) => row.id_club === A && row.body.includes("انقفلت لوحة فريق أ1")).length,
    ], [3, 1]);
    check("وتشغيلها ثانيةً في اليوم نفسه لا يكرر شيئاً", await sendRenewalNotices(TODAY), 0);
}

title("خريطة الأقسام");
check("عمليات التجديد في قسم «الفرق»", ["saveRenewalDays", "sendRenewalReminders", "extendRenewal", "waiveRenewal", "withdrawRenewalReminder"]
    .every((name) => MODULE_MUTATIONS.teams.includes(name)), true);

done();
