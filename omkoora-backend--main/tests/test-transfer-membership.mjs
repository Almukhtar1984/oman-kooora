// العضوية بعد الانتقال الدائم (طلبات النادي، البند 6، 2026-12-27).
//
//   1) انتقالٌ دائم بين ناديين يُعتمد نهائياً: سجلّه في النادي المُرسِل «سابق» في المعاملة نفسها،
//      وفي المستقبِل سجلٌّ بالبيانات الأساسية والصورة الشخصية وحدها، وطلب عضوية على الطريق.
//   2) العضوية تمضي على طريقها العادي حتى تُعتمد برقم النادي الجديد.
//   3) العودة إلى النادي القديم بانتقالٍ دائم لاحق: سجلّه نفسه برقمه، ولا سجلّ ثانٍ.
//   4) الإعارة والانتقال الداخلي لا يفتحان شيئاً.
//   5) فشل فتح العضوية لا يُسقط اعتماد الانتقال، و«فتح طلب عضوية» يعيد المحاولة — بابه للنادي
//      المستقبِل وحده.
//   6) السابق لا يُعدّ ولا يُبحث عنه ولا يُضمّ، ويظهر في ناديه القديم في تصفية «السابقون» وحده.
//   7) رسالة التسجيل لا تسمّي النادي الآخر، والشارة «عضويته غير مكتملة».
//
//   node tests/test-transfer-membership.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);

const server = await memoryServer();
const runner = await load("src/Helpers/requestFlowRunner.mjs");
const moves = await load("src/Helpers/transferMembership.mjs");
const { planMemberSheet } = await load("src/Helpers/memberSheet.mjs");
const { registrationHolder } = await load("src/Graphql/Resolvers/Assembly.mjs");
const { muscatDate } = await load("src/Helpers/omanTime.mjs");
const { default: DB } = await load("src/Config/DBContact.mjs");

// عدّاد أرقام العضوية (membership_counters) في الذاكرة: أعلى رقمٍ في النادي، ثم التالي.
const counters = new Map();
DB.query = async (sql, { replacements = {} } = {}) => {
    const club = replacements.club;
    if (/INSERT INTO membership_counters/.test(sql)) {
        counters.set(club, Math.max(counters.get(club) || 0, Number(replacements.floor) || 0));
        return [];
    }
    if (/SELECT last_number FROM membership_counters/.test(sql)) return [{ last_number: counters.get(club) || 0 }];
    if (/MAX\(CAST\(membership_number/.test(sql)) {
        const top = server.rows("Assembly").filter((row) => row.id_club === club && /^\d+$/.test(String(row.membership_number || "")))
            .reduce((max, row) => Math.max(max, Number(row.membership_number)), 0);
        return [{ top }];
    }
    if (/UPDATE membership_counters SET last_number/.test(sql)) { counters.set(club, Number(replacements.next)); return []; }
    throw new Error(`unexpected query: ${sql}`);
};

const A = "club-a", B = "club-b", C = "club-c";
const CARD = "70001234";
const today = muscatDate();

// نادٍ ثالث (ج) ينتقل منه اللاعب إلى نادي أ؛ ونادي ب طرفٌ لا شأن له.
const extra = () => ({
    Club: [{ id: C, name: "نادي ج" }],
    Team: [{ id: "c1", id_club: C, name: "فريق ج" }],
    Person: [
        { id: "mover", first_name: "منتقل", second_name: "بن", third_name: "سالم", tribe: "التجريبي", card_number: CARD, phone: "90012345", date_birth: "1995-04-01" },
        { id: "nocard", first_name: "بلا", second_name: "رقم", third_name: "", tribe: "التجريبي", card_number: null },
    ],
    Players: [
        { id: "pl-mover", id_team: "c1", id_person: "mover", status: "waiting_club" },
        { id: "pl-nocard", id_team: "c1", id_person: "nocard", status: "waiting_club" },
    ],
    Assembly: [{
        id: "as-mover-c", first_name: "منتقل", second_name: "بن", third_name: "سالم", tribe: "التجريبي", card_number: CARD,
        phone: "90012345", date_birth: "1995-04-01", gender: "male", status: "accepted", membership_number: "17",
        personal_picture: "pic.png", nationalID: "nid-front.png", nationalIDBack: "nid-back.png", membership_form: "form.pdf",
        guardian_form: null, id_team: "c1", id_club: C,
    }],
    Attachment: [{ id: "att-c", id_assembly: "as-mover-c", content: "extra.pdf", label: "شهادة" }],
    Transfer: [
        { id: "tr-move", id_player: "pl-mover", transition_type: "transition", status: "waiting_payment", type: "external",
            id_club_from: C, id_club_to: A, id_team_from: "c1", id_team_to: "a1", createdAt: "2026-12-01" },
        { id: "tr-nocard", id_player: "pl-nocard", transition_type: "transition", status: "waiting_payment", type: "external",
            id_club_from: C, id_club_to: A, id_team_from: "c1", id_team_to: "a1", createdAt: "2026-12-01" },
        // بتاريخيها: إعارةٌ بلا نهاية أو نهايتها مضت لا تُعتمد (test-loan-dates.mjs).
        { id: "loan-move", id_player: "pl-mover", transition_type: "loan", status: "waiting_payment", type: "external",
            id_club_from: C, id_club_to: A, id_team_from: "c1", id_team_to: "a1", createdAt: "2026-12-01",
            date_start: "2026-12-01", date_end: "2999-06-30" },
        { id: "tr-inside", id_player: "pl-a1", transition_type: "transition", status: "waiting_payment", type: "internal",
            id_club_from: A, id_club_to: A, id_team_from: "a1", id_team_to: "a2", createdAt: "2026-12-01" },
    ],
    RequestFlow: [
        { id: "flow-tr-move", request_type: "transfer", entity_type: "transfer", entity_id: "tr-move", id_club: A, id_team: "a1", stage: "paid_review" },
        { id: "flow-tr-nocard", request_type: "transfer", entity_type: "transfer", entity_id: "tr-nocard", id_club: A, id_team: "a1", stage: "paid_review" },
        { id: "flow-loan-move", request_type: "loan", entity_type: "transfer", entity_id: "loan-move", id_club: A, id_team: "a1", stage: "paid_review" },
        { id: "flow-tr-inside", request_type: "transfer", entity_type: "transfer", entity_id: "tr-inside", id_club: A, id_team: "a2", stage: "paid_review" },
        // طلب عضويته القديم في ناديه الأول — يُعاد من أوله إن عاد.
        { id: "flow-as-mover-c", request_type: "member_registration", entity_type: "assembly", entity_id: "as-mover-c", id_club: C, id_team: "c1", stage: "approved" },
    ],
    RequestFlowEvent: [], RequestPayment: [], ClubFee: [], Notification: [], ActionLog: [], PaymentTransaction: [],
});
const world = accessWorld(server, extra);
const { seed, context, door, check, title, done } = world;

const flowOf = async (id) => server.models.RequestFlow.findByPk(id);
const approve = async (idFlow) => runner.advanceFlow({ flow: await flowOf(idFlow), to: "approved", by: "club" });
const recordsOf = (card = CARD) => server.rows("Assembly").filter((row) => row.card_number === card && !row.deletedAt);
const inClub = (club, card = CARD) => recordsOf(card).filter((row) => row.id_club === club);
const flowFor = (idAssembly) => server.rows("RequestFlow").find((row) => row.entity_type === "assembly" && row.entity_id === idAssembly);
const notes = (where) => server.rows("Notification").filter((row) => Object.entries(where).every(([k, v]) => row[k] === v)).map((row) => row.body);

// ══ 1) الانتقال الدائم ══

title("1) انتقالٌ دائم من نادي ج إلى نادي أ يُعتمد نهائياً");
server.load(seed());
let r = await approve("flow-tr-move");
check("الانتقال معتمد، واللاعب في فريقه الجديد", [r.ok, server.row("Transfer", "tr-move").status, server.row("Players", "pl-mover").id_team], [true, "accepted", "a1"]);
const old = server.row("Assembly", "as-mover-c");
check("سجلّه في نادي ج «سابق — انتقل إلى نادي أ»، وباقٍ برقمه", [old.left_at, old.left_to_club, old.membership_number, Boolean(old.deletedAt)], [today, A, "17", false]);
const fresh = inClub(A)[0];
check("وفي نادي أ سجلٌّ واحد بانتظار النادي، بلا رقم بعد", [inClub(A).length, fresh?.status, fresh?.id_team, fresh?.membership_number ?? null], [1, "waiting_club", "a1", null]);
check("بالبيانات الأساسية والصورة الشخصية وحدها", [fresh?.first_name, fresh?.tribe, fresh?.date_birth, fresh?.phone, fresh?.personal_picture],
    ["منتقل", "التجريبي", "1995-04-01", "90012345", "pic.png"]);
check("لا صور البطاقة المدنية ولا الاستمارات ولا المرفقات", [fresh?.nationalID ?? null, fresh?.nationalIDBack ?? null, fresh?.membership_form ?? null,
    server.rows("Attachment").filter((row) => row.id_assembly === fresh?.id).length], [null, null, null, 0]);
const opened = flowFor(fresh?.id);
check("وطلب «تسجيل عضو جديد» مقدَّمٌ في نادي أ لفريقه", [opened?.request_type, opened?.stage, opened?.id_club, opened?.id_team],
    ["member_registration", "submitted", A, "a1"]);
check("وخطّه يقول من أين جاء", server.rows("RequestFlowEvent").filter((e) => e.id_flow === opened?.id).map((e) => [e.actor, e.note]),
    [["system", "عضويةٌ بعد انتقالٍ دائم من نادٍ آخر — يُكمل الفريق استمارة العضوية والمستندات"]]);
check("ويُبلَّغ الفريق المستقبِل ونادي أ", [
    notes({ id_team: "a1" }).some((body) => /انتقل منتقل .* إلى فريقك انتقالاً دائماً — فُتح له طلب عضوية/.test(body)),
    notes({ id_club: A }).some((body) => /طلب عضوية بعد انتقالٍ دائم: منتقل/.test(body)),
], [true, true]);
check("ونتيجة الاعتماد تحمل العضوية", [r.membership?.ok, r.membership?.reactivated], [true, false]);

// الرسالة كما يراها النادي من advanceRequestFlow.
const ADVANCE = `mutation($id: ID!, $to: String!){ advanceRequestFlow(id: $id, to: $to){ ok code message } }`;
server.load(seed());
r = await server.ask(context("manager-a"), ADVANCE, { id: "flow-tr-move", to: "approved" });
check("والنادي يقرأ: «وفُتح له طلب عضوية في ناديك»", r.data?.advanceRequestFlow?.message,
    "الطلب الآن: معتمد نهائياً — وفُتح له طلب عضوية في ناديك، يُكمل الفريق مستنداته");

// ══ 2) العضوية على طريقها ══

title("2) العضوية في نادي أ تمضي على طريقها حتى تُعتمد برقم النادي");
server.load({ ...seed(), ClubFee: [{ id: "fee-m", id_club: A, fee_type: "member_registration", amount: 5, active: true }] });
await approve("flow-tr-move");
const memberA = inClub(A)[0];
let step = await runner.advanceFlow({ flow: await flowOf(flowFor(memberA.id).id), to: "club_processing", by: "club" });
check("القبول المبدئي يطالب بسعر نادي أ (رسوم عادية)", [step.ok, step.autoBilled, flowFor(memberA.id).stage], [true, 5, "awaiting_payment"]);
step = await runner.advanceFlow({ flow: await flowOf(flowFor(memberA.id).id), to: "paid_review", by: "club", reason: "إعفاء بقرار النادي" });
check("والإعفاء قرار النادي", [step.ok, flowFor(memberA.id).stage], [true, "paid_review"]);
step = await runner.advanceFlow({ flow: await flowOf(flowFor(memberA.id).id), to: "approved", by: "club" });
check("ويُعتمد برقمٍ من نادي أ", [step.ok, server.row("Assembly", memberA.id).status, server.row("Assembly", memberA.id).membership_number], [true, "accepted", "1"]);

// ══ 3) العودة ══

title("3) يعود إلى نادي ج بانتقالٍ دائم لاحق: سجلّه نفسه برقمه");
const back = { id: "tr-back", id_player: "pl-mover", transition_type: "transition", status: "waiting_payment", type: "external",
    id_club_from: A, id_club_to: C, id_team_from: "a1", id_team_to: "c1", createdAt: "2026-12-20" };
server.rows("Transfer").push(back);
server.rows("RequestFlow").push({ id: "flow-tr-back", request_type: "transfer", entity_type: "transfer", entity_id: "tr-back", id_club: C, id_team: "c1", stage: "paid_review" });
r = await approve("flow-tr-back");
check("الانتقال معتمد، واللاعب في فريق ج", [r.ok, server.row("Players", "pl-mover").id_team], [true, "c1"]);
check("سجلّه في نادي أ صار «سابقاً»", [server.row("Assembly", memberA.id).left_at, server.row("Assembly", memberA.id).left_to_club], [today, C]);
const returned = server.row("Assembly", "as-mover-c");
check("وسجلّه في نادي ج عاد نفسه برقمه، بانتظار النادي", [returned.left_at, returned.left_to_club, returned.membership_number, returned.status, returned.id_team],
    [null, null, "17", "waiting_club", "c1"]);
check("ولا سجلّ ثانٍ له في نادي ج", inClub(C).length, 1);
const restarted = server.row("RequestFlow", "flow-as-mover-c");
check("وطلبه القديم نفسه من أوله، وخطّه يحفظ ما مضى", [restarted.stage, restarted.id_team, server.rows("RequestFlow").filter((f) => f.entity_id === "as-mover-c").length,
    server.rows("RequestFlowEvent").filter((e) => e.id_flow === "flow-as-mover-c").slice(-1)[0]?.note],
    ["submitted", "c1", 1, "عاد بانتقالٍ دائم — تعود عضويته برقمه نفسه بعد اعتماد طلبه"]);
check("والنتيجة: عاد", [r.membership?.ok, r.membership?.reactivated], [true, true]);
step = await runner.advanceFlow({ flow: await flowOf("flow-as-mover-c"), to: "club_processing", by: "club" });
step = await runner.advanceFlow({ flow: await flowOf("flow-as-mover-c"), to: "paid_review", by: "club", reason: "عائد" });
step = await runner.advanceFlow({ flow: await flowOf("flow-as-mover-c"), to: "approved", by: "club" });
check("ويُعتمد برقمه نفسه 17 — رقم العضوية لا يتغيّر", [step.ok, server.row("Assembly", "as-mover-c").status, server.row("Assembly", "as-mover-c").membership_number],
    [true, "accepted", "17"]);

// ══ 4) الإعارة والانتقال الداخلي ══

title("4) الإعارة والانتقال الداخلي لا يفتحان شيئاً");
server.load(seed());
r = await approve("flow-loan-move");
check("إعارة من نادي ج: معتمدة، ولا سابق ولا سجلّ جديد ولا طلب", [r.ok, server.row("Assembly", "as-mover-c").left_at ?? null, inClub(A).length, r.membership],
    [true, null, 0, null]);
server.load({ ...seed(), Assembly: [...seed().Assembly, { id: "as-a1", first_name: "لاعب", card_number: "card-12", status: "accepted", id_club: A, id_team: "a1", membership_number: "3" }] });
r = await approve("flow-tr-inside");
check("انتقالٌ داخلي بين فريقين من نادي أ: لا شيء يتغيّر في العضوية", [r.ok, server.row("Assembly", "as-a1").left_at ?? null, recordsOf("card-12").length, r.membership],
    [true, null, 1, null]);

// ══ 5) الفشل وإعادة المحاولة ══

title("5) فشل فتح العضوية لا يُسقط اعتماد الانتقال");
server.load(seed());
r = await approve("flow-tr-nocard");
check("بلا رقم مدني: الانتقال معتمد، ولا سجلّ، والنادي يُخبَر بما يفعل", [r.ok, server.row("Players", "pl-nocard").id_team, r.membership?.code, r.membership?.message],
    [true, "a1", "NO_CARD", "لا رقم مدني له — أضف رقمه المدني في بطاقته، ثم افتح طلب عضويته"]);

server.load(seed());
const realCreate = server.models.Assembly.create;
server.models.Assembly.create = async () => { throw new Error("DB_DOWN"); };
r = await approve("flow-tr-move");
server.models.Assembly.create = realCreate;
check("خطأٌ في القاعدة: الانتقال معتمد واللاعب انتقل، والعضوية لم تُفتح", [r.ok, server.row("Transfer", "tr-move").status, server.row("Players", "pl-mover").id_team,
    r.membership?.code, inClub(A).length], [true, "accepted", "a1", "MEMBERSHIP_FAILED", 0]);
check("وسجلّه في نادي ج «سابق» رغم ذلك (المعاملة نفسها)", server.row("Assembly", "as-mover-c").left_at, today);

const OPEN = `mutation($id: ID!){ openTransferMembership(id_transfer: $id){ status message } }`;
r = await server.ask(context("manager-a"), OPEN, { id: "tr-move" });
check("«فتح طلب عضوية» يعيد المحاولة", [r.error, r.data?.openTransferMembership?.status, inClub(A).length, flowFor(inClub(A)[0]?.id)?.stage],
    [null, true, 1, "submitted"]);
r = await server.ask(context("manager-a"), OPEN, { id: "tr-move" });
check("ومرةً ثانية لا يُنشئ سجلاً ثانياً", [r.error?.code, inClub(A).length], ["ALREADY_MEMBER", 1]);

// انتقالٌ قديم معتمد قبل اليوم، بلا عضوية: الزرّ يفتحها حالةً بحالة — وبابه للنادي المستقبِل وحده.
const legacyExtra = () => {
    const rows = extra();
    return {
        ...rows,
        Players: [...rows.Players.filter((p) => p.id !== "pl-mover"), { id: "pl-mover", id_team: "a1", id_person: "mover", status: "accepted" }],
        Transfer: [...rows.Transfer, { id: "tr-in", id_player: "pl-mover", transition_type: "transition", status: "accepted", type: "external",
            id_club_from: C, id_club_to: A, id_team_from: "c1", id_team_to: "a1", createdAt: "2025-06-01" }],
    };
};
const legacyWorld = accessWorld(server, legacyExtra);
const legacy = () => legacyWorld.seed();
await legacyWorld.door("openTransferMembership (انتقالٌ قديم إلى نادي أ)", OPEN, { id: "tr-in" }, ["manager-a", "helper-a"]);

title("5ب) الزرّ لا يفتح لغير الانتقال الدائم، ولا لمن لم يعد في النادي");
server.load(legacy());
r = await server.ask(context("manager-a"), OPEN, { id: "loan-move" });
check("الإعارة", r.error?.code, "NOT_PERMANENT_MOVE");
server.load({ ...legacy(), Players: legacy().Players.map((p) => (p.id === "pl-mover" ? { ...p, id_team: "b1" } : p)) });
r = await server.ask(context("manager-a"), OPEN, { id: "tr-in" });
check("لاعبٌ خرج بعدها إلى نادٍ آخر", [r.error?.code, inClub(A).length], ["NOT_IN_CLUB", 0]);
server.load(legacy());
r = await server.ask(context("manager-b"), OPEN, { id: "tr-in" });
check("ونادٍ ثالث (ب) لا يفتحه ولا يُكتب شيء", [r.error?.code, inClub(A).length, inClub(B).length], ["FORBIDDEN", 0, 0]);

// ══ 6) السابق ══

title("6) السابق: في ناديه القديم «السابقون» وحدهم، ولا يُعدّ ولا يُضمّ");
// انتقل من نادي أ إلى نادي ب: نادي أ هو القديم.
const formerWorld = () => ({
    ...seed(),
    Assembly: [
        { id: "as-gone", first_name: "راحل", second_name: "بن", third_name: "علي", tribe: "التجريبي", card_number: "70009999", status: "accepted",
            membership_number: "5", id_club: A, id_team: null, left_at: "2026-12-10", left_to_club: B },
        { id: "as-here", first_name: "باقٍ", second_name: "بن", third_name: "علي", tribe: "التجريبي", card_number: "70008888", status: "accepted",
            membership_number: "6", id_club: A, id_team: null },
    ],
});
const LIST = `query($club: ID, $former: Boolean){ allAssemblyClub(idClub: $club, former: $former){ id left_at leftToClubName } }`;
server.load(formerWorld());
r = await server.ask(context("manager-a"), LIST, { club: A });
check("الأعضاء الحاليون لا يضمّون السابق", (r.data?.allAssemblyClub || []).map((m) => m.id), ["as-here"]);
r = await server.ask(context("manager-a"), LIST, { club: A, former: true });
check("و«السابقون»: سابق — انتقل إلى نادي ب", (r.data?.allAssemblyClub || []).map((m) => [m.id, m.left_at, m.leftToClubName]), [["as-gone", "2026-12-10", "نادي ب"]]);
r = await server.ask(context("manager-b"), LIST, { club: A, former: true });
check("ونادٍ آخر لا يرى سابقي نادي أ", [Boolean(r.error), r.data?.allAssemblyClub ?? null], [true, null]);
r = await server.ask(context("coach-a1"), LIST, { club: A, former: true });
check("ولا حساب الفريق", Boolean(r.error), true);

const SEARCH = `query($q: String!){ searchClubMembers(query: $q){ id } }`;
r = await server.ask(context("manager-a"), SEARCH, { q: "بن" });
check("«إضافة عضو موجود» لا تجد السابق", (r.data?.searchClubMembers || []).map((m) => m.id), ["as-here"]);
r = await server.ask(context("manager-a"), `mutation{ attachMemberToTeam(idAssembly: "as-gone", idTeam: "a1"){ status } }`);
check("ولا يُضمّ إلى فريق", r.error?.code, "MEMBER_LEFT_CLUB");
r = await server.ask(context("manager-a"), `{ clubMemberAccounts { members } }`);
check("و«حسابات الأعضاء» تعدّ الحاليين", r.data?.clubMemberAccounts?.members, 1);

const plan = planMemberSheet({
    rows: [{ line: 2, name: "راحل بن علي التجريبي", card: "70009999" }],
    members: formerWorld().Assembly.map((m) => ({ ...m, left: Boolean(m.left_at) })),
});
check("وملف Excel لا يحدّثه ولا ينشئ له سجلاً ثانياً", [plan.create.length, plan.update.length, plan.issues.map((i) => i.message)],
    [0, 0, ["عضوٌ سابق انتقل إلى نادٍ آخر — تعود عضويته برقمه إن عاد بانتقالٍ دائم"]]);

// ══ 7) التسجيل والشارة ══

title("7) التسجيل لا يسمّي النادي الآخر، والشارة «عضويته غير مكتملة»");
const holder = async (rows, club) => (await registrationHolder(rows, club))?.row?.id ?? null;
check("عضويةٌ حالية في نادٍ آخر تمنع، والسابقة فيه لا تمنع", [
    await holder([{ id: "x", id_club: B }], A),
    await holder([{ id: "x", id_club: B, left_at: "2026-12-01" }], A),
    await holder([{ id: "x", id_club: A, left_at: "2026-12-01" }], A),
    await holder([{ id: "x", id_club: A, left_at: "2026-12-01" }, { id: "y", id_club: B }], A),
], ["x", null, "x", "y"]);

const REGISTER = `mutation($c: contentAssembly!){ registerMember(content: $c){ id } }`;
const content = async (card) => ({
    first_name: "تجربة", second_name: "محلية", tribe: "الاختبار", phone: "90001111", date_birth: "1990-05-01", card_number: card,
    membership_form: await server.upload("form.pdf"),
});
server.load({ ...seed(), Assembly: [{ id: "as-b", first_name: "عضو", card_number: "70005555", status: "accepted", id_club: B, id_team: "b1" }] });
r = await server.ask(context("coach-a1"), REGISTER, { c: await content("70005555") });
check("رقمٌ مدني في نادٍ آخر: رسالة لا تسمّيه", [r.error?.code, r.error?.message],
    ["CARD_NUMBER_ALREADY_EXISTS", "هذا الرقم المدني مسجّل في نادٍ آخر. إن انتقل إليكم انتقالاً دائماً تُفتح عضويته عند اعتماد الانتقال"]);
check("ولا ذكر لاسم النادي أو الفريق", /نادي ب|الأول/.test(r.error?.message || ""), false);

check("الشارة: من لم ينتقل لا شارة له، وبلا رقم مدني، وبلا سجل، وبانتظار النادي، ومرفوض، ومعتمد", [
    moves.membershipGap({ transferredIn: false, card: CARD, members: [] }),
    moves.membershipGap({ transferredIn: true, card: null, members: [] }),
    moves.membershipGap({ transferredIn: true, card: CARD, members: [] }),
    moves.membershipGap({ transferredIn: true, card: CARD, members: [{ status: "waiting_club" }] }),
    moves.membershipGap({ transferredIn: true, card: CARD, members: [{ status: "rejected" }] }),
    moves.membershipGap({ transferredIn: true, card: CARD, members: [{ status: "accepted" }] }),
    moves.membershipGap({ transferredIn: true, card: CARD, members: [{ status: "accepted", left_at: "2026-01-01" }] }),
], [null, "no_card", "missing", "pending", "rejected", null, "missing"]);

server.load(legacy());
let gaps = await moves.transferGaps(A, [
    { identity: CARD, kinds: "player", card_number: CARD },
    { identity: "card-12", kinds: "player", card_number: "card-12" },
]);
check("«العضوية الموحّدة»: من انتقل إلى نادي أ بلا سجل — «فتح طلب عضوية» بانتقاله، ومن لم ينتقل لا شيء",
    [...gaps.entries()], [[CARD, { gap: "missing", transfer: "tr-in" }]]);
await server.ask(context("manager-a"), OPEN, { id: "tr-in" });
gaps = await moves.transferGaps(A, [{ identity: CARD, kinds: "player", card_number: CARD }]);
check("وبعد فتح طلبه: «طلب عضويته قيد المراجعة»", gaps.get(CARD)?.gap, "pending");
gaps = await moves.transferGaps(B, [{ identity: CARD, kinds: "player", card_number: CARD }]);
check("ونادٍ آخر لا شارة له عنه", gaps.size, 0);

done();
