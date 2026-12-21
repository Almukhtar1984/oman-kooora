// من يدير الأندية، ومن يرى مطالبات الرسوم — من الـ resolvers نفسها.
//
// إنشاء النادي وتعديله (ومنه إيقافه: account_status) وحذفه كانت لكل حسابٍ مسجّل
// الدخول، وقائمة المطالبات كانت تعطي من لا نادي له ولا فريق مطالبات الأندية كلها
// بأسماء لاعبيها وأرقامهم المدنية.
//
// بلا خادم ولا قاعدة بيانات: Club.mjs يستورد مجلد الخادم من app.mjs، واستيراد
// app.mjs يشغّل الخادم — فيُستبدل هنا ببديلٍ فارغ. والنماذج تُستبدل دوالّها بمخزنٍ
// في الذاكرة (كما في test-club-fee-claims.mjs).
//
//   node tests/test-club-admin-scope.mjs

import { register } from "node:module";

const appStub = `data:text/javascript,${encodeURIComponent('export const __dirname = "/nonexistent/src"; export const socket = null;')}`;
register(`data:text/javascript,${encodeURIComponent(`
    export const resolve = (specifier, context, next) => (specifier.endsWith("/app.mjs")
        ? { url: ${JSON.stringify(appStub)}, format: "module", shortCircuit: true }
        : next(specifier, context));
`)}`);

const { resolvers: clubResolvers } = await import("../src/Graphql/Resolvers/Club.mjs");
const { resolvers: feeResolvers } = await import("../src/Graphql/Resolvers/ClubFees.mjs");
const { Club, ClubFee, ClubManagement, Members, RequestPayment, Team } = await import("../src/Models/index.mjs");

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};
const codeOf = async (fn) => {
    try { await fn(); return "OK"; } catch (error) { return error?.extensions?.code || error?.code || error?.message; }
};

// ── المخزن ──
const CLUB = "club-a", OTHER = "club-b";
const teams = [
    { id: "t1", id_club: CLUB }, { id: "t2", id_club: CLUB }, { id: "t9", id_club: OTHER },
];
const payments = [
    { id: "p1", id_club: CLUB, id_team: "t1", fee_type: "team_registration", status: "waiting" },
    { id: "p2", id_club: CLUB, id_team: "t1", fee_type: "loan", status: "accepted" },
    { id: "p3", id_club: CLUB, id_team: "t2", fee_type: "loan", status: "waiting" },
    { id: "p9", id_club: OTHER, id_team: "t9", fee_type: "loan", status: "waiting" },
];
let writes = [];
Club.create = async (data) => { writes.push(["create", data]); return { id: "new", dataValues: { id: "new", ...data } }; };
Club.update = async (data, { where }) => { writes.push(["update", where.id, data]); return [1]; };
Club.destroy = async ({ where }) => { writes.push(["destroy", where.id]); return 1; };
ClubManagement.findOne = async ({ where }) => ({ "director-a": { id_club: CLUB } }[where.id_person] || null);
Members.findOne = async ({ where }) => ({ "manager-t1": { id_team: "t1" }, "player-t1": { id_team: "t1" } }[where.id_person] || null);
Team.findByPk = async (id) => teams.find((team) => team.id === id) || null;
ClubFee.findAll = async ({ where }) => [{ id: "f", id_club: where.id_club, fee_type: "loan", amount: 10, active: true }];
let reads = 0;
RequestPayment.findAll = async ({ where }) => {
    reads++;
    // شرطٌ فارغ يعيد كل شيء، كما تفعل قاعدة البيانات.
    return payments.filter((row) => Object.entries(where).every(([key, value]) => row[key] === value))
        .map((row) => ({ ...row, get: () => ({ ...row }) }));
};

const as = (role, id_person = `person-${role}`) => ({ isAuth: true, user: { id: `u-${role}`, id_person, role } });
const owner = as("1");
const director = as("2", "director-a");
const teamAccount = as("3", "manager-t1");

// ── الأندية: السوبر أدمن وحده ──
const M = clubResolvers.Mutation;
const operations = {
    createClub: (context) => M.createClub({}, { content: { name: "نادٍ", governorate: "مسقط", phone: "90000000" } }, context),
    updateClub: (context) => M.updateClub({}, { id: CLUB, content: { name: "اسمٌ آخر" } }, context),
    "updateClub (إيقاف النادي)": (context) => M.updateClub({}, { id: CLUB, content: { account_status: false } }, context),
    deleteClub: (context) => M.deleteClub({}, { id: CLUB }, context),
};
const refused = {
    "النادي (2)، ولو كان ناديه هو": director,
    "الفريق (3)": teamAccount,
    "اللاعب (4)": as("4"),
    "الدور 5": as("5"),
    "مالك الملعب (6)": as("6"),
    "الدور 7": as("7"),
    "الدور 8": as("8"),
    "بلا حساب": { isAuth: false },
};
for (const [name, run] of Object.entries(operations)) {
    for (const [who, context] of Object.entries(refused)) {
        writes = [];
        check(`${name}: يُرفض ${who} ولا يُكتب شيء`, [await codeOf(() => run(context)), writes.length], ["FORBIDDEN", 0]);
    }
}

writes = [];
const created = await operations.createClub(owner);
check("السوبر أدمن يُنشئ نادياً", [created.id, writes[0][0]], ["new", "create"]);
writes = [];
check("ويعدّله", await operations.updateClub(owner), { status: true });
check("في النادي المطلوب وحده", writes.map((w) => [w[0], w[1], w[2].name]), [["update", CLUB, "اسمٌ آخر"]]);
writes = [];
check("ويوقفه", [await operations["updateClub (إيقاف النادي)"](owner), writes[0][2].account_status], [{ status: true }, false]);
writes = [];
check("ويحذفه", [await operations.deleteClub(owner), writes], [{ status: true }, [["destroy", CLUB]]]);

// ── مطالبات الرسوم: كلٌّ في نطاقه ──
const Q = feeResolvers.Query;
const ids = async (context, args = {}) => (await Q.requestPayments({}, args, context)).map((row) => row.id);

check("السوبر أدمن يرى المطالبات كلها", await ids(owner), ["p1", "p2", "p3", "p9"]);
check("ويرشّح بالفريق", await ids(owner, { idTeam: "t9" }), ["p9"]);
check("وبالحال", await ids(owner, { status: "accepted" }), ["p2"]);

check("النادي يرى مطالبات ناديه وحدها", await ids(director), ["p1", "p2", "p3"]);
check("ويرشّح بفريقٍ من فرقه", await ids(director, { idTeam: "t2" }), ["p3"]);
check("وبالحال", await ids(director, { status: "waiting" }), ["p1", "p3"]);
check("وبهما معاً", await ids(director, { idTeam: "t1", status: "waiting" }), ["p1"]);
check("وفريقُ نادٍ آخر لا يُريه شيئاً", await ids(director, { idTeam: "t9" }), []);

check("الفريق يرى مطالباته وحدها", await ids(teamAccount), ["p1", "p2"]);
check("ويرشّح بالحال", await ids(teamAccount, { status: "waiting" }), ["p1"]);
check("ولا يخرج إلى فريقٍ آخر من ناديه", await ids(teamAccount, { idTeam: "t2" }), ["p1", "p2"]);
check("ولا إلى فريق نادٍ آخر", await ids(teamAccount, { idTeam: "t9" }), ["p1", "p2"]);

reads = 0;
for (const role of ["4", "5", "6", "7", "8"]) check(`الدور ${role} لا يرى شيئاً`, await ids(as(role)), []);
check("ولا بفريقٍ يسمّيه", await ids(as("7"), { idTeam: "t9" }), []);
check("ولا بحالٍ يسمّيها", await ids(as("4"), { status: "waiting" }), []);
check("ولاعبٌ مسجّل في فريق ليس حساب الفريق", await ids(as("4", "player-t1")), []);
check("وحساب نادٍ لا يرتبط بنادٍ لا يرى شيئاً", await ids(as("2", "nobody")), []);
check("وحساب فريقٍ لا يرتبط بفريق كذلك", await ids(as("3", "nobody")), []);
check("وبلا حساب", await ids({ isAuth: false }), []);
check("ولم تُسأل قاعدة البيانات عن أيٍّ منهم", reads, 0);

// قائمة الأسعار في الملف نفسه: لمن له نادٍ وحده.
check("أسعار النادي لناديه", (await Q.clubFees({}, {}, director)).find((fee) => fee.fee_type === "loan").amount, 10);
check("ولا شيء لمن لا نادي له", await Q.clubFees({}, {}, as("7")), []);

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
