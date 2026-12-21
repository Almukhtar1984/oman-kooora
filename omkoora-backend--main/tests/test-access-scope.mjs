// من يمرّ ومن يُرفض: الحسابات والفرق والدوريّات والانتقالات، لكل دورٍ ولكل نطاق.
//
// @auth(requires: user) يكتفي بالدخول، فالدور والنطاق في الـ resolver (accessScope.mjs).
// وهنا يُسأل كل بابٍ بأربعة عشر سائلاً — الأدوار الثمانية، والمجهول، والحساب الفرعي،
// ونادٍ آخر، وفريقٌ شقيق في النادي نفسه، ومن لا نطاق له — فيمرّ المسمَّون وحدهم، ويُرفض
// الباقون **ولا يُكتب شيء**. والمدخلات هي ما ترسله الشاشات.
//
//   node tests/test-access-scope.mjs

import fs from "node:fs";
import path from "node:path";

import { memoryServer, reporter } from "./support/memoryServer.mjs";

const server = await memoryServer();
const { check, title, done } = reporter(server.say);

// ── ناديان، وفرقٌ وحسابات ──
const A = "club-a", B = "club-b";
const seed = () => ({
    Club: [{ id: A, name: "نادي أ" }, { id: B, name: "نادي ب" }],
    Team: [
        { id: "a1", id_club: A, name: "الأول" }, { id: "a2", id_club: A, name: "الثاني" },
        { id: "b1", id_club: B, name: "الأول" },
    ],
    Person: ["owner", "manager-a", "helper-a", "manager-b", "lost-club", "coach-a1", "helper-a1", "coach-a2", "coach-b1",
        "lost-team", "member-a1", "member-b1", "player-a1", "player-a2", "player-b1", "orphan", "tech-a1"]
        .map((id, index) => ({ id, first_name: id, card_number: `card-${index}`, phone: `9000${index}` })),
    ClubManagement: [
        { id: "cm-manager-a", id_club: A, id_person: "manager-a", role: "1" },
        { id: "cm-helper-a", id_club: A, id_person: "helper-a", role: "2" },
        { id: "cm-manager-b", id_club: B, id_person: "manager-b", role: "1" },
    ],
    Members: [
        { id: "m-coach-a1", id_team: "a1", id_person: "coach-a1", classification: "manager" },
        { id: "m-helper-a1", id_team: "a1", id_person: "helper-a1" },
        { id: "m-member-a1", id_team: "a1", id_person: "member-a1" },
        { id: "m-coach-a2", id_team: "a2", id_person: "coach-a2", classification: "manager" },
        { id: "m-coach-b1", id_team: "b1", id_person: "coach-b1", classification: "manager" },
        { id: "m-member-b1", id_team: "b1", id_person: "member-b1" },
    ],
    Players: [
        { id: "pl-a1", id_team: "a1", id_person: "player-a1", status: "accepted" },
        { id: "pl-a2", id_team: "a2", id_person: "player-a2", status: "accepted" },
        { id: "pl-b1", id_team: "b1", id_person: "player-b1", status: "accepted" },
    ],
    TechnicalApparatus: [{ id: "te-a1", id_team: "a1", id_person: "tech-a1", status: "accepted" }],
    User: [
        { id: "u-owner", role: "1", id_person: "owner", email: "owner@x.test" },
        { id: "u-manager-a", role: "2", id_person: "manager-a", email: "manager-a@x.test" },
        { id: "u-helper-a", role: "2", id_person: "helper-a", email: "helper-a@x.test" },
        { id: "u-manager-b", role: "2", id_person: "manager-b", email: "manager-b@x.test" },
        { id: "u-lost-club", role: "2", id_person: "lost-club", email: "lost-club@x.test" },
        { id: "u-coach-a1", role: "3", id_person: "coach-a1", email: "coach-a1@x.test" },
        { id: "u-helper-a1", role: "3", id_person: "helper-a1", email: "helper-a1@x.test" },
        { id: "u-coach-a2", role: "3", id_person: "coach-a2", email: "coach-a2@x.test" },
        { id: "u-coach-b1", role: "3", id_person: "coach-b1", email: "coach-b1@x.test" },
        { id: "u-lost-team", role: "3", id_person: "lost-team", email: "lost-team@x.test" },
        { id: "u-league-a", role: "4", id_person: null, email: "league-a@x.test" },
        { id: "u-league-b", role: "4", id_person: null, email: "league-b@x.test" },
        { id: "u-official", role: "5", id_person: null, email: "match-testcode@match.omkoora" },
        { id: "u-stadium", role: "6", id_person: null, email: "stadium@x.test" },
        { id: "u-academy", role: "7", id_person: null, email: "academy@x.test" },
        { id: "u-store", role: "8", id_person: null, email: "store@x.test" },
    ].map((user) => ({ password: "old-hash", activation: true, email_verify: true, ...user })),
    Permission: [
        { id: "perm-helper-a", id_user: "u-helper-a", members: "1", players: "1,2" },
        { id: "perm-manager-a", id_user: "u-manager-a", members: "1" },
        { id: "perm-coach-a1", id_user: "u-coach-a1", members: "1" },
        { id: "perm-manager-b", id_user: "u-manager-b", members: "1" },
        { id: "perm-owner", id_user: "u-owner", members: "1" },
    ],
    League: [
        { id: "la", id_club: A, id_user: "u-league-a", name: "دوري أ", expiryDate: "2999-01-01" },
        { id: "lb", id_club: B, id_user: "u-league-b", name: "دوري ب", expiryDate: "2999-01-01" },
    ],
    Match: [
        { id: "ma", id_league: "la", id_user: "u-official", code: "TESTCODE", date: "2026-01-01" },
        { id: "mb", id_league: "lb", id_user: null, code: "OTHERCOD", date: "2026-01-01" },
    ],
    Event: [{ id: "ev-a1", id_team: "a1", name: "فعالية", images: "folder" }, { id: "ev-b1", id_team: "b1", images: "folder" }],
    RequestPayment: [
        { id: "pay-a1", id_club: A, id_team: "a1", fee_type: "loan", amount: 10, status: "waiting" },
        { id: "pay-b1", id_club: B, id_team: "b1", fee_type: "loan", amount: 10, status: "waiting" },
    ],
    RequestFlow: [{
        id: "flow-a2", request_type: "player_registration", entity_type: "player", entity_id: "pl-a2",
        id_club: A, id_team: "a2", stage: "submitted",
    }],
    Transfer: [
        {   // نادي أ يُخرج، ونادي ب يستقبل — والدور على المُرسِل
            id: "tr-from", id_player: "pl-a1", transition_type: "transition", status: "waiting_club_from",
            id_club_from: A, id_club_to: B, id_team_from: "a1", id_team_to: "b1",
        },
        {
            id: "tr-to", id_player: "pl-a1", transition_type: "transition", status: "waiting_club_to",
            id_club_from: A, id_club_to: B, id_team_from: "a1", id_team_to: "b1",
        },
        {   // إعارةٌ قديمة بلا نوادٍ مكتوبة: عند الفريق المستقبِل وناديه
            id: "loan-old", id_player: "pl-a1", transition_type: "loan", status: "waiting",
            id_club_from: null, id_club_to: null, id_team_from: "a1", id_team_to: "b1",
        },
        {
            id: "loan-new", id_player: "pl-a1", transition_type: "loan", status: "waiting_club_from",
            id_club_from: A, id_club_to: B, id_team_from: "a1", id_team_to: "b1",
        },
        {
            id: "loan-live", id_player: "pl-b1", transition_type: "loan", status: "accepted",
            id_club_from: A, id_club_to: B, id_team_from: "a1", id_team_to: "b1",
        },
        {
            id: "tr-done", id_player: "pl-a2", transition_type: "transition", status: "accepted",
            id_club_from: A, id_club_to: A, id_team_from: "a1", id_team_to: "a2",
        },
    ],
});

// ── السائلون ──
const contextOf = (id) => {
    const user = seed().User.find((row) => row.id === id);
    const { password, ...session } = user;                       // كما تصنعه serializeUser
    return { isAuth: true, user: session, req: { ip: "127.0.0.1", headers: {} } };
};
const WHO = {
    owner: "السوبر أدمن", "manager-a": "مدير نادي أ", "helper-a": "مشرف نادي أ (حساب فرعي)", "manager-b": "مدير نادي ب",
    "lost-club": "حساب نادٍ بلا نادٍ", "coach-a1": "مدير فريق أ1", "helper-a1": "حساب فرعي لفريق أ1",
    "coach-a2": "الفريق الشقيق أ2", "coach-b1": "فريق نادي ب", "lost-team": "حساب فريقٍ بلا فريق",
    "league-a": "مسؤول دوري أ", "league-b": "مسؤول دوري ب", official: "مسؤول المباراة", stadium: "مالك ملعب (6)",
    academy: "مالك أكاديمية (7)", store: "مالك متجر (8)", anonymous: "بلا دخول", portal: "بوّابة اللاعب",
};
const context = (who) => {
    if (who === "anonymous") return { isAuth: false, req: { ip: "127.0.0.1", headers: {} } };
    if (who === "portal") return { isAuth: false, portalPerson: { id: "player-a1" }, req: { ip: "127.0.0.1", headers: {} } };
    return contextOf(`u-${who}`);
};
const as = async (who, source, variables) => {
    server.load(seed());
    return server.ask(context(who), source, typeof variables === "function" ? await variables() : variables);
};

/** البابُ يُسأل بالجميع: المسمَّون يمرّون ويكتبون، ومن سواهم يُرفض ولا يُكتب شيء. */
const door = async (label, source, variables, allowed) => {
    title(label);
    for (const [who, name] of Object.entries(WHO)) {
        const { data, error, writes } = await as(who, source, variables);
        const answer = data && Object.values(data)[0];
        const refused = Boolean(error) || answer?.ok === false;
        if (allowed.includes(who)) check(`${label}: يمرّ ${name}`, [error, refused, writes.length > 0], [null, false, true]);
        else check(`${label}: يُرفض ${name} ولا يُكتب شيء`, [refused, writes], [true, []]);
    }
};
const written = (writes, name) => writes.filter(([key]) => key === name).map(([, data]) => data);

const OWNER = ["owner"], CLUB_A = ["owner", "manager-a", "helper-a"], TEAM_A1 = ["coach-a1", "helper-a1"];
const person = { first_name: "جديد", card_number: "new-card", phone: "99999999" };

// ══ الحسابات ══
const createUser = "mutation ($content: contentUser!) { createUser(content: $content) { id } }";
await door("createUser: حسابٌ لعضوٍ في فريق أ1", createUser,
    { content: { email: "new@x.test", password: "pw", role: "3", id_person: "member-a1" } }, ["owner", ...TEAM_A1]);
{
    const { writes } = await as("coach-a1", createUser, {
        content: { email: "new@x.test", password: "pw", role: "3", id_person: "member-a1", activation: "false", email_verify: "false" },
    });
    const [user] = written(writes, "User.create");
    check("يُنشأ حساب فريقٍ مفعّلاً لصاحبه", [user.role, user.id_person, user.activation, user.email_verify], ["3", "member-a1", true, true]);
    check("وكلمة مروره مجزّأة", /^\$2[aby]\$/.test(user.password), true);
    for (const role of ["1", "2", "4", "5", "8"]) {
        const refused = await as("coach-a1", createUser, { content: { email: "new@x.test", password: "pw", role, id_person: "member-a1" } });
        check(`الفريق لا يُنشئ حساباً بدور ${role}`, [refused.error?.code, refused.writes], ["FORBIDDEN", []]);
    }
    for (const [id_person, whose] of [["member-b1", "نادٍ آخر"], ["coach-a2", "فريقٍ شقيق"], ["player-a1", "غير عضو"], [undefined, "بلا شخص"]]) {
        const refused = await as("coach-a1", createUser, { content: { email: "new@x.test", password: "pw", role: "3", id_person } });
        check(`ولا لشخصٍ من ${whose}`, [refused.error?.code, refused.writes], ["FORBIDDEN", []]);
    }
    const plain = await as("owner", createUser, { content: { email: "new@x.test", password: "pw" } });
    check("وبلا دورٍ في الطلب: حساب فريق، كافتراض النموذج", written(plain.writes, "User.create")[0].role, "3");
    const unknown = await as("owner", createUser, { content: { email: "new@x.test", password: "pw", role: "99" } });
    check("ودورٌ غير معروف يُرفض من السوبر أدمن أيضاً", [unknown.error?.code, unknown.writes], ["INVALID_ROLE", []]);
    const taken = await as("coach-a1", createUser, { content: { email: "coach-b1@x.test", password: "pw", role: "3", id_person: "member-a1" } });
    check("وبريدٌ مستعمل يُرفض", [taken.error?.code, taken.writes], ["EMAIL_ALREADY_EXIST", []]);
}

const updateUser = "mutation ($id: ID!, $content: contentUser!) { updateUser(id: $id, content: $content) { status } }";
const credentials = { email: "changed@x.test", password: "new-pw" };
await door("updateUser: حساب السوبر أدمن", updateUser, { id: "u-owner", content: credentials }, OWNER);
await door("updateUser: حساب مدير نادي أ", updateUser, { id: "u-manager-a", content: credentials }, ["owner", "manager-a"]);
await door("updateUser: حساب فريق أ1", updateUser, { id: "u-helper-a1", content: credentials }, ["owner", ...TEAM_A1]);
await door("updateUser: حساب مسؤول دوري", updateUser, { id: "u-league-a", content: credentials }, ["owner", "league-a"]);
await door("updateUser: حساب غير موجود", updateUser, { id: "nobody", content: credentials }, []);
{
    const everything = { ...credentials, role: "1", id_person: "owner", activation: "true", email_verify: "true" };
    for (const [who, id] of [["store", "u-store"], ["coach-a1", "u-helper-a1"], ["manager-a", "u-manager-a"]]) {
        const { data, writes } = await as(who, updateUser, { id, content: everything });
        check(`${WHO[who]}: البريد وكلمة المرور وحدهما يُكتبان، وما سواهما يُتجاهل`,
            [data.updateUser.status, Object.keys(written(writes, "User.update")[0]).sort()], [true, ["email", "password"]]);
    }
    const byOwner = await as("owner", updateUser, { id: "u-store", content: { role: "7", activation: "false" } });
    check("والسوبر أدمن يغيّر الدور والتفعيل", written(byOwner.writes, "User.update"), [{ role: "7", activation: "false" }]);
    const taken = await as("store", updateUser, { id: "u-store", content: { email: "OWNER@x.test" } });
    check("بريد غيره يُرفض ولو بحروفٍ كبيرة", [taken.error?.code, taken.writes], ["EMAIL_ALREADY_EXIST", []]);
    const same = await as("coach-a1", updateUser, { id: "u-coach-a1", content: { email: "coach-a1@x.test", password: "" } });
    check("وحفظٌ لا يغيّر شيئاً ينجح ولا يكتب", [same.data?.updateUser, same.writes], [{ status: true }, []]);
    const last = await as("owner", updateUser, { id: "u-owner", content: { role: "2" } });
    check("وآخر سوبر أدمن لا يُنزع دوره", [last.error?.code, last.writes], ["LAST_SUPER_ADMIN", []]);
}

check("updateAnyUser لم تعد في المخطط", server.schema.getMutationType().getFields().updateAnyUser === undefined
    && server.schema.getType("contentAnyUser") === undefined, true);

const deleteUser = "mutation ($id: ID!) { deleteUser(id: $id) { status } }";
await door("deleteUser", deleteUser, { id: "u-store" }, OWNER);
{
    const self = await as("owner", deleteUser, { id: "u-owner" });
    check("ولا يحذف السوبر أدمن نفسه", [self.error?.code, self.writes], ["FORBIDDEN", []]);
    server.load({ ...seed(), User: [...seed().User, { id: "u-second", role: "1", activation: false, email: "second@x.test" }] });
    const other = await server.ask(contextOf("u-owner"), deleteUser, { id: "u-second" });
    check("ويحذف سوبر أدمن آخر ما دام هو باقياً", other.data?.deleteUser, { status: true });
}

const activeUser = "mutation ($id: ID!, $on: Boolean) { activeUser(id: $id, activation: $on) { status } }";
await door("activeUser: إيقاف حساب المتجر", activeUser, { id: "u-store", on: false }, ["owner", "store"]);
await door("activeUser: تفعيله", activeUser, { id: "u-store", on: true }, OWNER);
await door("activeUser: إيقاف السوبر أدمن الأخير", activeUser, { id: "u-owner", on: false }, []);
await door("activeUser: بلا قيمة", activeUser, { id: "u-store" }, OWNER);

// ══ إداريو النادي ══
const createManagement = "mutation ($content: contentClubManagement!) { createClubManagement(content: $content) { id } }";
const helper = (id_club, role = "2") => ({
    content: { membership_date: "2026-01-01", membership_date_end: "2027-01-01", role, id_club, user: { email: "new@x.test", password: "pw", role, person } },
});
await door("createClubManagement: في نادي أ", createManagement, helper(A), CLUB_A);
await door("createClubManagement: في نادي ب", createManagement, helper(B), ["owner", "manager-b"]);
{
    const wide = await as("manager-a", createManagement, helper(A, "1"));
    check("النادي يضيف مشرفاً لا مديراً، ولو طلب دور السوبر أدمن",
        [written(wide.writes, "ClubManagement.create")[0].role, written(wide.writes, "User.create")[0].role], ["2", "2"]);
    const byOwner = await as("owner", createManagement, helper(A, "1"));
    check("والسوبر أدمن يعيّن المدير، وحسابه حساب نادٍ",
        [written(byOwner.writes, "ClubManagement.create")[0].role, written(byOwner.writes, "User.create")[0].role], ["1", "2"]);
    const { id_club, ...unnamed } = helper(A).content;
    const filled = await as("helper-a", createManagement, { content: unnamed });
    check("وإن لم يُسمَّ النادي كتبه الخادم", written(filled.writes, "ClubManagement.create")[0].id_club, A);
}

const updateManagement = `mutation ($id: ID!, $idPerson: ID!, $content: contentClubManagement!) {
    updateClubManagement(id: $id, idPerson: $idPerson, content: $content) { status } }`;
const edited = { membership_date: "2026-01-01", membership_date_end: "2027-01-01", user: { ...credentials, person } };
await door("updateClubManagement: إداري نادي أ", updateManagement, { id: "cm-helper-a", idPerson: "helper-a", content: edited }, CLUB_A);
{
    const other = await as("manager-a", updateManagement, { id: "cm-helper-a", idPerson: "owner", content: { ...edited, user: { ...edited.user, role: "1" } } });
    check("الشخص من السجلّ لا من الطلب",
        other.writes.filter(([name]) => /Person|User/.test(name)).map(([name, data, ids]) => [name, ids, data.role]),
        [["Person.update", ["helper-a"], undefined], ["User.update", ["u-helper-a"], undefined]]);
    const untouched = await as("owner", updateManagement, {
        id: "cm-helper-a", idPerson: "helper-a", content: { ...edited, user: { email: "helper-a@x.test", password: "", role: "2", person } },
    });
    check("حفظٌ بالبريد نفسه وبلا كلمة مرور لا يمسّ الحساب",
        [untouched.data?.updateClubManagement, written(untouched.writes, "User.update")], [{ status: true }, []]);
    const taken = await as("manager-a", updateManagement, { id: "cm-helper-a", idPerson: "helper-a", content: { ...edited, user: { email: "owner@x.test" } } });
    check("وبريدٌ مستعمل يُرفض قبل أن يُكتب شيء", [taken.error?.code, taken.writes], ["EMAIL_ALREADY_EXIST", []]);
}

const deleteManagement = "mutation ($id: ID!) { deleteClubManagement(id: $id) { status } }";
await door("deleteClubManagement: مشرف نادي أ", deleteManagement, { id: "cm-helper-a" }, ["owner", "manager-a"]);   // والمشرف لا يحذف نفسه
await door("deleteClubManagement: مدير نادي أ الوحيد", deleteManagement, { id: "cm-manager-a" }, OWNER);

const updateAdmin = `mutation ($id: ID!, $idPerson: ID!, $content: contentAdminMember!) {
    updateAdminMember(id: $id, idPerson: $idPerson, content: $content) { status } }`;
await door("updateAdminMember: مدير فريق أ1", updateAdmin,
    { id: "m-coach-a1", idPerson: "coach-a1", content: { occupation: "مدير", user: { ...credentials, person } } }, CLUB_A);
{
    const other = await as("manager-a", updateAdmin, { id: "m-coach-a1", idPerson: "owner", content: { id_team: "b1", user: { ...credentials, person } } });
    check("الشخص من السجلّ، ولا يُنقل إلى فريقٍ آخر",
        other.writes.map(([name, data, ids]) => [name, ids, data.id_team]),
        [["Person.update", ["coach-a1"], undefined], ["Members.update", ["m-coach-a1"], undefined], ["User.update", ["u-coach-a1"], undefined]]);
    // شخصٌ واحد: عضوٌ في فريق أ1، ومديرٌ لنادي ب.
    server.load({ ...seed(), Members: [...seed().Members, { id: "m-guest", id_team: "a1", id_person: "manager-b" }] });
    const foreign = await server.ask(contextOf("u-manager-a"), updateAdmin, { id: "m-guest", idPerson: "manager-b", content: { user: credentials } });
    check("ولا يُغيَّر من سجلّ العضو حسابٌ ليس حساب فريق", [foreign.error?.code, foreign.writes], ["FORBIDDEN", []]);
    const harmless = await server.ask(contextOf("u-manager-a"), updateAdmin, {
        id: "m-guest", idPerson: "manager-b", content: { occupation: "عضو", user: { email: "manager-b@x.test", password: "" } },
    });
    check("وما لا يمسّ الحساب يُحفظ", harmless.data?.updateAdminMember, { status: true });
}

const createAdmin = "mutation ($content: contentAdminMember!) { createAdminMember(content: $content) { id } }";
const manager = (id_team, role = "3") => ({ content: { occupation: "مدير الفريق", id_team, user: { email: "new@x.test", password: "pw", role, person } } });
await door("createAdminMember: مدير لفريق أ1", createAdmin, manager("a1"), CLUB_A);
await door("createAdminMember: مدير لفريق نادٍ آخر", createAdmin, manager("b1"), ["owner", "manager-b"]);
await door("createAdminMember: بدور السوبر أدمن", createAdmin, manager("a1", "1"), []);

// ══ الصلاحيات ══
const createPermission = "mutation ($content: contentPermission!) { createPermission(content: $content) { id } }";
await door("createPermission: لمشرف نادي أ", createPermission, { content: { id_user: "u-helper-a", players: ["1"] } }, ["owner", "manager-a"]);
await door("createPermission: لحساب فريقٍ في نادي أ", createPermission, { content: { id_user: "u-coach-a1", players: ["1"] } }, CLUB_A);
await door("createPermission: للسوبر أدمن", createPermission, { content: { id_user: "u-owner", players: ["1"] } }, []);
const updatePermission = "mutation ($id: ID!, $content: contentPermission!) { updatePermission(id: $id, content: $content) { status } }";
await door("updatePermission: لحساب فريقٍ في نادي أ", updatePermission, { id: "perm-coach-a1", content: { members: ["1", "2"] } }, CLUB_A);
await door("updatePermission: لمدير نادي ب", updatePermission, { id: "perm-manager-b", content: { members: ["1"] } }, ["owner", "manager-b"]);
{
    const own = async (who, id, content) => (await as(who, updatePermission, { id, content })).error?.code || "OK";
    check("المشرف يحفظ نموذج نفسه كما هو", await own("helper-a", "perm-helper-a", { members: ["1"], players: ["2", "1"] }), "OK");
    check("ويُنقص منه", await own("helper-a", "perm-helper-a", { members: [""], players: ["1"] }), "OK");
    check("ولا يزيد قسماً", await own("helper-a", "perm-helper-a", { members: ["1"], permissions: ["1"] }), "FORBIDDEN");
    check("ولا رقماً في قسم", await own("helper-a", "perm-helper-a", { players: ["1", "2", "3"] }), "FORBIDDEN");
    check("والمدير يحفظ نموذج نفسه", await own("manager-a", "perm-manager-a", { members: ["1", "2"], permissions: ["1"] }), "OK");
}

// ══ الأشخاص ══
const deletePerson = "mutation ($id: ID!) { deletePerson(id: $id) { status } }";
await door("deletePerson: شخصٌ لا سجلّ له", deletePerson, { id: "orphan" }, [...CLUB_A, "manager-b", ...TEAM_A1, "coach-a2", "coach-b1"]);
for (const id of ["player-a1", "member-a1", "tech-a1", "helper-a", "owner"]) {
    const { error, writes } = await as("owner", deletePerson, { id });
    check(`deletePerson: ${id} له سجلٌّ فلا يُحذف`, [error?.code, writes], ["PERSON_HAS_DEPENDENCIES", []]);
}
{
    const left = { Players: [{ id: "old", id_team: "b1", id_person: "orphan", deletedAt: new Date() }] };
    const attempt = async (who) => {
        server.load({ ...seed(), ...left });
        return (await server.ask(context(who), deletePerson, { id: "orphan" })).error?.code || "OK";
    };
    check("من كان في نادٍ آخر يحذفه ناديه أو السوبر أدمن",
        [await attempt("coach-a1"), await attempt("manager-a"), await attempt("manager-b"), await attempt("owner")], ["FORBIDDEN", "FORBIDDEN", "OK", "OK"]);
    server.load({ ...seed(), Assembly: [{ id: "as", id_club: A, card_number: seed().Person.find((row) => row.id === "orphan").card_number }] });
    const member = await server.ask(context("coach-a1"), deletePerson, { id: "orphan" });
    check("وعضو الجمعية العمومية لا يُحذف شخصه", [member.error?.code, member.writes], ["PERSON_HAS_DEPENDENCIES", []]);
}

const addImage = "mutation ($id: ID, $image: Upload) { addPersonImage(id: $id, image: $image) { url } }";
const photo = (id) => async () => ({ id, image: await server.upload("photo.png") });
await door("addPersonImage: لاعبٌ في فريق أ1", addImage, photo("player-a1"), [...CLUB_A, ...TEAM_A1]);
await door("addPersonImage: السوبر أدمن نفسه", addImage, photo("owner"), OWNER);
check("وصاحب الحساب صورته هو", (await as("lost-team", addImage, photo("lost-team"))).error, null);

// ══ الفرق ══
const createTeam = "mutation ($content: contentTeam!) { createTeam(content: $content) { id } }";
await door("createTeam: في نادي أ", createTeam, { content: { name: "فريقٌ جديد", id_club: A } }, CLUB_A);
const withAdmin = "mutation ($team: contentTeam!, $manager: contentTeamManager!) { createTeamWithAdmin(team: $team, manager: $manager) { id } }";
const newTeam = (id_club) => ({ team: { name: "فريقٌ جديد", id_club }, manager: { email: "new@x.test", password: "pw", person } });
await door("createTeamWithAdmin: في نادي أ", withAdmin, newTeam(A), CLUB_A);
await door("createTeamWithAdmin: في نادي ب", withAdmin, newTeam(B), ["owner", "manager-b"]);
check("وإن لم يُسمَّ النادي كتبه الخادم",
    written((await as("helper-a", withAdmin, newTeam(undefined))).writes, "Team.create")[0].id_club, A);

const updateTeam = "mutation ($id: ID!, $content: contentTeam!) { updateTeam(id: $id, content: $content) { status } }";
await door("updateTeam: بيانات فريق أ1", updateTeam, { id: "a1", content: { name: "اسمٌ جديد", phone: "9" } }, CLUB_A);
await door("updateTeam: إيقافه", updateTeam, { id: "a1", content: { account_status: false } }, CLUB_A);
await door("updateTeam: فتح إضافة لاعبيه", updateTeam, { id: "a1", content: { enableAddPlayer: true } }, CLUB_A);
await door("updateTeam: نقله إلى نادٍ آخر", updateTeam, { id: "a1", content: { id_club: B } }, OWNER);
check("وناديه نفسه في الطلب لا يُسقطه",
    (await as("manager-a", updateTeam, { id: "a1", content: { phone: "9", id_club: A } })).data?.updateTeam, { status: true });
await door("deleteTeam", "mutation ($id: ID!) { deleteTeam(id: $id) { status } }", { id: "a1" }, CLUB_A);

// ══ الدوري والمباريات ══
const createLeague = "mutation ($content: contentLeague!) { createLeague(content: $content) { id } }";
const league = { name: "دوري", adminEmail: "new@x.test", adminPassword: "pw" };
await door("createLeague: في نادي أ", createLeague, { content: { ...league, id_club: A } }, CLUB_A);
await door("createLeague: في نادي ب", createLeague, { content: { ...league, id_club: B } }, ["owner", "manager-b"]);
const updateLeague = "mutation ($id: ID!, $content: contentLeague!) { updateLeague(id: $id, content: $content) { status } }";
await door("updateLeague: دوري أ", updateLeague, { id: "la", content: { name: "اسم" } }, [...CLUB_A, "league-a"]);
await door("updateLeague: دخول مسؤوله", updateLeague, { id: "la", content: { name: "اسم", adminEmail: "x@x.test", adminPassword: "pw" } }, [...CLUB_A, "league-a"]);
await door("updateLeague: نقله إلى نادٍ آخر", updateLeague, { id: "la", content: { id_club: B } }, OWNER);
check("ومسؤول الدوري يحفظ نموذجه وفيه بريده كما هو",
    (await as("league-a", updateLeague, { id: "la", content: { name: "اسم", adminEmail: "league-a@x.test", adminPassword: "" } })).data?.updateLeague, { status: true });
await door("setLeagueAdmin", "mutation ($id: ID!) { setLeagueAdmin(idLeague: $id, email: \"x@x.test\", password: \"pw\") { id } }", { id: "la" }, CLUB_A);
await door("clearLeagueAdmin", "mutation ($id: ID!) { clearLeagueAdmin(idLeague: $id) { status } }", { id: "la" }, CLUB_A);
const createMatch = "mutation ($content: contentMatch!) { createMatch(content: $content) { id code } }";
await door("createMatch: في دوري أ", createMatch, { content: { id_league: "la", date: "2026-02-02", type: "groups" } }, [...CLUB_A, "league-a"]);
check("ومن ينشئها يأخذ رمزها ليسلّمه", (await as("league-a", createMatch, { content: { id_league: "la" } })).data.createMatch.code?.length, 8);

// ══ رمز المباراة: من أي طريقٍ جاءت المباراة ══
title("رمز المباراة");
{
    // كل حقلٍ في المخطط يعيد Match — فما يُضاف غداً يُكشف هنا إن لم يُسأل عنه أدناه.
    const returning = Object.values(server.schema.getTypeMap())
        .filter((type) => type.getFields && !type.name.startsWith("__"))
        .flatMap((type) => Object.values(type.getFields())
            .filter((field) => /^\[?Match!?\]?!?$/.test(String(field.type)))
            .map((field) => `${type.name}.${field.name}`)).sort();
    check("الحقول التي تعيد مباراة", returning, [
        "Home.Match", "League.matchs", "MatchCard.match", "MatchGroupByType.matches", "Mutation.createMatch",
        "ParticipatingPlayersMatch.id_match", "Query.getMatch", "ScorerMatch.match",
    ].sort());
    const { resolve = (row) => row.code } = server.schema.getType("Match").getFields().code;
    server.load(seed());
    for (const who of Object.keys(WHO)) {
        const reads = [];
        for (const row of server.rows("Match")) reads.push(await resolve(row, {}, context(who), {}));
        check(`${WHO[who]} يقرأ من الرموز`, reads, {
            owner: ["TESTCODE", "OTHERCOD"], "manager-a": ["TESTCODE", null], "helper-a": ["TESTCODE", null],
            "manager-b": [null, "OTHERCOD"], "league-a": ["TESTCODE", null], "league-b": [null, "OTHERCOD"],
        }[who] || [null, null]);
    }
    const queries = {
        getMatch: "{ getMatch(id: \"ma\") { id code } }",
        allLeaguesExternal: "{ allLeaguesExternal { id matchs { id code } } }",
        allLeagues: "{ allLeagues(idClub: \"club-a\") { id matchs { id code } } }",
        league: "{ league(id: \"la\") { id matchs { id code } } }",
        leagueFull: "{ leagueFull(id: \"la\") { id matchs { id code } } }",
        Home: "{ Home { League { id matchs { id code } } } }",
    };
    for (const [name, source] of Object.entries(queries)) {
        for (const who of ["anonymous", "portal", "store", "coach-a1", "manager-b", "official"]) {
            const { data, error } = await as(who, source);
            check(`${name}: لا رمز في جواب ${WHO[who]}`, /TESTCODE/i.test(JSON.stringify([data, error])), false);
        }
    }
    check("ومن بينها ما يعيد المباراة فعلاً بلا رمزها", (await as("anonymous", queries.allLeaguesExternal)).data
        .allLeaguesExternal.flatMap((row) => row.matchs), [{ id: "ma", code: null }, { id: "mb", code: null }]);

    // وبريد حساب المسؤول هو الرمز نفسه.
    const emails = "{ allUser { id email } user(id: \"u-official\") { id email } }";
    for (const who of Object.keys(WHO)) {
        const { data, error } = await as(who, emails);
        check(`بريد حساب المباراة ${["owner", "official"].includes(who) ? "يراه" : "لا يراه"} ${WHO[who]}`,
            /testcode/i.test(JSON.stringify([data, error])), ["owner", "official"].includes(who));
    }
    const others = (await as("store", emails)).data;
    check("وبريد غيره كما كان", others.allUser.find((user) => user.id === "u-coach-a1").email, "coach-a1@x.test");
}

// ══ الفعاليات ══
const updateEvent = "mutation ($id: ID!, $content: contentEvent!) { updateEvent(id: $id, content: $content) { status } }";
await door("updateEvent: فعالية فريق أ1", updateEvent, { id: "ev-a1", content: { name: "اسم", id_team: "a1" } }, [...CLUB_A, ...TEAM_A1]);
await door("updateEvent: ونقلها إلى نادٍ آخر", updateEvent, { id: "ev-a1", content: { name: "اسم", id_team: "b1" } }, OWNER);
await door("updateEvent: بلا اسم فريق", updateEvent, { id: "ev-a1", content: { name: "اسم" } }, [...CLUB_A, ...TEAM_A1]);
{
    const folder = path.join(server.root, "uploads", "events", "folder");
    fs.mkdirSync(folder, { recursive: true });
    const inside = path.join(folder, "one.PNG"), outside = path.join(server.root, "outside.txt"), sibling = path.join(server.root, "uploads", "events", "two.PNG");
    for (const file of [inside, outside, sibling]) fs.writeFileSync(file, "x");
    const { data } = await as("coach-a1", updateEvent, {
        id: "ev-a1", content: { deletedImages: ["../../../outside.txt", "../two.PNG", outside, "..", ".", "", "one.PNG", "missing.PNG"] },
    });
    check("تُحذف صورة الفعالية وحدها، وما خارج مجلدها باقٍ",
        [data?.updateEvent, fs.existsSync(inside), fs.existsSync(outside), fs.existsSync(sibling)], [{ status: true }, false, true, true]);
}

// ══ الرسوم والاستيراد والطلبات ══
const receipt = "mutation ($id: ID!) { submitPaymentReceipt(id: $id, reference_number: \"123456\", amount: 10) { status } }";
await door("submitPaymentReceipt: مطالبة فريق أ1", receipt, { id: "pay-a1" }, ["manager-a", "helper-a", ...TEAM_A1]);

const sheet = "mutation ($file: Upload!, $teamId: ID!) { uploadPlayersSheet(file: $file, teamId: $teamId) { created } }";
{
    const { default: xlsx } = await import("xlsx");
    const book = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(book, xlsx.utils.aoa_to_sheet([["الاسم", "الرقم المدني"], ["لاعبٌ من ملف جديد", "sheet-card"]]), "1");
    const bytes = xlsx.write(book, { type: "buffer", bookType: "xlsx" });
    await door("uploadPlayersSheet: إلى فريق أ1", sheet, async () => ({ teamId: "a1", file: await server.upload("players.xlsx", bytes) }), [...CLUB_A, ...TEAM_A1]);
}

const advance = "mutation ($id: ID!, $to: String!, $reason: String) { advanceRequestFlow(id: $id, to: $to, reason: $reason) { ok code } }";
await door("advanceRequestFlow: القبول المبدئي لطلب فريق أ2", advance, { id: "flow-a2", to: "club_processing" }, ["manager-a", "helper-a"]);
check("والفريق يسحب طلبه هو", (await as("coach-a2", advance, { id: "flow-a2", to: "cancelled" })).data.advanceRequestFlow, { ok: true, code: null });
{
    const see = async (who) => (await as(who, "{ requestFlow(entity_type: \"player\", entity_id: \"pl-a2\") { id side } }")).data?.requestFlow?.side || null;
    check("ومن يرى الطلب: ناديه وفريقه", [await see("manager-a"), await see("coach-a2"), await see("coach-a1"), await see("manager-b")], ["club", "team", null, null]);
}

// ══ الانتقال والإعارة ══
const createTransfer = "mutation ($content: contentTransfer!) { createTransfer(content: $content) { id status } }";
const move = (extra) => ({ content: { status: "waiting", type: "internal", id_player: "pl-a1", id_team_from: "a1", id_team_to: "a2", transition_type: "transition", ...extra } });
await door("createTransfer: لاعب أ1 إلى أ2", createTransfer, move(), [...CLUB_A, ...TEAM_A1]);
await door("createTransfer: إعارته إلى نادٍ آخر", createTransfer, move({ transition_type: "loan", id_team_to: "b1", date_start: "2026-01-01", date_end: "2026-02-01" }), [...CLUB_A, ...TEAM_A1]);
await door("createTransfer: عضو جهازٍ فني", createTransfer, move({ id_player: undefined, id_technical_apparatus: "te-a1", transition_type: "loan" }), [...CLUB_A, ...TEAM_A1]);
await door("createTransfer: لاعبٌ ليس في الفريق المذكور", createTransfer, move({ id_player: "pl-b1" }), []);
await door("createTransfer: بلا لاعب", createTransfer, move({ id_player: undefined }), []);
await door("createTransfer: نوعٌ غير معروف", createTransfer, move({ transition_type: "gift" }), []);
await door("createTransfer: «عودة» بلا إعارة", createTransfer, move({ transition_type: "returning" }), []);
await door("createTransfer: عودة لاعبٍ من إعارته القائمة", createTransfer,
    move({ id_player: "pl-b1", id_team_from: "b1", id_team_to: "a1", transition_type: "returning" }),
    [...CLUB_A, "manager-b", ...TEAM_A1, "coach-b1"]);

const decide = "mutation ($id: ID!, $content: contentTransfer!) { updateTransfer(id: $id, content: $content) { status } }";
const accept = (id, extra = {}) => ({ id, content: { status: "accepted", ...extra } });
const reject = (id) => ({ id, content: { status: "rejected", note: "سبب" } });
await door("updateTransfer: دور المُرسِل", decide, accept("tr-from"), CLUB_A);
await door("updateTransfer: رفضه", decide, reject("tr-from"), CLUB_A);
await door("updateTransfer: دور المستقبِل", decide, accept("tr-to", { id_team_to: "b1" }), ["owner", "manager-b"]);
await door("updateTransfer: إعارةٌ عند المستقبِل — يقبلها فريقه", decide, accept("loan-old"), ["owner", "manager-b", "coach-b1"]);
await door("updateTransfer: أو يرفضها", decide, reject("loan-old"), ["owner", "manager-b", "coach-b1"]);
await door("updateTransfer: إعارةٌ عند النادي المُرسِل — لا يقبل عنه الفريق", decide, accept("loan-new"), CLUB_A);
await door("updateTransfer: ولفريقها أن يرفضها", decide, reject("loan-new"), [...CLUB_A, "coach-b1"]);
await door("updateTransfer: طلبٌ حُسم لا يُفتح", decide, reject("tr-done"), OWNER);
{
    const fee = await as("coach-b1", decide, accept("loan-old", { fee: 500, id_team_to: "a2" }));
    check("الفريق المستقبِل لا يكتب رسوماً ولا يغيّر الفريق",
        [written(fee.writes, "RequestPayment.create"), written(fee.writes, "Transfer.update")[0].id_team_to], [[], "b1"]);
    const spoof = await as("manager-a", decide, { id: "tr-from", content: { status: "rejected", note: "سبب", id_player: "pl-b1" } });
    check("واللاعب من الطلب المخزّن لا مما أُرسل", spoof.writes.filter(([name]) => name === "Players.update").map(([, , ids]) => ids), [["pl-a1"]]);
    const renew = await as("coach-a1", decide, { id: "loan-live", content: { date_end: "2026-09-09" } });
    check("وطلبٌ بلا قرار لا يكتب شيئاً", [renew.data?.updateTransfer, renew.writes], [{ status: false }, []]);
    server.load({ ...seed(), Transfer: [{ ...seed().Transfer[1], id: "agreed", status: "waiting_payment" }] });
    const agreed = await server.ask(contextOf("u-manager-b"), decide, accept("agreed"));
    check("وما اتفق عليه الناديان في مسار الطلبات", agreed.error?.code, "TRANSFER_ON_ROAD");
}

// ══ الحساب الموقوف لا تبقى له جلسة ══
title("الحساب الموقوف");
{
    const { AuthMiddleware } = await import("../src/Middlewares/Auth.mjs");
    const { AuthToken } = await import("../src/Helpers/JWT.mjs");
    const session = async (id) => {
        const token = await AuthToken({ id });
        const req = { get: () => token, header: () => undefined };
        await new Promise((next) => AuthMiddleware(req, {}, next));
        return req.isAuth;
    };
    const refresh = async (id) => (await server.schema.getQueryType().getFields().refreshToken.resolve({}, {}, {
        refreshToken: (await AuthToken({ id })).split(" ")[1], appKey: undefined, res: { cookie: () => {} },
    }))?.token ? "جلسة" : null;
    server.load(seed());
    check("حساب المتجر المفعّل يعمل برمز دخوله وبرمز التجديد", [await session("u-store"), await refresh("u-store")], [true, "جلسة"]);
    server.row("User", "u-store").activation = false;
    check("وحين يُوقف لا يعمل بأيٍّ منهما", [await session("u-store"), await refresh("u-store")], [false, null]);
}

done();
