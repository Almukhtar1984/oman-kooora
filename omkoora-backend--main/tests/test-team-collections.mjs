// «المدفوعات والمطالبات المالية» في لوحة الفريق (2026-12-27).
//
// الفريق يطالب أعضاءه وداعميه، ولكل دافعٍ رابطٌ عام فريد، والمال إلى حساب الفريق في Paymob.
//   • القرارات المحضة: المبلغ، والرابط، والإيصال، والتقدّم.
//   • الأبواب: الفريق وحده — حسابه وحساباته الفرعية — لفريقه هو.
//   • الصفحة العامة: بلا دخول، لا هاتف ولا رقم مدني ولا دافعٍ آخر، وحدّ معدّل.
//   • الدفع بحساب الفريق، والإشعار على رابط حسابه، والإيصال، والإلغاء.
//
//   node tests/test-team-collections.mjs

import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

process.env.AI_ENC_KEY = "team-collections-tests-only";
delete process.env.PUBLIC_API_URL;

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);
const express = createRequire(path.join(backend, "package.json"))("express");

const server = await memoryServer();
const C = await load("src/Helpers/teamCollections.mjs");
const P = await load("src/Helpers/paymob.mjs");
const A_ = await load("src/Helpers/paymentAccounts.mjs");
const { mountPaymobWebhook } = await load("src/Helpers/paymobWebhook.mjs");
const { moduleOfMutation } = await load("src/Helpers/clubModules.mjs");
const { encryptSecret } = await load("src/Helpers/Secrets.mjs");

let calls = [], nextOrder = 800100;
globalThis.fetch = async (url, options = {}) => {
    const { pathname } = new URL(url);
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ pathname, headers: options.headers, body });
    const reply = (status, data) => new Response(JSON.stringify(data), { status });
    if (pathname === "/v1/intention/") {
        nextOrder += 1;
        return reply(201, { id: `pi_${nextOrder}`, intention_order_id: nextOrder, client_secret: `omn_csk_test_${nextOrder}` });
    }
    if (pathname === "/api/auth/tokens") return reply(201, { token: "t" });
    if (pathname === "/api/ecommerce/orders/transaction_inquiry") return reply(404, {});
    return reply(404, {});
};

const keysFor = (tag) => ({ secret_key: `omn_sk_live_SECRET${tag}SECRET`, public_key: `omn_pk_live_PUBLIC${tag}PUBLIC`, hmac_secret: `HMAC${tag}HMAC${tag}`, api_key: `API${tag}APIKEY${tag}` });
const teamAccount = (team, over = {}) => {
    const keys = keysFor(team);
    return {
        id: A_.entityAccountId("team", team, "live"), provider: "paymob", mode: "live", ...A_.ownerColumns("team", team),
        secret_key: encryptSecret(keys.secret_key), public_key: keys.public_key, hmac_secret: encryptSecret(keys.hmac_secret),
        api_key: encryptSecret(keys.api_key), integration_card: "4097558", active: true, suspended: false, last_test_ok: true, ...over,
    };
};
// حسابات الفرق وراء مفتاح «ربط حسابات الأندية» و«ربط حسابات الفرق» منذ 2026-12-29: هنا مفعّلان — الاختبار لما بعد
// تفعيله. والمطفأ (الافتراضي) في test-platform-collects.mjs.
const LINKING_ON = [{ id: "default", club_accounts_enabled: true, team_accounts_enabled: true }];
const extra = () => ({
    PaymentSetting: LINKING_ON,
    PaymentGatewayAccount: ["a1", "a2", "b1"].map((team) => teamAccount(team)),
    PaymentTransaction: [], PaymentGatewayEvent: [], Notification: [], TeamCollection: [], TeamCollectionPayer: [],
});
const world = accessWorld(server, extra);
const { seed, context, as, door, check, title, done } = world;

// ══ القرارات المحضة ══

title("القرارات المحضة");
check("المبلغ بالريال بثلاث خانات بين الحدّين", [5, "12.5", 0.1, 5000, 1.234].map(C.normalizeCollectionAmount), [5, 12.5, 0.1, 5000, 1.234]);
check("وما سواه null", [0, -1, 0.05, 5000.001, 1.2345, "abc", "", null].map(C.normalizeCollectionAmount), Array(8).fill(null));
const tokens = Array.from({ length: 200 }, C.newToken);
check("الرابط: 43 حرفاً (256 بت) بشكله، ولا يتكرر", [tokens.every(C.isTokenShape), new Set(tokens).size, Buffer.from(tokens[0], "base64url").length], [true, 200, 32]);
check("وما ليس رابطاً يُرفض قبل القاعدة", ["", "abc", `${tokens[0]}x`, null, 5, "../../etc"].map(C.isTokenShape), Array(6).fill(false));
check("المطالبة: العنوان والسبب والمبلغ والدافعون", [
    C.collectionProblem({ reason: "support", amount: 5, payers: [{}] })?.code,
    C.collectionProblem({ title: "x", reason: "nope", amount: 5, payers: [{}] })?.code,
    C.collectionProblem({ title: "x", reason: "subscriptions", amount: 0, payers: [{}] })?.code,
    C.collectionProblem({ title: "x", reason: "subscriptions", open_amount: true, payers: [{}] })?.code,
    C.collectionProblem({ title: "x", reason: "support", open_amount: true, public_link: true }),
    C.collectionProblem({ title: "x", reason: "contributions", amount: 3 })?.code,
], ["TITLE_REQUIRED", "REASON_INVALID", "AMOUNT_INVALID", "OPEN_AMOUNT_SUPPORT_ONLY", null, "PAYERS_REQUIRED"]);
check("الهاتف أرقامٌ وحدها", [C.normalizePhone("+968 9123-4567"), C.normalizePhone("٩١٢٣٤٥٦٧"), C.normalizePhone("abc")], ["+96891234567", "91234567", null]);
check("رقم الإيصال: R-سنةشهر مسقط-12 حرفاً", C.receiptNumber({ id: "3f9a1c07-b2d4-4e5f-8a9b-0c1d2e3f4a5b" }, new Date("2026-12-31T21:30:00Z")), "R-2701-3F9A1C07B2D4");
check("التقدّم: المدفوع والمتبقّي", C.progressOf({ amount: 10 }, [
    { kind: "member", status: "paid", paid_amount: 10 }, { kind: "guest", status: "unpaid" }, { kind: "public", status: "paid", paid_amount: 4 },
]), { payer_count: 2, paid_count: 2, unpaid_count: 1, test_count: 0, paid_total: 14, expected_total: 20, remaining_total: 10 });
check("والتجريبي لا يدخل المجموع ولا التقدّم", C.progressOf({ amount: 10 }, [
    { kind: "member", status: "paid", paid_amount: 10, test: true }, { kind: "guest", status: "unpaid" }, { kind: "guest", status: "reversed", paid_amount: 10 },
]), { payer_count: 3, paid_count: 0, unpaid_count: 3, test_count: 1, paid_total: 0, expected_total: 30, remaining_total: 30 });
check("ونصّ واتساب بلا هاتفٍ ولا رقم", C.whatsappText({ teamName: "الأول", title: "اشتراك", amount: 5, url: "https://omkooora.com/pay/x" }), "الأول: اشتراك — 5 ر.ع\nللدفع الإلكتروني: https://omkooora.com/pay/x");

// ══ الأبواب ══

const CREATE = `mutation ($c: teamCollectionInput!) { createTeamCollection(content: $c) { id title payer_count payers { name kind link } } }`;
const content = { title: "اشتراك ديسمبر", reason: "subscriptions", amount: 5, payers: [{ name: "ضيف", phone: "91234567" }] };
const TEAMS = ["coach-a1", "helper-a1", "coach-a2", "coach-b1"];
await door("createTeamCollection: الفريق يطالب", CREATE, { c: content }, TEAMS);

const seeded = (over = {}) => ({
    TeamCollection: [{ id: "col-a1", id_team: "a1", id_club: "club-a", title: "اشتراك", reason: "subscriptions", amount: 5, status: "open", public_token: null, ...over }],
    TeamCollectionPayer: [{ id: "py-a1", id_collection: "col-a1", id_team: "a1", kind: "guest", name: "ضيف", phone: "91234567", token: C.newToken(), amount: 5, status: "unpaid" }],
});
const colWorld = accessWorld(server, () => ({ ...extra(), ...seeded() }));
await colWorld.door("cancelTeamCollection: فريقها وحده", `mutation { cancelTeamCollection(id: "col-a1") { status } }`, {}, ["coach-a1", "helper-a1"]);
await colWorld.door("addCollectionPayers: فريقها وحده", `mutation { addCollectionPayers(id: "col-a1", payers: [{ name: "آخر" }]) { id } }`, {}, ["coach-a1", "helper-a1"]);

title("القراءة: الفريق لمطالباته، وغيره لا");
for (const who of Object.keys(world.WHO)) {
    const { error } = await colWorld.as(who, `{ teamCollections { account_ready collections { id } } }`);
    check(`teamCollections: ${TEAMS.includes(who) ? "يقرأ" : "يُرفض"} ${who}`, Boolean(error), !TEAMS.includes(who));
}
let r = await colWorld.as("coach-a2", `{ teamCollections { collections { id } } }`);
check("والفريق الشقيق لا يرى مطالبات أ1", r.data.teamCollections.collections, []);

// ══ الإنشاء ══

title("الإنشاء: بحساب الفريق، والعضو من فريقه باسمه المسجّل");
server.load({ ...seed(), PaymentGatewayAccount: [] });
r = await server.ask(context("coach-a1"), CREATE, { c: content });
check("بلا حساب Paymob مفعّل للفريق: لا مطالبة", r.error?.code, "NO_TEAM_ACCOUNT");
r = await server.ask(context("coach-a1"), `{ teamCollections { account_ready can_link } }`);
check("والصفحة تقول ذلك، ورأس الفريق يربطه", r.data.teamCollections, { account_ready: false, can_link: true });
r = await server.ask(context("helper-a1"), `{ teamCollections { can_link } }`);
check("والحساب الفرعي يُطلب منه أن يطلبه من رأسه", r.data.teamCollections.can_link, false);

server.load(seed().PaymentGatewayAccount ? { ...seed() } : seed());
r = await server.ask(context("coach-a1"), `{ collectionCandidates { id_person name role } }`);
const candidates = r.data.collectionCandidates;
check("المرشّحون: أعضاء الفريق ولاعبوه وجهازه — بأسمائهم، بلا هاتف", [candidates.map((c) => c.id_person).sort(), JSON.stringify(candidates).includes("9000")],
    [["coach-a1", "helper-a1", "member-a1", "player-a1", "tech-a1"], false]);
r = await server.ask(context("coach-a1"), CREATE, { c: { ...content, payers: [{ id_person: "player-b1" }] } });
check("ومن ليس في الفريق يُرفض", r.error?.code, "PAYER_NOT_IN_TEAM");
r = await server.ask(context("coach-a1"), CREATE, { c: { ...content, payers: [{ id_person: "player-a1", name: "اسمٌ مكتوب" }, { id_person: "player-a1" }, { name: "  سالم   الحارثي ", phone: "9123 4567" }] } });
const made = r.data?.createTeamCollection;
check("العضو باسمه المسجّل، ومكرّره دافعٌ واحد، وغير المسجّل باسمه", [r.error, made?.payers.map((p) => [p.kind, p.name])], [null, [["member", "player-a1"], ["guest", "سالم الحارثي"]]]);
const rows = server.rows("TeamCollectionPayer");
check("لكل دافعٍ رابطٌ فريد على omkooora.com", [new Set(rows.map((p) => p.token)).size, made.payers.every((p, i) => p.link === `https://omkooora.com/pay/${rows[i].token}`)], [2, true]);
check("وهاتف الضيف محفوظٌ أرقاماً", rows[1].phone, "91234567");
r = await server.ask(context("coach-a1"), CREATE, { c: { title: "دعم الموسم", reason: "support", open_amount: true, public_link: true } });
const openCol = server.rows("TeamCollection").find((c) => c.title === "دعم الموسم");
check("ورابطٌ عام مفتوح بمبلغٍ مفتوح للدعم", [r.error, openCol?.amount, C.isTokenShape(openCol?.public_token)], [null, null, true]);
r = await server.ask(context("coach-a1"), `{ teamCollections { collections { title public_url public_whatsapp_url payers { whatsapp_url } } } }`);
const listed = r.data.teamCollections.collections;
check("ومشاركة واتساب بنصٍّ جاهز", [
    listed.find((c) => c.title === "دعم الموسم").public_whatsapp_url.startsWith("https://wa.me/?text="),
    listed.find((c) => c.title === "اشتراك ديسمبر").payers[1].whatsapp_url.startsWith("https://wa.me/91234567?text="),
], [true, true]);

// ══ الصفحة العامة ══

title("الصفحة العامة: الرابط هو الإذن، ولا يكشف إلا صاحبه");
let ip = 0;
const visitor = () => ({ isAuth: false, req: { ip: `10.0.0.${++ip}`, headers: {} } });
const PUBLIC = `query ($t: String!) { publicCollection(token: $t) { kind team_name title reason amount open_amount status payer_name paid pending payable test receipt { receipt_no payer_name amount paid_at team_name title gateway_txn_id } } }`;
const guest = rows[1];
r = await server.ask(visitor(), PUBLIC, { t: guest.token });
check("بلا دخول: الفريق والسبب والمبلغ واسم صاحب الرابط", [r.error, r.data.publicCollection.kind, r.data.publicCollection.team_name, r.data.publicCollection.reason, r.data.publicCollection.amount, r.data.publicCollection.payer_name, r.data.publicCollection.payable],
    [null, "personal", "الأول", "اشتراكات", 5, "سالم الحارثي", true]);
check("ولا هاتف ولا اسم دافعٍ آخر", ["91234567", "player-a1", "card-"].some((text) => JSON.stringify(r.data).includes(text)), false);
// الرابط المزوَّر بحرفٍ أخير غير حرفه: «A» ثابتةً كانت تطابقه مرةً في كل نحو 64 تشغيلاً.
const forged = guest.token.slice(0, -1) + (guest.token.endsWith("A") ? "B" : "A");
for (const bad of ["", "nope", forged]) {
    const res = await server.ask(visitor(), PUBLIC, { t: bad });
    check(`رابطٌ لا وجود له (${bad.length} حرفاً): لا شيء`, [res.error, res.data.publicCollection], [null, null]);
}
r = await server.ask(visitor(), PUBLIC, { t: openCol.public_token });
check("والرابط المفتوح بلا اسم أحد", [r.data.publicCollection.kind, r.data.publicCollection.payer_name, r.data.publicCollection.open_amount], ["open", null, true]);

// ══ الدفع ══

title("الدفع: بحساب الفريق، وإلى رابطه، والإيصال");
const START = `mutation ($t: String!, $a: Float, $n: String) { startCollectionPayment(token: $t, amount: $a, name: $n) { id token checkout_url } }`;
calls = [];
r = await server.ask(visitor(), START, { t: guest.token, a: 1 });
check("يفتح صفحة Paymob بمفتاح الفريق نفسه", [r.error, calls[0]?.headers?.Authorization], [null, `Token ${keysFor("a1").secret_key}`]);
check("بالمبلغ الثابت لا بما أُرسل", calls[0].body.amount, 5000);
check("وإشعاره إلى رابط حساب الفريق، وعودته إلى رابط الدافع", [calls[0].body.notification_url, calls[0].body.redirection_url],
    [`https://api.omkooora.com/webhooks/paymob/${A_.entityAccountId("team", "a1", "live")}`, `https://omkooora.com/pay/${guest.token}/result`]);
check("والفاتورة باسم الدافع والفريق، بلا هاتفٍ ولا بريد", [calls[0].body.billing_data.first_name, calls[0].body.billing_data.last_name, calls[0].body.billing_data.phone_number, calls[0].body.billing_data.email],
    ["سالم الحارثي", "الأول", "NA", "noreply@omkooora.com"]);
const tx = server.rows("PaymentTransaction")[0];
check("والمعاملة تحصيلٌ على حساب الفريق", [tx.purpose, tx.id_payment, tx.id_team, tx.id_account, tx.amount_minor], ["collection", guest.id, "a1", A_.entityAccountId("team", "a1", "live"), 5000]);
r = await server.ask(visitor(), PUBLIC, { t: guest.token });
check("والصفحة تقول: دفعةٌ بدأت", [r.data.publicCollection.pending, r.data.publicCollection.paid], [true, false]);

const app = express();
mountPaymobWebhook(app);
const hook = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const post = (route, obj, hmac) => new Promise((resolve, reject) => {
    const data = JSON.stringify({ type: "TRANSACTION", obj });
    const req = http.request({ port: hook.address().port, host: "127.0.0.1", path: `${route}?hmac=${hmac}`, method: "POST", headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } },
        (res) => { res.resume(); res.on("end", () => resolve(res.statusCode)); });
    req.on("error", reject);
    req.end(data);
});
let nextTxn = 7000;
const eventFor = (t, over = {}) => ({
    amount_cents: t.amount_minor, created_at: "2026-12-27T10:00:00", currency: "OMR", error_occured: false, has_parent_transaction: false,
    id: ++nextTxn, integration_id: 4097558, is_3d_secure: true, is_auth: false, is_capture: false, is_refunded: false,
    is_standalone_payment: true, is_voided: false, order: { id: Number(t.gateway_order_id), merchant_order_id: t.special_reference },
    owner: 1, pending: false, source_data: { pan: "0008", sub_type: "Visa", type: "card" }, success: true, data: { message: "Approved" }, ...over,
});
const routeOf = (team) => `/webhooks/paymob/${A_.entityAccountId("team", team, "live")}`;
const pay = (t, team = "a1") => { const e = eventFor(t); return post(routeOf(team), e, P.signHmac(e, keysFor(team).hmac_secret)); };

const wrong = eventFor(tx);
check("توقيع فريقٍ آخر على رابط فريق أ1: 401", await post(routeOf("a1"), wrong, P.signHmac(wrong, keysFor("a2").hmac_secret)), 401);
check("والنجاح بتوقيع الفريق: 200", await pay(tx), 200);
const paidRow = server.row("TeamCollectionPayer", guest.id);
check("الدافع مدفوعٌ برقم إيصاله ورقم العملية", [paidRow.status, Number(paidRow.paid_amount), /^R-\d{4}-[0-9A-F]{12}$/.test(paidRow.receipt_no), Boolean(paidRow.gateway_txn_id), paidRow.test], ["paid", 5, true, true, false]);
check("والفريق يُبلَّغ باسم الدافع والإيصال", server.rows("Notification").some((n) => n.id_team === "a1" && n.body.includes("سالم الحارثي") && n.body.includes(paidRow.receipt_no)), true);
r = await server.ask(visitor(), PUBLIC, { t: guest.token });
const receipt = r.data.publicCollection.receipt;
check("والصفحة تعرض الإيصال", [r.data.publicCollection.paid, r.data.publicCollection.payable, receipt.receipt_no, receipt.payer_name, receipt.amount, receipt.team_name, receipt.title, receipt.gateway_txn_id],
    [true, false, paidRow.receipt_no, "سالم الحارثي", 5, "الأول", "اشتراك ديسمبر", paidRow.gateway_txn_id]);
check("بتاريخ مسقط", receipt.paid_at, (await load("src/Helpers/omanTime.mjs")).muscatStamp(paidRow.paid_at));
r = await server.ask(visitor(), START, { t: guest.token });
check("ولا دفع ثانٍ على رابطٍ دُفع", r.error?.code, "ALREADY_PAID");
r = await server.ask(context("coach-a1"), `{ teamCollections { collections { title paid_count unpaid_count paid_total expected_total remaining_total } } }`);
check("والسجلّ: مدفوعٌ ومتبقٍّ", r.data.teamCollections.collections.find((c) => c.title === "اشتراك ديسمبر"),
    { title: "اشتراك ديسمبر", paid_count: 1, unpaid_count: 1, paid_total: 5, expected_total: 10, remaining_total: 5 });

title("الرابط المفتوح: داعمٌ جديد برابطه هو، ومبلغه بين الحدّين");
r = await server.ask(visitor(), START, { t: openCol.public_token, a: 0.01, n: "x" });
check("مبلغٌ دون الحدّ يُرفض", r.error?.code, "AMOUNT_INVALID");
calls = [];
r = await server.ask(visitor(), START, { t: openCol.public_token, a: 12.5, n: "  محبّ  الفريق  " });
const supporter = server.rows("TeamCollectionPayer").find((p) => p.kind === "public");
check("يُنشأ له دافعٌ برابطه، وتعود صفحة Paymob إليه", [r.error, supporter?.name, Number(supporter?.amount), r.data?.startCollectionPayment?.token === supporter?.token, calls[0]?.body?.redirection_url],
    [null, "محبّ الفريق", 12.5, true, `https://omkooora.com/pay/${supporter?.token}/result`]);
await pay(server.rows("PaymentTransaction").find((t) => t.id_payment === supporter.id));
check("ويُحتسب بمبلغه", [server.row("TeamCollectionPayer", supporter.id).status, Number(server.row("TeamCollectionPayer", supporter.id).paid_amount)], ["paid", 12.5]);
r = await server.ask(visitor(), START, { t: openCol.public_token, a: 3 });
check("وبلا اسم: «داعم»", server.rows("TeamCollectionPayer").filter((p) => p.kind === "public").slice(-1)[0].name, "داعم");

title("الإلغاء يعطّل الروابط، والمال الذي وصل لا يضيع");
const member = rows[0];
await server.ask(visitor(), START, { t: member.token });
const inFlight = server.rows("PaymentTransaction").find((t) => t.id_payment === member.id);
const col = server.rows("TeamCollection").find((c) => c.title === "اشتراك ديسمبر");
r = await server.ask(context("coach-a2"), `mutation ($id: ID!) { cancelTeamCollection(id: $id) { status } }`, { id: col.id });
check("فريقٌ آخر لا يلغيها", r.error?.code, "COLLECTION_NOT_FOUND");
r = await server.ask(context("helper-a1"), `mutation ($id: ID!) { cancelTeamCollection(id: $id) { status } }`, { id: col.id });
check("الحساب الفرعي للفريق يلغيها", [r.error, server.row("TeamCollection", col.id).status], [null, "cancelled"]);
r = await server.ask(visitor(), START, { t: member.token });
check("ورابطها لا يفتح دفعاً", r.error?.code, "COLLECTION_CANCELLED");
r = await server.ask(visitor(), PUBLIC, { t: member.token });
check("والصفحة تقول أُلغيت", [r.data.publicCollection.status, r.data.publicCollection.payable], ["cancelled", false]);
check("ودفعةٌ بدأت قبل الإلغاء تُحتسب وتُعلَّم", [await pay(inFlight), server.row("TeamCollectionPayer", member.id).status, server.row("PaymentTransaction", inFlight.id).attention], [200, "paid", "collection_cancelled"]);
r = await server.ask(context("coach-a1"), `{ teamCollections { collections { title public_url } } }`);
check("وما دُفع يبقى في السجلّ", r.data.teamCollections.collections.length, 2);

title("الحساب الموقوف، وحدّ المعدّل");
const frozen = server.row("PaymentGatewayAccount", A_.entityAccountId("team", "a1", "live"));
frozen.suspended = true; frozen.active = false;
r = await server.ask(visitor(), START, { t: openCol.public_token, a: 2 });
check("حساب الفريق موقوف: لا دفع", r.error?.code, "TEAM_PAYMENT_OFF");
r = await server.ask(visitor(), PUBLIC, { t: openCol.public_token });
check("والصفحة لا تعرض زرّاً", r.data.publicCollection.payable, false);
frozen.suspended = false; frozen.active = true;
const same = visitor();
let limited = null;
for (let i = 0; i < 21; i++) limited = (await server.ask(same, START, { t: "x".repeat(43) })).error?.code;
check("عشرون محاولة دفعٍ لكل عنوان في عشر دقائق، ثم يُرفض", limited, "RATE_LIMITED");
check("وعنوانٌ آخر يمرّ", (await server.ask(visitor(), START, { t: "x".repeat(43) })).error?.code, "LINK_NOT_FOUND");

// ══ مراجعة المرحلة ب (2026-12-27) ══

title("الدفع التجريبي لا يُحسب مالاً، ويدفع صاحبه حقاً حين يصير الحساب حقيقياً");
const TEST_A1 = A_.entityAccountId("team", "a1", "test");
const testAccount = { ...teamAccount("a1"), id: TEST_A1, mode: "test" };
const freshCol = (over = {}) => ({ id: "col-t", id_team: "a1", id_club: "club-a", title: "اشتراك تجريبي", reason: "subscriptions", amount: 5, status: "open", public_token: C.newToken(), createdAt: new Date(), ...over });
const freshPayer = (over = {}) => ({ id: "py-t", id_collection: "col-t", id_team: "a1", kind: "guest", name: "ضيف التجربة", token: C.newToken(), amount: 5, status: "unpaid", test: false, createdAt: new Date(), ...over });
server.load({ ...seed(), PaymentGatewayAccount: [testAccount, { ...teamAccount("a1"), active: false }], TeamCollection: [freshCol()], TeamCollectionPayer: [freshPayer()], PaymentTransaction: [], Notification: [] });
const tPayer = server.row("TeamCollectionPayer", "py-t");
await server.ask(visitor(), START, { t: tPayer.token });
const tTx = server.rows("PaymentTransaction").slice(-1)[0];
const testEvent = eventFor(tTx);
check("دفعةٌ تجريبية على رابط حساب الفريق التجريبي", [tTx.mode, await post(`/webhooks/paymob/${TEST_A1}`, testEvent, P.signHmac(testEvent, keysFor("a1").hmac_secret))], ["test", 200]);
check("الدافع «مدفوع» تجريبياً بإيصال", [tPayer.status, tPayer.test, Boolean(tPayer.receipt_no)], ["paid", true, true]);
r = await server.ask(context("coach-a1"), `{ teamCollections { collections { paid_count unpaid_count test_count paid_total remaining_total } } }`);
check("ولا يدخل المجموع ولا التقدّم", r.data.teamCollections.collections[0], { paid_count: 0, unpaid_count: 1, test_count: 1, paid_total: 0, remaining_total: 5 });
r = await server.ask(visitor(), PUBLIC, { t: tPayer.token });
check("والصفحة تعرض إيصاله تجريبياً ما دام الحساب تجريبياً", [r.data.publicCollection.paid, r.data.publicCollection.payable, r.data.publicCollection.test], [true, false, true]);
check("ولا دفع تجريبيٌّ ثانٍ", (await server.ask(visitor(), START, { t: tPayer.token })).error?.code, "ALREADY_PAID");
server.row("PaymentGatewayAccount", TEST_A1).active = false;
server.row("PaymentGatewayAccount", A_.entityAccountId("team", "a1", "live")).active = true;
r = await server.ask(visitor(), `query ($t: String!) { publicCollection(token: $t) { paid payable previous_test receipt { receipt_no } } }`, { t: tPayer.token });
check("صار الحساب حقيقياً: يدفع حقاً، والصفحة تقول إن السابقة كانت تجريبية", r.data.publicCollection, { paid: false, payable: true, previous_test: true, receipt: null });
r = await server.ask(visitor(), START, { t: tPayer.token });
const realTx = server.rows("PaymentTransaction").slice(-1)[0];
check("ويُفتح الدفع بالحساب الحقيقي", [r.error, realTx.mode], [null, "live"]);
await pay(realTx);
check("والدفعة الحقيقية تحلّ محلّ التجريبية بإيصالٍ جديد", [tPayer.status, tPayer.test, tPayer.id_transaction === realTx.id], ["paid", false, true]);
r = await server.ask(context("coach-a1"), `{ teamCollections { collections { paid_count test_count paid_total } } }`);
check("وتُحسب", r.data.teamCollections.collections[0], { paid_count: 1, test_count: 0, paid_total: 5 });

title("ما يحتاج نظراً: يظهر للفريق بالعربية، ويُبلَّغ به، والمسترجَع لا يُحسب");
const ATTN = `{ teamCollections { attention { reason reason_label amount gateway_txn_id payer_name collection_title test } collections { paid_count paid_total payers { name status } } } }`;
const notesBefore = server.rows("Notification").length;
const second = eventFor(realTx, { id: 999001 });
await post(routeOf("a1"), second, P.signHmac(second, keysFor("a1").hmac_secret));
check("عمليةٌ ثانية ناجحة: يُبلَّغ الفريق برقمها", server.rows("Notification").slice(notesBefore).some((n) => n.id_team === "a1" && n.body.includes("999001") && n.body.includes("تحتاج نظراً")), true);
r = await server.ask(context("coach-a1"), ATTN);
check("وتظهر في «تحتاج نظراً»", r.data.teamCollections.attention[0], { reason: "second_charge", reason_label: "عمليةٌ ثانية ناجحة على صفحة الدفع نفسها", amount: 5, gateway_txn_id: realTx.gateway_txn_id, payer_name: "ضيف التجربة", collection_title: "اشتراك تجريبي", test: false });
const refund = eventFor(realTx, { id: Number(realTx.gateway_txn_id), is_refunded: true });
await post(routeOf("a1"), refund, P.signHmac(refund, keysFor("a1").hmac_secret));
check("الاسترجاع: الدافع «مسترجع»", tPayer.status, "reversed");
check("ويُبلَّغ الفريق", server.rows("Notification").some((n) => n.id_team === "a1" && n.body.includes("استُرجعت دفعة ضيف التجربة")), true);
r = await server.ask(context("coach-a1"), ATTN);
check("ولا يُحسب، ويظهر سببه", [r.data.teamCollections.collections[0].paid_count, r.data.teamCollections.collections[0].paid_total, r.data.teamCollections.collections[0].payers[0].status, r.data.teamCollections.attention[0].reason_label],
    [0, 0, "reversed", "استُرجعت من لوحة Paymob"]);
r = await server.ask(visitor(), `query ($t: String!) { publicCollection(token: $t) { paid payable reversed } }`, { t: tPayer.token });
check("وصاحبه يرى أنها استُرجعت ويدفع ثانيةً إن شاء", r.data.publicCollection, { paid: false, payable: true, reversed: true });
r = await server.ask(context("coach-b1"), ATTN);
check("وفريقٌ آخر لا يرى شيئاً منها", r.data.teamCollections.attention, []);

title("الرابط المفتوح: المتروك لا يظهر ولا يتكدّس");
const OPEN_TOKEN = C.newToken();
const hourAgo = (h) => new Date(Date.now() - h * 3600000);
server.load({
    ...seed(), PaymentTransaction: [], TeamCollection: [freshCol({ amount: null, reason: "support", public_token: OPEN_TOKEN })],
    TeamCollectionPayer: [
        freshPayer({ id: "pub-old", kind: "public", name: "داعم", amount: 3, createdAt: hourAgo(30) }),
        freshPayer({ id: "pub-new", kind: "public", name: "داعم", amount: 3, createdAt: hourAgo(1) }),
        freshPayer({ id: "pub-paid", kind: "public", name: "محبّ", amount: 3, status: "paid", paid_amount: 3, createdAt: hourAgo(30) }),
    ],
});
const openTok = OPEN_TOKEN;
r = await server.ask(context("coach-a1"), `{ teamCollections { collections { payers { name status } } } }`);
check("الفريق لا يرى إلا من دفع من الرابط المفتوح", r.data.teamCollections.collections[0].payers, [{ name: "محبّ", status: "paid" }]);
await server.ask(visitor(), START, { t: openTok, a: 2 });
check("وضغطةٌ جديدة تحذف ما تُرك أكثر من يوم، وتُبقي الحديث والمدفوع", ["pub-old", "pub-new", "pub-paid"].map((id) => Boolean(server.row("TeamCollectionPayer", id) && !server.row("TeamCollectionPayer", id).deletedAt)), [false, true, true]);
server.load({
    ...seed(), PaymentTransaction: [], TeamCollection: [freshCol({ amount: null, reason: "support", public_token: OPEN_TOKEN })],
    TeamCollectionPayer: Array.from({ length: C.PUBLIC_OPEN_CAP }, (_, i) => freshPayer({ id: `pub-${i}`, kind: "public", token: C.newToken(), name: "داعم", amount: 1 })),
});
check(`وعند ${C.PUBLIC_OPEN_CAP} محاولةً غير مدفوعة يُرَدّ الطلب`, (await server.ask(visitor(), START, { t: openTok, a: 2 })).error?.code, "OPEN_LINK_BUSY");

title("ما حول ذلك");
check("حارس الأقسام: «المصروفات»", ["createTeamCollection", "addCollectionPayers", "cancelTeamCollection"].map(moduleOfMutation), ["finance", "finance", "finance"]);
check("والصفحة العامة لا تمرّ بحارس الأقسام ولا @auth", ["publicCollection", "startCollectionPayment", "refreshCollectionPayment"].map(moduleOfMutation), [null, null, null]);

hook.close();
done();
