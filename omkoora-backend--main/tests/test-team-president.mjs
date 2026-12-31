// رئيس الفريق: حساب الرأس، والاسم المعروض (العميل، 2026-12-31).
//
// «في صفحة الفريق يطلع الرئيس الأولي، ونحن مغيرينه من الشهر الماضي. في صفحة النادي طلع
// الرئيس الجديد لكن مكتوب مدير الفريق». رئيسية الفريق كانت تعرض teams.manager_name (نصّ يوم
// الإنشاء)، وصفحة النادي Team.admin (أوّل حسابٍ بلا ترتيب، وقد يكون فرعياً). والآن:
//   - admin: حساب الرأس الحيّ — «رئيس»، ثم الأساسي، ثم الأقدم في فريقٍ قديم؛ لا الفرعي ولا
//     المحذوف. وفي الرتبة الواحدة اسم الإنسان أولاً ثم الأحدث.
//   - president_name: أوّل اسم إنسان — صاحب حساب «رئيس»، ثم عضو «رئيس» بلا حساب، ثم
//     الأساسي فالقديم، ثم manager_name؛ وإلا اسم حساب الرأس، وإلا manager_name.
//     فكثيرٌ من حسابات الفرق شخصه مسمّى باسم الفريق.
//   - president_source: من أين الاسم، كي لا يُنسب بريد الحساب إلى غير صاحبه.
//
//   node tests/test-team-president.mjs

import { memoryServer, reporter } from "./support/memoryServer.mjs";
import { headRank, isHumanName, pickTeamHead, presidentOf } from "../src/Helpers/teamPresident.mjs";

const server = await memoryServer();
const { check, title, done } = reporter(server.say);

let serial = 0;
const person = (id, first, second = "", third = "", tribe = "التجريبي", extra = {}) =>
    ({ id, first_name: first, second_name: second, third_name: third, tribe, card_number: `tp-${++serial}`, phone: `90${serial}`, ...extra });
const member = (id, id_team, id_person, classification, updatedAt = "2026-01-01T00:00:00Z", extra = {}) =>
    ({ id, id_team, id_person, classification, occupation: "عضو", membership_date: "2026-01-01", updatedAt, ...extra });
const user = (id, id_person, createdAt = "2026-01-01T00:00:00Z", extra = {}) =>
    ({ id, id_person, role: "3", email: `${id}@x.test`, password: "h", activation: true, createdAt, ...extra });
const team = (id, name, manager_name = "الرئيس الأول") => ({ id, id_club: "club", name, manager_name });

const seed = () => ({
    Club: [{ id: "club", name: "نادٍ تجريبي" }],
    Team: [
        // ── القاعدة الأولى ──
        team("t-renamed", "فريق أ"), team("t-both", "فريق ب"), team("t-two-heads", "فريق ج"), team("t-head-gone", "فريق د"),
        team("t-legacy", "فريق هـ"), team("t-none", "فريق و"), team("t-row-gone", "فريق ز"), team("t-person-gone", "فريق ح"),
        // ── حسابٌ مسمّى باسم الفريق ──
        team("t-named-keeps-manager", "فريق ط الثقافي", "اسم إنسان تجريبي"),
        team("t-named-member", "فريق ي الثقافي", "اسم إنسان تجريبي"),
        team("t-member-only", "فريق ك", "الرئيس الأول"),
        team("t-empty-head", "فريق ل", "فريق ل"),
        team("t-empty-head-human", "فريق م", "اسم إنسان تجريبي"),
        team("t-tie", "فريق ن الشباب", "الرئيس الأول"),
        team("t-all-named", "فريق س", "فريق س"),
        team("t-president-named", "فريق ع", "فريق ع"),
        team("t-legacy-named", "فريق ف", "فريق ف"),
    ],
    Person: [
        person("p-sub", "حساب", "فرعي"), person("p-base", "الرئيس", "الجديد"),
        person("p-pres", "رئيس", "معيَّن"), person("p-manager", "صاحب", "الحساب", "الأساسي"),
        person("p-old-pres", "رئيس", "سابق"), person("p-new-pres", "رئيس", "لاحق"),
        person("p-sub2", "حساب", "فرعي", "ثان"),
        person("p-legacy", "صاحب", "الحساب", "القديم"), person("p-legacy-sub", "حساب", "أحدث"),
        person("p-row-gone", "عضوية", "محذوفة"), person("p-row-sub", "حساب", "فرعي", "ثالث"),
        person("p-gone", "شخص", "محذوف", "", "التجريبي", { deletedAt: "2026-06-01T00:00:00Z" }), person("p-gone-sub", "حساب", "فرعي", "رابع"),
        // حساباتٌ شخصها اسم الفريق، وأعضاءٌ «رئيس» بلا حساب.
        person("p-named-1", "فريق", "ط", "الثقافي", ""),
        person("p-named-2", "فريق", "ي", "الثقافي", ""),
        person("p-member-pres", "رئيس", "بلا", "حساب"),
        person("p-member-old", "رئيس", "أقدم", "بلا حساب"), person("p-member-new", "رئيس", "أحدث", "بلا حساب"),
        person("p-empty", "", "", "", ""),
        person("p-empty-2", "", "", "", ""),
        person("p-tie-named", "فريق", "ن", "الشباب", ""), person("p-tie-human", "رئيس", "حقيقي", "تجريبي"),
        person("p-all-named", "فريق", "س", "", ""),
        person("p-pres-named", "نادي", "تجريبي", "", ""), person("p-manager-human", "مدير", "بشري", "تجريبي"),
        person("p-legacy-named", "فريق", "ف", "", ""), person("p-legacy-human", "نادية", "تجريبية", "", ""),
    ],
    Members: [
        member("m-sub", "t-renamed", "p-sub", "عضو"),
        member("m-base", "t-renamed", "p-base", "manager"),

        member("m-manager", "t-both", "p-manager", "manager", "2026-09-01T00:00:00Z"),
        member("m-pres", "t-both", "p-pres", "رئيس", "2026-02-01T00:00:00Z"),

        member("m-old-pres", "t-two-heads", "p-old-pres", "رئيس", "2026-02-01T00:00:00Z"),
        member("m-new-pres", "t-two-heads", "p-new-pres", "رئيس", "2026-11-20T00:00:00Z"),

        member("m-gone-head", "t-head-gone", "p-manager", "manager", "2026-03-01T00:00:00Z", { deletedAt: "2026-10-01T00:00:00Z" }),
        member("m-sub2", "t-head-gone", "p-sub2", "أمين السر"),

        member("m-legacy-sub", "t-legacy", "p-legacy-sub", "عضو"),
        member("m-legacy", "t-legacy", "p-legacy", "نائب رئيس"),

        member("m-board", "t-none", "p-sub", "عضو"),

        member("m-row-gone", "t-row-gone", "p-row-gone", "رئيس", "2026-05-01T00:00:00Z", { deletedAt: "2026-07-01T00:00:00Z" }),
        member("m-row-sub", "t-row-gone", "p-row-sub", "عضو"),

        member("m-person-gone", "t-person-gone", "p-gone", "manager"),
        member("m-person-gone-sub", "t-person-gone", "p-gone-sub", "عضو"),

        // الحساب الأساسي باسم الفريق، وmanager_name اسم إنسان: يبقى manager_name.
        member("m-named-1", "t-named-keeps-manager", "p-named-1", "manager"),
        // والحساب باسم الفريق، وعضو «رئيس» بلا حساب: العضو، قبل manager_name.
        member("m-named-2", "t-named-member", "p-named-2", "manager"),
        member("m-member-pres", "t-named-member", "p-member-pres", "رئيس", "2026-10-01T00:00:00Z"),
        // لا حساب رأس، وعضوا «رئيس» بلا حساب: الأحدث.
        member("m-member-old", "t-member-only", "p-member-old", "رئيس", "2026-03-01T00:00:00Z"),
        member("m-member-new", "t-member-only", "p-member-new", "رئيس", "2026-11-01T00:00:00Z"),
        // حساب رأسٍ شخصه بلا اسم.
        member("m-empty", "t-empty-head", "p-empty", "manager"),
        member("m-empty-2", "t-empty-head-human", "p-empty-2", "manager"),
        // حسابا «رئيس» بالوقت نفسه: أحدهما باسم الفريق — وهو الأحدث إنشاءً.
        member("m-tie-named", "t-tie", "p-tie-named", "رئيس", "2026-08-01T00:00:00Z"),
        member("m-tie-human", "t-tie", "p-tie-human", "رئيس", "2026-08-01T00:00:00Z"),
        // كل ما فيه باسم الفريق.
        member("m-all-named", "t-all-named", "p-all-named", "manager"),
        // «رئيس» باسم «نادي …»، والأساسي اسم إنسان.
        member("m-pres-named", "t-president-named", "p-pres-named", "رئيس", "2026-09-01T00:00:00Z"),
        member("m-manager-human", "t-president-named", "p-manager-human", "manager"),
        // فريقٌ قديم: الأقدم باسم الفريق، وحسابٌ أحدث باسم إنسان.
        member("m-legacy-named", "t-legacy-named", "p-legacy-named", "أمين السر"),
        member("m-legacy-human", "t-legacy-named", "p-legacy-human", "عضو"),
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
        user("u-named-1", "p-named-1"), user("u-named-2", "p-named-2"),
        user("u-empty", "p-empty"), user("u-empty-2", "p-empty-2"),
        user("u-tie-human", "p-tie-human", "2026-01-01T00:00:00Z"), user("u-tie-named", "p-tie-named", "2026-06-01T00:00:00Z"),
        user("u-all-named", "p-all-named"),
        user("u-pres-named", "p-pres-named"), user("u-manager-human", "p-manager-human"),
        user("u-legacy-named", "p-legacy-named", "2025-01-01T00:00:00Z"), user("u-legacy-human", "p-legacy-human", "2026-05-01T00:00:00Z"),
        // حساب نادٍ لصاحب سطر عضوية: ليس حساب الفريق.
        { id: "u-club-side", id_person: "p-manager", role: "2", email: "club-side@x.test", password: "h", activation: true },
    ],
});

const FIELDS = "president_name president_source admin { id }";
const ask = async (idTeam) => {
    server.load(seed());
    const { data, error } = await server.ask({}, `query ($id: ID) { team(id: $id) { ${FIELDS} } }`, { id: idTeam });
    return [error?.message ?? null, data?.team?.president_name ?? null, data?.team?.president_source ?? null, data?.team?.admin?.id ?? null];
};

title("اسم إنسان (قرارٌ محض)");
check("أسماء أناس", ["اسم إنسان تجريبي", "نادية تجريبية", "نادر تجريبي", "الرئيس الأول", "فريدة تجريبية"].map((name) => isHumanName(name, "فريق تجريبي")),
    [true, true, true, true, true]);
check("وليست أسماء أناس", ["", "   ", null, "فريق تجريبي الثقافي", "فريقنا التجريبي", "نادي تجريبي", "نادٍ تجريبي", "نادِي تجريبي", "فـريق تجريبي"].map((name) => isHumanName(name)),
    [false, false, false, false, false, false, false, false, false]);
check("ولا اسم الفريق نفسه بعد توحيد المسافات", [isHumanName("  الشباب   التجريبي ", "الشباب التجريبي"), isHumanName("الشباب التجريبي", "الشباب الآخر")], [false, true]);

title("قرارات محضة");
check("رتب الصفات", ["رئيس", "manager", "Manager", " رئيس ", "نائب رئيس", null].map(headRank), [0, 1, 1, 0, 2, 2]);
check("لا حساب: لا رأس", pickTeamHead([]), null);
check("فريقٌ عرف الرأس ولم يبقَ إلا فرعي: لا رأس",
    pickTeamHead([{ user: { id: "u" }, member: { classification: "عضو" } }], { hadHead: true }), null);
check("لا شيء: لا اسم", presidentOf({}), { name: null, source: null });
check("ولا اسم إنسان: manager_name كما هو", presidentOf({ managerName: " فريق تجريبي " }), { name: "فريق تجريبي", source: "manager_name" });

title("القاعدة الأولى كما هي");
check("غُيِّر صاحب الحساب الأساسي: الاسم الجديد، والحساب الأساسي لا الفرعي",
    await ask("t-renamed"), [null, "الرئيس الجديد التجريبي", "admin", "u-base"]);
check("«رئيس» قبل الحساب الأساسي", await ask("t-both"), [null, "رئيس معيَّن التجريبي", "admin", "u-pres"]);
check("رئيسان: أحدث تعيين", await ask("t-two-heads"), [null, "رئيس لاحق التجريبي", "admin", "u-new-pres"]);
check("حُذف الرأس ولم يبقَ إلا فرعي: manager_name ولا حساب", await ask("t-head-gone"), [null, "الرئيس الأول", "manager_name", null]);
check("فريقٌ قديم بلا صفة رأس: أقدم حساباته", await ask("t-legacy"), [null, "صاحب الحساب القديم التجريبي", "admin", "u-legacy"]);
check("سطر عضوية الرئيس محذوف: لا يُحسب", await ask("t-row-gone"), [null, "الرئيس الأول", "manager_name", null]);
check("شخص الحساب الأساسي محذوف: لا يُحسب", await ask("t-person-gone"), [null, "الرئيس الأول", "manager_name", null]);

title("حساب الرأس باسم الفريق");
check("وmanager_name اسم إنسان: يبقى manager_name، والحساب حساب الرأس",
    await ask("t-named-keeps-manager"), [null, "اسم إنسان تجريبي", "manager_name", "u-named-1"]);
check("وعضو «رئيس» حيّ بلا حساب: العضو، قبل manager_name",
    await ask("t-named-member"), [null, "رئيس بلا حساب التجريبي", "member", "u-named-2"]);
check("وكلّ ما فيه باسم الفريق: اسم حساب الرأس — لا سطر فارغ",
    await ask("t-all-named"), [null, "فريق س", "admin", "u-all-named"]);
check("«رئيس» باسم «نادي …»، والأساسي اسم إنسان: الأساسي، والرأس «رئيس»",
    await ask("t-president-named"), [null, "مدير بشري تجريبي التجريبي", "account", "u-pres-named"]);

title("لا حساب رأس");
check("عضوا «رئيس» بلا حساب: الأحدث تعديلاً", await ask("t-member-only"), [null, "رئيس أحدث بلا حساب التجريبي", "member", null]);

title("حساب رأسٍ بلا اسم");
check("وmanager_name اسم فريق: manager_name", await ask("t-empty-head"), [null, "فريق ل", "manager_name", "u-empty"]);
check("وmanager_name اسم إنسان: manager_name", await ask("t-empty-head-human"), [null, "اسم إنسان تجريبي", "manager_name", "u-empty-2"]);

title("التعادل: اسم الإنسان أولاً");
check("حسابا «رئيس» بالتعديل نفسه، والمسمّى باسم الفريق أحدث إنشاءً: اسم الإنسان",
    await ask("t-tie"), [null, "رئيس حقيقي تجريبي التجريبي", "admin", "u-tie-human"]);
check("وفي الفريق القديم الأقدم وحده — لا يُرفع حسابٌ فرعي",
    await ask("t-legacy-named"), [null, "فريق ف", "admin", "u-legacy-named"]);

title("بلا حساب");
{
    server.load({ ...seed(), User: seed().User.filter((row) => row.id_person !== "p-sub") });
    const { data } = await server.ask({}, `query { team(id: "t-none") { ${FIELDS} } }`);
    check("لا حساب في الفريق: manager_name", [data?.team?.president_name, data?.team?.president_source, data?.team?.admin], ["الرئيس الأول", "manager_name", null]);
}

title("قائمة فرق النادي: كل فريقٍ برئيسه");
{
    server.load(seed());
    const { data, error } = await server.ask({}, `query { allTeam(idClub: "club") { id ${FIELDS} } }`);
    const byId = Object.fromEntries((data?.allTeam || []).map((row) => [row.id, [row.president_name, row.president_source, row.admin?.id ?? null]]));
    check("بلا خطأ", error, null);
    check("فرقٌ بقواعد مختلفة في طلبٍ واحد", [byId["t-renamed"], byId["t-named-member"], byId["t-member-only"]],
        [["الرئيس الجديد التجريبي", "admin", "u-base"], ["رئيس بلا حساب التجريبي", "member", "u-named-2"], ["رئيس أحدث بلا حساب التجريبي", "member", null]]);
}

done();
