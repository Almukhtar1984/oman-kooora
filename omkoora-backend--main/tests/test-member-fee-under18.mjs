// رسوم العضوية تحت 18 والسعر البديل (موظف نادٍ، 2026-12-28/29).
//
// «قبول مبدئي ومطالبة بـ 5 ر.ع» لعضوٍ عمره 16 والمفروض 2: النادي سعّر «تسجيل لاعب — تحت 18» بـ2
// ولم يسعّر «رسوم العضوية السنوية — تحت 18»، فأخذ FEE_FALLBACK سعر العضوية العام بصمت. والعمر
// نفسه صحيح. فـ:
//   أ) «أسعار الرسوم» تقول للسطر غير المسعّر إنه غير مسعّر وبأي سعرٍ يُطالَب القاصر الآن.
//   ب) الطلب يقول من أين جاء سعره المقترح، والمبلغ الذي يكتبه النادي عند القبول المبدئي يُطالَب
//      به — كان المخطط يقبله ويُهمَل فيُطالَب بالمقترح — ويُتحقق منه قبل أي كتابة.
//   ج) القبول الجماعي يُجمع على الواجهة من الحقلين نفسيهما (اختبار النادي Tracking).
// وقاعدة العمر كما هي، ولا سعر يُكتب لأي نادٍ.
//
//   node tests/test-member-fee-under18.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);

const server = await memoryServer();
const runner = await load("src/Helpers/requestFlowRunner.mjs");

const A = "club-a";
// عمرٌ بعيدٌ عن حدّ الثامنة عشرة في الاتجاهين، فلا يتأرجح الاختبار بتاريخ تشغيله.
const CHILD = `${new Date().getFullYear() - 16}-03-01`, ADULT = "1990-03-01";
const member = (id, birth, over = {}) => ({
    id, first_name: "عضو", second_name: "تجريبي", third_name: "", tribe: "الاختبار", card_number: `9100${id.length}${id}`,
    date_birth: birth, status: "waiting_club", id_team: "a1", id_club: A, ...over,
});
const memberFlow = (id, over = {}) => ({
    id: `flow-${id}`, request_type: "member_registration", entity_type: "assembly", entity_id: id,
    id_club: A, id_team: "a1", stage: "submitted", fee_waived: false, ...over,
});
const fee = (fee_type, amount, active = true) => ({ id: `fee-${fee_type}`, id_club: A, fee_type, amount, active });
// كما في نادي الشكوى: «تسجيل لاعب — تحت 18» بـ2، والعضوية العامة بـ5، والعضوية تحت 18 بلا سعر.
const AS_REPORTED = [fee("player_registration_under18", 2), fee("member_registration", 5)];

const extra = () => ({
    Assembly: [member("m-child", CHILD), member("m-adult", ADULT), member("m-waived", CHILD)],
    RequestFlow: [memberFlow("m-child"), memberFlow("m-adult"), memberFlow("m-waived", { fee_waived: true })],
    RequestFlowEvent: [], RequestPayment: [], ClubFee: AS_REPORTED, Notification: [], ActionLog: [], PaymentTransaction: [],
});
const world = accessWorld(server, extra);
const { seed, context, check, title, done } = world;
const ask = (who, source, variables) => server.ask(context(who), source, variables);

const ADVANCE = `mutation ($id: ID!, $to: String!, $reason: String, $amount: Float) {
    advanceRequestFlow(id: $id, to: $to, reason: $reason, amount: $amount) { ok code message flow { stage } }
}`;
const LIST = `{ myRequestFlows { entity_id stage suggestedAmount suggestedFeeLabel suggestedFallback actions { to label } } }`;
const FEES = `{ clubFees { fee_type label amount active fallbackLabel fallbackAmount } }`;
const claimOf = (id) => server.rows("RequestPayment").filter((p) => p.entity_id === id && !p.deletedAt).slice(-1)[0];
const flowOf = (id) => server.rows("RequestFlow").find((f) => f.entity_id === id);
const eventsOf = (id) => server.rows("RequestFlowEvent").filter((e) => e.id_flow === flowOf(id).id);

// ══ أ) «أسعار الرسوم» ══
title("أ) أسعار الرسوم: السطر غير المسعّر يقول بأي سعرٍ يُطالَب القاصر الآن");
{
    server.load(seed());
    let rows = (await ask("manager-a", FEES)).data?.clubFees || [];
    const row = (type) => rows.find((r) => r.fee_type === type);
    check("العضوية تحت 18 غير المسعّرة: يُطالَب الآن بسعر «رسوم العضوية السنوية» 5", [
        row("member_registration_under18")?.active, row("member_registration_under18")?.fallbackLabel, row("member_registration_under18")?.fallbackAmount,
    ], [false, "رسوم العضوية السنوية", 5]);
    check("و«تسجيل لاعب — تحت 18» المسعّر بـ2 لا بديل له: نوعٌ آخر", [row("player_registration_under18")?.amount, row("player_registration_under18")?.fallbackLabel], [2, null]);
    check("ولا بديل لغير ذي نوعٍ عام", row("loan")?.fallbackLabel, null);

    server.load({ ...seed(), ClubFee: [fee("player_registration_under18", 2)] });
    rows = (await ask("manager-a", FEES)).data?.clubFees || [];
    check("والعضوية العامة بلا سعر: يُقال البديل بلا مبلغ — لا مطالبة تلقائية", [row("member_registration_under18")?.fallbackLabel, row("member_registration_under18")?.fallbackAmount],
        ["رسوم العضوية السنوية", null]);

    server.load({ ...seed(), ClubFee: [...AS_REPORTED, fee("member_registration_under18", 2, false)] });
    rows = (await ask("manager-a", FEES)).data?.clubFees || [];
    check("وما سعّره ثم أوقفه فقراره: لا بديل", [row("member_registration_under18")?.fallbackLabel, row("member_registration_under18")?.fallbackAmount], [null, null]);
}

// ══ ب) الطلب يقول من أين جاء سعره ══
title("ب) الطلب: السعر المقترح ومصدره");
{
    server.load(seed());
    const list = (await ask("manager-a", LIST)).data?.myRequestFlows || [];
    const of = (id) => list.find((f) => f.entity_id === id);
    check("القاصر: 5 من سعر العضوية العام، ويُقال إن «تحت 18» لم يُسعَّر", [
        of("m-child")?.suggestedAmount, of("m-child")?.suggestedFeeLabel, of("m-child")?.suggestedFallback,
    ], [5, "رسوم العضوية السنوية — تحت 18 سنة", "رسوم العضوية السنوية"]);
    check("والراشد: 5 بسعر نوعه، بلا بديل", [of("m-adult")?.suggestedAmount, of("m-adult")?.suggestedFeeLabel, of("m-adult")?.suggestedFallback],
        [5, "رسوم العضوية السنوية", null]);

    server.load({ ...seed(), ClubFee: [...AS_REPORTED, fee("member_registration_under18", 2)] });
    const priced = ((await ask("manager-a", LIST)).data?.myRequestFlows || []).find((f) => f.entity_id === "m-child") || {};
    check("وحين يُسعَّر «تحت 18» بـ2: يُقترح 2، بلا بديل", [priced?.suggestedAmount, priced?.suggestedFallback], [2, null]);

    const team = ((await ask("coach-a1", LIST)).data?.myRequestFlows || []).find((f) => f.entity_id === "m-child");
    check("والفريق لا يرى سعر النادي ولا مصدره", [team?.suggestedAmount ?? null, team?.suggestedFallback ?? null], [null, null]);
}

// ══ ب) المبلغ عند القبول المبدئي ══
title("ب) المبلغ الذي يكتبه النادي عند «قبول مبدئي ومطالبة»");
{
    server.load(seed());
    let r = await ask("manager-a", ADVANCE, { id: "flow-m-child", to: "club_processing", amount: 2 });
    let claim = claimOf("m-child");
    check("يُطالَب بالمبلغ المكتوب (2) لا بالمقترح (5)، وبنوع تحت 18", [
        r.data?.advanceRequestFlow?.ok, r.data?.advanceRequestFlow?.flow?.stage, Number(claim?.amount), claim?.fee_type, r.data?.advanceRequestFlow?.message,
    ], [true, "awaiting_payment", 2, "member_registration_under18", "قُبل الطلب مبدئياً وطولب الفريق بـ 2 ر.ع"]);
    const billed = eventsOf("m-child").find((e) => e.stage === "awaiting_payment");
    check("وخطّه يقول إن المبلغ قرار النادي، لا «تلقائية»", [billed?.actor, billed?.note], ["club", "مطالبة بالمبلغ الذي حدّده النادي عند القبول: 2 ر.ع"]);
    check("وإشعارٌ واحد للفريق بالمبلغ نفسه", server.rows("Notification").filter((n) => n.id_team === "a1").map((n) => n.body),
        ["قُبل طلب تسجيل عضو جديد مبدئياً — مطلوب سداد 2 ر.ع لاستكمال الاعتماد"]);

    server.load(seed());
    r = await ask("manager-a", ADVANCE, { id: "flow-m-child", to: "club_processing" });
    check("وبلا مبلغ: المقترح كما كان", [r.data?.advanceRequestFlow?.ok, Number(claimOf("m-child")?.amount)], [true, 5]);

    for (const [label, amount] of [["صفر", 0], ["سالب", -2]]) {
        server.load(seed());
        r = await ask("manager-a", ADVANCE, { id: "flow-m-child", to: "club_processing", amount });
        check(`ومبلغٌ ${label}: يُرفض قبل أي كتابة، والطلب «مقدَّم» كما كان`, [
            r.data?.advanceRequestFlow?.ok, r.data?.advanceRequestFlow?.code, r.writes, flowOf("m-child").stage,
        ], [false, "AMOUNT_INVALID", [], "submitted"]);
    }

    server.load(seed());
    r = await ask("manager-a", ADVANCE, { id: "flow-m-waived", to: "club_processing", amount: 2 });
    check("والمعفى سلفاً لا يُطالَب بمبلغ", [r.data?.advanceRequestFlow?.code, r.writes], ["FEE_NOT_APPLICABLE", []]);

    server.load({ ...seed(), ClubFee: [] });
    r = await ask("manager-a", ADVANCE, { id: "flow-m-child", to: "club_processing", amount: 3 });
    check("ونادٍ بلا أي سعر: يقبل ويطالب بالمكتوب في خطوةٍ واحدة", [r.data?.advanceRequestFlow?.flow?.stage, Number(claimOf("m-child")?.amount)], ["awaiting_payment", 3]);
    server.load({ ...seed(), ClubFee: [] });
    r = await ask("manager-a", ADVANCE, { id: "flow-m-child", to: "club_processing" });
    check("وبلا مبلغ: يبقى «مقبولاً مبدئياً» كما كان", [r.data?.advanceRequestFlow?.flow?.stage, claimOf("m-child") ?? null], ["club_processing", null]);

    server.load(seed());
    const before = await runner.suggestedFeeFor(await server.models.RequestFlow.findByPk("flow-m-child"));
    check("suggestedFeeFor: المبلغ ونوع الطلب والنوع البديل", before, { amount: 5, feeType: "member_registration_under18", fallback: "member_registration" });
}

done();
