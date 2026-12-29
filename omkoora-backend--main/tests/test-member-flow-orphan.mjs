// العضو «بانتظار النادي» بلا طلب (موظف نادٍ، 2026-12-28/29).
//
// «طلبٌ أرسله الفريق يظهر في بحث العضوية ولا يظهر في «مسار الطلبات»»: على الموقع سجلّان في assemblies
// بحالة waiting_club لا صفّ لهما في request_flows، وكلاهما فيه membership_form — أي من «تسجيل عضو جديد».
// registerMember كان يكتب العضو، ثم مرفقاته، ثم طلبه: فإن رمى حفظ المرفقات بقي العضو (الحذف كان لطلبٍ
// لم يُفتح وحده)، وإن أُعيد تشغيل الخادم بين الكتابتين كذلك. ورقمه المدني محجوزٌ فلا يُعاد تسجيله.
//
//   1) الكتابات الثلاث معاملةٌ واحدة: يُكتب كلها أو لا شيء.
//   2) وما بقي من قبل يُفتح له طلبه عند قيام الخادم: «مقدَّماً»، بلا مطالبة، ويُبلَّغ النادي — مرةً واحدة.
//
//   node tests/test-member-flow-orphan.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);

const server = await memoryServer();
const { openMissingMemberFlows } = await load("src/Schedule/memberFlowRepair.mjs");
const { default: DB } = await load("src/Config/DBContact.mjs");
// رقم الاستمارة من meeting_counters — عدّادٌ في الذاكرة (كما في support/eFormWorld.mjs).
let serial = 0;
DB.query = async (sql) => {
    if (/INSERT INTO meeting_counters/.test(sql)) { serial += 1; return []; }
    if (/LAST_INSERT_ID/.test(sql)) return [{ serial }];
    throw new Error(`unexpected query: ${sql}`);
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

const A = "club-a";
const orphan = (id, over = {}) => ({
    id, first_name: "عضو", second_name: id, third_name: "", tribe: "الاختبار", card_number: `7200${id.length}${id}`,
    date_birth: "1990-05-01", status: "waiting_club", membership_form: "form.pdf", id_team: "a1", id_club: A,
    createdAt: "2026-12-14T08:00:00.000Z", ...over,
});
const extra = () => ({
    Assembly: [
        orphan("lost-1"), orphan("lost-2", { createdAt: "2026-12-18T08:00:00.000Z" }),
        orphan("has-flow"), orphan("accepted", { status: "accepted" }), orphan("left", { left_at: "2026-12-01" }),
        orphan("no-team", { id_team: null }),
    ],
    RequestFlow: [{ id: "flow-has", request_type: "member_registration", entity_type: "assembly", entity_id: "has-flow", stage: "club_processing", id_club: A, id_team: "a1" }],
    RequestFlowEvent: [], RequestPayment: [], Attachment: [], Notification: [], ClubFee: [{ id: "fee-m", id_club: A, fee_type: "member_registration", amount: 5, active: true }],
    // مفوَّضٌ بالتوقيع في الفريق: يُشعَر حين تُفتح خانته في «استمارة طلب العضوية».
    EForm: [], SignatureGrant: [{ id: "g-a1", id_user: "u-coach-a1", id_team: "a1", id_club: A, can_sign: true, can_stamp: false }],
});
const { seed, context, check, title, done } = accessWorld(server, extra);

const REGISTER = `mutation($c: contentAssembly!){ registerMember(content: $c){ id } }`;
const content = async (card, extras = []) => ({
    first_name: "تجربة", second_name: "محلية", tribe: "الاختبار", phone: "90001111", date_birth: "1990-05-01", card_number: card,
    membership_form: await server.upload("form.pdf"),
    attachments: await Promise.all(extras.map((name) => server.upload(name))),
    attachment_labels: extras.map(() => "شهادة"),
});
const formsOf = (id) => server.rows("EForm").filter((row) => flowsOf(id).some((flow) => flow.id === row.id_flow))
    .map((row) => row.form_type).sort();
const membershipForms = (id) => server.rows("EForm").filter((row) => row.form_type === "membership" && flowsOf(id).some((flow) => flow.id === row.id_flow));
const teamBells = () => server.rows("Notification").filter((n) => n.id_team === "a1");
const byCard = (card) => server.rows("Assembly").filter((row) => row.card_number === card && !row.deletedAt);
// في العالم المشترك طلبٌ ومطالبتان من قبل: يُعدّ ما يخصّ الأعضاء وحده.
const memberFlows = () => server.rows("RequestFlow").filter((row) => row.entity_type === "assembly").length;
const flowsOf = (id) => server.rows("RequestFlow").filter((row) => row.entity_type === "assembly" && row.entity_id === id);

// ══ 1) معاملةٌ واحدة ══
title("1) «تسجيل عضو جديد»: العضو ومرفقاته وطلبه معاً أو لا شيء");
{
    server.load(seed());
    let r = await server.ask(context("coach-a1"), REGISTER, { c: await content("72990001", ["cert.pdf"]) });
    const [member] = byCard("72990001");
    check("المعتاد: عضوٌ واحد بانتظار النادي، ومرفقه، وطلبه «مقدَّماً» بحدثه", [
        r.error, member?.status, server.rows("Attachment").filter((row) => row.id_assembly === member?.id).length,
        flowsOf(member?.id).map((flow) => flow.stage), server.rows("RequestFlowEvent").filter((e) => e.id_flow === flowsOf(member?.id)[0]?.id).length,
    ], [null, "waiting_club", 1, ["submitted"], 1]);
    await tick();
    check("و«استمارة طلب العضوية» تُولَّد بعد الالتزام (استمارة main 2026-12-29)", membershipForms(member?.id).map((row) => [row.version, row.status]), [[1, "active"]]);
    check("الراشد: استمارة العضوية وحدها", formsOf(member?.id), ["membership"]);

    // والقاصر: ومعها موافقة ولي الأمر — من registerMember نفسه، لا من openFlow.
    const minor = `${new Date().getFullYear() - 12}-03-01`;
    r = await server.ask(context("coach-a1"), REGISTER, {
        c: { ...(await content("72990009")), date_birth: minor, guardian_form: await server.upload("guardian.pdf") },
    });
    const [child] = byCard("72990009");
    await tick();
    check("القاصر: استمارة العضوية وموافقة ولي الأمر معاً", [r.error, child?.status, formsOf(child?.id)], [null, "waiting_club", ["guardian", "membership"]]);

    // ونادٍ اختار الإلكترونية بدل الورقة: يُسجَّل بلا استمارةٍ ورقية، وتصدر له الإلكترونية — وإلا بقي بلا استمارة.
    const rows = seed();
    server.load({ ...rows, Club: rows.Club.map((club) => (club.id === A ? { ...club, member_eform: true } : club)) });
    r = await server.ask(context("coach-a1"), REGISTER, { c: { ...(await content("72990010")), membership_form: null } });
    const [paperless] = byCard("72990010");
    await tick();
    check("نادي الاستمارة الإلكترونية: بلا ورقة، وتصدر الإلكترونية", [r.error, paperless?.membership_form ?? null, formsOf(paperless?.id)], [null, null, ["membership"]]);

    // حفظ المرفقات يتعثّر بعد كتابة العضو — كان العضو يبقى بلا طلب.
    server.load(seed());
    const bulk = server.models.Attachment.bulkCreate;
    server.models.Attachment.bulkCreate = async () => { throw new Error("disk full"); };
    r = await server.ask(context("coach-a1"), REGISTER, { c: await content("72990002", ["cert.pdf"]) });
    server.models.Attachment.bulkCreate = bulk;
    check("تعثّر المرفقات: لا عضو ولا طلب، والفريق يُقال له أن يعيد", [r.error?.code, byCard("72990002").length, memberFlows()],
        ["FLOW_FAILED", 0, 1]);
    r = await server.ask(context("coach-a1"), REGISTER, { c: await content("72990002") });
    check("ويُعاد تسجيله: رقمه المدني لم يُحجز", [r.error, byCard("72990002").length, flowsOf(byCard("72990002")[0]?.id).length], [null, 1, 1]);

    // والطلب لا يُكتب (أو حدثه) — والعضو معه.
    for (const [label, Model] of [["الطلب", "RequestFlow"], ["حدث الطلب", "RequestFlowEvent"]]) {
        server.load(seed());
        const create = server.models[Model].create;
        server.models[Model].create = async () => { throw new Error("connection lost"); };
        r = await server.ask(context("coach-a1"), REGISTER, { c: await content("72990003") });
        server.models[Model].create = create;
        check(`تعثّر ${label}: لا عضو ولا طلب`, [r.error?.code, byCard("72990003").length, memberFlows()], ["FLOW_FAILED", 0, 1]);
    }
}

// ══ 2) ما بقي من قبل ══
title("2) عند قيام الخادم: يُفتح طلب العضو المنتظر بلا طلب");
{
    server.load(seed());
    const result = await openMissingMemberFlows();
    const opened = ["lost-1", "lost-2"].map((id) => flowsOf(id)[0]);
    check("العضوان المنتظران بلا طلب: طلبٌ «مقدَّم» لكلٍّ منهما في ناديه وفريقه", [
        result.opened, opened.map((flow) => [flow?.request_type, flow?.stage, flow?.id_club, flow?.id_team]),
    ], [2, [["member_registration", "submitted", A, "a1"], ["member_registration", "submitted", A, "a1"]]]);
    check("وحدثه من «النظام» يقول متى سُجّل ولماذا فُتح الآن",
        server.rows("RequestFlowEvent").filter((e) => e.id_flow === opened[0]?.id).map((e) => [e.actor, e.stage, e.note]),
        [["system", "submitted", "فُتح الطلب آلياً: سُجّل العضو يوم 2026-12-14 ولم يُفتح له طلب"]]);
    check("بلا مطالبةٍ مالية — ولو للنادي سعر: المطالبة عند قبوله المبدئي", server.rows("RequestPayment").filter((p) => p.entity_type === "assembly").length, 0);
    check("ويُبلَّغ النادي بكلٍّ منهما", server.rows("Notification").filter((n) => n.id_club === A).map((n) => /سُجّل يوم 2026-12-1[48] ولم يصلك طلبه، وفُتح الآن بانتظار مراجعتك/.test(n.body)),
        [true, true]);
    await tick();
    // الطلب يُفتح فعلاً (openFlow): فتُولَّد استمارة العضوية ويُشعَر مفوَّض الفريق بخانته — كأي طلبٍ يُفتح.
    check("وتُولَّد لكلٍّ منهما «استمارة طلب العضوية»، ويُشعَر فريقهما بخانته", [
        membershipForms("lost-1").length, membershipForms("lost-2").length, teamBells().length > 0,
    ], [1, 1, true]);
    check("ولا يُمسّ من له طلب، ولا المعتمد، ولا من خرج، ولا ما لا فريق له", [
        flowsOf("has-flow").map((flow) => flow.id), flowsOf("accepted").length, flowsOf("left").length, flowsOf("no-team").length, result.skipped,
    ], [["flow-has"], 0, 0, 0, 1]);

    const bells = teamBells().length;
    const again = await openMissingMemberFlows();
    await tick();
    check("ومرةً واحدة: قيامٌ ثانٍ لا يفتح شيئاً ولا يُشعر أحداً", [
        again.opened, flowsOf("lost-1").length, server.rows("Notification").filter((n) => n.id_club === A).length, teamBells().length, membershipForms("lost-1").length,
    ], [0, 1, 2, bells, 1]);
}

done();
