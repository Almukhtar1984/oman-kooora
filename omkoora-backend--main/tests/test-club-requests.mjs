// طلبات النادي (موظف نادٍ يراجع نحو ستين «تسجيل عضو جديد» دفعةً واحدة، 2026-12-27).
//
//   1) رسوم العضوية تحت 18 سنة نوعٌ مستقل، وسعر العضوية العام اقتراحٌ له حتى يُسعَّر.
//   2) المطالبة تلقائياً عند القبول المبدئي بسعر النادي، والإعفاء بعدها ممكن.
//   3) تعديل مبلغ مطالبةٍ خاطئة.
//   4) إرجاع الطلب للفريق، وإعادة فتح المغلق.
//   5) البحث بالرقم المدني في «مسار الطلبات» والقبول المبدئي الجماعي.
//
// على المخطط الحقيقي فوق مخزنٍ في الذاكرة (memoryServer)، وأبواب كل عمليةٍ جديدة
// بالسائلين الثمانية عشر (accessWorld).
//
//   node tests/test-club-requests.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);

const server = await memoryServer();
const fees = await load("src/Helpers/clubFees.mjs");
const runner = await load("src/Helpers/requestFlowRunner.mjs");
const { duplicateMemberMessage } = await load("src/Graphql/Resolvers/Assembly.mjs");

const A = "club-a";
// عمرٌ بعيدٌ عن حدّ الثامنة عشرة في الاتجاهين، فلا يتأرجح الاختبار بتاريخ تشغيله.
const CHILD = "2015-03-01", ADULT = "1990-03-01";
const member = (id, birth, over = {}) => ({
    id, first_name: "عضو", second_name: "تجريبي", third_name: "", tribe: "الاختبار", card_number: `9000${id.length}${id}`,
    date_birth: birth, status: "waiting_club", id_team: "a1", id_club: A, ...over,
});
const memberFlow = (id, stage = "club_processing", over = {}) => ({
    id: `flow-${id}`, request_type: "member_registration", entity_type: "assembly", entity_id: id,
    id_club: A, id_team: "a1", stage, fee_waived: false, ...over,
});
const extra = () => ({
    Assembly: [member("m-child", CHILD), member("m-adult", ADULT), member("m-unknown", "غير معروف")],
    RequestFlow: [memberFlow("m-child"), memberFlow("m-adult"), memberFlow("m-unknown")],
    RequestFlowEvent: [], RequestPayment: [], ClubFee: [], Notification: [], ActionLog: [], PaymentTransaction: [],
});
const world = accessWorld(server, extra);
const { seed, check, title, done } = world;

const fee = (fee_type, amount, active = true) => ({ id: `fee-${fee_type}`, id_club: A, fee_type, amount, active });
const flowRow = (id) => server.rows("RequestFlow").find((f) => f.entity_id === id);
const claimOf = (id) => server.rows("RequestPayment").filter((p) => p.entity_id === id && !p.deletedAt).slice(-1)[0];

// ══ 1) رسوم العضوية تحت 18 ══

title("1) رسوم العضوية تحت 18 سنة");
check("نوعٌ مستقل باسمه في قائمة الأسعار وفي المطالبة", [
    fees.isFeeType("member_registration_under18"), fees.priceLabel("member_registration_under18"), fees.claimName("member_registration_under18"),
    fees.PRICED_TYPES.some((t) => t.type === "member_registration_under18"),
], [true, "رسوم العضوية السنوية — تحت 18 سنة", "رسوم العضوية تحت 18 سنة", true]);
check("ولا «رسوم رسوم» في اسم مطالبة العضوية", fees.claimName("member_registration"), "رسوم العضوية");
check("العمر يختار النوع، وعمرٌ لا يُقرأ يبقى على العام", [
    fees.feeTypeFor("member_registration", { birth: CHILD }), fees.feeTypeFor("member_registration", { birth: ADULT }),
    fees.feeTypeFor("member_registration", { birth: "غير معروف" }), fees.feeTypeFor("member_registration", { birth: null }),
], ["member_registration_under18", "member_registration", "member_registration", "member_registration"]);
check("وتسجيل اللاعب كما كان", fees.feeTypeFor("player_registration", { birth: CHILD }), "player_registration_under18");

const bill = async (id, over = {}) => {
    const result = await runner.advanceFlow({ flow: await server.models.RequestFlow.findByPk(flowRow(id).id), to: "awaiting_payment", by: "club", ...over });
    return { result, claim: claimOf(id) };
};

server.load({ ...seed(), ClubFee: [fee("member_registration", 5), fee("member_registration_under18", 2)] });
let r = await bill("m-child");
check("عضوٌ تحت 18: يُطالَب بسعر تحت 18 ونوعه", [r.result.ok, r.claim?.fee_type, Number(r.claim?.amount)], [true, "member_registration_under18", 2]);
r = await bill("m-adult");
check("وفوقها: بالسعر العام", [r.result.ok, r.claim?.fee_type, Number(r.claim?.amount)], [true, "member_registration", 5]);
r = await bill("m-unknown");
check("وعمرٌ لا يُقرأ: السعر العام", [r.claim?.fee_type, Number(r.claim?.amount)], ["member_registration", 5]);

server.load({ ...seed(), ClubFee: [fee("member_registration", 5)] });
r = await bill("m-child");
check("نادٍ لم يسعّر تحت 18: يُقترح سعر العضوية العام بنوع تحت 18", [r.result.ok, r.claim?.fee_type, Number(r.claim?.amount)], [true, "member_registration_under18", 5]);

server.load({ ...seed(), ClubFee: [fee("member_registration", 5), fee("member_registration_under18", 2, false)] });
r = await bill("m-child");
check("وما سعّره ثم أوقفه فقراره: لا اقتراح، والمطالبة تسمّي مبلغها", [r.result.ok, r.result.code], [false, "AMOUNT_REQUIRED"]);

check("ورسوم العضوية بنوعيها حيث يُسأل «أهذه رسوم عضوية؟»", fees.MEMBER_FEE_TYPES, ["member_registration", "member_registration_under18"]);

// ══ 2) المطالبة تلقائياً عند القبول المبدئي ══

title("2) القبول المبدئي يطالب بسعر النادي فوراً");
const { context } = world;
const ADVANCE = `mutation ($id: ID!, $to: String!, $reason: String, $amount: Float) {
    advanceRequestFlow(id: $id, to: $to, reason: $reason, amount: $amount) { ok code message flow { stage } }
}`;
const LIST = `{ myRequestFlows { id entity_id stage suggestedAmount actions { to label } } }`;
const submitted = (over = {}) => ({ ...seed(), RequestFlow: [memberFlow("m-child", "submitted"), memberFlow("m-adult", "submitted"), memberFlow("m-unknown", "club_processing")], ...over });
const notesTo = (team) => server.rows("Notification").filter((n) => n.id_team === team);
const eventsOf = (id) => server.rows("RequestFlowEvent").filter((e) => e.id_flow === flowRow(id).id).map((e) => [e.stage, e.actor]);

server.load(submitted({ ClubFee: [fee("member_registration", 5), fee("member_registration_under18", 2)] }));
let list = (await server.ask(context("manager-a"), LIST)).data.myRequestFlows;
const childRow = list.find((f) => f.entity_id === "m-child");
check("زرّ القبول يقول المبلغ", [childRow.suggestedAmount, childRow.actions.find((a) => a.to === "club_processing")?.label], [2, "قبول مبدئي ومطالبة بـ 2 ر.ع"]);
check("والقائمة لا تطالب بأثرٍ رجعي ما كان مقبولاً مبدئياً من قبل", [flowRow("m-unknown").stage, server.rows("RequestPayment").filter((p) => p.entity_type === "assembly").length], ["club_processing", 0]);
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-child").id, to: "club_processing" });
check("القبول: الطلب بانتظار السداد، والرسالة تقول المبلغ", [r.error, r.data?.advanceRequestFlow?.flow?.stage, r.data?.advanceRequestFlow?.message], [null, "awaiting_payment", "قُبل الطلب مبدئياً وطولب الفريق بـ 2 ر.ع"]);
check("والمطالبة بنوعه وسعره", [claimOf("m-child")?.fee_type, Number(claimOf("m-child")?.amount), flowRow("m-child").id_payment === claimOf("m-child")?.id], ["member_registration_under18", 2, true]);
check("وحدثان في الخط: القبول من النادي ثم المطالبة من النظام", eventsOf("m-child"), [["club_processing", "club"], ["awaiting_payment", "system"]]);
const childNotes = notesTo("a1");
check("وإشعارٌ واحد للفريق يذكر المبلغ", [childNotes.length, /مبدئياً — مطلوب سداد 2 ر.ع/.test(childNotes[0]?.body || "")], [1, true]);

server.load(submitted());
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "club_processing" });
check("بلا سعر: يبقى مقبولاً مبدئياً كما اليوم", [r.data?.advanceRequestFlow?.flow?.stage, server.rows("RequestPayment").filter((p) => p.entity_type === "assembly").length, notesTo("a1").length], ["club_processing", 0, 1]);
server.load(submitted({ ClubFee: [fee("member_registration", 0)] }));
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "club_processing" });
check("وسعرٌ صفر: كذلك", r.data?.advanceRequestFlow?.flow?.stage, "club_processing");
server.load(submitted({ ClubFee: [fee("member_registration", 5, false)] }));
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "club_processing" });
check("وسعرٌ موقوف: كذلك", r.data?.advanceRequestFlow?.flow?.stage, "club_processing");

title("2) ما يفتحه النادي بنفسه، ونهاية سلسلة الناديين");
server.load({ ...seed(), RequestFlow: [], ClubFee: [fee("member_registration", 5), fee("transfer_external", 30)] });
let opened = await runner.openFlow({ request_type: "member_registration", entity_type: "assembly", entity_id: "m-adult", id_club: A, id_team: "a1", stage: "club_processing", actor: "club" });
check("طلبٌ يفتحه النادي مقبولاً مبدئياً: يُطالَب بسعره", [opened?.stage, Number(claimOf("m-adult")?.amount)], ["awaiting_payment", 5]);
opened = await runner.openFlow({ request_type: "member_registration", entity_type: "assembly", entity_id: "m-child", id_club: A, id_team: "a1", stage: "approved", actor: "club", fee_waived: true, quiet: true });
check("واستيراد Excel المعفى: لا مطالبة", [opened?.stage, claimOf("m-child")], ["approved", undefined]);
opened = await runner.openFlow({ request_type: "member_registration", entity_type: "assembly", entity_id: "m-unknown", id_club: A, id_team: "a1", stage: "club_processing", actor: "club", fee_waived: true });
check("والطلب المفتوح معفى: لا مطالبة", [opened?.stage, claimOf("m-unknown")], ["club_processing", undefined]);
server.load({
    ...seed(), ClubFee: [fee("transfer_external", 30)],
    RequestFlow: [{ id: "flow-tr", request_type: "transfer", entity_type: "transfer", entity_id: "tr-chain", id_club: A, id_team: "a1", stage: "submitted", fee_waived: false }],
    Transfer: [{ id: "tr-chain", id_player: "pl-b1", transition_type: "transition", status: "waiting_club_to", id_club_from: "club-b", id_club_to: A, id_team_from: "b1", id_team_to: "a1" }],
});
const chainEnd = await runner.advanceFlow({ flow: await server.models.RequestFlow.findByPk("flow-tr"), to: "club_processing", by: "club" });
check("نهاية سلسلة الناديين: يُطالَب بسعر الانتقال الخارجي", [chainEnd.ok, chainEnd.stage, claimOf("tr-chain")?.fee_type, Number(claimOf("tr-chain")?.amount)], [true, "awaiting_payment", "transfer_external", 30]);

title("2) الإعفاء بعد المطالبة");
const billedWorld = (claimOver = {}, extraRows = {}) => {
    server.load({
        ...seed(),
        RequestFlow: [memberFlow("m-adult", "awaiting_payment", { id_payment: "claim-adult" })],
        RequestPayment: [{ id: "claim-adult", fee_type: "member_registration", amount: 5, entity_type: "assembly", entity_id: "m-adult", id_club: A, id_team: "a1", status: "waiting", ...claimOver }],
        ...extraRows,
    });
};
billedWorld();
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "paid_review" });
check("بلا سبب: يُرفض", r.data?.advanceRequestFlow?.code, "WAIVER_REASON_REQUIRED");
r = await server.ask(context("coach-a1"), ADVANCE, { id: flowRow("m-adult").id, to: "paid_review", reason: "x" });
check("والفريق لا يُعفي نفسه", r.data?.advanceRequestFlow?.code, "RECEIPT_REQUIRED");
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "paid_review", reason: "عضو شرف" });
const waived = server.row("RequestPayment", "claim-adult");
check("وبالسبب: معفى بانتظار الاعتماد، والمطالبة مسحوبة حذفاً ناعماً", [r.data?.advanceRequestFlow?.flow?.stage, flowRow("m-adult").fee_waived, flowRow("m-adult").id_payment, Boolean(waived.deletedAt)], ["paid_review", true, null, true]);
check("والخط يقول السبب والسحب", server.rows("RequestFlowEvent").slice(-1)[0]?.note, "أُعفي من الرسوم: عضو شرف — وسُحبت مطالبته (5 ر.ع)");
check("والفريق يُبلَّغ", notesTo("a1").some((n) => /أُعفي .* من الرسوم — عضو شرف وسُحبت مطالبته \(5 ر.ع\)/.test(n.body)), true);
billedWorld({ receipt: "r.png", status: "submitted" });
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "paid_review", reason: "x" });
check("ومطالبةٌ رُفع إيصالها: لا إعفاء", [r.data?.advanceRequestFlow?.code, Boolean(server.row("RequestPayment", "claim-adult").deletedAt)], ["RECEIPT_SUBMITTED", false]);
billedWorld({}, { PaymentTransaction: [{ id: "tx-now", id_payment: "claim-adult", status: "pending", createdAt: new Date() }] });
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "paid_review", reason: "x" });
check("ودفعٌ إلكتروني بدأ الآن: لا إعفاء", r.data?.advanceRequestFlow?.code, "PAYMENT_IN_PROGRESS");
billedWorld({}, { PaymentTransaction: [{ id: "tx-old", id_payment: "claim-adult", status: "pending", createdAt: new Date(Date.now() - 3 * 3600000) }] });
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "paid_review", reason: "x" });
check("ودفعٌ معلّقٌ قديم انتهت صفحته: يُعفى", r.data?.advanceRequestFlow?.flow?.stage, "paid_review");

// ══ 3) تعديل مبلغ مطالبةٍ خاطئة ══

const AMOUNT = `mutation ($id: ID!, $amount: Float!, $reason: String!) { updateRequestPaymentAmount(id: $id, amount: $amount, reason: $reason) { status message } }`;
await world.door("updateRequestPaymentAmount: النادي صاحب المطالبة", AMOUNT, { id: "pay-a1", amount: 8, reason: "خطأ في المبلغ" }, ["manager-a", "helper-a"]);

title("3) تعديل المبلغ: متى، وما أثره");
const claimRow = (over = {}) => ({ id: "claim-x", fee_type: "member_registration", amount: 5, entity_type: "assembly", entity_id: "m-adult", id_club: A, id_team: "a1", status: "waiting", payment_method: null, ...over });
const amountWorld = (over = {}, extraRows = {}) => server.load({
    ...seed(), RequestFlow: [memberFlow("m-adult", "awaiting_payment", { id_payment: "claim-x" })], RequestPayment: [claimRow(over)], ...extraRows,
});
const ask = (amount, reason = "خطأ في المبلغ", who = "manager-a") => server.ask(context(who), AMOUNT, { id: "claim-x", amount, reason });
amountWorld();
r = await ask(2);
check("في الانتظار: يُخفض", [r.error, Number(server.row("RequestPayment", "claim-x").amount), r.data?.updateRequestPaymentAmount?.message], [null, 2, "صار المبلغ 2 ر.ع — وأُبلغ الفريق"]);
check("والفريق يُبلَّغ بالمبلغين", notesTo("a1").some((n) => n.body === "عُدّل مبلغ رسوم العضوية من 5 إلى 2 ر.ع — خطأ في المبلغ"), true);
check("وسطرٌ في خط الطلب", server.rows("RequestFlowEvent").slice(-1)[0]?.note, "عُدّل مبلغ رسوم العضوية من 5 إلى 2 ر.ع — خطأ في المبلغ");
check("وسجل العمليات", server.rows("ActionLog").filter((l) => l.action_name === "updateRequestPaymentAmount").map((l) => [l.entity_id, l.action_variables]), [["claim-x", "5 → 2 — خطأ في المبلغ"]]);
amountWorld();
check("ويُرفع أيضاً في الانتظار", [(await ask(7)).error, Number(server.row("RequestPayment", "claim-x").amount)], [null, 7]);
amountWorld({ status: "submitted", receipt: "r.png", reference_number: "TR-1" });
r = await ask(9);
check("بعد رفع الإيصال: لا رفع", r.error?.code, "INCREASE_AFTER_RECEIPT");
r = await ask(3);
check("والخفض نعم، والإيصال باقٍ", [r.error, Number(server.row("RequestPayment", "claim-x").amount), server.row("RequestPayment", "claim-x").receipt, server.row("RequestPayment", "claim-x").status], [null, 3, "r.png", "submitted"]);
amountWorld({ status: "accepted" });
check("والمعتمدة لا تُمسّ", (await ask(3)).error?.code, "PAYMENT_ACCEPTED");
amountWorld({ status: "submitted", payment_method: "online", gateway_txn_id: "1" });
check("ولا المدفوعة إلكترونياً", (await ask(3)).error?.code, "PAID_ONLINE");
amountWorld({ status: "submitted", payment_method: "online_test", gateway_txn_id: "1" });
check("ولا التجريبية", (await ask(3)).error?.code, "PAID_ONLINE");
amountWorld({}, { PaymentTransaction: [{ id: "tx-live", id_payment: "claim-x", status: "pending", createdAt: new Date() }] });
check("ولا تحت دفعٍ إلكتروني بدأ الآن", (await ask(3)).error?.code, "PAYMENT_IN_PROGRESS");
amountWorld();
check("ولا بلا سبب، ولا بالمبلغ نفسه، ولا صفراً", [(await ask(3, "  ")).error?.code, (await ask(5)).error?.code, (await ask(0)).error?.code], ["REASON_REQUIRED", "AMOUNT_UNCHANGED", "AMOUNT_INVALID"]);
check("ولا ناديٍ آخر ولا الفريق", [(await ask(3, "x", "manager-b")).error?.code, (await ask(3, "x", "coach-a1")).error?.code, (await ask(3, "x", "owner")).error?.code],
    ["FORBIDDEN_PAYMENT_AMOUNT", "FORBIDDEN_PAYMENT_AMOUNT", "FORBIDDEN_PAYMENT_AMOUNT"]);

// ══ 4) إرجاع الطلب للفريق، وإعادة فتح المغلق ══

title("4) الإرجاع للفريق للتعديل");
const ACTIONS = `query ($t: String!, $i: ID!) { requestFlow(entity_type: $t, entity_id: $i) { stage actions { to kind label hint } } }`;
const actionsAs = async (who, id, type = "assembly") => (await server.ask(context(who), ACTIONS, { t: type, i: id })).data?.requestFlow?.actions || [];
server.load({ ...seed(), ClubFee: [fee("member_registration", 5)], RequestFlow: [memberFlow("m-adult", "club_processing")] });
let acts = await actionsAs("manager-a", "m-adult");
const back = acts.find((a) => a.kind === "return_to_team");
check("أمام النادي بعد القبول المبدئي: «إرجاع للفريق للتعديل» بشرحه", [back?.to, back?.label, back?.hint], ["rejected_initial", "إرجاع للفريق للتعديل", "يعود الطلب إلى الفريق ليعدّله ويعيد إرساله، وتُسحب مطالبته غير المسددة"]);
check("والإلغاء والرفض النهائي يقولان إنهما يُغلقان", [acts.find((a) => a.to === "cancelled")?.hint?.includes("نهائياً"), acts.find((a) => a.to === "rejected_final")?.hint?.includes("نهائياً")], [true, true]);
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "rejected_initial" });
check("بلا سبب: يُرفض", r.data?.advanceRequestFlow?.code, "REASON_REQUIRED");
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "rejected_initial", reason: "صورة الاستمارة غير واضحة" });
check("وبالسبب: يعود للفريق، وسجلّه «مرفوض» كما يقرؤه الفريق", [r.data?.advanceRequestFlow?.flow?.stage, server.row("Assembly", "m-adult").status], ["rejected_initial", "rejected"]);
check("والفريق يُبلَّغ بالإرجاع وسببه", notesTo("a1").some((n) => n.body.startsWith("أعاد النادي طلب تسجيل عضو جديد إليك للتعديل — صورة الاستمارة غير واضحة")), true);
r = await server.ask(context("coach-a1"), ADVANCE, { id: flowRow("m-adult").id, to: "submitted" });
check("والفريق يعيد إرساله", r.data?.advanceRequestFlow?.flow?.stage, "submitted");
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "club_processing" });
check("وقبوله ثانيةً يطالب من جديد", [r.data?.advanceRequestFlow?.flow?.stage, Number(claimOf("m-adult")?.amount)], ["awaiting_payment", 5]);
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "rejected_initial", reason: "اسم الأب ناقص" });
check("ومن «بانتظار السداد»: يعود وتُسحب مطالبته", [r.data?.advanceRequestFlow?.flow?.stage, claimOf("m-adult"), flowRow("m-adult").id_payment], ["rejected_initial", undefined, null]);
check("والخط يقول السحب", server.rows("RequestFlowEvent").slice(-1)[0]?.note, "أُرجع للفريق للتعديل: اسم الأب ناقص — وسُحبت مطالبته (5 ر.ع)");
billedWorld({ status: "submitted", receipt: "r.png" });
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "rejected_initial", reason: "x" });
check("ورُفع الإيصال: لا إرجاع", r.data?.advanceRequestFlow?.code, "RECEIPT_SUBMITTED");
server.load({ ...seed(), RequestFlow: [{ id: "flow-loan", request_type: "loan", entity_type: "transfer", entity_id: "loan-x", id_club: A, id_team: "a1", stage: "club_processing", fee_waived: false }] });
r = await server.ask(context("manager-a"), ADVANCE, { id: "flow-loan", to: "rejected_initial", reason: "x" });
check("والإعارة لا تُرجَع بعد اتفاق الناديين", r.data?.advanceRequestFlow?.code, "RETURN_NOT_ALLOWED");

title("4) إعادة فتح المغلق");
const closedWorld = (stage = "cancelled", extraRows = {}) => server.load({
    ...seed(),
    Assembly: [member("m-adult", ADULT, { status: "rejected", card_number: "77001" }), ...(extraRows.Assembly || [])],
    RequestFlow: [memberFlow("m-adult", stage, { id_payment: "old-claim" }), ...(extraRows.RequestFlow || [])],
    ClubFee: [fee("member_registration", 5)],
});
closedWorld();
acts = await actionsAs("manager-a", "m-adult");
check("الملغى أمام النادي: «إعادة فتح الطلب» وحدها بشرحها", acts.map((a) => [a.to, a.kind, a.label, Boolean(a.hint)]), [["submitted", "reopen", "إعادة فتح الطلب", true]]);
check("ولا شيء أمام الفريق", await actionsAs("coach-a1", "m-adult"), []);
r = await server.ask(context("coach-a1"), ADVANCE, { id: flowRow("m-adult").id, to: "submitted", reason: "x" });
check("والفريق لا يفتحه", r.data?.advanceRequestFlow?.code, "FLOW_FORBIDDEN");
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "submitted" });
check("ولا بلا سبب", r.data?.advanceRequestFlow?.code, "REASON_REQUIRED");
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "submitted", reason: "أُلغي خطأً" });
check("بالسبب: يعود «مقدّماً»، وسجلّه بانتظار النادي", [r.data?.advanceRequestFlow?.message, flowRow("m-adult").stage, server.row("Assembly", "m-adult").status, flowRow("m-adult").id_payment],
    ["أُعيد فتح الطلب — بانتظار مراجعتك المبدئية، وأُبلغ الفريق", "submitted", "waiting_club", null]);
check("والبطاقة لا تحمل سبباً بلون الرفض — السبب في الخط", flowRow("m-adult").reason, null);
check("والفريق يُبلَّغ، والخط يقول السبب", [notesTo("a1").some((n) => n.body === "أعاد النادي فتح طلب تسجيل عضو جديد — أُعيد فتح الطلب — أُلغي خطأً — بانتظار مراجعته المبدئية".replace(" — أُعيد فتح الطلب", "")), server.rows("RequestFlowEvent").slice(-1)[0]?.note], [true, "أُعيد فتح الطلب: أُلغي خطأً"]);
closedWorld("rejected_final");
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "submitted", reason: "مراجعة" });
check("والمرفوض نهائياً كذلك", flowRow("m-adult").stage, "submitted");
closedWorld("cancelled", { Assembly: [member("m-twin", ADULT, { status: "accepted", card_number: "77001", id_team: "a2" })] });
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "submitted", reason: "x" });
check("ولصاحب الرقم عضويةٌ أخرى فعّالة: لا يُفتح", [r.data?.advanceRequestFlow?.code, flowRow("m-adult").stage], ["CARD_ACTIVE_ELSEWHERE", "cancelled"]);
closedWorld();
server.row("Assembly", "m-adult").deletedAt = new Date();
r = await server.ask(context("manager-a"), ADVANCE, { id: flowRow("m-adult").id, to: "submitted", reason: "x" });
check("وسجلّه محذوف: لا يُفتح", r.data?.advanceRequestFlow?.code, "RECORD_DELETED");
server.load({ ...seed(), RequestFlow: [{ id: "flow-pl", request_type: "player_registration", entity_type: "player", entity_id: "pl-a2", id_club: A, id_team: "a2", stage: "cancelled", fee_waived: false }] });
server.row("Players", "pl-a2").status = "rejected";
r = await server.ask(context("manager-a"), ADVANCE, { id: "flow-pl", to: "submitted", reason: "x" });
check("وتسجيل اللاعب يُفتح، ويعود سجلّه بانتظار النادي", [r.data?.advanceRequestFlow?.ok, server.row("Players", "pl-a2").status], [true, "waiting_club"]);
server.load({ ...seed(), RequestFlow: [{ id: "flow-tr2", request_type: "transfer", entity_type: "transfer", entity_id: "tr-done", id_club: A, id_team: "a2", stage: "cancelled", fee_waived: false }] });
r = await server.ask(context("manager-a"), ADVANCE, { id: "flow-tr2", to: "submitted", reason: "x" });
check("والانتقال المغلق لا يُفتح", r.data?.advanceRequestFlow?.code, "FLOW_CLOSED");

title("4) رسالة التسجيل المكرر بحال الطلب");
const dup = (stage, status = "rejected") => {
    server.load({ ...seed(), Assembly: [member("m-adult", ADULT, { status })], RequestFlow: stage ? [memberFlow("m-adult", stage)] : [] });
    return duplicateMemberMessage({ ...server.row("Assembly", "m-adult"), team: { name: "الأول" } }, "a1");
};
check("أُرجع للتعديل / مغلق / بانتظار النادي / معتمد / فريقٌ آخر من النادي / نادٍ آخر / سابق", [
    await dup("rejected_initial"), await dup("cancelled"), await dup("rejected_final"), await dup("submitted", "waiting_club"), await dup("approved", "accepted"),
    await duplicateMemberMessage({ id: "z", id_team: "a2", team: { name: "الثاني" } }, "a1"),
    // لا يُسمّى النادي الآخر ولا فريقه (2026-12-27): من يكتب رقماً مدنياً لا يعرف منه نادي صاحبه.
    await duplicateMemberMessage({ id: "z", id_team: "b1", team: { name: "فريق ب" } }, "a1", { sameClub: false }),
    await duplicateMemberMessage({ id: "z", id_team: "a1", left_at: "2026-12-01" }, "a1"),
], [
    "أعاد النادي طلب هذا العضو إليك للتعديل — عدّله وأعد إرساله من «الطلبات»",
    "طلب هذا العضو ملغى — لا يُسجَّل من جديد، واطلب من النادي «إعادة فتح الطلب»",
    "طلب هذا العضو مرفوض نهائياً — لا يُسجَّل من جديد، واطلب من النادي «إعادة فتح الطلب»",
    "صاحب هذا الرقم المدني سجّلته من قبل وطلبه بانتظار النادي — تابعه من «الطلبات»",
    "صاحب هذا الرقم المدني عضوٌ معتمد في فريقك",
    "صاحب هذا الرقم المدني عضوٌ في فريقٍ آخر من ناديكم",
    "هذا الرقم المدني مسجّل في نادٍ آخر. إن انتقل إليكم انتقالاً دائماً تُفتح عضويته عند اعتماد الانتقال",
    "صاحب هذا الرقم المدني عضوٌ سابق في ناديكم انتقل إلى نادٍ آخر — تعود عضويته برقمه إن عاد إليكم بانتقالٍ دائم",
]);

// ══ 5) البحث بالرقم المدني ══

title("5) البحث بالرقم المدني في «مسار الطلبات»: على الخادم، في نطاق النادي");
const BY_CARD = `query ($c: String!) { requestFlowsByCard(card: $c) }`;
const cardWorld = () => server.load({
    ...seed(),
    Assembly: [member("m-adult", ADULT, { card_number: "12345678" }), member("m-b", ADULT, { card_number: "12345678", id_club: "club-b", id_team: "b1" })],
    RequestFlow: [
        memberFlow("m-adult", "submitted"),
        { id: "flow-mb", request_type: "member_registration", entity_type: "assembly", entity_id: "m-b", id_club: "club-b", id_team: "b1", stage: "submitted" },
        { id: "flow-pl-a1", request_type: "player_registration", entity_type: "player", entity_id: "pl-a1", id_club: A, id_team: "a1", stage: "submitted" },
        { id: "flow-out", request_type: "transfer", entity_type: "transfer", entity_id: "tr-from", id_club: "club-b", id_team: "b1", stage: "submitted" },
    ],
});
cardWorld();
server.row("Person", "player-a1").card_number = "87654321";
const byCard = async (who, card) => {
    server.row("Person", "player-a1").card_number = "87654321";
    const res = await server.ask(context(who), BY_CARD, { c: card });
    return res.error ? res.error.code || "ERROR" : [...res.data.requestFlowsByCard].sort();
};
check("مدير النادي: عضويته برقمها، لا عضوية نادٍ آخر بالرقم نفسه", await byCard("manager-a", "12345678"), ["flow-m-adult"]);
check("والأرقام العربية كالإنجليزية", await byCard("manager-a", "١٢٣٤٥٦٧٨"), ["flow-m-adult"]);
check("واللاعب: تسجيله، وانتقالٌ يخرج منه لاعبُ ناديه", await byCard("manager-a", "87654321"), ["flow-out", "flow-pl-a1"]);
check("وحساب النادي الفرعي كذلك", await byCard("helper-a", "12345678"), ["flow-m-adult"]);
check("ونادي ب يرى عضويته هو", await byCard("manager-b", "12345678"), ["flow-mb"]);
check("والفريق والسوبر أدمن لا شيء", [await byCard("coach-a1", "12345678"), await byCard("owner", "12345678")], [[], []]);
check("وجزءٌ من الرقم لا يكفي", await byCard("manager-a", "123"), []);
check("وبلا دخول: يُرفض", Boolean((await server.ask(context("anonymous"), BY_CARD, { c: "12345678" })).error), true);

done();
