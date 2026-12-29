// أرصدة الأندية من الدفع الإلكتروني (2026-12-25، وضُبطت 2026-12-29).
//
// الحساب المحض أولاً (بالبيسة، وما يُحتسب وما يُنظر فيه، وفحص التحويل)، ثم المخطط
// الحقيقي بحرّاسه فوق قاعدةٍ في الذاكرة: من يقرأ الأرصدة والكشف، ومن يسجّل التحويل
// ويلغيه، وأن الرصيد لا يُتجاوز ولا يختلط التجريبي بالحقيقي. وآخر الملف: الرصيد ما وصل
// حساب المنصة لرسوم النادي وحده، بحساب الدفعة وقت دفعها لا بالتوجيه الحالي ولا بالمفتاح، والترحيل.
//
//   node tests/test-club-balances.mjs

import fs from "node:fs";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

process.env.AI_ENC_KEY = "club-balances-tests-only";

const server = await memoryServer();
const L = await import("../src/Helpers/clubLedger.mjs");
const { muscatDate } = await import("../src/Helpers/omanTime.mjs");
const PA = await import("../src/Helpers/paymentAccounts.mjs");
const { encryptSecret } = await import("../src/Helpers/Secrets.mjs");

const A = "club-a", B = "club-b";
// إلى حساب المنصة بوضعه (2026-12-29: الرصيد ما وصل حساب المنصة لرسوم النادي وحده — آخر الملف).
const tx = (over) => {
    const row = {
        status: "paid", mode: "live", provider: "paymob", currency: "OMR", attention: null, id_club: A, id_team: "a1",
        purpose: "claim", paid_at: new Date("2026-12-20T10:00:00Z"), ...over,
    };
    return { id_account: `paymob-${row.mode}`, ...row };
};
const extra = () => ({
    RequestPayment: [
        { id: "claim-1", fee_type: "fine", amount: "25.50", status: "accepted", id_club: A, id_team: "a1", note: "تأخير" },
        { id: "claim-2", fee_type: "loan", amount: "10.00", status: "submitted", id_club: B, id_team: "b1" },
        { id: "claim-3", fee_type: "fine", amount: "4.00", status: "accepted", id_club: A, id_team: "a2" },
        { id: "claim-t", fee_type: "fine", amount: "1.00", status: "rejected", id_club: A, id_team: "a1" },
    ],
    PaymentTransaction: [
        tx({ id: "tx-1", id_payment: "claim-1", amount: "25.500", amount_minor: 25500, gateway_txn_id: "9001" }),
        tx({ id: "tx-2", id_payment: "claim-2", amount: "10.000", amount_minor: 10000, id_club: B, id_team: "b1", gateway_txn_id: "9002" }),
        // وصل المال والمطالبة لم تعد تنتظر: لا يدخل الرصيد، ويُنظر فيه.
        tx({ id: "tx-3", id_payment: "claim-3", amount: "4.000", amount_minor: 4000, id_team: "a2", attention: "claim_not_waiting", gateway_txn_id: "9003" }),
        // معاملةٌ لم يُكتب ناديها: تُنسب إلى نادي فريقها.
        tx({ id: "tx-4", id_payment: "claim-3", amount: "2.000", amount_minor: 2000, id_club: null, id_team: "a2", gateway_txn_id: "9004" }),
        tx({ id: "tx-p", id_payment: "claim-1", amount: "25.500", amount_minor: 25500, status: "pending" }),
        tx({ id: "tx-f", id_payment: "claim-1", amount: "25.500", amount_minor: 25500, status: "failed" }),
        tx({ id: "tx-t", id_payment: "claim-t", amount: "1.000", amount_minor: 1000, mode: "test", gateway_txn_id: "4678339" }),
    ],
    ClubPayout: [
        { id: "po-1", id_club: A, mode: "live", amount: "1.000", fees: "0.000", transferred_at: "2026-12-21", status: "recorded" },
    ],
});
const world = accessWorld(server, extra);
const { as, door, written, seed, check, title, done } = world;
const today = muscatDate();

// ═══════════════════════ الحساب المحض ═══════════════════════
title("بالبيسة");
check("الريال ألف بيسة", [25.5, "10.00", 0.001, 1234.567, 0].map(L.toBaisa), [25500, 10000, 1, 1234567, 0]);
check("وما ليس مبلغاً null", [-1, "abc", null, "", undefined, 1.2345, NaN].map(L.toBaisa), Array(7).fill(null));

title("ما يُحتسب");
check("المدفوعة بلا علامة له", L.isCounted({ status: "paid", attention: null }), true);
check("والدفعة الثانية: الأولى له", L.isCounted({ status: "paid", attention: "second_charge" }), true);
check("وما لم يُحتسب على مطالبته ليس له", L.isCounted({ status: "paid", attention: "claim_not_waiting" }), false);
check("ولا المسترجعة", L.isCounted({ status: "paid", attention: "reversed" }), false);
check("ولا المعلّقة والفاشلة", [L.isCounted({ status: "pending" }), L.isCounted({ status: "failed" })], [false, false]);
check("وكل مدفوعةٍ بعلامة تُنظر", ["second_charge", "reversed", "claim_not_waiting"].map((attention) => L.needsReview({ status: "paid", attention })), [true, true, true]);
check("ولكل علامة نصّها", Boolean(L.attentionLabel("reversed")) && Boolean(L.attentionLabel("غيرها")) && L.attentionLabel(null) === null, true);

title("الرصيد");
{
    const ledger = L.ledgerOf([
        { status: "paid", amount_minor: 25500, paid_at: "2026-12-20T10:00:00Z" },
        { status: "paid", amount: "0.1", amount_minor: null, paid_at: "2026-12-21T10:00:00Z" },
        { status: "paid", amount_minor: 4000, attention: "claim_not_waiting" },
        { status: "paid", amount_minor: 5000, attention: "second_charge" },
        { status: "pending", amount_minor: 7000 },
    ], [
        { amount: "10.000", fees: "0.500", transferred_at: "2026-12-22", status: "recorded" },
        { amount: "100.000", fees: "0", transferred_at: "2026-12-23", status: "cancelled" },
    ]);
    check("المحصّل والمحوَّل والمخصوم والمتبقي", [ledger.collected, ledger.payments, ledger.transferred, ledger.fees, ledger.balance, ledger.review],
        [30600, 3, 10000, 500, 20100, 2]);
    check("وآخر دفعةٍ وآخر تحويلٍ قائم", [ledger.last_payment_at.toISOString().slice(0, 10), ledger.last_payout_at], ["2026-12-21", "2026-12-22"]);
    check("وبالريال بلا خطأ كسور", L.ledgerView(ledger).balance, 20.1);
}

title("فحص التحويل");
const ok = { amount: 10, fees: 0.5, transferred_at: "2026-12-24", bank_reference: "TRX-1" };
check("الصحيح يمرّ", L.payoutProblem(ok, 20100, "2026-12-25"), null);
check("ويمرّ بالمتبقي كله", L.payoutProblem({ ...ok, amount: 19.6 }, 20100, "2026-12-25"), null);
check("ولا يتجاوز المتبقي", L.payoutProblem({ ...ok, amount: 19.601 }, 20100, "2026-12-25")?.code, "PAYOUT_EXCEEDS_BALANCE");
check("ولا لنادٍ لا متبقي له", L.payoutProblem(ok, 0, "2026-12-25")?.code, "PAYOUT_EXCEEDS_BALANCE");
check("ولا صفر", L.payoutProblem({ ...ok, amount: 0, fees: 0 }, 20100, "2026-12-25")?.code, "AMOUNT_REQUIRED");
check("ولا سالب ولا أربع خانات", [L.payoutProblem({ ...ok, amount: -1 }, 20100)?.code, L.payoutProblem({ ...ok, amount: 1.0001 }, 20100)?.code],
    ["AMOUNT_INVALID", "AMOUNT_INVALID"]);
check("والمخصوم وحده يُسجَّل (عمولةٌ بلا تحويل)", L.payoutProblem({ ...ok, amount: 0, fees: 1 }, 20100, "2026-12-25"), null);
check("ولا تاريخ بعد اليوم", L.payoutProblem({ ...ok, transferred_at: "2026-12-26" }, 20100, "2026-12-25")?.code, "DATE_IN_FUTURE");
check("ولا تاريخ غير صحيح", ["2026-02-30", "24/12/2026", "", null].map((day) => L.payoutProblem({ ...ok, transferred_at: day }, 20100, "2026-12-25")?.code),
    Array(4).fill("DATE_INVALID"));
check("وما يُحفظ بثلاث خانات", L.payoutRecord({ ...ok, bank_reference: "  ", note: " شيك " }),
    { amount: "10.000", fees: "0.500", transferred_at: "2026-12-24", bank_reference: null, note: "شيك" });
check("والإلغاء بسبب", [L.cancelProblem(null, "x")?.code, L.cancelProblem({ status: "recorded" }, " ")?.code,
    L.cancelProblem({ status: "cancelled" }, "خطأ")?.code, L.cancelProblem({ status: "recorded" }, "رقمٌ خطأ")],
["PAYOUT_NOT_FOUND", "REASON_REQUIRED", "PAYOUT_CANCELLED", null]);

// ═══════════════════════ المخطط بحرّاسه ═══════════════════════
const BALANCES = `query ($mode: String) { clubBalances(mode: $mode) {
    mode totals { collected payments transferred fees balance review }
    clubs { id_club club_name ledger { collected payments balance review } } } }`;
const STATEMENT = `query ($id: ID, $mode: String) { clubStatement(id_club: $id, mode: $mode) {
    id_club club_name mode has_test ledger { collected payments transferred fees balance review }
    payments { id amount team_name label note claim_status counted attention attention_label gateway_txn_id }
    payouts { id amount fees transferred_at bank_reference attachment status cancel_reason created_by } } }`;
const ADD = `mutation ($content: clubPayoutInput!) { addClubPayout(content: $content) { status message } }`;
const CANCEL = `mutation ($id: ID!, $reason: String!) { cancelClubPayout(id: $id, reason: $reason) { status message } }`;

title("أرصدة الأندية: للسوبر أدمن وحده");
{
    const { data, error } = await as("owner", BALANCES, {});
    const view = data?.clubBalances;
    check("بلا خطأ", error, null);
    check("الحقيقي افتراضاً، والمجموع بلا التجريبي ولا ما يُنظر فيه", [view?.mode, view?.totals],
        ["live", { collected: 37.5, payments: 3, transferred: 1, fees: 0, balance: 36.5, review: 1 }]);
    check("كل نادٍ برصيده، الأكبر أولاً", view?.clubs.map((club) => [club.id_club, club.club_name, club.ledger.collected, club.ledger.payments, club.ledger.balance, club.ledger.review]),
        [[A, "نادي أ", 27.5, 2, 26.5, 1], [B, "نادي ب", 10, 1, 10, 0]]);
    const test = (await as("owner", BALANCES, { mode: "test" })).data?.clubBalances;
    check("والتجريبي وحده في وضعه", [test?.totals.collected, test?.clubs.map((club) => club.id_club)], [1, [A]]);
    check("ووضعٌ غير معروف يُرفض", (await as("owner", BALANCES, { mode: "real" })).error?.code, "MODE_INVALID");
    for (const who of ["manager-a", "helper-a", "coach-a1", "league-a", "stadium", "anonymous", "portal"]) {
        check(`ولا يقرؤها ${who}`, Boolean((await as(who, BALANCES, {})).error), true);
    }
}

title("كشف النادي");
{
    const mine = (await as("manager-a", STATEMENT, {})).data?.clubStatement;
    check("حساب النادي يقرأ كشف ناديه بلا أن يسمّيه", [mine?.id_club, mine?.club_name, mine?.mode, mine?.ledger.collected, mine?.ledger.balance],
        [A, "نادي أ", "live", 27.5, 26.5]);
    check("ويعرف أن له معاملةً تجريبية", mine?.has_test, true);
    check("ومدفوعاته بفرقها ونوعها وحال مطالبتها، والأحدث أولاً",
        mine?.payments.map((row) => [row.id, row.team_name, row.label, row.claim_status, row.counted]).sort(),
        [["tx-1", "الأول", "غرامة", "accepted", true], ["tx-3", "الثاني", "غرامة", "accepted", false], ["tx-4", "الثاني", "غرامة", "accepted", true]]);
    check("وما لم يُحتسب يقول لماذا", Boolean(mine?.payments.find((row) => row.id === "tx-3")?.attention_label), true);
    check("والمساعد في النادي يقرؤه أيضاً", (await as("helper-a", STATEMENT, {})).data?.clubStatement?.id_club, A);
    check("ولا يقرأ نادٍ كشف نادٍ آخر", (await as("manager-a", STATEMENT, { id: B })).error?.code, "FORBIDDEN");
    check("ولا الفريق", (await as("coach-a1", STATEMENT, {})).error?.code, "FORBIDDEN");
    check("ولا حساب نادٍ بلا نادٍ", (await as("lost-club", STATEMENT, {})).error?.code, "FORBIDDEN");
    check("والسوبر أدمن يسمّي النادي", (await as("owner", STATEMENT, {})).error?.code, "CLUB_REQUIRED");
    check("ويقرأ أي نادٍ", (await as("owner", STATEMENT, { id: B })).data?.clubStatement?.ledger.collected, 10);
    const test = (await as("manager-a", STATEMENT, { mode: "test" })).data?.clubStatement;
    check("والتجريبي وحده في وضعه", [test?.ledger.collected, test?.payments.map((row) => row.gateway_txn_id)], [1, ["4678339"]]);
    check("ونادٍ بلا تجريبي لا يُعرض له المفتاح", (await as("manager-b", STATEMENT, {})).data?.clubStatement?.has_test, false);
}

const payout = (over = {}) => ({ content: { id_club: A, amount: 20, fees: 0.5, transferred_at: today, bank_reference: "TRX-77", note: "تحويل ديسمبر", ...over } });

await door("addClubPayout: السوبر أدمن وحده", ADD, payout(), ["owner"]);
await door("cancelClubPayout: السوبر أدمن وحده", CANCEL, { id: "po-1", reason: "رقمٌ خطأ" }, ["owner"]);

title("تسجيل التحويل");
{
    // كل as() يبدأ العالم من جديد: التحويل وما بعده في عالمٍ واحد هنا.
    server.load(seed());
    const owner = { isAuth: true, user: { id: "u-owner", role: "1", id_person: "owner", email: "owner@x.test" } };
    const club = { isAuth: true, user: { id: "u-manager-a", role: "2", id_person: "manager-a" } };
    const ask = (context, source, variables) => server.ask(context, source, variables);

    const added = await ask(owner, ADD, payout());
    check("يُسجَّل، ويقول المتبقي", [added.error, added.data?.addClubPayout?.message], [null, "سُجّل التحويل — المتبقي للنادي 6.000 ر.ع"]);
    const [row] = written(added.writes, "ClubPayout.create");
    check("بمبلغه ومخصومه وتاريخه ووضعه ومسجّله", [row?.amount, row?.fees, row?.transferred_at, row?.mode, row?.status, row?.id_created_by],
        ["20.000", "0.500", today, "live", "recorded", "u-owner"]);
    const notice = server.rows("Notification").slice(-1)[0];
    check("ويُبلَّغ النادي بالمبلغ ورقم الحوالة", [notice?.id_club, /20\.000 ر\.ع/.test(notice?.body), /TRX-77/.test(notice?.body), /0\.500/.test(notice?.body)],
        [A, true, true, true]);

    check("ولا يتجاوز المتبقي", (await ask(owner, ADD, payout({ amount: 6.001, fees: 0 }))).error?.code, "PAYOUT_EXCEEDS_BALANCE");
    check("ولا لنادٍ غير موجود", (await ask(owner, ADD, payout({ id_club: "nowhere" }))).error?.code, "CLUB_NOT_FOUND");
    check("ولا بتاريخٍ بعد اليوم", (await ask(owner, ADD, payout({ amount: 1, fees: 0, transferred_at: "2999-01-01" }))).error?.code, "DATE_IN_FUTURE");

    const withFile = await ask(owner, ADD, payout({ amount: 2, fees: 0, attachment: await server.upload("حوالة.pdf", "PDF") }));
    check("وبصورة الحوالة", [withFile.error, Boolean(written(withFile.writes, "ClubPayout.create")[0]?.attachment)], [null, true]);
    check("وصيغةٌ غير الصورة وPDF تُرفض", (await ask(owner, ADD, payout({ amount: 1, fees: 0, attachment: await server.upload("x.html", "<script>") }))).error?.code,
        "ATTACHMENT_TYPE_UNSUPPORTED");

    const testAdd = await ask(owner, ADD, payout({ mode: "test", amount: 1, fees: 0 }));
    check("والتجريبي على معاملاته وحدها", testAdd.data?.addClubPayout?.message, "سُجّل التحويل — المتبقي للنادي 0.000 ر.ع");
    check("ولا يتجاوز رصيده", (await ask(owner, ADD, payout({ mode: "test", amount: 0.001, fees: 0 }))).error?.code, "PAYOUT_EXCEEDS_BALANCE");

    const seen = (await ask(club, STATEMENT, {})).data?.clubStatement;
    check("كشف النادي بعد التحويلين", [seen?.ledger.transferred, seen?.ledger.fees, seen?.ledger.balance], [23, 0.5, 4]);
    check("والنادي يرى أن إدارة المنصة سجّلت، لا بريدها", seen?.payouts.map((item) => item.created_by), ["إدارة المنصة", "إدارة المنصة", "إدارة المنصة"]);
    check("وصورة الحوالة برابطٍ موقّع", /^s\/\d+\//.test(seen?.payouts.find((item) => item.attachment)?.attachment || ""), true);
    const admin = (await ask(owner, STATEMENT, { id: A })).data?.clubStatement;
    check("والسوبر أدمن يرى من سجّل", admin?.payouts[0]?.created_by, "owner@x.test");

    const first = server.rows("ClubPayout").find((item) => item.amount === "20.000");
    check("الإلغاء بلا سبب يُرفض", (await ask(owner, CANCEL, { id: first.id, reason: " " })).error?.code, "REASON_REQUIRED");
    check("ولا يلغيه النادي", (await ask(club, CANCEL, { id: first.id, reason: "خطأ" })).error?.code, "FORBIDDEN");
    const cancelled = await ask(owner, CANCEL, { id: first.id, reason: "المبلغ خطأ" });
    check("ويُلغى بسببه، ويعود مبلغه إلى الرصيد", [cancelled.error, cancelled.data?.cancelClubPayout?.message],
        [null, "أُلغي التحويل — المتبقي للنادي 24.500 ر.ع"]);
    check("ويبقى في السجلّ ملغى بسببه", [first.status, first.cancel_reason, first.id_cancelled_by], ["cancelled", "المبلغ خطأ", "u-owner"]);
    check("ولا يُلغى مرتين", (await ask(owner, CANCEL, { id: first.id, reason: "ثانية" })).error?.code, "PAYOUT_CANCELLED");
    const after = (await ask(club, STATEMENT, {})).data?.clubStatement;
    check("والكشف يعرضه ملغى ولا يحسبه", [after?.ledger.transferred, after?.payouts.find((item) => item.id === first.id)?.status], [3, "cancelled"]);
}

// ═══════════════════════ ما يُحتسب (2026-12-29) ═══════════════════════
// رسوم الأندية إلى حساب المنصة (قرار صاحب المنصة)، وتحصيلات الفرق إلى حساب الفريق (شرط العميل 2026-12-24).
// فالرصيد ما وصل حساب المنصة لمطالبات النادي وحده.
title("ما في حساب المنصة لرسوم النادي وحده");
{
    check("حسابا المنصة", L.PLATFORM_ACCOUNT_IDS, ["paymob-test", "paymob-live"]);
    check("مالٌ في حساب المنصة لمطالبة: للنادي", L.isClubMoney({ id_account: "paymob-live", purpose: "claim" }), true);
    check("وإلى حساب نادٍ ربطه: قبضه النادي، لا يدخل", L.isClubMoney({ id_account: "6f1c0d2e-0000-5000-8000-000000000000", purpose: "claim" }), false);
    check("وتحصيل الفريق: لا يدخل أبداً — ولو حُمل على حساب المنصة", L.isClubMoney({ id_account: "paymob-live", purpose: "collection" }), false);

    const clubAccount = "a1b2c3d4-0000-5000-8000-0000000000aa";
    const extraTx = [
        // دفعتها الجهة إلى حساب النادي نفسه (ربط حسابات الأندية مفعّل): ليست في حساب المنصة.
        tx({ id: "tx-own", id_payment: "claim-1", amount: "50.000", amount_minor: 50000, id_account: clubAccount, gateway_txn_id: "9101" }),
        // تحصيل فريق إلى حساب الفريق.
        tx({ id: "tx-col", id_payment: "py-1", purpose: "collection", amount: "7.000", amount_minor: 7000, id_account: clubAccount, gateway_txn_id: "9102" }),
        // مسترجعةٌ من لوحة Paymob: لا تُحتسب، وتُنظر.
        tx({ id: "tx-rev", id_payment: "claim-1", amount: "3.000", amount_minor: 3000, attention: "reversed", gateway_txn_id: "9103" }),
    ];
    const base = seed();
    server.load({ ...base, PaymentTransaction: [...base.PaymentTransaction, ...extraTx] });
    const club = (await server.ask(world.context("owner"), BALANCES, {})).data?.clubBalances?.clubs.find((c) => c.id_club === A);
    check("نادي أ: المحصّل كما كان (27.5) — لا حساب النادي ولا التحصيل ولا المسترجعة — والمسترجعة تُنظر",
        [club?.ledger.collected, club?.ledger.payments, club?.ledger.balance, club?.ledger.review], [27.5, 2, 26.5, 2]);
    const statement = (await server.ask(world.context("manager-a"), STATEMENT, {})).data?.clubStatement;
    check("وكشفه لا يذكر ما دُفع إلى حسابه ولا التحصيل", statement?.payments.map((p) => p.id).filter((id) => ["tx-own", "tx-col"].includes(id)), []);

    // ومسترجعةٌ بعد أن احتُسبت: تنقص الرصيد، ولا يُسجَّل تحويلٌ أكبر من الباقي.
    server.load({ ...base, PaymentTransaction: base.PaymentTransaction.map((row) => (row.id === "tx-1" ? { ...row, attention: "reversed" } : row)) });
    const after = (await server.ask(world.context("owner"), BALANCES, {})).data?.clubBalances?.clubs.find((c) => c.id_club === A);
    check("استُرجعت 25.5 بعد احتسابها: المحصّل 2 والمتبقي 1", [after?.ledger.collected, after?.ledger.balance], [2, 1]);
    const r = await server.ask(world.context("owner"), ADD, { content: { id_club: A, amount: 5, transferred_at: today } });
    check("ولا يُسجَّل تحويلٌ أكبر من المتبقي بعد الاسترجاع", r.error?.code, "PAYOUT_EXCEEDS_BALANCE");
}

// مصدر الحساب payment_transactions.id_account — الحساب الذي بدأت عليه الدفعة — لا التوجيه الحالي ولا حالة
// مفتاح «ربط حسابات الأندية». فتبديل المفتاح بعد الدفع لا ينقل مالاً بين الرصيد وحساب النادي.
title("بحساب الدفعة وقت دفعها، لا بالتوجيه الحالي ولا بالمفتاح");
{
    const account = (id, mode, owner) => ({
        id, provider: "paymob", mode, ...owner, secret_key: encryptSecret(`omn_sk_${mode}_SECRET${id}SECRET`),
        public_key: `omn_pk_${mode}_PUBLIC${id}PUBLIC`, hmac_secret: encryptSecret(`HMAC${id}HMAC`), api_key: encryptSecret(`APIKEY${id}`),
        integration_card: "4097558", integration_omannet: null, active: true, suspended: false, last_test_ok: true, last_tested_at: new Date(),
    });
    const PLATFORM_LIVE = PA.platformAccountId("live");
    const CLUB_LIVE = PA.entityAccountId("club", A, "live");
    const accounts = [
        account(PLATFORM_LIVE, "live", { owner_type: "platform", id_club: null, id_team: null }),
        account(CLUB_LIVE, "live", PA.ownerColumns("club", A)),
    ];
    const base = seed();
    // دفعتان: الأولى إلى المنصة والمفتاح مطفأ، والثانية إلى حساب النادي والمفتاح مفعّل.
    const transactions = [
        ...base.PaymentTransaction,
        tx({ id: "tx-then-platform", id_payment: "claim-1", amount: "6.000", amount_minor: 6000, id_account: PLATFORM_LIVE, attention: "second_charge", gateway_txn_id: "9201" }),
        tx({ id: "tx-then-club", id_payment: "claim-1", amount: "8.000", amount_minor: 8000, id_account: CLUB_LIVE, attention: "second_charge", gateway_txn_id: "9202" }),
    ];
    const view = async (club) => {
        server.load({
            ...base, PaymentTransaction: transactions, PaymentGatewayAccount: accounts,
            PaymentSetting: [{ id: "default", club_accounts_enabled: club, team_accounts_enabled: false }],
        });
        const routed = (await PA.accountForClub(A))?.id;
        const ledger = (await server.ask(world.context("owner"), BALANCES, {})).data?.clubBalances?.clubs.find((c) => c.id_club === A)?.ledger;
        const seen = (await server.ask(world.context("manager-a"), STATEMENT, {})).data?.clubStatement?.payments.map((p) => p.id) || [];
        return { routed, ledger, platform: seen.includes("tx-then-platform"), club: seen.includes("tx-then-club") };
    };
    const off = await view(false), on = await view(true);
    check("التوجيه الحالي يتبدّل بالمفتاح: مطفأً إلى المنصة، ومفعّلاً إلى حساب النادي", [off.routed, on.routed], [PLATFORM_LIVE, CLUB_LIVE]);
    check("والرصيد لا يتبدّل: 27.5 + 6 ما دُفع إلى المنصة، ولا 8 حساب النادي — في الحالين",
        [off.ledger?.collected, on.ledger?.collected, off.ledger?.balance, on.ledger?.balance], [33.5, 33.5, 32.5, 32.5]);
    check("والكشف كذلك: ما دُفع إلى المنصة فيه، وما دُفع إلى حساب النادي ليس فيه — في الحالين",
        [off.platform, on.platform, off.club, on.club], [true, true, false, false]);
}

title("الترحيل");
{
    const sql = fs.readFileSync(new URL("../deploy/sql/2026-12-29_club_payouts.sql", import.meta.url), "utf8").replace(/^--.*$/gm, "");
    check("جدول التحويلات يُنشأ إن لم يوجد، بلا id_team، ولا صفّ يُكتب", [
        /CREATE TABLE IF NOT EXISTS club_payouts/.test(sql), /\bid_team\b/.test(sql), /\b(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql),
    ], [true, false, false]);
    check("والفهرس على ناديها إن لم يوجد، ولا يُعاد اسم فهرسٍ قائم بأعمدةٍ أخرى", [
        /INDEX_NAME = 'idx_payment_transactions_club'/.test(sql), /idx_payment_transactions_account/.test(sql),
    ], [true, false]);
    check("وملف 2026-12-25 الذي لم يُنشر لم يُنقل", fs.existsSync(new URL("../deploy/sql/2026-12-25_club_payouts.sql", import.meta.url)), false);
}

done();
