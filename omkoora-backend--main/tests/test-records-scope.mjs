// من يمرّ ومن يُرفض: اللاعبون والأعضاء والجهاز الفني، والمال، والمسابقات، والمحتوى.
//
// العالم نفسه الذي في test-access-scope.mjs (support/accessWorld.mjs)، ومعه سجلّات الفرق
// والمسابقات والأخبار والملاعب. كل بابٍ يُسأل بالسائلين الثمانية عشر: المسمَّون يمرّون
// ويكتبون، ومن سواهم يُرفض ولا يُكتب شيء. وقرارات المالك (2026-12-21):
//   - الفريق لا يضع «مقبول» على لاعبيه وأعضائه وجهازه، وما اعتمده ناديه لا يمسّه؛
//   - مشاركة فريقٍ في مسابقة: للدوري، ولفريقها، ولنادي فريقها؛
//   - العقوبات: للسوبر أدمن وللنادي في لاعبيه.
//
//   node tests/test-records-scope.mjs

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const A = "club-a", B = "club-b";
const extra = () => ({
    Person: ["player-w1", "player-free", "tech-w1", "member-w1"].map((id) => ({ id, first_name: id, card_number: `x-${id}`, phone: `8${id.length}` })),
    Players: [
        { id: "pl-w1", id_team: "a1", id_person: "player-w1", status: "waiting", type: "internal" },
        { id: "pl-free", id_team: null, id_person: "player-free", status: "accepted" },
        { id: "pl-a1c", id_team: "a1", id_person: "player-free", status: "accepted" },
    ],
    Members: [{ id: "m-wait-a1", id_team: "a1", id_person: "member-w1", status: "waiting" }],
    TechnicalApparatus: [{ id: "te-w1", id_team: "a1", id_person: "tech-w1", status: "waiting" }],
    AttachmentPerson: [{ id: "att-pl", id_player: "pl-a1", content: "doc.pdf" }, { id: "att-te", id_technical_apparatus: "te-a1", content: "doc.pdf" }],
    Expense: [
        { id: "ex-a1", id_club: A, id_team: "a1", value: 5 }, { id: "ex-club", id_club: A, id_team: null, value: 5 },
        { id: "ex-b1", id_club: B, id_team: "b1", value: 5 },
    ],
    MemberPayment: [{ id: "mp-a1", id_team: "a1", id_member: "m-member-a1", amount: 3 }],
    ParticipatingTeams: [
        { id: "pt-a1", id_league: "la", id_team: "a1", status: "waiting" },
        { id: "pt-b1", id_league: "la", id_team: "b1", status: "waiting" },
    ],
    ParticipatingPlayers: [
        { id: "pp-a1", id_participating_team: "pt-a1", id_player: "pl-a1", number: "10" },
        { id: "pp-a1b", id_participating_team: "pt-a1", id_player: "pl-w1", number: "11" },
    ],
    Match: [
        { id: "ma", id_league: "la", id_user: "u-official", code: "TESTCODE", first_team: "pt-a1", second_team: "pt-b1", date: "2026-01-01" },
        { id: "mb", id_league: "lb", id_user: null, code: "OTHERCOD", date: "2026-01-01" },
    ],
    ParticipatingTechnicalStaff: [{ id: "ps-a1", id_participating_team: "pt-a1", id_technical_apparatus: "te-a1" }],
    MatchCard: [{ id: "mc-a", id_match: "ma", id_team: "pt-a1", type: "yellow", player: "10" }],
    ScorerMatch: [{ id: "sc-a", id_match: "ma", id_participating_team: "pt-a1", id_participating_player: "pp-a1" }],
    ParticipatingPlayersMatch: [{ id: "ppm-a", id_match: "ma", id_participating_player: "pp-a1", starter: true }],
    Blog: [
        { id: "bl-a", id_club: A, subject: "س", status: "accepted" }, { id: "bl-a1", id_team: "a1", subject: "س", status: "waiting" },
        { id: "bl-site", subject: "س", status: "accepted" },
    ],
    Form: [{ id: "fo-a", id_club: A, subject: "س" }],
    Committee: [{ id: "co-a", id_club: A, name: "لجنة" }],
    CommitteeMember: [{ id: "cmm-a", id_committee: "co-a", name: "عضو" }],
    Sanction: [{ id: "sa-a1", id_player: "pl-a1", date_from: "2026-01-01", date_to: "2026-02-01" }],
    Assembly: [{ id: "as-a1", id_club: A, id_team: "a1", card_number: "as-card", first_name: "ع", status: "accepted" }],
    Request: [{ id: "rq-a1", id_player: "pl-a1", content: "شكوى", type: "complaint", status: "new" }],
    Comment: [{ id: "cm-team", id_team: "a1", id_message: "msg", content: "ت" }, { id: "cm-club", id_club: A, id_message: "msg", content: "ت" }],
    Stadium: [{ id: "st-a1", id_team: "a1", name: "ملعب" }, { id: "st-own", id_user: "u-stadium", name: "ملعب" }],
    Reservations: [{ id: "rv-a1", id_stadium: "st-a1", status: "waiting" }, { id: "rv-own", id_stadium: "st-own", status: "waiting" }],
    User: [{ id: "u-player", role: "8", id_person: "player-a1", email: "player@x.test", password: "h", activation: true }],
});
const { seed, context, as, door, written, OWNER, CLUB_A, TEAM_A1, check, title, done } = accessWorld(server, extra);
const LEAGUE_A = [...CLUB_A, "league-a"], MATCH_A = [...LEAGUE_A, "official"];
const upload = (name) => () => server.upload(name);
const run = async (who, source, variables) => (await as(who, source, variables));
const code = (answer) => answer.error?.code || (answer.data && Object.values(answer.data)[0]?.ok === false ? "NOT_OK" : "OK");

// ══ اللاعبون ══
const updatePlayer = "mutation ($id: ID!, $content: contentPlayer!) { updatePlayer(id: $id, idPerson: \"owner\", content: $content) { status } }";
await door("updatePlayer: لاعبٌ منتظر في أ1", updatePlayer, { id: "pl-w1", content: { job: "طالب" } }, [...CLUB_A, ...TEAM_A1]);
await door("updatePlayer: لاعبٌ معتمد في أ1", updatePlayer, { id: "pl-a1", content: { job: "طالب" } }, CLUB_A);
await door("updatePlayer: ونقله إلى فريقٍ آخر بحقل", updatePlayer, { id: "pl-w1", content: { id_team: "a2" } }, OWNER);
{
    const edit = await run("coach-a1", updatePlayer, { id: "pl-w1", content: { id_team: "a1", person: { phone: "91111111" } } });
    check("الشخص من السجلّ لا من الطلب، وفريقه نفسه لا يُسقط الحفظ",
        edit.writes.map(([name, data, ids]) => [name, ids, data.id_team]), [["Person.update", ["player-w1"], undefined], ["Players.update", ["pl-w1"], undefined]]);
}
const statusPlayer = "mutation ($id: ID!, $s: String!) { changeStatusPlayer(id: $id, status: $s) { status } }";
await door("changeStatusPlayer: الفريق يرفعه إلى ناديه", statusPlayer, { id: "pl-w1", s: "waiting_club" }, [...CLUB_A, ...TEAM_A1]);
await door("changeStatusPlayer: رفضه", statusPlayer, { id: "pl-w1", s: "rejected" }, [...CLUB_A, ...TEAM_A1]);
await door("changeStatusPlayer: اعتماده", statusPlayer, { id: "pl-w1", s: "accepted" }, CLUB_A);
await door("changeStatusPlayer: إيقاف لاعبٍ معتمد", statusPlayer, { id: "pl-a1", s: "suspended" }, CLUB_A);
await door("changeStatusPlayersBulk: من فريقين", "mutation ($ids: [ID!]!) { changeStatusPlayersBulk(ids: $ids, status: \"rejected\") { success } }",
    { ids: ["pl-w1", "pl-a2"] }, CLUB_A);
await door("deletePlayer: منتظر", "mutation { deletePlayer(id: \"pl-w1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("deletePlayer: معتمد", "mutation { deletePlayer(id: \"pl-a1\") { status } }", {}, CLUB_A);
await door("createListPlayer", "mutation { createListPlayer(content: [{id_team: \"a1\", person: {first_name: \"س\", card_number: \"lst\"}}]) { id } }", {}, OWNER);
const attach = "mutation ($id: ID!, $files: [Upload!]) { addAttachmentPlayer(idPlayer: $id, attachments: $files) { id } }";
await door("addAttachmentPlayer: لاعبٌ معتمد", attach, async () => ({ id: "pl-a1", files: [await server.upload("doc.pdf")] }), [...CLUB_A, ...TEAM_A1]);
await door("deleteAttachmentPlayer", "mutation { deleteAttachmentPlayer(id: \"att-pl\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("convertPlayerToTechnical", "mutation { convertPlayerToTechnical(idPlayer: \"pl-a1\", classification: \"مدرب\", membership_date: \"2026-01-01\", membership_date_end: \"2027-01-01\") { id } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("convertTechnicalToPlayer", "mutation { convertTechnicalToPlayer(idTechnical: \"te-a1\", activity: \"ق\", player_center: \"و\", class: \"ك\") { id } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("associatePlayer: لاعبٌ بلا فريق إلى أ1", "mutation { associatePlayer(id_player: \"pl-free\", id_team: \"a1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("associatePlayer: إلى فريق نادي ب", "mutation { associatePlayer(id_player: \"pl-free\", id_team: \"b1\") { status } }", {}, ["owner", "manager-b", "coach-b1"]);
await door("freePlayer: منتظر", "mutation { freePlayer(id: \"pl-w1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("freePlayer: معتمد", "mutation { freePlayer(id: \"pl-a1\") { status } }", {}, CLUB_A);
const release = "mutation ($c: contentPlayerRelease!) { createPlayerRelease(content: $c) { id } }";
await door("createPlayerRelease", release, async () => ({ c: { id_player: "pl-a1", reason: "س", letter: await server.upload("letter.pdf") } }), [...CLUB_A, ...TEAM_A1]);

// ══ الأعضاء والجهاز الفني ══
const createMember = "mutation ($c: contentMember!) { createMember(content: $c) { id status } }";
const newMember = (id_team) => ({ c: { occupation: "عضو", classification: "عضو", id_team, membership_date: "2026-01-01", person: { first_name: "جديد", card_number: "m-new", phone: "77777777" } } });
await door("createMember: في أ1 — ومنه نموذج الموقع بلا دخول", createMember, newMember("a1"), [...CLUB_A, ...TEAM_A1, "anonymous", "portal"]);
await door("createMember: في فريقٍ غير موجود", createMember, newMember("nowhere"), ["owner"]);
{
    const site = written((await run("anonymous", createMember, newMember("a1"))).writes, "Members.create")[0];
    check("ومن الموقع بحالته الافتراضية «منتظر»، لا بحالةٍ من الطلب", "status" in site, false);
    const elsewhere = { isAuth: false, req: { ip: "10.9.9.9", headers: {} } };
    let last = null;
    for (let i = 0; i < 31; i++) { server.load(seed()); last = await server.ask(elsewhere, createMember, newMember("a1")); }
    check("وبعددٍ محدود من كل عنوان", last.error?.code, "TOO_MANY_ATTEMPTS");
}
await door("updateMember: منتظر", "mutation ($c: contentMember!) { updateMember(id: \"m-wait-a1\", idPerson: \"owner\", content: $c) { status } }", { c: { occupation: "س" } }, [...CLUB_A, ...TEAM_A1]);
await door("changeStatusMember: رفعه إلى النادي", "mutation { changeStatusMember(id: \"m-wait-a1\", status: \"waiting_club\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("changeStatusMember: اعتماده", "mutation { changeStatusMember(id: \"m-wait-a1\", status: \"accepted\") { status } }", {}, CLUB_A);
await door("changeStatusMembersBulk", "mutation { changeStatusMembersBulk(ids: [\"m-wait-a1\", \"m-coach-b1\"], status: \"rejected\") { success } }", {}, ["owner"]);
await door("deleteMember: منتظر", "mutation { deleteMember(id: \"m-wait-a1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
check("والفريق لا يحذف نفسه", code(await run("coach-a1", "mutation { deleteMember(id: \"m-coach-a1\") { status } }")), "FORBIDDEN");
const classify = "mutation { changeMemberClassification(id: \"m-wait-a1\", fromType: \"member\", toType: \"technical\", classification: \"مدرب\", occupation: \"مدرب\") { id status } }";
await door("changeMemberClassification: عضوٌ منتظر إلى الجهاز الفني", classify, {}, [...CLUB_A, ...TEAM_A1]);
check("والفريق لا يعتمده بالتصنيف", written((await run("coach-a1", classify)).writes, "TechnicalApparatus.create")[0]?.status, "waiting");
server.load(seed());
await door("changeMemberClassification: من الجمعية العمومية", "mutation { changeMemberClassification(id: \"as-a1\", fromType: \"assembly\", toType: \"member\", classification: \"عضو\", occupation: \"عضو\") { id } }",
    {}, [...CLUB_A, ...TEAM_A1]);
await door("createTechnicalApparatus: في أ1", "mutation ($c: contentTechnicalApparatus!) { createTechnicalApparatus(content: $c) { id } }",
    { c: { occupation: "مدرب", id_team: "a1", membership_date: "2026-01-01", person: { first_name: "جديد", card_number: "t-new", phone: "66666666" } } }, [...CLUB_A, ...TEAM_A1, "anonymous", "portal"]);
await door("updateTechnicalApparatus: منتظر", "mutation ($c: contentTechnicalApparatus!) { updateTechnicalApparatus(id: \"te-w1\", idPerson: \"owner\", content: $c) { status } }", { c: { occupation: "س" } }, [...CLUB_A, ...TEAM_A1]);
await door("updateTechnicalApparatus: معتمد", "mutation ($c: contentTechnicalApparatus!) { updateTechnicalApparatus(id: \"te-a1\", idPerson: \"owner\", content: $c) { status } }", { c: { occupation: "س" } }, CLUB_A);
await door("changeStatusTechnicalApparatus: اعتماده", "mutation { changeStatusTechnicalApparatus(id: \"te-w1\", status: \"accepted\") { status } }", {}, CLUB_A);
await door("changeStatusTechnicalApparatusBulk", "mutation { changeStatusTechnicalApparatusBulk(ids: [\"te-w1\"], status: \"rejected\") { success } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("changeClassificationTechnicalApparatusBulk", "mutation { changeClassificationTechnicalApparatusBulk(ids: [\"te-a1\"], classification: \"مدرب\") { success } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("deleteTechnicalApparatus: معتمد", "mutation { deleteTechnicalApparatus(id: \"te-a1\") { status } }", {}, CLUB_A);
await door("addAttachmentTechnical", "mutation ($files: [Upload!]) { addAttachmentTechnical(idTechnical: \"te-a1\", attachments: $files) { id } }",
    async () => ({ files: [await server.upload("doc.pdf")] }), [...CLUB_A, ...TEAM_A1]);
await door("deleteAttachmentTechnical", "mutation { deleteAttachmentTechnical(id: \"att-te\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);

// ══ المال ══
// المصروفات بمفتاحها أيضاً (2026-12-29، tests/test-expense-permissions.mjs): بلا سطر صلاحيات لها يمرّ السوبر أدمن
// ومدير النادي ورأس الفريق وحدهم — لا الحسابان الفرعيان (helper-a، helper-a1).
const EXPENSE_A = ["owner", "manager-a"], EXPENSE_A1 = [...EXPENSE_A, "coach-a1"];
const createExpense = "mutation ($c: contentExpense!) { createExpense(content: $c) { id } }";
await door("createExpense: لفريق أ1", createExpense, { c: { value: 4, id_team: "a1", id_club: A } }, EXPENSE_A1);
await door("createExpense: للنادي أ", createExpense, { c: { value: 4, id_club: A } }, EXPENSE_A);
await door("createExpense: نادٍ وفريقٌ لا يتّفقان", createExpense, { c: { value: 4, id_club: A, id_team: "b1" } }, OWNER);
await door("createExpense: بلا نادٍ ولا فريق", createExpense, { c: { value: 4 } }, OWNER);
await door("updateExpense: مصروف أ1", "mutation ($c: contentExpense!) { updateExpense(id: \"ex-a1\", content: $c) { status } }", { c: { note: "س" } }, EXPENSE_A1);
await door("updateExpense: ونقله إلى نادٍ آخر", "mutation ($c: contentExpense!) { updateExpense(id: \"ex-a1\", content: $c) { status } }", { c: { id_team: "b1", id_club: B } }, OWNER);
await door("updateSessionId", "mutation { updateSessionId(id: \"ex-a1\", session_id: \"s\") { status } }", {}, EXPENSE_A1);
await door("deleteExpense: مصروف النادي", "mutation { deleteExpense(id: \"ex-club\") { status } }", {}, EXPENSE_A);
const payment = "mutation ($c: contentMemberPayment!) { createMemberPayment(content: $c) { id } }";
await door("createMemberPayment: لعضوٍ في أ1", payment, { c: { amount: 3, id_team: "a1", id_member: "m-member-a1" } }, [...CLUB_A, ...TEAM_A1]);
await door("createMemberPayment: لعضوٍ ليس في الفريق", payment, { c: { amount: 3, id_team: "a1", id_member: "m-member-b1" } }, []);
await door("deleteMemberPayment", "mutation { deleteMemberPayment(id: \"mp-a1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);

// ══ المسابقات ══
await door("deleteLeague", "mutation { deleteLeague(id: \"la\") { status } }", {}, CLUB_A);
await door("createParticipatingTeams: دعوة فريقٍ من نادٍ آخر", "mutation { createParticipatingTeams(content: [{id_league: \"la\", id_team: \"a2\", group: \"A\"}]) { id } }", {}, LEAGUE_A);
await door("updateParticipatingTeams", "mutation { updateParticipatingTeams(content: [{id: \"pt-a1\", group: \"B\"}]) { status } }", {}, LEAGUE_A);
await door("deleteParticipatingTeams", "mutation { deleteParticipatingTeams(id: \"pt-b1\") { status } }", {}, CLUB_A);
await door("accepteParticipatingTeams: فريق نادي ب في دوري أ", "mutation { accepteParticipatingTeams(id: \"pt-b1\") { status } }", {}, [...LEAGUE_A, "manager-b", "coach-b1"]);
await door("rejecteParticipatingTeams", "mutation { rejecteParticipatingTeams(id: \"pt-b1\") { status } }", {}, [...LEAGUE_A, "manager-b", "coach-b1"]);
await door("updateMatch", "mutation { updateMatch(id: \"ma\", content: {firstTeamGoal: 1}) { status } }", {}, MATCH_A);
await door("updateMatchState", "mutation { updateMatchState(id: \"ma\", state: \"playing\") { status } }", {}, MATCH_A);
await door("deleteMatch", "mutation { deleteMatch(id: \"ma\") { status } }", {}, CLUB_A);
await door("createMatchCard", "mutation { createMatchCard(content: {id_match: \"ma\", id_team: \"pt-a1\", player: \"10\", type: \"yellow\", date: \"10\"}) { id } }", {}, MATCH_A);
await door("updateMatchCard", "mutation { updateMatchCard(id: \"mc-a\", content: {type: \"red\"}) { status } }", {}, MATCH_A);
await door("deleteMatchCard", "mutation { deleteMatchCard(id: \"mc-a\") { status } }", {}, CLUB_A);
await door("createScorerMatch", "mutation { createScorerMatch(content: {id_match: \"ma\", id_participating_team: \"pt-a1\", id_participating_player: \"pp-a1\", time: \"9\"}) { id } }", {}, MATCH_A);
await door("updateScorerMatch", "mutation { updateScorerMatch(content: [{id: \"sc-a\", time: \"8\"}]) { status } }", {}, MATCH_A);
await door("deleteScorerMatch", "mutation { deleteScorerMatch(id: \"sc-a\") { status } }", {}, CLUB_A);
await door("createParticipatingPlayers: لاعب أ1 في مشاركته", "mutation { createParticipatingPlayers(content: [{id_participating_team: \"pt-a1\", id_player: \"pl-a1c\", number: \"7\"}]) { id } }", {}, [...LEAGUE_A, ...TEAM_A1]);
await door("createParticipatingPlayers: لاعبٌ من فريقٍ آخر", "mutation { createParticipatingPlayers(content: [{id_participating_team: \"pt-a1\", id_player: \"pl-a2\", number: \"7\"}]) { id } }", {}, LEAGUE_A);
await door("createParticipatingPlayers: في مشاركة فريق نادي ب", "mutation { createParticipatingPlayers(content: [{id_participating_team: \"pt-b1\", id_player: \"pl-b1\", number: \"7\"}]) { id } }", {}, [...LEAGUE_A, "manager-b", "coach-b1"]);
await door("updateParticipatingPlayers", "mutation { updateParticipatingPlayers(content: [{id: \"pp-a1\", number: \"9\"}]) { status } }", {}, [...LEAGUE_A, ...TEAM_A1]);
await door("deleteParticipatingPlayers", "mutation { deleteParticipatingPlayers(id: \"pp-a1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("createParticipatingTechnicalStaff", "mutation { createParticipatingTechnicalStaff(content: [{id_participating_team: \"pt-a1\", id_technical_apparatus: \"te-w1\"}]) { id } }", {}, [...LEAGUE_A, ...TEAM_A1]);
await door("updateParticipatingTechnicalStaff", "mutation { updateParticipatingTechnicalStaff(content: [{id: \"ps-a1\", id_technical_apparatus: \"te-w1\"}]) { status } }", {}, [...LEAGUE_A, ...TEAM_A1]);
await door("deleteParticipatingTechnicalStaff", "mutation { deleteParticipatingTechnicalStaff(id: \"ps-a1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("createParticipatingPlayersMatch", "mutation { createParticipatingPlayersMatch(content: [{id_match: \"ma\", id_participating_player: \"pp-a1b\", starter: true}]) { id } }", {}, [...MATCH_A, ...TEAM_A1]);
await door("updateParticipatingPlayersMatch", "mutation { updateParticipatingPlayersMatch(content: [{id: \"ppm-a\", starter: false}]) { status } }", {}, MATCH_A);
await door("updateParticipatingPlayerMatchSub", "mutation { updateParticipatingPlayerMatchSub(id: \"ppm-a\", sub: true) { status } }", {}, MATCH_A);
await door("deleteParticipatingPlayersMatch", "mutation { deleteParticipatingPlayersMatch(id: \"ppm-a\") { status } }", {}, CLUB_A);
await door("createArbitre", "mutation { createArbitre(id_match: \"ma\", Arbitre1: \"أ\", Arbitre2: \"ب\", Arbitre3: \"ج\", Arbitre4: \"د\") { id } }", {}, MATCH_A);
{
    const other = { Match: [...seed().Match, { id: "m-other", id_league: "la", id_user: "someone-else", first_team: "pt-a1", second_team: "pt-b1" }] };
    server.load({ ...seed(), ...other });
    const answer = await server.ask(context("official"), "mutation { updateMatchState(id: \"m-other\", state: \"end\") { status } }");
    check("ومسؤول المباراة لا يمسّ مباراةً غير مباراته", [answer.error?.code, answer.writes], ["FORBIDDEN", []]);
}

// ══ الأخبار والاستمارات واللجان والعقوبات ══
const createBlog = "mutation ($c: contentBlog!) { createBlog(content: $c) { id status } }";
// والفريق يكتب خبر فريقه أيّاً كان النادي في الطلب: يظهر لناديه عبر فريقه.
await door("createBlog: لنادي أ", createBlog, { c: { subject: "س", status: "accepted", id_club: A } }, [...CLUB_A, ...TEAM_A1, "coach-a2", "coach-b1"]);
check("وخبر الفريق لفريقه وحده", written((await run("coach-b1", createBlog, { c: { subject: "س", id_club: A } })).writes, "Blog.create")[0], { subject: "س", id_team: "b1", status: "waiting" });
await door("createBlog: لفريق أ1", createBlog, { c: { subject: "س", id_team: "a1" } }, [...CLUB_A, ...TEAM_A1]);
check("وخبر الفريق ينتظر ناديه ولو طلب النشر", (await run("coach-a1", createBlog, { c: { subject: "س", status: "accepted" } })).data.createBlog.status, "waiting");
await door("updateBlog: خبر فريق أ1", "mutation ($c: contentBlog!) { updateBlog(id: \"bl-a1\", content: $c) { status } }", { c: { subject: "ع" } }, [...CLUB_A, ...TEAM_A1]);
await door("updateBlog: ونشره", "mutation ($c: contentBlog!) { updateBlog(id: \"bl-a1\", content: $c) { status } }", { c: { status: "accepted" } }, CLUB_A);
await door("deleteBlog: خبر النادي", "mutation { deleteBlog(id: \"bl-a\") { status } }", {}, CLUB_A);
await door("deleteBlog: خبر المنصة", "mutation { deleteBlog(id: \"bl-site\") { status } }", {}, OWNER);
await door("createEvent: لفريق أ1", "mutation ($c: contentEvent!) { createEvent(content: $c) { id } }", { c: { name: "ف", id_team: "a1" } }, [...CLUB_A, ...TEAM_A1]);
await door("deleteEvent", "mutation { deleteEvent(id: \"ev-a1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
check("وصور الفعالية صورٌ فقط", code(await run("coach-a1", "mutation ($c: contentEvent!) { createEvent(content: $c) { id } }",
    { c: { name: "ف", id_team: "a1", images: [await server.upload("page.html")] } })), "NOT_AN_IMAGE");
await door("createForm", "mutation { createForm(content: {subject: \"س\", id_club: \"club-a\"}) { id } }", {}, CLUB_A);
await door("updateForm", "mutation { updateForm(id: \"fo-a\", content: {subject: \"ع\"}) { status } }", {}, CLUB_A);
await door("deleteForm", "mutation { deleteForm(id: \"fo-a\") { status } }", {}, CLUB_A);
await door("createCommittee", "mutation { createCommittee(idClub: \"club-a\", name: \"ل\") { id } }", {}, CLUB_A);
await door("updateCommittee", "mutation { updateCommittee(id: \"co-a\", name: \"ل\") { status } }", {}, CLUB_A);
await door("deleteCommittee", "mutation { deleteCommittee(id: \"co-a\") { status } }", {}, CLUB_A);
await door("createCommitteeMember", "mutation { createCommitteeMember(idCommittee: \"co-a\", name: \"ع\") { id } }", {}, CLUB_A);
await door("updateCommitteeMember", "mutation { updateCommitteeMember(id: \"cmm-a\", name: \"ع\") { status } }", {}, CLUB_A);
await door("deleteCommitteeMember", "mutation { deleteCommitteeMember(id: \"cmm-a\") { status } }", {}, CLUB_A);
await door("createSanction", "mutation { createSanction(content: {id_player: \"pl-a1\", date_from: \"2026-01-01\", date_to: \"2026-02-01\"}) { id } }", {}, CLUB_A);
await door("updateSanction", "mutation { updateSanction(id: \"sa-a1\", content: {date_from: \"2026-01-01\", date_to: \"2026-03-01\"}) { status } }", {}, CLUB_A);
await door("deleteSanction", "mutation { deleteSanction(id: \"sa-a1\") { status } }", {}, CLUB_A);

// ══ الطلبات والتعليقات والملاعب ══
const createRequest = "mutation ($c: contentRequest!) { createRequest(content: $c) { id } }";
await door("createRequest: شكوى لاعب أ1", createRequest, { c: { id_player: "pl-a1", content: "ش", type: "complaint" } }, [...CLUB_A, ...TEAM_A1]);
await door("updateRequest: الردّ عليها", "mutation ($c: contentRequest!) { updateRequest(id: \"rq-a1\", content: $c) { status } }", { c: { admin_reply: "ردّ", status: "replied" } }, [...CLUB_A, ...TEAM_A1]);
await door("deleteRequest", "mutation { deleteRequest(id: \"rq-a1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
{
    server.load(seed());
    const player = { isAuth: true, user: { id: "u-player", role: "8", id_person: "player-a1" }, req: { ip: "x", headers: {} } };
    const own = await server.ask(player, createRequest, { c: { id_player: "pl-a1", content: "ش", admin_reply: "ردٌّ مزوّر", status: "closed" } });
    check("واللاعب يشكو باسمه، ولا يكتب الردّ ولا الحالة",
        [own.error, written(own.writes, "Request.create")[0]?.admin_reply, written(own.writes, "Request.create")[0]?.status], [null, undefined, undefined]);
    const other = await server.ask(player, createRequest, { c: { id_player: "pl-a2", content: "ش" } });
    check("ولا باسم لاعبٍ آخر", [other.error?.code, other.writes], ["FORBIDDEN", []]);
    const external = await server.ask(player, "mutation { createRequestExternal(content: {id_person: \"player-a2\", content: \"ش\"}) { id } }");
    check("ولا من الباب الخارجي", [external.error?.code, external.writes], ["FORBIDDEN", []]);
}
await door("updateComment: تعليق فريق أ1", "mutation { updateComment(id: \"cm-team\", content: {content: \"ت\", id_message: \"msg\"}) { status } }", {}, ["owner", ...TEAM_A1]);
await door("deleteComment: تعليق نادي أ", "mutation { deleteComment(id: \"cm-club\") { status } }", {}, CLUB_A);
const createStadium = "mutation ($c: contentStadium!) { createStadium(content: $c) { id } }";
await door("createStadium: لفريق أ1", createStadium, { c: { name: "م", id_team: "a1" } }, [...CLUB_A, ...TEAM_A1, "stadium"]);
await door("createStadium: يُسند إلى حساب مالك", createStadium, { c: { name: "م", id_user: "u-academy" } }, ["owner", "stadium"]);
check("والفريق لا يسند ملعبه إلى حساب", written((await run("coach-a1", createStadium, { c: { name: "م", id_team: "a1", id_user: "u-store" } })).writes, "Stadium.create")[0]?.id_user, null);
await door("updateStadium: ملعب أ1", "mutation ($c: contentStadium!) { updateStadium(id: \"st-a1\", content: $c) { status } }", { c: { name: "ع" } }, [...CLUB_A, ...TEAM_A1]);
await door("updateStadium: ملعب المالك", "mutation ($c: contentStadium!) { updateStadium(id: \"st-own\", content: $c) { status } }", { c: { name: "ع" } }, ["owner", "stadium"]);
await door("deleteStadium: ملعب أ1", "mutation { deleteStadium(id: \"st-a1\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("updateReservationStatus: حجز ملعب أ1", "mutation { updateReservationStatus(id: \"rv-a1\", status: \"accepted\") { status } }", {}, [...CLUB_A, ...TEAM_A1]);
await door("updateReservationStatus: حجز ملعب المالك", "mutation { updateReservationStatus(id: \"rv-own\", status: \"accepted\") { status } }", {}, ["owner", "stadium"]);
await door("deleteReservation", "mutation { deleteReservation(id: \"rv-own\") { status } }", {}, ["owner", "stadium"]);

done();
