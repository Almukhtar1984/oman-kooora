// «دعوة كل فرق النادي» عند إنشاء الدورة، ومنع الدورة المكررة (العميل، 2026-12-27).
//
// «بطولة الشباب ما فيها خيار مشاركة»: الدورة صارت تظهر لفرق ناديها، ومن لم يُدعَ لا يجد
// زرّاً — والنادي صاحب القرار، فلا انضمام ذاتي. وضغطتان على «تأكيد» كانتا تُنشئان دورتين
// متطابقتين ترى الفرق نسختهما الفارغة.
//
//   node tests/test-league-invite-all.mjs

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
let extra = () => ({});
const world = accessWorld(server, (rows) => extra(rows));
const { as, check, title, done, context, seed } = world;
const { defaultGroup, leagueNotice } = await import("../src/Helpers/clubLeagues.mjs");
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const CREATE = "mutation ($content: contentLeague!) { createLeague(content: $content) { id } }";
const league = (over = {}) => ({
    name: "بطولة الشباب", numberTeams: 0, numberGroups: 2, description: "وصف",
    startDate: "2027-02-01", expiryDate: "2027-03-01", inscriptionStartDate: "2027-01-01", inscriptionExpiryDate: "2027-01-31",
    ...over,
});
const created = (writes, name) => writes.filter(([key]) => key === `${name}.create`).map(([, row]) => row);

title("المجموعة الافتراضية");
check("بالتناوب على عدد المجموعات", [0, 1, 2, 3, 4].map((i) => defaultGroup(i, 2)), ["A", "B", "A", "B", "A"]);
check("وبلا مجموعات «A»", [defaultGroup(0, 0), defaultGroup(3, null)], ["A", "A"]);
check("ولا تتجاوز Z", defaultGroup(30, 40), "E");

title("«دعوة كل فرق النادي» عند الإنشاء");
let result = await as("manager-a", CREATE, { content: league({ id_club: "club-a", inviteClubTeams: true }) });
await tick();
const leagueRow = created(result.writes, "League")[0];
check("تُنشأ الدورة", [result.error, Boolean(leagueRow)], [null, true]);
check("ولا يُكتب الخيار عموداً في الدورة", "inviteClubTeams" in (leagueRow || {}), false);
check("وتُدعى فرق النادي كلها بانتظار ردّها، بمجموعةٍ صالحة",
    created(result.writes, "ParticipatingTeams").map((row) => [row.id_team, row.group, row.id_league === result.data?.createLeague?.id]),
    [["a1", "A", true], ["a2", "B", true]]);
check("ولا فريقٌ من نادٍ آخر", created(result.writes, "ParticipatingTeams").some((row) => row.id_team === "b1"), false);
check("والحالة الافتراضية «بانتظار الردّ»", server.rows("ParticipatingTeams").every((row) => (row.status ?? "waiting") === "waiting"), true);
check("ويُستورد جهاز الفريق الفني مع دعوته", created(result.writes, "ParticipatingTechnicalStaff").map((row) => row.id_technical_apparatus), ["te-a1"]);
check("وكل فريقٍ يُقال له إنه دُعي وأين يردّ",
    server.rows("Notification").map((row) => [row.id_team, row.body.startsWith("دُعي فريقك إلى دورة من ناديك: «بطولة الشباب»")]),
    [["a1", true], ["a2", true]]);

result = await as("manager-a", CREATE, { content: league({ id_club: "club-a" }) });
await tick();
check("وبلا الخيار لا دعوات، والإشعار كما كان", [created(result.writes, "ParticipatingTeams").length, server.rows("Notification")[0]?.body.startsWith("دورة جديدة من ناديك")], [0, true]);

result = await as("manager-a", CREATE, { content: league({ id_club: "club-a", inviteClubTeams: true, numberTeams: 1 }) });
check("فرق النادي أكثر من عدد فرق الدورة: يُقال ولا يُنشأ شيء", [result.error?.code, result.writes], ["TOO_MANY_TEAMS", []]);
result = await as("manager-a", CREATE, { content: league({ id_club: "club-a", inviteClubTeams: true, numberTeams: 2 }) });
check("وعددٌ يتّسع لها يمرّ", created(result.writes, "ParticipatingTeams").length, 2);

result = await as("owner", CREATE, { content: league({ inviteClubTeams: true }) });
check("ودورةٌ بلا نادٍ لا تدعو أحداً", [result.error, created(result.writes, "ParticipatingTeams").length], [null, 0]);
result = await as("manager-b", CREATE, { content: league({ id_club: "club-a", inviteClubTeams: true }) });
check("ولا يدعو نادٍ فرق نادٍ آخر", [result.error?.code, result.writes], ["FORBIDDEN", []]);
result = await as("coach-a1", CREATE, { content: league({ id_club: "club-a", inviteClubTeams: true }) });
check("ولا ينشئ الفريق دورة", [result.error?.code, result.writes], ["FORBIDDEN", []]);

title("«تعديل دورة» لا يكتب الخيار");
result = await as("manager-a", "mutation ($content: contentLeague!) { updateLeague(id: \"la\", content: $content) { status } }",
    { content: { name: "اسم", inviteClubTeams: true } });
check("يمرّ ولا يدعو أحداً", [result.error, result.writes.map(([key, data]) => [key, "inviteClubTeams" in (data || {})])], [null, [["League.update", false]]]);

title("الدورة المكررة");
const recent = (over = {}) => ({ id: "twin", id_club: "club-a", ...league(), createdAt: new Date(Date.now() - 30 * 1000), ...over });
extra = () => ({ League: [recent()] });
result = await as("manager-a", CREATE, { content: league({ id_club: "club-a", inviteClubTeams: true }) });
check("دورةٌ مطابقة قبل نصف دقيقة: تُرفض ولا يُكتب شيء", [result.error?.code, result.writes], ["LEAGUE_DUPLICATE", []]);
extra = () => ({ League: [recent({ createdAt: new Date(Date.now() - 3 * 60 * 1000) })] });
result = await as("manager-a", CREATE, { content: league({ id_club: "club-a" }) });
check("وقبل ثلاث دقائق: دورةٌ ثانية مقصودة", result.error, null);
extra = () => ({ League: [recent()] });
for (const [label, content] of [
    ["اسمٌ آخر", league({ id_club: "club-a", name: "بطولة الناشئين" })],
    ["تاريخ نهايةٍ آخر", league({ id_club: "club-a", expiryDate: "2027-04-01" })],
]) {
    result = await as("manager-a", CREATE, { content });
    check(`و${label} يمرّ`, result.error, null);
}
result = await as("manager-b", CREATE, { content: league({ id_club: "club-b" }) });
check("ونادٍ آخر بالاسم والتواريخ نفسها يمرّ", result.error, null);

// ضغطتان في اللحظة نفسها: الطلبان معاً على الجداول نفسها.
extra = () => ({});
server.load(seed());
const both = await Promise.all([1, 2].map(() => server.ask(context("manager-a"), CREATE, { content: league({ id_club: "club-a", inviteClubTeams: true }) })));
check("ضغطتان معاً: دورةٌ واحدة، والثانية تُرفض", both.map((answer) => answer.error?.code ?? "OK").sort(), ["LEAGUE_DUPLICATE", "OK"]);
check("ودعوات الدورة الواحدة وحدها", server.rows("ParticipatingTeams").length, 2);
const again = await server.ask(context("manager-a"), CREATE, { content: league({ id_club: "club-a", name: "دورة أخرى" }) });
check("والحجز يُفكّ بعد الإنشاء", again.error, null);

check("ونصّ الدعوة لا يتجاوز عموده", leagueNotice({ name: "د".repeat(600) }, { invited: true }).length <= 255, true);

done();
