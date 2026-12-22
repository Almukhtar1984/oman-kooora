// الفريق يمنح صلاحيات حسابات فريقه (المستخدم، 2026-12-22: «اسمح للفريق يعطي صلاحيات
// داخل فريقه»).
//
// صفحة «الصلاحيات» في لوحة الفريق تُنشئ حساباً لعضوٍ من الفريق ثم تحفظ صلاحياته، وكان
// الخادم يرفض الحفظ لحساب الفريق، فيبقى الحساب بلا صلاحيات. القاعدة الآن:
//   - حسابات فريقه وحدها: لا حسابه هو، ولا فريقٌ آخر، ولا نادٍ ولا سوبر أدمن؛
//   - مفاتيح صفحات لوحة الفريق وحدها: الفرق والانتقالات والإعارات يمنحها النادي؛
//   - لا يمنح أحدٌ أكثر مما عنده — إلا رأس الفريق («رئيس»، أو الحساب الأساسي «manager»)؛
//   - وحسابٌ بلا سطر صلاحيات يُنشأ له سطره، ولا يُنشأ سطرٌ ثانٍ لحسابٍ له سطر.
//
//   node tests/test-team-permissions.mjs

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const extra = () => ({
    Person: ["sub-a1", "head-a1"].map((id, i) => ({ id, first_name: id, card_number: `tp-${i}`, phone: `95${i}` })),
    Members: [
        { id: "m-coach-a1", id_team: "a1", id_person: "coach-a1", classification: "manager" },    // الحساب الأساسي
        { id: "m-sub-a1", id_team: "a1", id_person: "sub-a1", classification: "عضو" },
        { id: "m-head-a1", id_team: "a1", id_person: "head-a1", classification: "رئيس" },
    ],
    User: [
        { id: "u-sub-a1", role: "3", id_person: "sub-a1", email: "sub-a1@x.test", password: "h", activation: true },
        { id: "u-head-a1", role: "3", id_person: "head-a1", email: "head-a1@x.test", password: "h", activation: true },
    ],
    Permission: [
        // مشرفٌ في الفريق: يرى الصلاحيات ويضيف ويعدّل، وعنده من الأعضاء العرض ومن اللاعبين العرض والإضافة.
        { id: "perm-helper-a1", id_user: "u-helper-a1", permissions: "1,2,3", members: "1", players: "1,2" },
        // حسابٌ منحه ناديه مفاتيح الانتقالات والفرق.
        { id: "perm-sub-a1", id_user: "u-sub-a1", members: "1", teams: "1", transfer_players: "1,2", loan_players: "3" },
    ],
});
const { as, contextOf, seed, written, check, title, done } = accessWorld(server, extra);

const create = "mutation ($c: contentPermission!) { createPermission(content: $c) { id } }";
const update = "mutation ($id: ID!, $c: contentPermission!) { updatePermission(id: $id, content: $c) { status } }";
const outcome = ({ error, writes }) => (error ? error.code : writes.length ? "OK" : "لا كتابة");
const asUser = async (id, source, variables) => {
    server.load(seed());
    return server.ask(contextOf(id), source, variables);
};

title("الحساب الأساسي للفريق (manager)");
{
    const granted = await as("coach-a1", create, { c: { id_user: "u-helper-a1", members: ["1", "2"], teams: ["1"], transfer_players: ["1"], loan_players: ["1"] } });
    // u-helper-a1 له سطر في هذا العالم، فلا يُنشأ له ثانٍ.
    check("حسابٌ له سطر صلاحيات: يُعدَّل ولا يُنشأ له ثانٍ", outcome(granted), "PERMISSION_EXISTS");
    server.load({ ...seed(), Permission: seed().Permission.filter((row) => row.id_user !== "u-helper-a1") });
    const fresh = await server.ask(contextOf("u-coach-a1"), create,
        { c: { id_user: "u-helper-a1", members: ["1", "2"], players: ["1"], teams: ["1"], transfer_players: ["1"], loan_players: ["1"] } });
    const row = written(fresh.writes, "Permission.create")[0];
    check("ويمنح حساباً من فريقه بلا سطر صلاحيات", [fresh.error, row?.id_user, row?.members, row?.players], [null, "u-helper-a1", "1,2", "1"]);
    check("ومفاتيح النادي تبقى فارغة", [row?.teams, row?.transfer_players, row?.loan_players], ["", "", ""]);
    for (const [id, whose] of [["u-coach-a2", "فريقٍ شقيق"], ["u-coach-b1", "نادٍ آخر"], ["u-manager-a", "ناديه"], ["u-owner", "السوبر أدمن"], ["u-coach-a1", "نفسه"]]) {
        const refused = await as("coach-a1", create, { c: { id_user: id, members: ["1"] } });
        check(`ولا يمنح حساب ${whose}`, [refused.error?.code, refused.writes], ["FORBIDDEN", []]);
    }
    const edit = await as("coach-a1", update, { id: "perm-sub-a1", c: { members: ["1", "2", "3"], teams: [], transfer_players: [], loan_players: [] } });
    const saved = written(edit.writes, "Permission.update")[0];
    check("ويعدّل حساب فريقه بلا حدّ", [edit.error, saved?.members], [null, "1,2,3"]);
    check("ومفاتيح النادي في سطره تبقى كما منحها النادي", [saved?.teams, saved?.transfer_players, saved?.loan_players], ["1", "1,2", "3"]);
}

title("رئيس الفريق");
{
    const edit = await asUser("u-head-a1", update, { id: "perm-helper-a1", c: { permissions: ["1", "2", "3", "4"], leagues: ["1"] } });
    check("يعدّل صلاحيات مشرف فريقه ولو زاد", [edit.error, written(edit.writes, "Permission.update")[0]?.permissions], [null, "1,2,3,4"]);
}

title("مشرفٌ في الفريق (حساب فرعي)");
{
    const within = await as("helper-a1", update, { id: "perm-sub-a1", c: { members: ["1"], players: ["1", "2"] } });
    check("يمنح مما عنده", outcome(within), "OK");
    const wider = await as("helper-a1", update, { id: "perm-sub-a1", c: { members: ["1", "2"] } });
    check("ولا يمنح أكثر مما عنده", [wider.error?.code, wider.writes], ["FORBIDDEN", []]);
    const page = await as("helper-a1", update, { id: "perm-sub-a1", c: { permissions: ["1", "2", "3", "4"] } });
    check("ولا مفاتيح صفحة الصلاحيات التي ليست عنده", [page.error?.code, page.writes], ["FORBIDDEN", []]);
    const head = await as("helper-a1", update, { id: "perm-coach-a1", c: { members: ["1"] } });
    check("ولا يمسّ صلاحيات الحساب الأساسي", [head.error?.code, head.writes], ["FORBIDDEN", []]);
    const self = await as("helper-a1", update, { id: "perm-helper-a1", c: { members: ["1"] } });
    check("ولا صلاحيات نفسه", [self.error?.code, self.writes], ["FORBIDDEN", []]);
    server.load({ ...seed(), Permission: [...seed().Permission.filter((row) => row.id !== "perm-helper-a1"),
        { id: "perm-helper-a1", id_user: "u-helper-a1", permissions: "1", members: "1" }] });
    const viewOnly = await server.ask(contextOf("u-helper-a1"), update, { id: "perm-sub-a1", c: { members: ["1"] } });
    check("ومن يرى صفحة الصلاحيات ولا يعدّل فيها لا يعدّل", [viewOnly.error?.code, viewOnly.writes], ["FORBIDDEN", []]);
}

title("من خارج الفريق");
for (const who of ["coach-b1", "coach-a2", "lost-team"]) {
    const refused = await as(who, update, { id: "perm-sub-a1", c: { members: ["1"] } });
    check(`${who} لا يعدّل صلاحيات فريق أ1`, [refused.error?.code, refused.writes], ["FORBIDDEN", []]);
}
{
    const club = await as("manager-a", update, { id: "perm-sub-a1", c: { members: ["1"], teams: ["1", "2"], transfer_players: ["1"] } });
    const saved = written(club.writes, "Permission.update")[0];
    check("والنادي يمنح مفاتيحه كما كان", [club.error, saved?.teams, saved?.transfer_players], [null, "1,2", "1"]);
}

title("بريد حسابات الفريق وكلمة مرورها (updateUser)");
{
    // الحساب نفسه يدخل بهما، فمن يغيّرهما لحسابٍ يدخل به: الحدّ نفسه الذي في منح الصلاحيات.
    const updateUser = "mutation ($id: ID!) { updateUser(id: $id, content: {email: \"new@x.test\", password: \"new-pw\"}) { status } }";
    const change = async (who, id) => outcome(await asUser(who, updateUser, { id }));
    check("مشرفٌ بلا «تعديل» في صفحة الصلاحيات لا يغيّر حساب غيره", await change("u-sub-a1", "u-helper-a1"), "FORBIDDEN");
    check("ومن له «تعديل» يغيّر حساب مشرفٍ آخر في فريقه", await change("u-helper-a1", "u-sub-a1"), "OK");
    check("ولا يغيّر حساب الحساب الأساسي", await change("u-helper-a1", "u-coach-a1"), "FORBIDDEN");
    check("ولا حساب رئيس الفريق", await change("u-helper-a1", "u-head-a1"), "FORBIDDEN");
    check("ورئيس الفريق يغيّر حساب فريقه", await change("u-head-a1", "u-helper-a1"), "OK");
    check("والحساب الأساسي كذلك", await change("u-coach-a1", "u-sub-a1"), "OK");
    check("وفريقٌ آخر لا يغيّر", [await change("u-coach-b1", "u-sub-a1"), await change("u-coach-a2", "u-sub-a1")], ["FORBIDDEN", "FORBIDDEN"]);
    check("وصاحب الحساب يغيّر حسابه كما كان", await change("u-sub-a1", "u-sub-a1"), "OK");
}

title("القراءة");
{
    const list = "{ allMembersHasAccount(idTeam: \"a1\") { id person { user { permission { id } } } } }";
    // (القاعدة في الذاكرة لا تطبّق شرط «له حساب» في include — العدد هنا عدد أعضاء الفريق.)
    const sees = async (who) => ((await as(who, list)).data?.allMembersHasAccount?.length ?? 0) > 0;
    check("قائمة حسابات فريق أ1: لفريقه وناديه، لا لغيرهما",
        [await sees("coach-a1"), await sees("helper-a1"), await sees("manager-a"), await sees("coach-b1"), await sees("coach-a2"), await sees("store")],
        [true, true, true, false, false, false]);
    const permissionOf = async (who) => (await as(who, "{ member(id: \"m-sub-a1\") { person { user { permission { id } } } } }"))
        .data?.member?.person?.user?.permission?.id ?? null;
    check("وسطر صلاحيات الحساب لفريقه وناديه",
        [await permissionOf("coach-a1"), await permissionOf("manager-a"), await permissionOf("coach-b1"), await permissionOf("manager-b")],
        ["perm-sub-a1", "perm-sub-a1", null, null]);
}

done();
