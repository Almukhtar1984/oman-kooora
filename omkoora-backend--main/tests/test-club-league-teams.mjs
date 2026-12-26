// دورات النادي تصل فرقه (العميل، 2026-12-27).
//
// «أي نادٍ يفتح بطولة تصل لجميع الفرق التابعة لذلك النادي فقط». كانت لوحة الفريق لا ترى
// إلا دورةً دُعي إليها، فدورة النادي الجديدة لا يراها أحدٌ من فرقه. وقائمة «إضافة فرق»
// تقبل أي معرّف، فيُضاف إلى الدورة فريقٌ لا وجود له.
//
//   node tests/test-club-league-teams.mjs

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const world = accessWorld(server, () => ({
    // دورةٌ بلا نادٍ (أنشأها حساب الدوري أو السوبر أدمن)، ودعوةُ فريقٍ من نادي ب إلى دورة نادي أ.
    League: [{ id: "lx", id_club: null, id_user: "u-league-a", name: "دوري مفتوح", expiryDate: "2999-01-01" }],
    ParticipatingTeams: [{ id: "pt-b1-la", id_league: "la", id_team: "b1", group: "A", status: "waiting" }],
}));
const { as, check, title, done, door, CLUB_A } = world;
const { leagueNotice } = await import("../src/Helpers/clubLeagues.mjs");
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const leaguesOf = async (who, idTeam) =>
    (await as(who, "query ($id: ID) { allLeaguesTeam(idTeam: $id) { id } }", { id: idTeam })).data?.allLeaguesTeam
        ?.map((row) => row.id).sort();

title("«المسابقات» في لوحة الفريق");
check("فريق نادي أ يرى دورة ناديه وإن لم يُدعَ إليها", await leaguesOf("coach-a1", "a1"), ["la"]);
check("والفريق الشقيق كذلك", await leaguesOf("coach-a2", "a2"), ["la"]);
check("وحسابه الفرعي كذلك", await leaguesOf("helper-a1", "a1"), ["la"]);
check("وفريق نادي ب يرى دورة ناديه، ودورة نادي أ التي دُعي إليها", await leaguesOf("coach-b1", "b1"), ["la", "lb"]);
check("ولا يرى فريقٌ دورة نادٍ آخر لم يُدعَ إليها، ولا الدورة بلا نادٍ", (await leaguesOf("coach-a1", "a1")).includes("lb") || (await leaguesOf("coach-a1", "a1")).includes("lx"), false);
check("والفريق يرى «المسابقات» لفريقه هو أيّاً كان المعرّف المُرسل", await leaguesOf("coach-a1", "b1"), ["la"]);
check("وحساب فريقٍ بلا فريق لا يرى شيئاً", await leaguesOf("lost-team", "a1"), []);
check("وبلا معرّف لغير الفريق لا شيء", await leaguesOf("manager-a", null), []);
check("والنادي يقرأ مسابقات فريقٍ كما كان", await leaguesOf("manager-a", "a1"), ["la"]);

title("إنشاء دورة يُبلغ فرق ناديها وحدها");
const createLeague = "mutation ($content: contentLeague!) { createLeague(content: $content) { id } }";
const league = { name: "بطولة النادي للناشئين", numberTeams: 20, numberGroups: 4, description: "وصف", inscriptionStartDate: "2027-01-01", inscriptionExpiryDate: "2027-01-31" };
const notices = async (who, content) => {
    const result = await as(who, createLeague, { content });
    await tick();
    return { result, rows: server.rows("Notification") };
};
let { result, rows } = await notices("manager-a", { ...league, id_club: "club-a" });
check("النادي ينشئ دورته", result.error, null);
check("فيصل الإشعار كل فريقٍ في ناديه، ولا فريقاً من نادٍ آخر", rows.map((row) => row.id_team).sort(), ["a1", "a2"]);
check("والإشعار يسمّي الدورة وموعد التسجيل", rows[0]?.body,
    "دورة جديدة من ناديك: «بطولة النادي للناشئين» — التسجيل من 2027-01-01 إلى 2027-01-31 — تجدها في «المسابقات»");
check("ولا يصل النادي نفسه", rows.some((row) => row.id_club), false);
({ result, rows } = await notices("owner", { ...league, id_club: "club-b" }));
check("ودورة السوبر أدمن لنادي ب تُبلغ فرق نادي ب", rows.map((row) => row.id_team), ["b1"]);
({ result, rows } = await notices("owner", { ...league }));
check("والدورة بلا نادٍ لا تُبلغ أحداً", [result.error, rows.length], [null, 0]);
check("ونصٌّ طويل لا يتجاوز عموده", leagueNotice({ name: "د".repeat(600) }).length <= 255, true);

title("«إضافة فرق»: فرقٌ موجودة فعلاً");
const add = (team) => ["mutation ($c: [contentParticipatingTeams]!) { createParticipatingTeams(content: $c) { id } }",
    { c: [{ id_league: "la", id_team: team, group: "A" }] }];
await door("createParticipatingTeams: فريق من النادي", ...add("a2"), [...CLUB_A, "league-a"]);
let added = await as("manager-a", ...add("b1-new"));
check("فريقٌ لا وجود له يُرفض ولا يُكتب شيء", [added.error?.code, added.writes], ["TEAM_NOT_FOUND", []]);
added = await as("manager-a", "mutation { createParticipatingTeams(content: [{id_league: \"la\", id_team: \"a2\", group: \"A\"}, {id_league: \"la\", id_team: \"ghost\", group: \"B\"}]) { id } }");
check("ولا يمرّ معه فريقٌ صحيح في الدفعة نفسها", [added.error?.code, added.writes], ["TEAM_NOT_FOUND", []]);
added = await as("manager-a", "mutation { createParticipatingTeams(content: [{id_league: \"lb\", id_team: \"a1\", group: \"A\"}]) { id } }");
check("والنادي لا يضيف إلى دورة نادٍ آخر", added.error?.code, "FORBIDDEN");
const external = await as("manager-a", "mutation { createParticipatingTeams(content: [{id_league: \"la\", id_team: \"b1\", group: \"B\"}, {id_league: \"la\", id_team: \"a1\", group: \"A\"}]) { id } }");
check("وفريقٌ خارجي موجود يُضاف (والمدعوّ من قبل لا يتكرر)", [external.error, external.data?.createParticipatingTeams?.length], [null, 1]);
const update = await as("manager-a", "mutation { updateParticipatingTeams(content: [{id_league: \"la\", id_team: \"ghost\", group: \"A\"}]) { status } }");
check("و«تعديل فرق» لا يضيف فريقاً لا وجود له", [update.error?.code, update.writes], ["TEAM_NOT_FOUND", []]);

done();
