// رسوم الأندية إلى حساب المنصة، وتحصيلات الفرق إلى حساب الفريق وحده — بمفتاحين مستقلين (2026-12-29).
//
// قاعدتان:
//   • رسوم الأندية — قرار صاحب المنصة: «مبدئيا كلش في حساب الاستاذ الى ان نفعللهم ميزة ربط حسباتهم خليها
//     كميزة المالك يفعل و يلغي ومبدءيا مطفية». ومفتاح «ربط حسابات الأندية».
//   • تحصيلات الفرق — شرط العميل (2026-12-24): إلى حساب الفريق «دون مرور الأموال عبر حساب منصة الطموح». فلا
//     رجوع إلى حساب المنصة أبداً. ومفتاح «ربط حسابات الفرق».
// فهنا:
//   1) المفتاحان: مطفآن افتراضياً، وتعذّر قراءتهما مطفأ، للسوبر أدمن وحده، ويُسجَّل من غيّرهما، ومستقلّان.
//   2) الرسوم: مفتاح الأندية × حساب النادي — ومفتاح الفرق لا يغيّرها.
//   3) التحصيلات: حساب الفريق وحده أو لا دفع — والمنصة الحقيقية مفعّلة لا تُغني، ومفتاح الأندية لا يفتحها.
//   4) حساب المنصة الحقيقي مطفأ: لا دفع لنادٍ حقيقي، والتجريبي محصورٌ بناديه كما كان.
//   5) دفعةٌ جارية حين يتبدّل المفتاح: تكمل على الحساب الذي بدأت به — للرسوم وللتحصيلات.
//   6) مفتاح نوعٍ مطفأ: جهته لا تحفظ مفاتيح ولا تختبر ولا تفعّل — والمحفوظ باقٍ، والإيقاف ممكن.
//   7) الوضع الحقيقي لحساب المنصة: يُحفظ ويُفعَّل بيد السوبر أدمن، بحمايات حسابات الجهات.
//
//   node tests/test-platform-collects.mjs

import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

process.env.AI_ENC_KEY = "platform-collects-tests-only";
delete process.env.PUBLIC_API_URL;

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);
const express = createRequire(path.join(backend, "package.json"))("express");

const server = await memoryServer();
const P = await load("src/Helpers/paymob.mjs");
const A_ = await load("src/Helpers/paymentAccounts.mjs");
const C = await load("src/Helpers/teamCollections.mjs");
const { inquire } = await load("src/Helpers/onlinePayments.mjs");
const { mountPaymobWebhook } = await load("src/Helpers/paymobWebhook.mjs");
const { encryptSecret } = await load("src/Helpers/Secrets.mjs");

// ── شبكة Paymob: لا طلب يخرج ──
let calls = [], nextOrder = 800100;
globalThis.fetch = async (url, options = {}) => {
    const { pathname } = new URL(url);
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ pathname, body });
    const reply = (status, data) => new Response(JSON.stringify(data), { status });
    if (pathname === "/v1/intention/") {
        nextOrder += 1;
        return reply(201, { id: `pi_${nextOrder}`, intention_order_id: nextOrder, client_secret: `omn_csk_test_${nextOrder}` });
    }
    if (pathname === "/api/auth/tokens") return reply(201, { token: "t" });
    return reply(404, {});
};

const keysFor = (mode, tag) => ({
    secret_key: `omn_sk_${mode}_SECRET${tag}SECRET`, public_key: `omn_pk_${mode}_PUBLIC${tag}PUBLIC`,
    hmac_secret: `HMAC${tag}HMAC${tag}HMAC`, api_key: `APIKEY${tag}APIKEY${tag}`,
});
const row = (id, mode, owner, tag, over = {}) => {
    const keys = keysFor(mode, tag);
    return {
        id, provider: "paymob", mode, ...owner,
        secret_key: encryptSecret(keys.secret_key), public_key: keys.public_key, hmac_secret: encryptSecret(keys.hmac_secret),
        api_key: encryptSecret(keys.api_key), integration_card: "4097558", integration_omannet: null,
        active: true, suspended: false, last_test_ok: true, last_tested_at: new Date(), ...over,
    };
};
const PLATFORM_LIVE = A_.platformAccountId("live"), PLATFORM_TEST = A_.platformAccountId("test");
const platformLive = (over) => row(PLATFORM_LIVE, "live", { owner_type: "platform", id_club: null, id_team: null }, "PLAT", over);
const platformTest = (over) => row(PLATFORM_TEST, "test", { owner_type: "platform", id_club: null, id_team: null }, "TRY", over);
const clubLive = (club, over) => row(A_.entityAccountId("club", club, "live"), "live", A_.ownerColumns("club", club), `C${club}`, over);
const teamLive = (team, over) => row(A_.entityAccountId("team", team, "live"), "live", A_.ownerColumns("team", team), `T${team}`, over);
const TEAM_A1 = A_.entityAccountId("team", "a1", "live");
const settings = ({ club = false, team = false } = {}) =>
    (club || team ? [{ id: "default", club_accounts_enabled: club, team_accounts_enabled: team }] : []);

const TOKEN = C.newToken();
const collection = () => ({
    TeamCollection: [{ id: "col-a1", id_team: "a1", id_club: "club-a", title: "اشتراك", reason: "subscriptions", amount: 5, status: "open", public_token: null }],
    TeamCollectionPayer: [{ id: "py-a1", id_collection: "col-a1", id_team: "a1", kind: "guest", name: "ضيف", phone: "91234567", token: TOKEN, amount: 5, status: "unpaid" }],
});
const extra = () => ({
    PaymentSetting: [], PaymentGatewayAccount: [], PaymentTransaction: [], PaymentGatewayEvent: [], Notification: [], ActionLog: [],
    ...collection(),
});
const world = accessWorld(server, extra);
const { A, B, seed, context, door, check, title, done } = world;

const load_ = ({ club = false, team = false, accounts = [], transactions = [] } = {}) =>
    server.load({ ...seed(), PaymentSetting: settings({ club, team }), PaymentGatewayAccount: accounts, PaymentTransaction: transactions });
const txOf = (id) => server.rows("PaymentTransaction").filter((tx) => tx.id_payment === id).slice(-1)[0] || null;
const START = `mutation ($id: ID!) { startOnlinePayment(idPayment: $id) { id checkout_url } }`;
const START_COLLECTION = `mutation ($t: String!) { startCollectionPayment(token: $t) { id checkout_url } }`;
const PAYABLE = `{ requestPayments { id online_payable online_test } }`;
const PUBLIC = `query ($t: String!) { publicCollection(token: $t) { payable test } }`;
const ENABLED = `{ entityPaymentAccountsEnabled }`;
const payable = async (who, claim) => ((await server.ask(context(who), PAYABLE)).data?.requestPayments || []).find((p) => p.id === claim) || null;
const collect = async () => {
    const view = (await server.ask(context("anonymous"), PUBLIC, { t: TOKEN })).data?.publicCollection;
    const r = await server.ask(context("anonymous"), START_COLLECTION, { t: TOKEN });
    return { view, r, tx: txOf("py-a1") };
};

// ══ 1) المفتاحان ══
title("1) المفتاحان: مطفآن افتراضياً، وتعذّر القراءة مطفأ، ومستقلّان");
{
    load_();
    check("بلا صفٍّ في الجدول: المفتاحان مطفآن", await A_.linkingSettings(), { club: false, team: false });
    const read = server.models.PaymentSetting.findByPk;
    server.models.PaymentSetting.findByPk = async () => { throw new Error("Table 'payment_settings' doesn't exist"); };
    check("وجدولٌ لم يُرحَّل بعد (تعذّر القراءة): مطفآن", await A_.linkingSettings(), { club: false, team: false });
    server.models.PaymentSetting.findByPk = read;
    check("ولا يقرؤه من لم يدخل", Boolean((await server.ask(context("anonymous"), ENABLED)).error), true);
}

const SET = (kind, on) => `mutation { setEntityAccountsEnabled(kind: "${kind}", enabled: ${on}) { status message } }`;
await door("setEntityAccountsEnabled (الأندية): السوبر أدمن وحده", SET("club", true), {}, ["owner"]);
await door("setEntityAccountsEnabled (الفرق): السوبر أدمن وحده", SET("team", true), {}, ["owner"]);
{
    load_();
    check("ونوعٌ غير معروف يُرفض", (await server.ask(context("owner"), SET("player", true))).error?.code, "KIND_INVALID");
    const enabledFor = async (who) => (await server.ask(context(who), ENABLED)).data?.entityPaymentAccountsEnabled;

    let r = await server.ask(context("owner"), SET("club", true));
    const setting = server.row("PaymentSetting", "default");
    check("تفعيل الأندية: الصفّ ومن غيّره، والفرق باقٍ مطفأً", [r.error, setting?.club_accounts_enabled, setting?.team_accounts_enabled ?? false, setting?.id_updated_by],
        [null, true, false, "u-owner"]);
    check("والنادي يقرؤه مفعّلاً، والفريق مطفأً", [await enabledFor("manager-a"), await enabledFor("coach-a1"), await enabledFor("owner")], [true, false, false]);

    r = await server.ask(context("owner"), SET("team", true));
    check("وتفعيل الفرق لا يمسّ الأندية", [server.row("PaymentSetting", "default").club_accounts_enabled, server.row("PaymentSetting", "default").team_accounts_enabled,
        await enabledFor("coach-a1")], [true, true, true]);
    await server.ask(context("owner"), SET("club", false));
    check("وإطفاء الأندية لا يمسّ الفرق", [await enabledFor("manager-a"), await enabledFor("coach-a1")], [false, true]);
    check("وكلٌّ في سجلّ العمليات", server.rows("ActionLog").filter((l) => l.action_name === "setEntityAccountsEnabled").map((l) => [l.id_user, l.action_variables]),
        [["u-owner", "فُعّل ربط حسابات الأندية"], ["u-owner", "فُعّل ربط حسابات الفرق"], ["u-owner", "أُطفئ ربط حسابات الأندية"]]);
    const view = (await server.ask(context("owner"), `{ paymentGateway { club_accounts_enabled team_accounts_enabled linking_updated_by platform_live_off } }`)).data?.paymentGateway;
    check("وصفحة السوبر أدمن تقول حالَيهما ومن غيّر، ولم يعد الحقيقي «موقوفاً دائماً»",
        [view?.club_accounts_enabled, view?.team_accounts_enabled, Boolean(view?.linking_updated_by), view?.platform_live_off], [false, true, true, false]);
}

// ══ 2) الرسوم ══
title("2) رسوم الأندية: مفتاح الأندية × حساب النادي — وحساب المنصة الحقيقي مفعّل");
for (const [club, team, own, want, label] of [
    [false, false, true, PLATFORM_LIVE, "مطفأ، وللنادي حسابٌ مفعّل محفوظ: إلى حساب المنصة"],
    [false, false, false, PLATFORM_LIVE, "مطفأ، وبلا حساب: إلى حساب المنصة"],
    [true, false, true, A_.entityAccountId("club", A, "live"), "مفعّل، وللنادي حساب: إلى حسابه"],
    [true, false, false, PLATFORM_LIVE, "مفعّل، وبلا حساب: إلى حساب المنصة"],
    [false, true, true, PLATFORM_LIVE, "ومفتاح الفرق مفعّلاً وحده لا يغيّر الرسوم: إلى حساب المنصة"],
]) {
    load_({ club, team, accounts: [platformLive(), ...(own ? [clubLive(A)] : [])] });
    const flag = await payable("coach-a1", "pay-a1");
    const r = await server.ask(context("coach-a1"), START, { id: "pay-a1" });
    check(label, [r.error, txOf("pay-a1")?.id_account, txOf("pay-a1")?.mode, flag?.online_payable, flag?.online_test], [null, want, "live", true, false]);
}

// ══ 3) التحصيلات ══
title("3) تحصيلات الفرق: حساب الفريق وحده، أو لا دفع — ولا رجوع إلى حساب المنصة");
for (const [club, team, own, label] of [
    [false, false, false, "المنصة الحقيقية مفعّلة، والفريق بلا حساب، ومفتاح الفرق مطفأ: لا دفع"],
    [false, true, false, "والفريق بلا حساب ومفتاح الفرق مفعّل: لا دفع — لا يذهب إلى المنصة"],
    [false, false, true, "وللفريق حساب ومفتاح الفرق مطفأ: «متوقف مؤقتاً» — لا دفع"],
    [true, false, true, "ومفتاح الأندية مفعّلاً لا يفتح شيئاً للفرق"],
]) {
    load_({ club, team, accounts: [platformLive(), platformTest(), ...(own ? [teamLive("a1")] : [])] });
    const { view, r } = await collect();
    check(label, [view?.payable, r.error?.code, r.error?.message, server.rows("PaymentTransaction").length],
        [false, "TEAM_PAYMENT_OFF", "الدفع الإلكتروني متوقف مؤقتاً لهذا الفريق — تواصل معه", 0]);
}
{
    load_({ team: true, accounts: [platformLive(), teamLive("a1")] });
    const { view, r, tx } = await collect();
    check("وللفريق حساب ومفتاح الفرق مفعّل: إلى حساب الفريق", [r.error, view?.payable, tx?.id_account], [null, true, TEAM_A1]);

    const CREATE = `mutation ($c: teamCollectionInput!) { createTeamCollection(content: $c) { id } }`;
    const content = { title: "اشتراك يناير", reason: "subscriptions", amount: 5, payers: [{ name: "ضيف", phone: "91234567" }] };
    const PAGE = `{ teamCollections { account_ready linking_enabled can_link } }`;
    load_({ club: true, accounts: [platformLive(), teamLive("a1")] });
    check("مفتاح الفرق مطفأ: لا مطالبة جديدة ولا دافع جديد، والصفحة تقول إن الخدمة لم تُفعَّل", [
        (await server.ask(context("coach-a1"), CREATE, { c: content })).error?.code,
        (await server.ask(context("coach-a1"), `mutation { addCollectionPayers(id: "col-a1", payers: [{ name: "آخر" }]) { id } }`)).error?.code,
        (await server.ask(context("coach-a1"), PAGE)).data?.teamCollections,
    ], ["TEAM_ACCOUNTS_OFF", "TEAM_ACCOUNTS_OFF", { account_ready: false, linking_enabled: false, can_link: false }]);
    check("ولا يُحذف شيء: المطالبة ودافعها كما هما", [server.row("TeamCollection", "col-a1").status, server.row("TeamCollectionPayer", "py-a1").status], ["open", "unpaid"]);
    load_({ team: true, accounts: [platformLive()] });
    check("ومفعّلاً بلا حساب للفريق: «اربط حساب الفريق» — ولا يكفي حساب المنصة", [
        (await server.ask(context("coach-a1"), CREATE, { c: content })).error?.code,
        (await server.ask(context("coach-a1"), PAGE)).data?.teamCollections,
    ], ["NO_TEAM_ACCOUNT", { account_ready: false, linking_enabled: true, can_link: true }]);
    check("والحساب الفرعي لا يربط", (await server.ask(context("helper-a1"), PAGE)).data?.teamCollections?.can_link, false);
}

// ══ 4) الحقيقي مطفأ ══
title("4) حساب المنصة الحقيقي مطفأ: لا دفع لنادٍ حقيقي، والتجريبي محصورٌ بناديه");
{
    // «نادي ب» هنا النادي التجريبي: الوضع التجريبي محصورٌ به.
    for (const [club, label] of [[false, "والربط مطفأ"], [true, "والربط مفعّل وبلا حسابٍ للنادي"]]) {
        load_({ club, accounts: [platformLive({ active: false }), platformTest({ id_club: B })] });
        const r = await server.ask(context("coach-a1"), START, { id: "pay-a1" });
        const flag = await payable("coach-a1", "pay-a1");
        const { view } = await collect();
        check(`نادي أ الحقيقي ${label}: لا زرّ ولا دفع، ولا في تحصيلات فرقه`, [
            r.error?.code, flag?.online_payable, view?.payable, server.rows("PaymentTransaction").length,
        ], ["ONLINE_PAYMENT_OFF", false, false, 0]);
    }
    load_({ accounts: [platformLive({ active: false }), platformTest({ id_club: B })] });
    const r = await server.ask(context("coach-b1"), START, { id: "pay-b1" });
    check("والنادي التجريبي يجرّب الرسوم كما كان: بلا مال", [r.error, txOf("pay-b1")?.id_account, txOf("pay-b1")?.mode, (await payable("coach-b1", "pay-b1"))?.online_test],
        [null, PLATFORM_TEST, "test", true]);
    load_({ accounts: [] });
    check("ولا حساب مفعّلاً أصلاً: لا شيء", (await server.ask(context("coach-a1"), START, { id: "pay-a1" })).error?.code, "ONLINE_PAYMENT_OFF");
}

// ══ 5) دفعةٌ جارية حين يتبدّل المفتاح ══
title("5) تبديل المفتاح أثناء دفعةٍ جارية: تكمل على الحساب الذي بدأت به");
const app = express();
mountPaymobWebhook(app);
const hook = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const post = (route, obj, hmac) => new Promise((resolve, reject) => {
    const data = JSON.stringify({ type: "TRANSACTION", obj });
    const req = http.request({
        port: hook.address().port, host: "127.0.0.1", path: `${route}?hmac=${hmac}`, method: "POST",
        headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) },
    }, (res) => { res.resume(); res.on("end", () => resolve(res.statusCode)); });
    req.on("error", reject);
    req.end(data);
});
let nextTxn = 70000;
const eventFor = (tx) => ({
    amount_cents: tx.amount_minor, created_at: "2026-12-29T10:00:00", currency: "OMR", error_occured: false,
    has_parent_transaction: false, id: ++nextTxn, integration_id: 4097558, is_3d_secure: true, is_auth: false,
    is_capture: false, is_refunded: false, is_standalone_payment: true, is_voided: false,
    order: { id: Number(tx.gateway_order_id), merchant_order_id: tx.special_reference }, owner: 1, pending: false,
    source_data: { pan: "0008", sub_type: "Visa", type: "card" }, success: true, data: { message: "Approved" },
});
const flip = (kind, on) => server.ask(context("owner"), SET(kind, on));
{
    // رسوم: بدأت والمفتاح مطفأ (إلى المنصة)، ثم فُعّل والنادي له حساب.
    load_({ accounts: [platformLive(), clubLive(A)] });
    await server.ask(context("coach-a1"), START, { id: "pay-a1" });
    const tx = txOf("pay-a1");
    await flip("club", true);
    check("(التوجيه الجديد لرسومٍ جديدة: حساب النادي)", (await A_.accountForClaim({ id_club: A }))?.id, A_.entityAccountId("club", A, "live"));
    calls = [];
    await inquire(await server.models.PaymentTransaction.findByPk(tx.id));
    check("والاستعلام عنها بمفتاح حسابها (المنصة) لا بالتوجيه الجديد", calls.find((c) => c.pathname === "/api/auth/tokens")?.body?.api_key, keysFor("live", "PLAT").api_key);
    const paid = eventFor(tx);
    check("وإشعارها بسرّ المنصة على رابطها يُحتسب", [await post("/webhooks/paymob", paid, P.signHmac(paid, keysFor("live", "PLAT").hmac_secret)),
        server.row("PaymentTransaction", tx.id).status, server.row("RequestPayment", "pay-a1").status], [200, "paid", "submitted"]);

    // وبالعكس: بدأت والمفتاح مفعّل (إلى حساب النادي)، ثم أُطفئ.
    load_({ club: true, accounts: [platformLive(), clubLive(A)] });
    await server.ask(context("coach-a1"), START, { id: "pay-a1" });
    const own = txOf("pay-a1");
    await flip("club", false);
    check("(التوجيه الجديد: حساب المنصة)", (await A_.accountForClaim({ id_club: A }))?.id, PLATFORM_LIVE);
    const late = eventFor(own);
    const before = server.rows("PaymentGatewayEvent").length;
    check("إشعارٌ بسرّ المنصة لدفعةٍ بدأت بحساب النادي: يُستلم ولا يُكتب عليها شيء", [
        await post("/webhooks/paymob", late, P.signHmac(late, keysFor("live", "PLAT").hmac_secret)), server.row("PaymentTransaction", own.id).status,
        server.rows("PaymentGatewayEvent").length - before,
    ], [200, "pending", 1]);
    check("وبسرّ النادي على رابطه: تُحتسب", [
        await post(`/webhooks/paymob/${A_.entityAccountId("club", A, "live")}`, late, P.signHmac(late, keysFor("live", `C${A}`).hmac_secret)),
        server.row("PaymentTransaction", own.id).status, server.row("RequestPayment", "pay-a1").status,
    ], [200, "paid", "submitted"]);

    // تحصيل: بدأ ومفتاح الفرق مفعّل، ثم أُطفئ — يكمل على حساب الفريق، ولا يبدأ الرابط دفعاً جديداً.
    load_({ team: true, accounts: [platformLive(), teamLive("a1")] });
    await server.ask(context("anonymous"), START_COLLECTION, { t: TOKEN });
    const ctx = txOf("py-a1");
    await flip("team", false);
    const again = await server.ask(context("anonymous"), START_COLLECTION, { t: TOKEN });
    check("أُطفئ مفتاح الفرق: الرابط لا يبدأ دفعاً جديداً", [again.error?.code, server.rows("PaymentTransaction").length], ["TEAM_PAYMENT_OFF", 1]);
    const event = eventFor(ctx);
    check("والدفعة الجارية تكمل على حساب الفريق", [
        await post(`/webhooks/paymob/${TEAM_A1}`, event, P.signHmac(event, keysFor("live", "Ta1").hmac_secret)),
        server.row("PaymentTransaction", ctx.id).status, server.row("TeamCollectionPayer", "py-a1").status,
    ], [200, "paid", "paid"]);
}
hook.close();

// ══ 6) مفتاح نوعٍ مطفأ: لا ربط لجهته ══
title("6) مفتاح نوعٍ مطفأ: جهته لا تحفظ ولا تختبر ولا تفعّل — والمحفوظ باقٍ، والإيقاف ممكن");
{
    const SAVE = `mutation ($c: myPaymentAccountInput!) { saveMyPaymentAccount(content: $c) { status } }`;
    const steps = [
        ["حفظ المفاتيح", SAVE, { c: { mode: "live", ...keysFor("live", "NEW"), integration_card: "1" } }],
        ["اختبار الاتصال", `mutation { testMyPaymentAccount(mode: "live") { ok } }`, {}],
        ["التفعيل", `mutation { setMyPaymentAccountActive(mode: "live", active: true) { status } }`, {}],
    ];
    for (const [who, code, message, account, sets, label] of [
        ["manager-a", "CLUB_ACCOUNTS_OFF", A_.CLUB_ACCOUNTS_OFF, clubLive(A), { club: false, team: true }, "النادي ومفتاح الأندية مطفأ (والفرق مفعّل)"],
        ["coach-a1", "TEAM_ACCOUNTS_OFF", A_.TEAM_ACCOUNTS_OFF, teamLive("a1"), { club: true, team: false }, "الفريق ومفتاح الفرق مطفأ (والأندية مفعّل)"],
    ]) {
        load_({ ...sets, accounts: [account] });
        for (const [step, source, variables] of steps) {
            const r = await server.ask(context(who), source, variables);
            check(`${label} — ${step}: يُرفض برسالة واضحة، ولا يُكتب شيء`, [r.error?.code, r.error?.message, r.writes], [code, message, []]);
        }
        const page = (await server.ask(context(who), `{ myPaymentAccount { enabled accounts { mode secret_key } } }`)).data?.myPaymentAccount;
        check(`${label}: الصفحة تقول إنه مطفأ، والمفاتيح المحفوظة لم تُحذف`, [page?.enabled, page?.accounts.find((a) => a.mode === "live")?.secret_key,
            Boolean(server.row("PaymentGatewayAccount", account.id)?.secret_key)], [false, true, true]);
        const off = await server.ask(context(who), `mutation { setMyPaymentAccountActive(mode: "live", active: false) { status } }`);
        check(`${label}: والإيقاف ممكن`, [off.error, server.row("PaymentGatewayAccount", account.id).active], [null, false]);
    }
}

// ══ 7) الوضع الحقيقي لحساب المنصة ══
title("7) حساب المنصة الحقيقي: بيد السوبر أدمن، بحمايات حسابات الجهات");
{
    const SAVE = `mutation ($c: paymentGatewayInput!) { savePaymentGateway(content: $c) { status message } }`;
    const ACTIVE = (mode, on) => `mutation { setPaymentGatewayActive(mode: "${mode}", active: ${on}) { status message } }`;
    const live = () => server.row("PaymentGatewayAccount", PLATFORM_LIVE);
    load_({ accounts: [platformTest({ id_club: B })] });
    let r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", ...keysFor("live", "X"), integration_card: "1" } });
    check("غير السوبر أدمن لا يحفظ مفاتيح المنصة", [Boolean(r.error), r.writes], [true, []]);
    r = await server.ask(context("owner"), SAVE, { c: { mode: "live", ...keysFor("live", "X"), integration_card: "4097558" } });
    check("السوبر أدمن يحفظ مفاتيح الحقيقي — ولا يُفعَّل بالحفظ", [r.error, live()?.active, live()?.last_test_ok ?? null], [null, false, null]);
    r = await server.ask(context("owner"), ACTIVE("live", true));
    check("ولا يُفعَّل بلا اختبارٍ ناجح منذ آخر حفظ", [r.error?.code, live().active], ["TEST_REQUIRED", false]);
    r = await server.ask(context("owner"), SAVE, { c: { mode: "live", id_club: A } });
    check("والحقيقي لا يُحصر بنادٍ", r.error?.code, "LIVE_NOT_RESTRICTED");
    await server.ask(context("owner"), `mutation { testPaymentGateway(mode: "live") { ok } }`);
    r = await server.ask(context("owner"), ACTIVE("live", true));
    check("وبعد الاختبار يُفعَّل، ويُوقَف التجريبي (المفعّل واحد)", [r.error, live().active, server.row("PaymentGatewayAccount", PLATFORM_TEST).active], [null, true, false]);
    check("فتُدفع إليه الرسوم", [(await server.ask(context("coach-a1"), START, { id: "pay-a1" })).error, txOf("pay-a1")?.id_account], [null, PLATFORM_LIVE]);
    check("ولا تُدفع إليه التحصيلات", (await collect()).r.error?.code, "TEAM_PAYMENT_OFF");

    // دفعةٌ جارية بمفاتيحه: لا تُبدَّل المفاتيح حتى تصل. (الذاكرة لا تكتب createdAt كما تكتبه القاعدة.)
    server.row("PaymentTransaction", txOf("pay-a1").id).createdAt = new Date();
    r = await server.ask(context("owner"), SAVE, { c: { mode: "live", hmac_secret: "HMACNEWHMACNEWHMAC" } });
    check("ولا تُبدَّل مفاتيحه ودفعةٌ جارية", [r.error?.code, live().active], ["PAYMENTS_IN_FLIGHT", true]);
    server.row("PaymentTransaction", txOf("pay-a1").id).createdAt = new Date(Date.now() - 3 * 3600 * 1000);
    r = await server.ask(context("owner"), SAVE, { c: { mode: "live", hmac_secret: "HMACNEWHMACNEWHMAC" } });
    check("وتبديلها بعد المهلة يوقفه حتى اختبارٍ ناجح وتفعيلٍ جديد", [r.error, live().active, live().last_test_ok, /أُوقف الوضع الحقيقي/.test(r.data?.savePaymentGateway?.message || "")],
        [null, false, null, true]);
    const logs = server.rows("ActionLog").filter((l) => ["savePaymentGateway", "setPaymentGatewayActive"].includes(l.action_name));
    check("ويُسجَّل كلٌّ ومن فعله", logs.map((l) => [l.action_name, l.id_user]), [
        ["savePaymentGateway", "u-owner"], ["setPaymentGatewayActive", "u-owner"], ["savePaymentGateway", "u-owner"],
    ]);
    check("بلا قيمة مفتاحٍ ولا نصّه المشفّر", [...Object.values(keysFor("live", "X")), "HMACNEWHMACNEWHMAC", live().secret_key]
        .some((value) => JSON.stringify(server.rows("ActionLog")).includes(value)), false);
}

// ══ الترحيل ══
title("الترحيل لا يفعّل شيئاً");
{
    const sql = fs.readFileSync(path.join(backend, "deploy/sql/2026-12-29_platform_collects.sql"), "utf8").replace(/^--.*$/gm, "");
    check("جدولٌ بعمودين يُنشأ إن لم يوجد، ولا صفّ يُكتب ولا حساب يُمسّ", [
        /CREATE TABLE IF NOT EXISTS payment_settings/.test(sql), /club_accounts_enabled\s+TINYINT\(1\) NOT NULL DEFAULT 0/.test(sql),
        /team_accounts_enabled\s+TINYINT\(1\) NOT NULL DEFAULT 0/.test(sql), /\b(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(sql), /payment_gateway_accounts/.test(sql),
    ], [true, true, true, false, false]);
}

done();
