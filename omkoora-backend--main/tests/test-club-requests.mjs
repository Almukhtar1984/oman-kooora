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

done();
