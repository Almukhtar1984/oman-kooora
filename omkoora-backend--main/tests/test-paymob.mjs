// الدفع الإلكتروني عبر Paymob — المرحلة الأولى (2026-12-21)، وحساب كل جهة (2026-12-27).
//
// المال الحقيقي يُدفع إلى حساب النادي الذي أصدر المطالبة، لا إلى حساب المنصة: فمسارات
// الوضع الحقيقي هنا على حساب «نادي الاختبار» نفسه (configure("live"))، ووضع المنصة
// الحقيقي مرفوض. وحساب المنصة التجريبي باقٍ لتجربة نادٍ بلا مال.
//
// القرارات المحضة، ثم المحلِّلات ومدخل الإشعار نفسها على مخزنٍ في الذاكرة (كما في
// test-team-certificates.mjs). وشبكة Paymob مستبدلة كلها: لا طلب يخرج، والمفاتيح مصنوعة.
//
//   node tests/test-paymob.mjs

import fs from "fs";
import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";

process.env.AI_ENC_KEY = "paymob-tests-only";
delete process.env.PUBLIC_API_URL;

const P = await import("../src/Helpers/paymob.mjs");
const fees = await import("../src/Helpers/clubFees.mjs");
const { canAdvance } = await import("../src/Helpers/requestFlow.mjs");
const { advanceFlow } = await import("../src/Helpers/requestFlowRunner.mjs");
const { resolvers } = await import("../src/Graphql/Resolvers/OnlinePayment.mjs");
const { resolvers: accountResolvers } = await import("../src/Graphql/Resolvers/PaymentAccount.mjs");
const { entityAccountId } = await import("../src/Helpers/paymentAccounts.mjs");
const { resolvers: feeResolvers } = await import("../src/Graphql/Resolvers/ClubFees.mjs");
const { mountPaymobWebhook } = await import("../src/Helpers/paymobWebhook.mjs");
const { inquire } = await import("../src/Helpers/onlinePayments.mjs");
const { moduleOfMutation } = await import("../src/Helpers/clubModules.mjs");
const { default: logger } = await import("../src/Config/logger.mjs");
const M = await import("../src/Models/index.mjs");
const { default: DB } = await import("../src/Config/DBContact.mjs");

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const codeOf = async (fn) => {
    try { await fn(); return "OK"; } catch (error) { return error?.extensions?.code || error?.code || error?.message; }
};
const tick = () => new Promise((resolve) => setImmediate(resolve));

// السجلّ يُلتقط ولا يُكتب: نفحص أن لا مفتاح فيه.
const logged = [];
for (const level of ["info", "warn", "error"]) logger[level] = (message) => { logged.push(String(message)); };
const quiet = console.error;
console.error = (...args) => { if (!String(args[0]).includes("CreateDirectNotification")) quiet(...args); };

// ═══════════════════════ القرارات المحضة ═══════════════════════

// ── المبلغ: الريال ألف بيسة ──
check("وحدة المبلغ: ألف", P.OMR_MINOR_UNITS, 1000);
check("التحويل إلى بيسة", [25, 25.5, "10.00", 0.1, 19.99, 1234.56].map(P.toMinorUnits), [25000, 25500, 10000, 100, 19990, 1234560]);
check("وما ليس مبلغاً null", [0, -5, null, "", "abc", undefined, NaN].map(P.toMinorUnits), Array(7).fill(null));

// ── التوقيع ──
const SAMPLE = {
    amount_cents: 100000, created_at: "2024-06-13T11:33:44.592345", currency: "EGP", error_occured: false,
    has_parent_transaction: false, id: 192036465, integration_id: 4097558, is_3d_secure: true, is_auth: false,
    is_capture: false, is_refunded: false, is_standalone_payment: true, is_voided: false, order: { id: 217503754 },
    owner: 302852, pending: false, source_data: { pan: "2346", sub_type: "MasterCard", type: "card" }, success: true,
};
check("نص التوقيع هو مثال توثيق Paymob حرفاً بحرف", P.hmacText(SAMPLE),
    "1000002024-06-13T11:33:44.592345EGPfalsefalse1920364654097558truefalsefalsefalsetruefalse217503754302852false2346MasterCardcardtrue");
const sampleHmac = P.signHmac(SAMPLE, "s3cret");
check("SHA-512 بالست عشري", /^[0-9a-f]{128}$/.test(sampleHmac), true);
check("الصحيح يُقبل", P.verifyHmac(SAMPLE, sampleHmac, "s3cret"), true);
check("وبسرٍّ آخر يُرفض", P.verifyHmac(SAMPLE, sampleHmac, "other"), false);
check("والمبلغ المعدّل يُرفض", P.verifyHmac({ ...SAMPLE, amount_cents: 1 }, sampleHmac, "s3cret"), false);
check("والنتيجة المعدّلة تُرفض", P.verifyHmac({ ...SAMPLE, success: false }, sampleHmac, "s3cret"), false);
check("والناقص والفارغ وغير النص يُرفض بلا رمي", ["", "abc", null, undefined, 5].map((h) => P.verifyHmac(SAMPLE, h, "s3cret")), Array(5).fill(false));
check("وبلا سرٍّ محفوظ لا يصحّ شيء", P.verifyHmac(SAMPLE, P.signHmac(SAMPLE, ""), ""), false);

// ── قراءة العملية ──
check("النجاح مالٌ قُبض", P.transactionOutcome(SAMPLE), "success");
check("والحجز ليس قبضاً", P.transactionOutcome({ ...SAMPLE, is_auth: true }), "other");
check("والملغاة والمسترجعة ليستا سداداً", [P.transactionOutcome({ ...SAMPLE, is_voided: true }), P.transactionOutcome({ ...SAMPLE, is_refunded: true })], ["reversed", "reversed"]);
check("والمعلّقة معلّقة وإن قالت نجاحاً", P.transactionOutcome({ ...SAMPLE, pending: true }), "pending");
check("والفشل فشل", P.transactionOutcome({ ...SAMPLE, success: false }), "failure");
check("ونجاحٌ مكتوبٌ نصاً لا يُصدَّق", P.transactionOutcome({ ...SAMPLE, success: "true" }), "other");

// ── المفاتيح ──
check("السري في خانته", P.keyProblem("secret_key", "omn_sk_test_0123456789", "test"), null);
check("والعام في خانته", P.keyProblem("public_key", "omn_pk_live_0123456789", "live"), null);
check("والسري في خانة العام يُرفض (العام يخرج إلى المتصفح)", Boolean(P.keyProblem("public_key", "omn_sk_test_0123456789", "test")), true);
check("ومفتاح وضعٍ آخر يُرفض", Boolean(P.keyProblem("secret_key", "omn_sk_live_0123456789", "test")), true);
check("ومفتاح بلدٍ آخر يُرفض", Boolean(P.keyProblem("secret_key", "egy_sk_test_0123456789", "test")), true);
check("وما لا يشبه مفتاحاً يُرفض", Boolean(P.keyProblem("public_key", "hello", "test")), true);
check("وسرّ HMAC لا يكون مفتاحاً سرياً", [P.keyProblem("hmac_secret", "ABCDEF0123456789", "test"), Boolean(P.keyProblem("hmac_secret", "omn_sk_test_0123", "test"))], [null, true]);
check("رقم التكامل أرقام", [P.normalizeIntegrationId(" 4097558 "), P.normalizeIntegrationId(""), P.normalizeIntegrationId("12a")], ["4097558", null, undefined]);

// ── الطريق: البوابة تملك انتقال السداد وحده ──
const awaiting = { stage: "awaiting_payment", request_type: "loan" };
check("إشعار البوابة ينقل إلى المراجعة", canAdvance(awaiting, { to: "paid_review", by: "system", viaGateway: true }).ok, true);
check("والنظام بلا بوابة لا ينقل", canAdvance(awaiting, { to: "paid_review", by: "system" }).ok, false);
check("والفريق لا يدّعي البوابة", canAdvance(awaiting, { to: "paid_review", by: "team", viaGateway: true }).code, "RECEIPT_REQUIRED");
check("والبوابة لا تعتمد نهائياً", canAdvance({ stage: "paid_review", request_type: "loan" }, { to: "approved", by: "system", viaGateway: true }).ok, false);
check("ولا ترفض ولا تلغي", ["rejected_final", "cancelled"].map((to) => canAdvance(awaiting, { to, by: "system", viaGateway: true, reason: "x" }).ok), [false, false]);
check("والإيصال كما كان", canAdvance(awaiting, { to: "paid_review", by: "team", viaReceipt: true }).ok, true);

// ═══════════════════════ مخزنٌ في الذاكرة ═══════════════════════

const matches = (row, where = {}) => Object.entries(where).every(([key, value]) => {
    if (Array.isArray(value)) return value.map(String).includes(String(row[key]));
    return String(row[key] ?? null) === String(value ?? null);
});
let seq = 0;
const table = (name, { unique = [] } = {}) => {
    const rows = [];
    const guard = (row, values) => {
        for (const key of unique) {
            if (values[key] && rows.some((other) => other !== row && other[key] === values[key])) {
                throw Object.assign(new Error(`duplicate ${key}`), { name: "SequelizeUniqueConstraintError" });
            }
        }
    };
    const wrap = (row) => Object.defineProperties(row, {
        get: { value: () => ({ ...row }) },
        update: { value: async (values) => { guard(row, values); Object.assign(row, values); return row; } },
    });
    const find = (where, paranoid = true) => rows.filter((row) => !(paranoid && row.deletedAt) && matches(row, where));
    return {
        rows, wrap,
        add: (data) => { guard(null, data); const row = wrap({ id: `${name}-${++seq}`, createdAt: new Date(Date.now() + seq), ...data }); rows.push(row); return row; },
        findAll: async ({ where } = {}) => find(where),
        findOne: async ({ where } = {}) => find(where).slice(-1)[0] || null,
        findByPk: async (id, { paranoid = true } = {}) => find({ id }, paranoid)[0] || null,
        update: async (values, { where } = {}) => { const hit = find(where); hit.forEach((row) => Object.assign(row, values)); return [hit.length]; },
    };
};
const T = {
    accounts: table("acc"), txs: table("tx", { unique: ["special_reference", "gateway_order_id", "gateway_txn_id"] }),
    gwEvents: table("gw"), claims: table("claim"), flows: table("flow"), flowEvents: table("fe"), clubs: table("club"), teams: table("team"),
    settings: table("set"),
};
const bind = (Model, t) => Object.assign(Model, {
    findAll: t.findAll, findOne: t.findOne, findByPk: t.findByPk, update: t.update, create: async (data) => t.add(data),
});
bind(M.PaymentGatewayAccount, T.accounts); bind(M.PaymentTransaction, T.txs); bind(M.PaymentGatewayEvent, T.gwEvents);
bind(M.RequestPayment, T.claims); bind(M.RequestFlow, T.flows); bind(M.RequestFlowEvent, T.flowEvents);
bind(M.Club, T.clubs); bind(M.Team, T.teams); bind(M.PaymentSetting, T.settings);
let locks = 0;
for (const [Model, t] of [[M.PaymentTransaction, T.txs], [M.RequestPayment, T.claims]]) {
    Model.findOne = async (options = {}) => { if (options.lock) locks++; return t.findOne(options); };
    Model.findByPk = async (id, options = {}) => { if (options.lock) locks++; return t.findByPk(id, options); };
}
let notices = [];
M.Notification.create = async (data) => { notices.push(data); return data; };
M.ActionLog.create = async (data) => data;
M.User.findByPk = async (id) => ({ id, email: "team@example.com" });
M.Players.update = async () => [1];
M.Transfer.update = async () => [1];
M.ClubManagement.findOne = async ({ where }) => ({ "p-club": { id_club: "club-a", role: "1" } }[where.id_person] || null);
M.Members.findOne = async ({ where }) => ({ "p-t1": { id_team: "t1" }, "p-t2": { id_team: "t2" }, "p-t9": { id_team: "t9" } }[where.id_person] || null);
M.User.findAll = async () => [{ id: "u-super" }];

// المعاملة: ما كُتب فيها يُمحى إن رمت. والمتزامنتان تمرّان واحدةً بعد الأخرى، كقفل الصفّ.
let queue = Promise.resolve();
DB.transaction = (work) => {
    const run = queue.then(async () => {
        const before = Object.values(T).map((t) => t.rows.map((row) => [row, { ...row }]));
        try {
            return await work({ LOCK: { UPDATE: "UPDATE" } });
        } catch (error) {
            Object.values(T).forEach((t, i) => {
                t.rows.length = 0;
                before[i].forEach(([row, values]) => {
                    Object.keys(row).forEach((key) => { if (!(key in values)) delete row[key]; });
                    t.rows.push(Object.assign(row, values));
                });
            });
            throw error;
        }
    });
    queue = run.catch(() => {});
    return run;
};

// ── شبكة Paymob ──
let calls = [], gateway = {};
let nextOrder = 900100;
globalThis.fetch = async (url, options = {}) => {
    const { pathname } = new URL(url);
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, pathname, method: options.method, headers: options.headers, body });
    const reply = (status, data) => new Response(JSON.stringify(data), { status });
    const custom = gateway[pathname];
    if (custom) { const [status, data] = await custom(body, options); return reply(status, data); }
    if (pathname === "/v1/intention/") {
        if (!body.amount) return reply(400, { amount: ["This field is required."] });
        nextOrder += 1;
        return reply(201, { id: "pi_test_1", intention_order_id: nextOrder, client_secret: `omn_csk_test_${nextOrder}`, status: "intended" });
    }
    if (pathname === "/api/auth/tokens") return reply(201, { token: "auth-token" });
    return reply(404, { detail: "not found" });
};

const KEYS = {
    secret_key: "omn_sk_test_SECRETSECRET1111", public_key: "omn_pk_test_PUBLICPUBLIC2222",
    hmac_secret: "HMACHMACHMACHMAC3333", api_key: "APIKEYAPIKEYAPIKEY4444",
};
const ctx = (user) => ({ isAuth: true, user, origin: undefined });
const superAdmin = () => ctx({ id: "u-super", role: "1" });
const club = () => ctx({ id: "u-club", id_person: "p-club", role: "2" });
const team1 = () => ctx({ id: "u-t1", id_person: "p-t1", role: "3" });
const team2 = () => ctx({ id: "u-t2", id_person: "p-t2", role: "3" });
const team9 = () => ctx({ id: "u-t9", id_person: "p-t9", role: "3" });
const Q = resolvers.Query, W = resolvers.Mutation, F = feeResolvers.Mutation, E = accountResolvers.Mutation;
const CLUB_LIVE = entityAccountId("club", "club-a", "live");

const reset = () => {
    for (const t of Object.values(T)) t.rows.length = 0;
    notices = []; calls = []; gateway = {}; locks = 0;
    T.clubs.add({ id: "club-a", name: "نادي الاختبار", disabled_modules: null });
    T.clubs.add({ id: "club-b", name: "نادٍ آخر", disabled_modules: null });
    T.teams.add({ id: "t1", id_club: "club-a", name: "فريق النجوم", phone: "90000000" });
    T.teams.add({ id: "t2", id_club: "club-a", name: "فريق الأمل" });
    T.teams.add({ id: "t9", id_club: "club-b", name: "فريق بعيد" });
    // «live» هنا حساب «نادي الاختبار» نفسه (2026-12-27): وراء مفتاح «ربط حسابات الأندية» منذ
    // 2026-12-29، فهو مفعّل في هذا العالم. والمطفأ (الافتراضي) في test-platform-collects.mjs.
    T.settings.add({ id: "default", club_accounts_enabled: true, team_accounts_enabled: false });
};
const LIVE_KEYS = { ...KEYS, secret_key: "omn_sk_live_SECRETSECRET5555", public_key: "omn_pk_live_PUBLICPUBLIC6666" };
// "test": حساب المنصة التجريبي (السوبر أدمن). "live": حساب «نادي الاختبار» الحقيقي، يربطه مديره.
const configure = async (mode = "test", { active = true, ...over } = {}) => {
    if (mode === "live") {
        await E.saveMyPaymentAccount({}, { content: { mode, ...LIVE_KEYS, integration_card: "4097558", ...over } }, club());
        if (active) {
            await E.testMyPaymentAccount({}, { mode }, club());
            await E.setMyPaymentAccountActive({}, { mode, active: true }, club());
        }
        return;
    }
    await W.savePaymentGateway({}, { content: { mode, ...KEYS, integration_card: "4097558", ...over } }, superAdmin());
    if (active) await W.setPaymentGatewayActive({}, { mode, active: true }, superAdmin());
};
const addClaim = (over = {}) => T.claims.add({
    fee_type: "loan", amount: "25.50", status: "waiting", id_club: "club-a", id_team: "t1", entity_type: null, entity_id: null,
    reference_number: null, receipt: null, note: null, decision_note: null, payment_method: null, gateway_txn_id: null, ...over,
});
const onRoad = (over = {}) => {
    const claim = addClaim({ entity_type: "transfer", entity_id: "tr-1", ...over });
    const flow = T.flows.add({ request_type: "loan", entity_type: "transfer", entity_id: "tr-1", stage: "awaiting_payment", id_club: "club-a", id_team: "t1", id_payment: claim.id, fee_waived: false });
    return { claim, flow };
};

// ── الإشعار: خادم express حقيقي على هذا الجهاز بالمدخل نفسه الذي يركّبه app.mjs ──
const app = express();
mountPaymobWebhook(app);
app.use((req, res) => res.status(418).json({ error: "behind the login middleware" }));
const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const post = (body, query = "", route = "/webhooks/paymob") => new Promise((resolve, reject) => {
    const data = typeof body === "string" ? body : JSON.stringify(body);
    const req = http.request({
        port: server.address().port, host: "127.0.0.1", path: `${route}${query}`, method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) },
    }, (res) => { res.resume(); res.on("end", () => resolve(res.statusCode)); });
    req.on("error", reject);
    req.end(data);
});
let nextTxn = 5000;
const eventFor = (tx, over = {}) => ({
    ...SAMPLE, id: ++nextTxn, amount_cents: tx.amount_minor, currency: "OMR",
    order: { id: Number(tx.gateway_order_id), merchant_order_id: tx.special_reference }, data: { message: "Approved" }, ...over,
});
// إشعار حساب النادي على رابطه هو (/webhooks/paymob/<رقمه>)، وحساب المنصة على الرابط الأول.
let route = "/webhooks/paymob";
const send = async (obj, { secret = KEYS.hmac_secret, hmac = P.signHmac(obj, secret), to = route } = {}) => {
    const status = await post({ type: "TRANSACTION", obj }, `?hmac=${hmac}`, to);
    await tick();
    return status;
};
const txOf = (claim) => T.txs.rows.filter((tx) => tx.id_payment === claim.id).slice(-1)[0];
const start = (claim, context = team1()) => W.startOnlinePayment({}, { idPayment: claim.id }, context);

// ═══════════════════════ إعدادات السوبر أدمن ═══════════════════════

reset();
check("بلا حساب لا زرّ للفريق", await Q.onlinePaymentAvailable({}, {}, team1()), false);
let claim = addClaim();
check("ولا دفع", await codeOf(() => start(claim)), "ONLINE_PAYMENT_OFF");
for (const [who, context] of [["النادي", club()], ["الفريق", team1()], ["الزائر", { isAuth: false }]]) {
    check(`${who} لا يقرأ الإعدادات ولا يكتبها ولا يفعّلها ولا يختبرها`, [
        await codeOf(() => Q.paymentGateway({}, {}, context)),
        await codeOf(() => W.savePaymentGateway({}, { content: { mode: "test", secret_key: KEYS.secret_key } }, context)),
        await codeOf(() => W.setPaymentGatewayActive({}, { mode: "test", active: true }, context)),
        await codeOf(() => W.testPaymentGateway({}, { mode: "test" }, context)),
    ], Array(4).fill(context.isAuth ? "FORBIDDEN" : "AUTH_REQUIRED"));
}
check("ولم يُكتب شيء", T.accounts.rows.length, 0);
check("تفعيل حسابٍ ناقص يُرفض", await codeOf(() => W.setPaymentGatewayActive({}, { mode: "test", active: true }, superAdmin())), "ACCOUNT_INCOMPLETE");

await configure("test", { active: false });
const stored = T.accounts.rows[0];
check("المفاتيح مشفّرة في القاعدة", ["secret_key", "hmac_secret", "api_key"].map((f) => stored[f].startsWith("v1:") && !stored[f].includes(KEYS[f])), [true, true, true]);
const view = await Q.paymentGateway({}, {}, superAdmin());
check("القراءة: محفوظٌ أم لا، وآخر أربعة", ["secret_key", "public_key", "hmac_secret", "api_key"].map((f) => view.accounts[0][f]),
    ["1111", "2222", "3333", "4444"].map((last4) => ({ stored: true, last4 })));
check("ولا يعود مفتاحٌ كامل ولا نصّه المشفّر", [...Object.values(KEYS), stored.secret_key, stored.hmac_secret].some((k) => JSON.stringify(view).includes(k)), false);
check("والوضع الحقيقي فارغ وما ينقصه مسمّى", [view.accounts[1].mode, view.accounts[1].missing.length], ["live", 4]);
check("رابطا التسجيل في Paymob", [view.webhook_url, view.redirection_url], ["https://api.omkooora.com/webhooks/paymob", "https://team.omkooora.com/payment/result"]);
check("محفوظٌ غير مفعّل: لا زرّ", await Q.onlinePaymentAvailable({}, {}, team1()), false);

const oldSecret = stored.secret_key;
await W.savePaymentGateway({}, { content: { mode: "test", integration_omannet: "777" } }, superAdmin());
check("ما لم يُرسل يبقى", [stored.secret_key === oldSecret, stored.integration_card, stored.integration_omannet], [true, "4097558", "777"]);
check("والسري في خانة العام يُرفض ولا يُحفظ", [
    await codeOf(() => W.savePaymentGateway({}, { content: { mode: "test", public_key: KEYS.secret_key } }, superAdmin())), stored.public_key,
], ["KEY_INVALID", KEYS.public_key]);
await W.setPaymentGatewayActive({}, { mode: "test", active: true }, superAdmin());
check("التفعيل يُظهر الزرّ للفريق", await Q.onlinePaymentAvailable({}, {}, team1()), true);
check("ولا يُظهره للنادي", await Q.onlinePaymentAvailable({}, {}, club()), false);
check("والمفعّل لا يُترك ناقصاً", await codeOf(() => W.savePaymentGateway({}, { content: { mode: "test", integration_card: "", integration_omannet: "" } }, superAdmin())), "ACCOUNT_INCOMPLETE");
// الوضع الحقيقي لحساب المنصة (2026-12-29، كان موقوفاً دائماً منذ 2026-12-27): تُحفظ مفاتيحه، ولا يُفعَّل
// بلا اختبارٍ ناجح منذ آخر حفظ — ولا شيء يفعّله غير السوبر أدمن (test-platform-collects.mjs).
check("حساب المنصة الحقيقي: تُحفظ مفاتيحه، ولا يُفعَّل بلا اختبارٍ ناجح", [
    await codeOf(() => W.savePaymentGateway({}, { content: { mode: "live", ...LIVE_KEYS, integration_card: "1" } }, superAdmin())),
    await codeOf(() => W.setPaymentGatewayActive({}, { mode: "live", active: true }, superAdmin())),
    T.accounts.rows.filter((a) => a.mode === "live").map((a) => Boolean(a.active)),
], ["OK", "TEST_REQUIRED", [false]]);
check("والصفحة لم تعد تقول إنه موقوفٌ دائماً", (await Q.paymentGateway({}, {}, superAdmin())).platform_live_off, false);
await W.setPaymentGatewayActive({}, { mode: "test", active: false }, superAdmin());
check("والإيقاف يُخفي الزرّ", await Q.onlinePaymentAvailable({}, {}, team1()), false);

// حصر التجربة بنادٍ واحد
reset();
await configure("test", { id_club: "club-b" });
check("الوضع المحصور بنادٍ لا يظهر لفرق غيره", [await Q.onlinePaymentAvailable({}, {}, team1()), await Q.onlinePaymentAvailable({}, {}, team9())], [false, true]);
check("ولا يُدفع به من غيره", await codeOf(() => start(addClaim())), "ONLINE_PAYMENT_OFF");

// اختبار الاتصال
reset();
await configure("test", { active: false });
calls = [];
check("اختبار الاتصال ينجح", (await W.testPaymentGateway({}, { mode: "test" }, superAdmin())).ok, true);
check("بطلبٍ فارغ لا يُنشئ شيئاً", [calls[0].pathname, calls[0].body, calls.map((c) => c.pathname).includes("/api/auth/tokens")], ["/v1/intention/", {}, true]);
gateway["/v1/intention/"] = () => [401, { detail: "Invalid token." }];
check("والمفتاح المرفوض يُقال", (await W.testPaymentGateway({}, { mode: "test" }, superAdmin())).ok, false);
gateway["/v1/intention/"] = () => { throw new TypeError("network down"); };
check("وانقطاع الشبكة لا يُقال عنه نجاح", (await W.testPaymentGateway({}, { mode: "test" }, superAdmin())).ok, false);

// ═══════════════════════ «ادفع إلكترونياً» ═══════════════════════

reset();
await configure("live", { integration_omannet: "777" });
route = `/webhooks/paymob/${CLUB_LIVE}`;
claim = addClaim();
calls = [];
const opened = await start(claim);
const tx = txOf(claim);
check("رابط صفحة الدفع عند Paymob عُمان", opened.checkout_url, `https://om.checkout.paymob.com/?publicKey=omn_pk_live_PUBLICPUBLIC6666&clientSecret=omn_csk_test_${tx.gateway_order_id}`);
check("ولا يخرج فيه المفتاح السري", JSON.stringify(opened).includes("sk_live"), false);
check("طلب الدفع إلى عُمان بالمفتاح السري", [calls[0].url, calls[0].method, calls[0].headers.Authorization], ["https://oman.paymob.com/v1/intention/", "POST", "Token omn_sk_live_SECRETSECRET5555"]);
check("وجسمه", calls[0].body, {
    amount: 25500, currency: "OMR", payment_methods: [4097558, 777],
    items: [{ name: "رسوم إعارة لاعب", amount: 25500, quantity: 1 }],
    billing_data: { first_name: "فريق النجوم", last_name: "نادي الاختبار", email: "team@example.com", phone_number: "90000000", country: "OMN" },
    special_reference: tx.special_reference, expiration: 3600,
    notification_url: `https://api.omkooora.com/webhooks/paymob/${CLUB_LIVE}`,
    redirection_url: `https://team.omkooora.com/payment/result/${tx.id}`,
});
check("والمعاملة معلّقة برقمنا ورقم طلب Paymob", [tx.status, tx.special_reference, Boolean(tx.gateway_order_id), tx.amount_minor, tx.mode], ["pending", `omk-${tx.id}`, true, 25500, "live"]);
check("وعلى حساب النادي الذي أصدرها، لا حساب المنصة", tx.id_account, CLUB_LIVE);
check("والمطالبة لم تتغيّر", [claim.status, claim.payment_method], ["waiting", null]);

check("مطالبة فريقٍ آخر", await codeOf(() => start(claim, team2())), "FORBIDDEN_PAYMENT");
check("والنادي لا يدفع", await codeOf(() => start(claim, club())), "FORBIDDEN_PAYMENT");
check("ولا السوبر أدمن", await codeOf(() => start(claim, superAdmin())), "FORBIDDEN_PAYMENT");
check("ومطالبةٌ لا وجود لها", await codeOf(() => start({ id: "nope" })), "PAYMENT_NOT_FOUND");
for (const status of ["submitted", "accepted"]) {
    check(`ومطالبةٌ ${status}`, await codeOf(() => start(addClaim({ status }))), "PAYMENT_NOT_WAITING");
}
check("ومطالبةٌ بلا مبلغ", await codeOf(() => start(addClaim({ amount: 0 }))), "AMOUNT_INVALID");
check("ولا معاملةَ لما رُفض", T.txs.rows.length, 1);

// الغرامة اسمها «غرامة» لا «رسوم غرامة» (main، 2026-12-22).
calls = [];
const fine = addClaim({ fee_type: "fine", amount: 10, note: "تأخر عن موعد" });
await start(fine);
check("والغرامة تُدفع باسمها", [calls[0].body.items[0].name, calls[0].body.amount], ["غرامة", 10000]);
check("وتُقرأ نتيجتها باسمها", (await Q.onlinePayment({}, { ref: txOf(fine).id }, team1())).label, "غرامة");

gateway["/v1/intention/"] = () => [500, { detail: "boom" }];
const broken = addClaim();
check("وتعثّر Paymob يُقال ولا تتأثر المطالبة", [await codeOf(() => start(broken)), broken.status, txOf(broken).status], ["GATEWAY_UNAVAILABLE", "waiting", "failed"]);
gateway["/v1/intention/"] = () => [201, { client_secret: "cs" }];
check("وردٌّ بلا رقم طلب لا يُفتح به دفع", await codeOf(() => start(addClaim())), "GATEWAY_UNAVAILABLE");

// ═══════════════════════ الإشعار ═══════════════════════

reset();
await configure("live");
const road = onRoad();
await start(road.claim);
let t = txOf(road.claim);

const good = eventFor(t);
check("توقيعٌ خاطئ: 401", await send(good, { secret: "wrong" }), 401);
check("وبلا توقيع: 401", await post({ type: "TRANSACTION", obj: good }), 401);
const signature = P.signHmac(good, KEYS.hmac_secret);
check("ومبلغٌ عُبث به بعد التوقيع: 401", await send({ ...good, amount_cents: 1 }, { hmac: signature }), 401);
check("ولم يتغيّر شيء", [t.status, road.claim.status, road.flow.stage], ["pending", "waiting", "awaiting_payment"]);
check("والثلاثة في السجلّ غيرَ موثوقة", T.gwEvents.rows.map((e) => e.verified), [false, false, false]);
check("وجسمٌ ليس JSON: 400", await post("{oops"), 400);
check("وجسمٌ بلا عملية: 400", await post({ type: "TRANSACTION" }), 400);

notices = [];
check("مبلغٌ موقّع لا يطابق ما طُلب: يُستلم ولا يُحتسب", [await send(eventFor(t, { amount_cents: 2550 })), t.status, t.attention, road.claim.status], [200, "pending", "amount_mismatch", "waiting"]);
check("وعملةٌ أخرى كذلك", [await send(eventFor(t, { currency: "EGP" })), t.attention, road.claim.status], [200, "currency_mismatch", "waiting"]);
check("ورقمٌ ليس رقمنا كذلك", [await send(eventFor(t, { order: { id: Number(t.gateway_order_id), merchant_order_id: "omk-else" } })), t.attention, road.claim.status], [200, "reference_mismatch", "waiting"]);
check("وطلبٌ لا نعرفه: 200 بلا أثر", [await send(eventFor(t, { order: { id: 1, merchant_order_id: "x" } })), road.claim.status], [200, "waiting"]);

// محاولةٌ فاشلة، ثم أخرى ناجحة في صفحة الدفع نفسها.
check("الفشل: المعاملة فاشلة والمطالبة تنتظر", [await send(eventFor(t, { success: false, data: { message: "Declined" } })), t.status, t.failure_reason, road.claim.status, road.flow.stage], [200, "failed", "Declined", "waiting", "awaiting_payment"]);
check("بلا إشعارٍ للنادي", notices.length, 0);

locks = 0;
check("النجاح: 200", await send(good), 200);
check("المعاملة مدفوعة برقم العملية", [t.status, t.gateway_txn_id, Boolean(t.paid_at), t.attention, t.failure_reason], ["paid", String(good.id), true, null, null]);
check("بقفل صفّي المعاملة والمطالبة", locks, 2);
check("والمطالبة بانتظار اعتماد النادي، مدفوعةً إلكترونياً", [road.claim.status, road.claim.payment_method, road.claim.gateway_txn_id, road.claim.reference_number, Boolean(road.claim.paid_at)],
    ["submitted", "online", String(good.id), String(good.id), true]);
check("والطلب في «تم السداد — بانتظار مراجعة النادي»، لا معتمد", road.flow.stage, "paid_review");
check("وحدثه من النظام", T.flowEvents.rows.map((e) => [e.stage, e.actor, e.id_user]), [["paid_review", "system", null]]);
check("وأُبلغ النادي بالدفعة ورقمها", notices.filter((n) => n.id_club === "club-a" && n.body.includes(String(good.id))).length, 1);
check("والنصّ كما وصل محفوظ", JSON.parse(T.gwEvents.rows.slice(-1)[0].payload).obj.id, good.id);

const frozen = JSON.stringify([t, road.claim, road.flow, T.flowEvents.rows, notices.length]);
check("الإشعار المكرر: 200", await send(good), 200);
check("ولا أثر له", JSON.stringify([t, road.claim, road.flow, T.flowEvents.rows, notices.length]), frozen);
await Promise.all([send(good), send(good), send(good)]);
check("ولا لثلاثةٍ متزامنة", JSON.stringify([t, road.claim, road.flow, T.flowEvents.rows, notices.length]), frozen);
await send(eventFor(t, { success: false }));
check("وفشلٌ متأخر لا يُسقط المدفوع", [t.status, road.claim.status], ["paid", "submitted"]);

// رابط العودة موقّعٌ بالحقول نفسها: إعادة إرساله على مطالبةٍ أخرى بالمبلغ نفسه لا تدفعها.
const victim = addClaim();
await start(victim);
const v = txOf(victim);
const replay = { ...good, order: { ...good.order, merchant_order_id: v.special_reference } };
check("توقيعٌ صحيح برقم مطالبةٍ أخرى لا يدفعها", [await send(replay, { hmac: signature }), v.status, victim.status], [200, "pending", "waiting"]);

// طلبٌ دُفع ولم ينتقل على مساره (انقطع الخادم بينهما): الإعادة تُكمله.
road.flow.stage = "awaiting_payment";
await send(good);
check("إعادةٌ في اللحظة نفسها لا تزاحم الأول", road.flow.stage, "awaiting_payment");
t.paid_at = new Date(Date.now() - 120000);
await send(good);
check("وبعد دقيقة تُكمل مساراً توقّف", road.flow.stage, "paid_review");

// رابط العودة قد يسبق الإشعار: توقيعٌ صحيح لعمليةٍ لم تُحتسب بعد لا يدفع غير مطالبتها.
const [mine, other] = [addClaim(), addClaim()];
await start(mine); await start(other);
const own = eventFor(txOf(mine));
const forged = { ...own, order: { ...own.order, merchant_order_id: txOf(other).special_reference } };
await send(forged, { hmac: P.signHmac(own, KEYS.hmac_secret) });
check("ولا يُحوَّل توقيعُ دفعةٍ إلى مطالبةٍ أخرى قبل أن تُحتسب", [mine.status, other.status, txOf(other).status], ["waiting", "waiting", "pending"]);
await send(own);
check("ودفعتها تُحتسب لها بعد ذلك", [mine.status, other.status], ["submitted", "waiting"]);

// أول وصولٍ مكررٌ في اللحظة نفسها: حدثٌ واحد في الخط وإشعارٌ واحد بالدفعة.
const burst = onRoad({ entity_id: "tr-2" });
burst.flow.entity_id = "tr-2";
await start(burst.claim);
const burstEvent = eventFor(txOf(burst.claim));
const eventsBefore = T.flowEvents.rows.length;
notices = [];
await Promise.all([1, 2, 3, 4, 5].map(() => send(burstEvent)));
check("خمسةٌ معاً: سدادٌ واحد وحدثٌ واحد وإشعارٌ واحد برقمها",
    [burst.claim.status, burst.flow.stage, T.flowEvents.rows.length - eventsBefore, notices.filter((n) => n.body.includes(String(burstEvent.id))).length],
    ["submitted", "paid_review", 1, 1]);

// ── النادي يؤكّد كما يؤكّد الإيصال، ولا يردّ ما دُفع ──
check("ردّ الإيصال لا يعيد المدفوع إلى السداد", (await advanceFlow({ flow: road.flow, to: "awaiting_payment", by: "club", reason: "x" })).code, "PAID_ONLINE");
check("ولا رفضه من «المدفوعات»", await codeOf(() => F.decidePayment({}, { id: road.claim.id, status: "rejected", note: "x" }, club())), "PAID_ONLINE");
check("ولا يُرفع عليه إيصال", await codeOf(() => F.submitPaymentReceipt({}, { id: road.claim.id, reference_number: "TR-1" }, team1())), "PAID_ONLINE");
const plain = addClaim();
await start(plain);
await send(eventFor(txOf(plain)));
await F.decidePayment({}, { id: plain.id, status: "accepted" }, club());
check("واعتماد النادي كاعتماد الإيصال", [plain.status, plain.payment_method], ["accepted", "online"]);

// ── مالٌ وصل على مطالبةٍ لم تعد تنتظر ──
const raced = addClaim();
await start(raced);
Object.assign(raced, { status: "submitted", reference_number: "TR-7", receipt: "r.png" });
notices = [];
await send(eventFor(txOf(raced)));
check("إيصالٌ رُفع قبل الدفعة: يبقى، والمعاملة تُعلَّم", [raced.reference_number, raced.payment_method, txOf(raced).status, txOf(raced).attention], ["TR-7", null, "paid", "claim_not_waiting"]);
check("والنادي يُبلَّغ", notices.filter((n) => n.body.includes("راجع إدارة المنصة")).length, 1);
const withdrawn = addClaim();
await start(withdrawn);
withdrawn.deletedAt = new Date();
await send(eventFor(txOf(withdrawn)));
check("ومطالبةٌ سُحبت لا تعود، والمال لا يضيع", [withdrawn.status, txOf(withdrawn).status, txOf(withdrawn).attention], ["waiting", "paid", "claim_not_waiting"]);

// استرجاعٌ من لوحة Paymob بعد السداد: يُعلَّم مرة، والمطالبة كما هي (المرحلة الثانية).
await send({ ...good, is_refunded: true });
check("والاسترجاع يُعلَّم ولا يمسّ المطالبة", [t.status, t.attention, road.claim.status], ["paid", "reversed", "submitted"]);

// ── الوضع التجريبي: يُعلَّم، ويُردّ ──
reset();
route = "/webhooks/paymob";
await configure("test");
const trial = addClaim();
await start(trial);
await send(eventFor(txOf(trial)));
check("دفعةٌ تجريبية تُعلَّم تجريبية", [trial.status, trial.payment_method], ["submitted", "online_test"]);
check("وإشعار النادي يقول ذلك", notices.some((n) => n.body.startsWith("[تجريبي — بلا مال]")), true);
await F.decidePayment({}, { id: trial.id, status: "rejected", note: "تجربة" }, club());
check("ويردّها النادي فتعود بلا أثر", [trial.status, trial.payment_method, trial.gateway_txn_id, trial.reference_number], ["waiting", null, null, null]);

// ═══════════════════════ «نتيجة الدفع» ═══════════════════════

reset();
route = `/webhooks/paymob/${CLUB_LIVE}`;
await configure("live");
const shown = onRoad();
await start(shown.claim);
t = txOf(shown.claim);
const before = JSON.stringify(T.txs.rows);
check("القراءة برقمها، وبرقمنا عند Paymob، وبرقم طلبها", (await Promise.all([t.id, t.special_reference, t.gateway_order_id].map((ref) => Q.onlinePayment({}, { ref }, team1())))).map((r) => [r.id, r.status, r.amount, r.label]),
    Array(3).fill([t.id, "pending", 25.5, "رسوم إعارة لاعب"]));
check("ولا يراها فريقٌ آخر", await Q.onlinePayment({}, { ref: t.id }, team2()), null);
check("والقراءة لا تغيّر شيئاً", JSON.stringify(T.txs.rows), before);

// لم يصل الإشعار: الخادم يسأل Paymob مرةً ويسوّي بالطريق نفسه.
gateway["/api/ecommerce/orders/transaction_inquiry"] = () => [404, { detail: "no transaction" }];
check("لا عملية بعد: تبقى معلّقة", (await W.refreshOnlinePayment({}, { ref: t.id }, team1())).status, "pending");
const paidObj = eventFor(t);
gateway["/api/ecommerce/orders/transaction_inquiry"] = () => [200, paidObj];
calls = [];
check("ولا يُسأل ثانيةً قبل المهلة", [(await W.refreshOnlinePayment({}, { ref: t.id }, team1())).status, calls.length], ["pending", 0]);
t.inquired_at = new Date(Date.now() - 60000);
check("وفريقٌ آخر لا يحرّكها", [await W.refreshOnlinePayment({}, { ref: t.id }, team2()), calls.length], [null, 0]);
const refreshed = await W.refreshOnlinePayment({}, { ref: t.id }, team1());
check("ثم يسأل فيسوّي", [refreshed.status, refreshed.gateway_txn_id, shown.claim.status, shown.flow.stage], ["paid", String(paidObj.id), "submitted", "paid_review"]);
check("بطلب Paymob نفسه", calls.slice(-1)[0].body, { auth_token: "auth-token", order_id: t.gateway_order_id });
check("ويُسجَّل استعلاماً", T.gwEvents.rows.slice(-1)[0].source, "inquiry");
const settledOnce = JSON.stringify([shown.claim, shown.flow, T.flowEvents.rows]);
await send(paidObj);
check("والإشعار المتأخر بعده لا أثر له", JSON.stringify([shown.claim, shown.flow, T.flowEvents.rows]), settledOnce);

// دفعةٌ نجحت ولم يصل إشعارها، والفريق يضغط «ادفع» ثانية: تُحتسب الأولى ولا يدفع مرتين.
const twice = addClaim();
await start(twice);
gateway["/api/ecommerce/orders/transaction_inquiry"] = () => [200, eventFor(txOf(twice))];
check("لا يدفع مرتين ما نجح ولم يصل إشعاره", [await codeOf(() => start(twice)), twice.status, T.txs.rows.filter((x) => x.id_payment === twice.id).length], ["PAYMENT_NOT_WAITING", "submitted", 1]);
check("والاستعلام لا يرمي حين تنقطع الشبكة", await (async () => {
    const lonely = addClaim(); await start(lonely);
    gateway["/api/auth/tokens"] = () => { throw new TypeError("down"); };
    return inquire(txOf(lonely));
})(), null);

// ═══════════════════════ ما حول ذلك ═══════════════════════

check("الدفع من قسم «الفرق» كالإيصال", ["startOnlinePayment", "refreshOnlinePayment"].map(moduleOfMutation), ["teams", "teams"]);
check("القرار المحض: من يدفع", [fees.canPayOnline(null).code, fees.canPayOnline({ id_team: "a", status: "waiting", amount: 5 }, { idTeam: null }).code], ["PAYMENT_NOT_FOUND", "FORBIDDEN_PAYMENT"]);
check("لا مفتاح في السجلّ ولا client_secret", logged.some((line) => /sk_(test|live)_|HMACHMAC|APIKEY|csk_/.test(line)), false);

const source = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/app.mjs"), "utf8");
check("الإشعار مركّبٌ قبل وسيط الدخول وقبل قارئ JSON العام",
    source.indexOf("mountPaymobWebhook(app)") > 0
    && source.indexOf("mountPaymobWebhook(app)") < source.indexOf("app.use(AuthMiddleware)")
    && source.indexOf("mountPaymobWebhook(app)") < source.indexOf("app.use(express.json("), true);

server.close();
console.error = quiet;
console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m (${pass} نجح)` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
