// حساب Paymob لكل جهة (2026-12-27).
//
// «يجب أن تكون المدفوعات مرتبطة بالحساب البنكي الخاص بالفريق أو الجهة المستفيدة… دون
// مرور الأموال عبر حساب منصة الطموح» (العميل). فهنا:
//   • الأبواب: من يربط حساب جهته (مدير النادي ورئيس الفريق وحدهما)، ومن يرى القائمة
//     ويوقف (السوبر أدمن وحده) — بالمخطط الحقيقي وحرّاسه (memoryServer).
//   • المفاتيح لا تعود لأحد.
//   • التوجيه: مطالبة النادي إلى حساب ذلك النادي، ولا رجوع إلى حساب المنصة الحقيقي.
//   • الإشعار: رابط كل حساب يُتحقق بسرّه وحده، والرابط الأول لحسابَي المنصة وحدهما.
//   • مفتاح الطوارئ: الموقوف لا يُدفع به ولا تعيد الجهة تفعيله، وما دُفع قبله يُحتسب.
//
//   node tests/test-entity-paymob.mjs

import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

process.env.AI_ENC_KEY = "entity-paymob-tests-only";
delete process.env.PUBLIC_API_URL;

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);
const express = createRequire(path.join(backend, "package.json"))("express");

const server = await memoryServer();
const P = await load("src/Helpers/paymob.mjs");
const A_ = await load("src/Helpers/paymentAccounts.mjs");
const { mountPaymobWebhook } = await load("src/Helpers/paymobWebhook.mjs");
const { modulesOfMutation } = await load("src/Helpers/clubModules.mjs");
const { decryptSecret, encryptSecret } = await load("src/Helpers/Secrets.mjs");

// ── شبكة Paymob: لا طلب يخرج ──
let calls = [], nextOrder = 700100;
globalThis.fetch = async (url, options = {}) => {
    const { pathname } = new URL(url);
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ pathname, headers: options.headers, body });
    const reply = (status, data) => new Response(JSON.stringify(data), { status });
    if (pathname === "/v1/intention/") {
        if (!body.amount) return reply(400, { amount: ["required"] });
        nextOrder += 1;
        return reply(201, { id: `pi_${nextOrder}`, intention_order_id: nextOrder, client_secret: `omn_csk_test_${nextOrder}` });
    }
    if (pathname === "/api/auth/tokens") return reply(201, { token: "t" });
    return reply(404, {});
};

// حسابات الجهات وراء مفتاح «ربط حسابات الأندية» و«ربط حسابات الفرق» منذ 2026-12-29: هنا مفعّلان — الاختبار لما بعد
// تفعيله. والمطفأ (الافتراضي) في test-platform-collects.mjs.
const LINKING_ON = [{ id: "default", club_accounts_enabled: true, team_accounts_enabled: true }];
const extra = () => ({ PaymentGatewayAccount: [], PaymentTransaction: [], PaymentGatewayEvent: [], Notification: [], PaymentSetting: LINKING_ON });
const world = accessWorld(server, extra);
const { A, B, seed, context, as, door, check, title, done } = world;

const keysFor = (mode, tag) => ({
    secret_key: `omn_sk_${mode}_SECRET${tag}SECRET`, public_key: `omn_pk_${mode}_PUBLIC${tag}PUBLIC`,
    hmac_secret: `HMAC${tag}HMAC${tag}HMAC`, api_key: `APIKEY${tag}APIKEY${tag}`,
});
const idOf = (type, owner, mode) => A_.entityAccountId(type, owner, mode);
/** صفّ حسابٍ مكتمل جاهزٍ للدفع، كما يحفظه الخادم. */
const accountRow = (type, owner, mode, tag, over = {}) => {
    const keys = keysFor(mode, tag);
    return {
        id: idOf(type, owner, mode), provider: "paymob", mode, ...A_.ownerColumns(type, owner),
        secret_key: encryptSecret(keys.secret_key), public_key: keys.public_key, hmac_secret: encryptSecret(keys.hmac_secret),
        api_key: encryptSecret(keys.api_key), integration_card: "4097558", integration_omannet: null,
        active: true, suspended: false, last_test_ok: true, last_tested_at: new Date(), ...over,
    };
};
const platformRow = (mode, over = {}) => ({
    ...accountRow("club", "x", mode, "PLAT"), id: A_.platformAccountId(mode), owner_type: "platform", id_club: null, ...over,
});

// ══ الأبواب ══

const SAVE = `mutation ($c: myPaymentAccountInput!) { saveMyPaymentAccount(content: $c) { status message } }`;
const HEADS = ["manager-a", "manager-b", "coach-a1", "coach-a2", "coach-b1"];
await door("saveMyPaymentAccount: ربط حساب الجهة", SAVE, { c: { mode: "test", ...keysFor("test", "D"), integration_card: "1" } }, HEADS);

// تفعيل الحساب وإيقافه واختباره: لحساب كل رأسٍ صفٌّ مكتمل في الوضع التجريبي.
const heads = [["club", A], ["club", B], ["team", "a1"], ["team", "a2"], ["team", "b1"]];
const readyWorld = accessWorld(server, () => ({
    ...extra(), PaymentGatewayAccount: heads.map(([type, id]) => accountRow(type, id, "test", "R", { active: false })),
}));
await readyWorld.door("setMyPaymentAccountActive: تفعيل الوضع التجريبي", `mutation { setMyPaymentAccountActive(mode: "test", active: true) { status } }`, {}, HEADS);
await readyWorld.door("testMyPaymentAccount: اختبار الاتصال", `mutation { testMyPaymentAccount(mode: "test") { ok message } }`, {}, HEADS);

const suspendWorld = accessWorld(server, () => ({ ...extra(), PaymentGatewayAccount: [accountRow("club", A, "live", "S")] }));
await suspendWorld.door("setPaymentAccountSuspended: مفتاح الطوارئ", `mutation ($id: ID!) { setPaymentAccountSuspended(id: $id, suspended: true, reason: "مراجعة") { status } }`,
    { id: idOf("club", A, "live") }, ["owner"]);

title("القراءة: الجهة لحسابها، والسوبر أدمن للقائمة");
const MINE = `{ myPaymentAccount { owner_type owner_name redirection_url accounts { id mode active secret_key public_key hmac_secret api_key webhook_url missing } } }`;
for (const who of Object.keys(world.WHO)) {
    const { data, error } = await as(who, MINE);
    if (HEADS.includes(who)) check(`myPaymentAccount: يقرأ ${who}`, [error, data?.myPaymentAccount?.accounts?.length], [null, 2]);
    else check(`myPaymentAccount: يُرفض ${who}`, Boolean(error), true);
}
const LIST = `{ entityPaymentAccounts { id owner_type owner_name club_name mode active suspended complete last_paid_at } }`;
for (const who of Object.keys(world.WHO)) {
    const { error } = await as(who, LIST);
    check(`entityPaymentAccounts: ${who === "owner" ? "يقرأ" : "يُرفض"} ${who}`, Boolean(error), who !== "owner");
}

// ══ المفاتيح لا تعود ══

title("الحفظ: مشفّرة، ولا تعود لأحد");
server.load(seed());
const live = keysFor("live", "K");
let r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", ...live, integration_card: "4097558" } });
check("مدير نادي أ يحفظ مفاتيح الوضع الحقيقي", [r.error, r.data?.saveMyPaymentAccount?.status], [null, true]);
const stored = server.row("PaymentGatewayAccount", idOf("club", A, "live"));
check("بمعرّف حساب النادي الثابت وصاحبه", [stored?.owner_type, stored?.id_club, stored?.id_team, stored?.mode, stored?.active], ["club", A, null, "live", false]);
check("والمفاتيح السرية مشفّرة", ["secret_key", "hmac_secret", "api_key"].map((f) => stored[f].startsWith("v1:") && !stored[f].includes(live[f])), [true, true, true]);
const mine = (await server.ask(context("manager-a"), MINE)).data.myPaymentAccount;
const liveView = mine.accounts.find((a) => a.mode === "live");
check("القراءة: «محفوظ» فقط", [liveView.secret_key, liveView.public_key, liveView.hmac_secret, liveView.api_key, liveView.missing], [true, true, true, true, []]);
check("ورابط الإشعار لهذا الحساب وحده", liveView.webhook_url, `https://api.omkooora.com/webhooks/paymob/${idOf("club", A, "live")}`);
check("وصفحة العودة: لوحة الفريق الذي يدفع", mine.redirection_url, "https://team.omkooora.com/payment/result");
const listed = (await server.ask(context("owner"), LIST)).data.entityPaymentAccounts;
const everything = JSON.stringify([mine, listed, (await server.ask(context("manager-a"), `{ myPaymentAccount { accounts { secret_key api_key hmac_secret public_key integration_card } } }`)).data]);
check("لا يعود مفتاحٌ ولا آخر أربعة ولا النص المشفّر — للجهة ولا للسوبر أدمن",
    [...Object.values(live), live.secret_key.slice(-4), stored.secret_key, stored.hmac_secret].some((k) => everything.includes(k)), false);
check("والسوبر أدمن يرى الحساب في القائمة", listed.map((row) => [row.owner_type, row.owner_name, row.mode, row.active, row.complete]), [["club", "نادي أ", "live", false, true]]);
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", public_key: live.secret_key } });
check("والسري في خانة العام يُرفض", r.error?.code, "KEY_INVALID");
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "test", secret_key: live.secret_key } });
check("ومفتاح الحقيقي في التجريبي يُرفض", r.error?.code, "KEY_INVALID");
r = await server.ask(context("coach-a1"), MINE);
check("وحساب الفريق منفصل عن حساب ناديه", [r.data.myPaymentAccount.owner_type, r.data.myPaymentAccount.accounts.every((a) => !a.secret_key)], ["team", true]);
check("وصفحة عودة الفريق: الصفحة العامة", r.data.myPaymentAccount.redirection_url, "https://omkooora.com/pay/result");

title("التفعيل: الحقيقي بعد اختبارٍ ناجح، والمفعّل واحد، والسوبر أدمن يُبلَّغ");
const ACTIVATE = (mode, active = true) => `mutation { setMyPaymentAccountActive(mode: "${mode}", active: ${active}) { status message } }`;
r = await server.ask(context("manager-a"), ACTIVATE("live"));
check("الحقيقي بلا اختبار اتصال: يُرفض", r.error?.code, "TEST_REQUIRED");
calls = [];
r = await server.ask(context("manager-a"), `mutation { testMyPaymentAccount(mode: "live") { ok } }`);
check("اختبار الاتصال بمفتاح النادي نفسه", [r.data.testMyPaymentAccount.ok, calls[0].headers.Authorization], [true, `Token ${live.secret_key}`]);
r = await server.ask(context("manager-a"), ACTIVATE("live"));
check("ثم يُفعَّل", [r.error, server.row("PaymentGatewayAccount", idOf("club", A, "live")).active], [null, true]);
const told = server.rows("Notification").filter((n) => n.id_user === "u-owner");
check("ويُبلَّغ السوبر أدمن في صندوق حسابه", [told.length, told[0]?.body.includes("نادي أ") && told[0]?.body.includes("الحقيقي")], [1, true]);
await server.ask(context("manager-a"), SAVE, { c: { mode: "test", ...keysFor("test", "T"), integration_card: "11" } });
r = await server.ask(context("manager-a"), ACTIVATE("test"));
check("تفعيل التجريبي يوقف الحقيقي", ["test", "live"].map((m) => server.row("PaymentGatewayAccount", idOf("club", A, m)).active), [true, false]);
check("ولا يُبلَّغ السوبر أدمن عن التجريبي", server.rows("Notification").filter((n) => n.id_user === "u-owner").length, 1);
r = await server.ask(context("manager-a"), `mutation ($c: myPaymentAccountInput!) { saveMyPaymentAccount(content: $c) { status } }`, { c: { mode: "test", integration_card: "" } });
check("والمفعّل لا يُترك ناقصاً", r.error?.code, "ACCOUNT_INCOMPLETE");
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "test", secret_key: keysFor("test", "N").secret_key } });
check("وتغيير المفتاح يُصفّر آخر اختبار", [r.error, server.row("PaymentGatewayAccount", idOf("club", A, "test")).last_test_ok], [null, null]);

// ══ التوجيه ══

title("لمن يُدفع: مطالبة النادي إلى حساب ذلك النادي");
const START = `mutation ($id: ID!) { startOnlinePayment(idPayment: $id) { id checkout_url } }`;
const routed = (accounts, claims = []) => {
    server.load({ ...seed(), PaymentGatewayAccount: accounts, RequestPayment: [...seed().RequestPayment, ...claims] });
    calls = [];
};
const txOf = (claim) => server.rows("PaymentTransaction").filter((tx) => tx.id_payment === claim).slice(-1)[0];

routed([accountRow("club", A, "live", "A"), accountRow("club", B, "live", "B")]);
r = await server.ask(context("coach-a1"), START, { id: "pay-a1" });
check("مطالبة نادي أ تُفتح بمفتاح نادي أ", [r.error, calls[0]?.headers?.Authorization], [null, `Token ${keysFor("live", "A").secret_key}`]);
check("والمعاملة على حساب نادي أ", [txOf("pay-a1")?.id_account, txOf("pay-a1")?.mode], [idOf("club", A, "live"), "live"]);
check("وإشعارها إلى رابط حساب نادي أ", calls[0].body.notification_url, `https://api.omkooora.com/webhooks/paymob/${idOf("club", A, "live")}`);
check("وصفحة الدفع بمفتاح نادي أ العام", r.data.startOnlinePayment.checkout_url.includes(keysFor("live", "A").public_key), true);
r = await server.ask(context("coach-b1"), START, { id: "pay-b1" });
check("ومطالبة نادي ب بمفتاح نادي ب", [r.error, calls.slice(-1)[0].headers.Authorization], [null, `Token ${keysFor("live", "B").secret_key}`]);

// مطالبةٌ يُصدرها نادٍ غير نادي الفريق (مسابقة نادي ب لفريقٍ من نادي أ): إلى حساب المُصدِر.
routed([accountRow("club", B, "live", "B")], [{ id: "pay-cross", id_club: B, id_team: "a1", fee_type: "competition_registration", amount: 7, status: "waiting" }]);
r = await server.ask(context("coach-a1"), START, { id: "pay-cross" });
check("مطالبة المسابقة من نادي ب لفريق أ1: إلى حساب نادي ب", [r.error, txOf("pay-cross")?.id_account], [null, idOf("club", B, "live")]);
r = await server.ask(context("coach-a1"), START, { id: "pay-a1" });
check("وناديه هو بلا حساب: لا دفع، والرسالة تقول ارفع الإيصال", [r.error?.code, r.error?.message], ["ONLINE_PAYMENT_OFF", A_.NO_ENTITY_ACCOUNT]);
const ONLINE = `{ requestPayments { id online_payable } }`;
const flags = async () => Object.fromEntries(((await server.ask(context("coach-a1"), ONLINE)).data?.requestPayments || []).map((p) => [p.id, p.online_payable]));
check("وزرّ كل مطالبة بحساب مُصدرها", await flags(), { "pay-a1": false, "pay-cross": true });
// pay-cross صارت لها معاملةٌ معلّقة، وما زالت تنتظر: زرّها باقٍ.
check("(المطالبة نفسها ما زالت تنتظر)", server.row("RequestPayment", "pay-cross").status, "waiting");

// كان: «لا رجوع إلى حساب المنصة الحقيقي» (2026-12-27). ومنذ 2026-12-29 المنصة تحصّل: نادٍ بلا حسابٍ
// والربط مفعّل يُدفع إلى حساب المنصة الحقيقي إن فعّله صاحب المنصة (test-platform-collects.mjs).
title("نادٍ بلا حساب والربط مفعّل: إلى حساب المنصة الحقيقي إن فُعّل");
routed([platformRow("live", { active: true })]);
r = await server.ask(context("coach-a1"), START, { id: "pay-a1" });
check("حساب المنصة الحقيقي مفعّل: يُدفع به", [r.error, server.rows("PaymentTransaction").map((tx) => [tx.id_account, tx.mode])],
    [null, [[A_.platformAccountId("live"), "live"]]]);
r = await server.ask(context("coach-a1"), `{ onlinePaymentAvailable }`);
check("وزرّه ظاهر", r.data.onlinePaymentAvailable, true);

title("تجربة المنصة باقية، وحساب النادي يسبقها");
routed([platformRow("test", { active: true, id_club: A })]);
r = await server.ask(context("coach-a1"), START, { id: "pay-a1" });
check("التجريبي المحصور بنادي أ: يعمل كما كان", [r.error, txOf("pay-a1")?.id_account, txOf("pay-a1")?.mode], [null, "paymob-test", "test"]);
check("وإشعاره على الرابط الأول", calls[0].body.notification_url, "https://api.omkooora.com/webhooks/paymob");
r = await server.ask(context("coach-b1"), START, { id: "pay-b1" });
check("ولا يمتدّ إلى نادي ب", r.error?.code, "ONLINE_PAYMENT_OFF");
routed([platformRow("test", { active: true, id_club: A }), accountRow("club", A, "test", "OWN")]);
r = await server.ask(context("coach-a1"), START, { id: "pay-a1" });
check("وحين يربط نادي أ حسابه: حسابه أولاً", txOf("pay-a1")?.id_account, idOf("club", A, "test"));

// ══ الإشعار ══

title("الإشعار: رابط كل حساب بسرّه وحده");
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
let nextTxn = 9000;
const eventFor = (tx, over = {}) => ({
    amount_cents: tx.amount_minor, created_at: "2026-12-27T10:00:00", currency: "OMR", error_occured: false,
    has_parent_transaction: false, id: ++nextTxn, integration_id: 4097558, is_3d_secure: true, is_auth: false,
    is_capture: false, is_refunded: false, is_standalone_payment: true, is_voided: false,
    order: { id: Number(tx.gateway_order_id), merchant_order_id: tx.special_reference }, owner: 1, pending: false,
    source_data: { pan: "0008", sub_type: "Visa", type: "card" }, success: true, data: { message: "Approved" }, ...over,
});

routed([accountRow("club", A, "live", "A"), accountRow("club", B, "live", "B"), platformRow("test", { active: false })]);
await server.ask(context("coach-a1"), START, { id: "pay-a1" });
const txA = txOf("pay-a1");
const paid = eventFor(txA);
const signedA = P.signHmac(paid, keysFor("live", "A").hmac_secret);
const signedB = P.signHmac(paid, keysFor("live", "B").hmac_secret);
const routeA = `/webhooks/paymob/${idOf("club", A, "live")}`, routeB = `/webhooks/paymob/${idOf("club", B, "live")}`;
check("توقيع نادي أ على رابط نادي ب: 401", await post(routeB, paid, signedA), 401);
check("وتوقيع نادي ب على رابط نادي أ: 401", await post(routeA, paid, signedB), 401);
check("وتوقيع نادي أ على الرابط الأول (المنصة وحدها): 401", await post("/webhooks/paymob", paid, signedA), 401);
check("ورقم حسابٍ لا يصحّ: 400", await post("/webhooks/paymob/not-an-id", paid, signedA), 400);
check("ولم يتغيّر شيء", [server.row("PaymentTransaction", txA.id).status, server.row("RequestPayment", "pay-a1").status], ["pending", "waiting"]);
// معاملة نادي أ يوقّعها نادي ب على رابطه هو: التوقيع صحيحٌ لحسابه، والمعاملة ليست له.
// سرّ كل نادٍ بيده: إشعارٌ موقّعٌ بحساب نادي ب لا يكتب شيئاً على معاملة نادي أ — يبقى في السجلّ وحده.
const eventsBefore = server.rows("PaymentGatewayEvent").length;
check("ومعاملة نادي أ بتوقيع نادي ب على رابط نادي ب: تُستلم ولا يُكتب عليها شيء", [await post(routeB, paid, signedB), server.row("PaymentTransaction", txA.id).attention ?? null, server.row("PaymentTransaction", txA.id).status, server.row("RequestPayment", "pay-a1").status], [200, null, "pending", "waiting"]);
check("ويبقى الإشعار في سجلّ البوابة", server.rows("PaymentGatewayEvent").length - eventsBefore, 1);
check("وعلى رابط نادي أ بتوقيعه: تُحتسب", [await post(routeA, paid, signedA), server.row("PaymentTransaction", txA.id).status, server.row("RequestPayment", "pay-a1").status, server.row("RequestPayment", "pay-a1").payment_method], [200, "paid", "submitted", "online"]);
check("ويُقبل الرقم في الاستعلام أيضاً — ولو ألحقت Paymob «?hmac=» به", await post(`/webhooks/paymob?account=${idOf("club", A, "live")}`, paid, signedA), 200);

// ══ مفتاح الطوارئ ══

title("الإيقاف: لا دفع جديد، ولا تفعيل من الجهة، وما دُفع قبله يُحتسب");
routed([accountRow("club", A, "live", "A")]);
await server.ask(context("coach-a1"), START, { id: "pay-a1" });
const before = txOf("pay-a1");
const SUSPEND = (suspended) => `mutation ($id: ID!) { setPaymentAccountSuspended(id: $id, suspended: ${suspended}, reason: "تحقق من الحساب البنكي") { status } }`;
r = await server.ask(context("owner"), SUSPEND(true), { id: idOf("club", A, "live") });
const frozen = server.row("PaymentGatewayAccount", idOf("club", A, "live"));
check("السوبر أدمن يوقف", [r.error, frozen.suspended, frozen.active, frozen.suspended_reason], [null, true, false, "تحقق من الحساب البنكي"]);
check("والنادي يُبلَّغ", server.rows("Notification").some((n) => n.id_club === A && n.body.includes("أوقفت إدارة المنصة")), true);
r = await server.ask(context("coach-a1"), START, { id: "pay-a1" });
check("لا دفع جديد", r.error?.code, "ONLINE_PAYMENT_OFF");
r = await server.ask(context("manager-a"), ACTIVATE("live"));
check("ولا يعيد النادي تفعيله", [r.error?.code, frozen.active], ["ACCOUNT_SUSPENDED", false]);
const late = eventFor(before);
check("ودفعةٌ بدأت قبل الإيقاف تُحتسب حين يصل إشعارها", [await post(routeA, late, P.signHmac(late, keysFor("live", "A").hmac_secret)), server.row("RequestPayment", "pay-a1").status], [200, "submitted"]);
const listedNow = (await server.ask(context("owner"), LIST)).data.entityPaymentAccounts;
check("والقائمة تقول موقوف وآخر دفعة", [listedNow[0].suspended, Boolean(listedNow[0].last_paid_at)], [true, true]);
r = await server.ask(context("owner"), SUSPEND(false), { id: idOf("club", A, "live") });
check("رفع الإيقاف لا يفعّل: الجهة تفعّل بنفسها", [r.error, frozen.suspended, frozen.active], [null, false, false]);
r = await server.ask(context("manager-a"), ACTIVATE("live"));
check("ثم يفعّل النادي", [r.error, frozen.active], [null, true]);
r = await server.ask(context("owner"), SUSPEND(true), { id: "paymob-test" });
check("ومفتاح الطوارئ لحسابات الجهات (حساب المنصة له صفحته)", r.error?.code, "ACCOUNT_NOT_FOUND");

// ══ مراجعة 2026-12-27 ══

title("تبديل مفاتيح حسابٍ حقيقي مفعّل: يُوقَف، ويُبلَّغ السوبر أدمن والجهة، ويُسجَّل بلا قيم");
const LIVE_A = idOf("club", A, "live");
const liveA = () => server.row("PaymentGatewayAccount", LIVE_A);
const swapped = keysFor("live", "Z");
routed([accountRow("club", A, "live", "A")]);
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", secret_key: swapped.secret_key, hmac_secret: swapped.hmac_secret } });
check("الحفظ يقول إن الحساب أُوقف وماذا يفعل", [r.error, /أُوقف الوضع الحقيقي/.test(r.data?.saveMyPaymentAccount?.message), /اختبر الاتصال/.test(r.data?.saveMyPaymentAccount?.message)], [null, true, true]);
check("والحساب موقوف حتى اختبارٍ ناجح", [liveA().active, liveA().last_test_ok, liveA().last_tested_at], [false, null, null]);
check("ولا دفع به الآن", (await server.ask(context("coach-a1"), START, { id: "pay-a1" })).error?.code, "ONLINE_PAYMENT_OFF");
check("والسوبر أدمن يُبلَّغ", server.rows("Notification").some((n) => n.id_user === "u-owner" && n.body.includes("مفاتيح حسابه الحقيقي") && n.body.includes("نادي أ")), true);
check("والجهة تُبلَّغ: إن لم تكن أنت فتواصل", server.rows("Notification").some((n) => n.id_club === A && n.body.includes("غُيّرت مفاتيح") && n.body.includes("تواصل")), true);
const logged = server.rows("ActionLog").filter((row) => row.action_name === "saveMyPaymentAccount");
check("وسجل العمليات: من ومتى وأيّ الخانات", [logged.length, logged[0]?.id_user, logged[0]?.entity_id, logged[0]?.id_club, logged[0]?.action_variables],
    [1, "u-manager-a", LIVE_A, A, "الوضع الحقيقي — secret_key، hmac_secret — أُوقف الحساب الحقيقي"]);
check("بلا قيمة مفتاحٍ ولا نصّه المشفّر", [swapped.secret_key, swapped.hmac_secret, liveA().secret_key].some((k) => JSON.stringify(server.rows("ActionLog")).includes(k)), false);
r = await server.ask(context("manager-a"), ACTIVATE("live"));
check("وإعادة التفعيل بلا اختبار: TEST_REQUIRED", r.error?.code, "TEST_REQUIRED");
await server.ask(context("manager-a"), `mutation { testMyPaymentAccount(mode: "live") { ok } }`);
r = await server.ask(context("manager-a"), ACTIVATE("live"));
check("وبعد الاختبار يُفعَّل", [r.error, liveA().active], [null, true]);

title("رقم التكامل وحده تغييرٌ كالمفاتيح، وإعادة إرسال المحفوظ ليست تغييراً");
routed([accountRow("club", A, "live", "A")]);
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", integration_card: "4097558", integration_omannet: "" } });
check("النموذج يعيد المحفوظ كما هو: يبقى مفعّلاً بلا سجلّ", [r.error, liveA().active, liveA().last_test_ok, server.rows("ActionLog").length], [null, true, true, 0]);
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", integration_card: "5550001" } });
check("رقم تكاملٍ آخر: يُوقَف ويُصفَّر الاختبار ويُسجَّل", [r.error, liveA().active, liveA().last_test_ok, server.rows("ActionLog")[0]?.action_variables],
    [null, false, null, "الوضع الحقيقي — integration_card — أُوقف الحساب الحقيقي"]);
routed([accountRow("club", A, "test", "T")]);
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "test", integration_card: "777" } });
const testA = server.row("PaymentGatewayAccount", idOf("club", A, "test"));
check("وفي التجريبي: يُصفَّر الاختبار ويبقى مفعّلاً (لا مال)، ولا يُبلَّغ السوبر أدمن", [testA.active, testA.last_test_ok, server.rows("Notification").filter((n) => n.id_user === "u-owner").length], [true, null, 0]);

title("دفعاتٌ معلّقة وقت التبديل: تُسوّى بالمفاتيح الحالية، ولا يُبدَّل ما بقي معلّقاً");
const minutesAgo = (m) => new Date(Date.now() - m * 60000);
const pendingTx = (over) => ({
    id: `tx-${Math.random()}`, purpose: "claim", id_payment: "pay-a1", id_team: "a1", id_club: A, id_account: LIVE_A, provider: "paymob",
    mode: "live", amount: 10, amount_minor: 10000, currency: "OMR", special_reference: `omk-${Math.random()}`, gateway_order_id: "990001",
    status: "pending", createdAt: minutesAgo(10), ...over,
});
server.load({ ...seed(), PaymentGatewayAccount: [accountRow("club", A, "live", "A")], PaymentTransaction: [pendingTx({})] });
calls = [];
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", secret_key: swapped.secret_key } });
check("دفعةٌ بدأت قبل عشر دقائق ولم يصل إشعارها: لا يُحفظ", [r.error?.code, /دقيقة/.test(r.error?.message || "")], ["PAYMENTS_IN_FLIGHT", true]);
check("والحساب مفعّل: يُقال أوقفه أولاً، وإلا لا يأتي الوقت", /أوقف الوضع أولاً حتى لا تبدأ دفعات جديدة/.test(r.error?.message || ""), true);
server.row("PaymentGatewayAccount", LIVE_A).active = false;
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", secret_key: swapped.secret_key } });
check("وموقوفاً: الرسالة تطلب الانتظار وحده", [r.error?.code, /أوقف الوضع/.test(r.error?.message || "")], ["PAYMENTS_IN_FLIGHT", false]);
server.row("PaymentGatewayAccount", LIVE_A).active = true;
check("وسُئل عنها Paymob بمفتاح الـAPI الحالي قبل الرفض", calls.find((c) => c.pathname === "/api/auth/tokens")?.body, { api_key: keysFor("live", "A").api_key });
check("والمفاتيح كما كانت، والحساب مفعّل", [liveA().active, decryptSecret(liveA().secret_key)], [true, keysFor("live", "A").secret_key]);
check("ولم يُكتب سجلّ تبديل", server.rows("ActionLog").length, 0);
server.load({ ...seed(), PaymentGatewayAccount: [accountRow("club", A, "live", "A")], PaymentTransaction: [pendingTx({ createdAt: minutesAgo(120) })] });
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", secret_key: swapped.secret_key } });
check("ودفعةٌ خرجت من المهلة (ساعتان) لا تمنع", [r.error, liveA().active], [null, false]);
const settledObj = { amount_cents: 10000, currency: "OMR", id: 4242, success: true, pending: false, is_auth: false, order: { id: 990001, merchant_order_id: null } };
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options) => (new URL(url).pathname === "/api/ecommerce/orders/transaction_inquiry"
    ? new Response(JSON.stringify(settledObj), { status: 200 }) : realFetch(url, options));
const inflight = pendingTx({});
server.load({ ...seed(), PaymentGatewayAccount: [accountRow("club", A, "live", "A")], PaymentTransaction: [inflight] });
r = await server.ask(context("manager-a"), SAVE, { c: { mode: "live", secret_key: swapped.secret_key } });
check("ودفعةٌ نجحت ولم يصل إشعارها: تُسوّى بالمفاتيح الحالية ثم يُحفظ", [r.error, server.row("PaymentTransaction", inflight.id).status, server.row("RequestPayment", "pay-a1").status, liveA().active], [null, "paid", "submitted", false]);
globalThis.fetch = realFetch;

title("الوضع التجريبي لنادٍ حقيقي: المطالبة تقول ذلك");
routed([accountRow("club", A, "test", "T")]);
r = await server.ask(context("coach-a1"), `{ requestPayments { id online_payable online_test } }`);
check("زرّ مطالبة نادي أ: متاح وتجريبي", r.data.requestPayments.find((p) => p.id === "pay-a1"), { id: "pay-a1", online_payable: true, online_test: true });
routed([accountRow("club", A, "live", "A")]);
r = await server.ask(context("coach-a1"), `{ requestPayments { id online_payable online_test } }`);
check("وفي الحقيقي: متاح وغير تجريبي", r.data.requestPayments.find((p) => p.id === "pay-a1"), { id: "pay-a1", online_payable: true, online_test: false });

title("ما حول ذلك");
check("حارس الأقسام: «الفرق» للنادي و«المصروفات» للفريق — يكفي أحدهما",
    ["saveMyPaymentAccount", "setMyPaymentAccountActive", "testMyPaymentAccount"].map(modulesOfMutation), Array(3).fill(["teams", "finance"]));
check("معرّف حساب الجهة ثابتٌ لكل (جهة، وضع) ومختلف بينها", [
    idOf("club", A, "live") === idOf("club", A, "live"), new Set([idOf("club", A, "live"), idOf("club", A, "test"), idOf("team", A, "live"), idOf("club", B, "live")]).size,
    /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(idOf("club", A, "live")),
], [true, 4, true]);

hook.close();
done();
