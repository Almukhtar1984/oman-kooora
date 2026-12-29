// صلاحيات «المصروفات» على الخادم (2026-12-29).
//
// لوحة الفريق تطلب مفتاح القسم في سطر صلاحيات الحساب: 1 عرض، 2 إضافة، 3 تعديل، 4 حذف
// (pages/expenses.tsx وExpenseTable). والخادم كان يطلب النطاق وحده (assertOwnersScope)، فمن له العرض وحده
// يضيف ويعدّل ويحذف — وزرّ «Test Payment» أنشأ هكذا 94 مصروفاً في 23 فريقاً.
//
// الآن الخادم يطلب المفتاح كما تطلبه اللوحة، ولا يُمنع من كان يعمل بحقّ:
//   - السوبر أدمن.
//   - رأس الفريق (رئيس أو manager) يملك لوحة فريقه كلها بصفته — كما في «الصلاحيات» والمراسلات.
//   - مدير النادي (ClubManagement «1») كذلك لناديه وفرقه.
//   - وغيرهما (حساب فريقٍ أو حساب نادٍ فرعي) بمفتاحه في سطر صلاحياته.
// والنطاق باقٍ كما كان: المفتاح لا يفتح نادياً أو فريقاً آخر.
//
//   node tests/test-expense-permissions.mjs

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const extra = () => ({
    Expense: [
        { id: "ex-a1", id_club: "club-a", id_team: "a1", value: 5, note: "قديم" },
        { id: "ex-club", id_club: "club-a", id_team: null, value: 7 },
    ],
});
const { A, seed, context, check, title, done } = accessWorld(server, extra);

const CREATE = "mutation ($c: contentExpense!) { createExpense(content: $c) { id } }";
const UPDATE = "mutation ($id: ID!, $c: contentExpense!) { updateExpense(id: $id, content: $c) { status } }";
const DELETE = "mutation ($id: ID!) { deleteExpense(id: $id) { status } }";
const SESSION = "mutation ($id: ID!) { updateSessionId(id: $id, session_id: \"s\") { status } }";

// سطر صلاحياتٍ للحساب، وتصنيف عضويته إن لزم — فوق العالم الأساسي.
const world = ({ grants = {}, classification } = {}) => {
    const base = seed();
    const Permission = [
        ...base.Permission.filter((row) => !(row.id_user in grants)),
        ...Object.entries(grants).map(([id_user, expenses]) => ({ id: `perm-x-${id_user}`, id_user, expenses })),
    ];
    const Members = classification
        ? base.Members.map((row) => (row.id_person in classification ? { ...row, classification: classification[row.id_person] } : row))
        : base.Members;
    server.load({ ...base, Permission, Members });
};
const run = async (who, source, variables) => {
    const { error, writes } = await server.ask(context(who), source, variables);
    return { ok: !error, code: error?.code ?? null, wrote: writes.filter(([name]) => name.startsWith("Expense.")).length > 0 };
};
const create = (who, over = {}) => run(who, CREATE, { c: { value: 4, id_team: "a1", id_club: A, ...over } });
const update = (who, id = "ex-a1") => run(who, UPDATE, { id, c: { note: "معدّل" } });
const remove = (who, id = "ex-a1") => run(who, DELETE, { id });
const all = async (who) => {
    const out = [];
    for (const act of [create, update, remove]) { world(current); out.push((await act(who)).ok); }
    return out;
};
let current = {};
const as = (setup) => { current = setup; };

title("من له العرض وحده: لا يضيف ولا يعدّل ولا يحذف");
as({ grants: { "u-helper-a1": "1" } });
{
    world(current);
    const r = await create("helper-a1");
    check("الإضافة تُرفض بـ FORBIDDEN ولا يُكتب شيء", [r.ok, r.code, r.wrote], [false, "FORBIDDEN", false]);
    check("والإضافة والتعديل والحذف كلها", await all("helper-a1"), [false, false, false]);
}

title("كل مفتاحٍ يفتح عمله وحده");
as({ grants: { "u-helper-a1": "1,2" } });
check("2: يضيف، ولا يعدّل ولا يحذف", await all("helper-a1"), [true, false, false]);
as({ grants: { "u-helper-a1": "1,3" } });
check("3: يعدّل وحده", await all("helper-a1"), [false, true, false]);
as({ grants: { "u-helper-a1": "1,4" } });
check("4: يحذف وحده", await all("helper-a1"), [false, false, true]);
as({ grants: { "u-helper-a1": "1,2,3,4" } });
check("1,2,3,4: كلها", await all("helper-a1"), [true, true, true]);
as({ grants: { "u-helper-a1": "1,3" } });
{
    world(current);
    check("وتحديث session_id تعديلٌ (3)", (await run("helper-a1", SESSION, { id: "ex-a1" })).ok, true);
    as({ grants: { "u-helper-a1": "1,2" } });
    world(current);
    check("لا بمفتاح الإضافة", (await run("helper-a1", SESSION, { id: "ex-a1" })).ok, false);
}

title("المفتاح لا يفتح نطاقاً آخر");
as({ grants: { "u-helper-a1": "1,2,3,4" } });
{
    world(current);
    check("لا يضيف لفريقٍ في نادٍ آخر", (await create("helper-a1", { id_team: "b1", id_club: "club-b" })).ok, false);
    world(current);
    check("ولا لنادٍ وحده", (await create("helper-a1", { id_team: null })).ok, false);
}

title("من كان يعمل بحقّ يبقى يعمل، بلا سطر صلاحيات");
as({});
check("رأس الفريق (manager)", await all("coach-a1"), [true, true, true]);
as({ classification: { "coach-a1": "رئيس" } });
check("ورئيس الفريق (رئيس)", await all("coach-a1"), [true, true, true]);
as({});
check("ومدير النادي لفرق ناديه", await all("manager-a"), [true, true, true]);
{
    world({});
    check("ولمصروف ناديه", [(await create("manager-a", { id_team: null })).ok, (await remove("manager-a", "ex-club")).ok], [true, true]);
}
check("والسوبر أدمن", await all("owner"), [true, true, true]);

title("حساب النادي الفرعي كحساب الفريق: بمفتاحه");
as({});
check("بلا مفتاح المصروفات: لا شيء", await all("helper-a"), [false, false, false]);
as({ grants: { "u-helper-a": "1,2,3,4" } });
check("وبمفاتيحه: كلها", await all("helper-a"), [true, true, true]);

title("ومن ليس من الفريق ولا النادي يُرفض كما كان");
as({ grants: { "u-coach-b1": "1,2,3,4" } });
check("رأس فريقٍ في نادٍ آخر", await all("coach-b1"), [false, false, false]);
check("وحساب الدوري", await all("league-a"), [false, false, false]);

done();
