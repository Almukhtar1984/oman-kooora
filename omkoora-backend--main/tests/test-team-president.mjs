// اسم رئيس الفريق من مصدرٍ واحد (العميل، 2026-12-31).
//
// «في صفحة الفريق يطلع الرئيس الأولي، ونحن مغيرينه من الشهر الماضي. في صفحة النادي طلع
// الرئيس الجديد لكن مكتوب مدير الفريق». رئيسية الفريق كانت تعرض teams.manager_name (نصّ يوم
// الإنشاء)، وصفحة النادي Team.admin (أوّل حسابٍ بلا ترتيب، وقد يكون فرعياً). والآن:
//   - president_name: صاحب حساب رأس الفريق الحيّ، وإلا manager_name؛
//   - admin: الحساب نفسه — الرئيس، ثم الحساب الأساسي، لا الفرعي ولا المحذوف؛
//   - والفريق القديم الذي لم يعرف صفة الرأس قطّ: أقدم حساباته، وهو الذي أُنشئ معه.
//
//   node tests/test-team-president.mjs

import { memoryServer, reporter } from "./support/memoryServer.mjs";
import { headRank, pickTeamHead, presidentNameOf } from "../src/Helpers/teamPresident.mjs";

const server = await memoryServer();
const { check, title, done } = reporter(server.say);

const person = (id, first, tribe = "التجريبي") => ({ id, first_name: first, second_name: "", third_name: "", tribe, card_number: `tp-${id}`, phone: `9${id.length}${id}` });
const member = (id, id_team, id_person, classification, updatedAt = "2026-01-01T00:00:00Z", extra = {}) =>
    ({ id, id_team, id_person, classification, occupation: "عضو", membership_date: "2026-01-01", updatedAt, ...extra });
const user = (id, id_person, createdAt = "2026-01-01T00:00:00Z", extra = {}) =>
    ({ id, id_person, role: "3", email: `${id}@x.test`, password: "h", activation: true, createdAt, ...extra });

const seed = () => ({
    Club: [{ id: "club", name: "نادٍ تجريبي" }],
    Team: [
        // الحساب الأساسي غُيِّر صاحبه بعد الإنشاء، ومعه حسابٌ فرعي سابقٌ له في الجدول.
        { id: "t-renamed", id_club: "club", name: "فريق أ", manager_name: "الرئيس الأول" },
        { id: "t-both", id_club: "club", name: "فريق ب", manager_name: "الرئيس الأول" },
        { id: "t-two-heads", id_club: "club", name: "فريق ج", manager_name: "الرئيس الأول" },
        { id: "t-head-gone", id_club: "club", name: "فريق د", manager_name: "الرئيس الأول" },
        { id: "t-legacy", id_club: "club", name: "فريق هـ", manager_name: "الرئيس الأول" },
        { id: "t-none", id_club: "club", name: "فريق و", manager_name: "الرئيس الأول" },
        { id: "t-row-gone", id_club: "club", name: "فريق ز", manager_name: "الرئيس الأول" },
        { id: "t-person-gone", id_club: "club", name: "فريق ح", manager_name: "الرئيس الأول" },
    ],
    Person: [
        person("p-sub", "حساب فرعي"), person("p-base", "الرئيس الجديد"),
        person("p-pres", "رئيس معيَّن"), person("p-manager", "صاحب الحساب الأساسي"),
        person("p-old-pres", "رئيس سابق"), person("p-new-pres", "رئيس لاحق"),
        person("p-sub2", "حساب فرعي ثان"),
        person("p-legacy", "صاحب الحساب القديم"), person("p-legacy-sub", "حساب أحدث"),
        person("p-row-gone", "عضوية محذوفة"), person("p-row-sub", "حساب فرعي ثالث"),
        person("p-gone", "شخص محذوف", "التجريبي", ), person("p-gone-sub", "حساب فرعي رابع"),
    ].map((row) => (row.id === "p-gone" ? { ...row, deletedAt: "2026-06-01T00:00:00Z" } : row)),
    Members: [
        member("m-sub", "t-renamed", "p-sub", "عضو"),
        member("m-base", "t-renamed", "p-base", "manager"),

        member("m-manager", "t-both", "p-manager", "manager", "2026-09-01T00:00:00Z"),
        member("m-pres", "t-both", "p-pres", "رئيس", "2026-02-01T00:00:00Z"),

        member("m-old-pres", "t-two-heads", "p-old-pres", "رئيس", "2026-02-01T00:00:00Z"),
        member("m-new-pres", "t-two-heads", "p-new-pres", "رئيس", "2026-11-20T00:00:00Z"),

        // كان له رأسٌ ثم حُذف سطره: ما بقي فرعي.
        member("m-gone-head", "t-head-gone", "p-manager", "manager", "2026-03-01T00:00:00Z", { deletedAt: "2026-10-01T00:00:00Z" }),
        member("m-sub2", "t-head-gone", "p-sub2", "أمين السر"),

        // فريقٌ قديم: حسابه الأساسي حمل صفته في المجلس.
        member("m-legacy-sub", "t-legacy", "p-legacy-sub", "عضو"),
        member("m-legacy", "t-legacy", "p-legacy", "نائب رئيس"),

        member("m-board", "t-none", "p-sub", "عضو"),

        member("m-row-gone", "t-row-gone", "p-row-gone", "رئيس", "2026-05-01T00:00:00Z", { deletedAt: "2026-07-01T00:00:00Z" }),
        member("m-row-sub", "t-row-gone", "p-row-sub", "عضو"),

        member("m-person-gone", "t-person-gone", "p-gone", "manager"),
        member("m-person-gone-sub", "t-person-gone", "p-gone-sub", "عضو"),
    ],
    User: [
        // الفرعي قبل الأساسي في الجدول: findOne بلا ترتيب كان يعيده.
        user("u-sub", "p-sub", "2026-08-01T00:00:00Z"),
        user("u-base", "p-base", "2026-01-01T00:00:00Z"),
        user("u-manager", "p-manager"), user("u-pres", "p-pres"),
        user("u-old-pres", "p-old-pres"), user("u-new-pres", "p-new-pres"),
        user("u-sub2", "p-sub2"),
        user("u-legacy-sub", "p-legacy-sub", "2026-04-01T00:00:00Z"), user("u-legacy", "p-legacy", "2025-01-01T00:00:00Z"),
        user("u-row-gone", "p-row-gone"), user("u-row-sub", "p-row-sub"),
        user("u-gone", "p-gone"), user("u-gone-sub", "p-gone-sub"),
        // حساب نادٍ لصاحب سطر عضوية: ليس حساب الفريق.
        { id: "u-club-side", id_person: "p-manager", role: "2", email: "club-side@x.test", password: "h", activation: true },
    ],
});

const ask = async (idTeam) => {
    server.load(seed());
    const { data, error } = await server.ask({}, "query ($id: ID) { team(id: $id) { president_name manager_name admin { id } } }", { id: idTeam });
    return [error?.message ?? null, data?.team?.president_name ?? null, data?.team?.admin?.id ?? null];
};

title("قرارات محضة");
check("رتب الصفات", ["رئيس", "manager", "Manager", " رئيس ", "نائب رئيس", null].map(headRank), [0, 1, 1, 0, 2, 2]);
check("الاسم من الشخص، وإلا manager_name", [
    presidentNameOf({ person: { first_name: "أ", second_name: "", tribe: "ب" }, managerName: "ج" }),
    presidentNameOf({ person: null, managerName: " ج " }),
    presidentNameOf({}),
], ["أ ب", "ج", null]);
check("لا حساب: لا رأس", pickTeamHead([]), null);
check("فريقٌ عرف الرأس ولم يبقَ إلا فرعي: لا رأس",
    pickTeamHead([{ user: { id: "u" }, member: { classification: "عضو" } }], { hadHead: true }), null);

title("ما يراه الفريق والنادي");
check("غُيِّر صاحب الحساب الأساسي: الاسم الجديد، والحساب الأساسي لا الفرعي",
    await ask("t-renamed"), [null, "الرئيس الجديد التجريبي", "u-base"]);
check("«رئيس» قبل الحساب الأساسي", await ask("t-both"), [null, "رئيس معيَّن التجريبي", "u-pres"]);
check("رئيسان: أحدث تعيين", await ask("t-two-heads"), [null, "رئيس لاحق التجريبي", "u-new-pres"]);
check("حُذف الرأس ولم يبقَ إلا فرعي: manager_name ولا حساب", await ask("t-head-gone"), [null, "الرئيس الأول", null]);
check("فريقٌ قديم بلا صفة رأس: أقدم حساباته", await ask("t-legacy"), [null, "صاحب الحساب القديم التجريبي", "u-legacy"]);
check("سطر عضوية الرئيس محذوف: لا يُحسب", await ask("t-row-gone"), [null, "الرئيس الأول", null]);
check("شخص الحساب الأساسي محذوف: لا يُحسب", await ask("t-person-gone"), [null, "الرئيس الأول", null]);

title("بلا حساب");
{
    server.load({ ...seed(), User: seed().User.filter((row) => row.id_person !== "p-sub") });
    const { data } = await server.ask({}, "query { team(id: \"t-none\") { president_name admin { id } } }");
    check("لا حساب في الفريق: manager_name", [data?.team?.president_name, data?.team?.admin], ["الرئيس الأول", null]);
}

title("قائمة فرق النادي: كل فريقٍ برئيسه");
{
    server.load(seed());
    const { data, error } = await server.ask({}, "query { allTeam(idClub: \"club\") { id president_name admin { id } } }");
    const byId = Object.fromEntries((data?.allTeam || []).map((row) => [row.id, [row.president_name, row.admin?.id ?? null]]));
    check("بلا خطأ", error, null);
    check("الأول والثاني", [byId["t-renamed"], byId["t-both"]], [["الرئيس الجديد التجريبي", "u-base"], ["رئيس معيَّن التجريبي", "u-pres"]]);
}

done();
