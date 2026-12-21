// من يقرأ ماذا: البيانات الشخصية بالنطاق، والسجلّات الإدارية والمالية لأصحابها.
//
// العالم نفسه (support/accessWorld.mjs). البيانات الشخصية (@pii) يقرؤها من هي في نطاقه
// (Helpers/piiScope.mjs): الحساب الذي خارجه يراها كما يراها المجهول — الاسم بلا الرقم
// المدني والهاتف وصور البطاقة — ولا يُرفض طلبه. وقرار المالك (2026-12-21): في البحث
// خارج النادي يظهر الاسم والفريق وآخر أربعة أرقام من الرقم المدني.
//
//   node tests/test-reads-scope.mjs

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";
import { canReadPii } from "../src/Helpers/piiScope.mjs";

const server = await memoryServer();
const A = "club-a", B = "club-b";
const extra = () => ({
    // pl-q لاعبٌ في أ1 لا انتقال له ولا إخلاء: يراه فريقه وناديه ودوريّه ومباراته وحدهم.
    // وpl-a1 طرفٌ في انتقالات العالم المشترك، فيراه طرفاها أيضاً (أدناه).
    Person: [
        { id: "player-a1", first_name: "لاعب", card_number: "11112222", phone: "91000001", date_birth: "2001-01-01" },
        { id: "player-q", first_name: "هادئ", card_number: "55556666", phone: "91000009", date_birth: "2002-02-02" },
        ...["p-in", "p-out", "p-rel", "p-old", "p-staff", "manager-c"].map((id, i) => ({ id, first_name: id, card_number: `7700${i}`, phone: `9200${i}` })),
    ],
    Players: [
        { id: "pl-a1", id_team: "a1", id_person: "player-a1", status: "accepted", nationalID: "front.jpg" },
        { id: "pl-q", id_team: "a1", id_person: "player-q", status: "accepted", nationalID: "front.jpg" },
        { id: "pl-in", id_team: "b1", id_person: "p-in", status: "waiting_club" },     // قادمٌ إلى أ2، والطلب معلّق
        { id: "pl-out", id_team: "b1", id_person: "p-out", status: "accepted" },       // أعاره أ1 إلى ب1، والإعارة قائمة
        { id: "pl-rel", id_team: null, id_person: "p-rel", status: "accepted" },        // أخلى أ1 طرفه
        { id: "pl-old", id_team: "b1", id_person: "p-old", status: "accepted" },       // طلبٌ قديم مرفوض بلا نوادٍ مكتوبة
    ],
    TechnicalApparatus: [{ id: "te-mv", id_team: "b1", id_person: "p-staff", status: "waiting_club" }],
    Club: [{ id: "club-c", name: "نادي ج" }],
    Team: [{ id: "c1", id_club: "club-c", name: "فريق ج" }],
    ClubManagement: [{ id: "cm-manager-c", id_club: "club-c", id_person: "manager-c", role: "1" }],
    PlayerRelease: [
        { id: "rl-a1", id_player: "pl-a1", id_team: "a1", id_club: A, status: "waiting" }, { id: "rl-b1", id_player: "pl-b1", id_team: "b1", id_club: B, status: "waiting" },
        { id: "rl-out", id_player: "pl-rel", id_team: "a1", id_club: A, status: "accepted" },
    ],
    ParticipatingTeams: [{ id: "pt-a1", id_league: "la", id_team: "a1", status: "accepted" }, { id: "pt-b1", id_league: "la", id_team: "b1" }],
    ParticipatingPlayers: [{ id: "pp-a1", id_participating_team: "pt-a1", id_player: "pl-a1" }, { id: "pp-q", id_participating_team: "pt-a1", id_player: "pl-q" }],
    Match: [{ id: "ma", id_league: "la", id_user: "u-official", code: "TESTCODE", first_team: "pt-a1", second_team: "pt-b1" }],
    Assembly: [{ id: "as-a1", id_club: A, id_team: "a1", card_number: "33334444", first_name: "عضو", phone: "91000002", status: "accepted" }],
    Stadium: [{ id: "st-a1", id_team: "a1" }, { id: "st-own", id_user: "u-stadium" }],
    Reservations: [{ id: "rv-a1", id_stadium: "st-a1", name: "زائر", phone: "91000003" }, { id: "rv-own", id_stadium: "st-own", name: "زائر", phone: "91000004" }],
    Expense: [{ id: "ex-a1", id_club: A, id_team: "a1", value: 5 }, { id: "ex-club", id_club: A, value: 7 }],
    ActionLog: [{ id: "log-a", id_club: A, level: 2 }, { id: "log-b", id_club: B, level: 2 }],
    Request: [{ id: "rq-a1", id_player: "pl-a1", content: "ش", type: "complaint" }],
    Transfer: [
        { id: "tr-1", id_player: "pl-a1", transition_type: "transition", status: "waiting_club_from", id_club_from: A, id_club_to: A, id_team_from: "a1", id_team_to: "a2" },
        { id: "mv-in", id_player: "pl-in", transition_type: "transition", status: "waiting_club_to", id_club_from: B, id_club_to: A, id_team_from: "b1", id_team_to: "a2" },
        { id: "mv-out", id_player: "pl-out", transition_type: "loan", status: "accepted", id_club_from: A, id_club_to: B, id_team_from: "a1", id_team_to: "b1" },
        { id: "mv-old", id_player: "pl-old", transition_type: "transition", status: "rejected", id_team_from: "b1", id_team_to: "a2" },
        { id: "mv-staff", id_technical_apparatus: "te-mv", transition_type: "loan", status: "waiting", id_club_from: B, id_club_to: A, id_team_from: "b1", id_team_to: "a1", deletedAt: new Date() },
    ],
    Committee: [{ id: "co-a", id_club: A, name: "لجنة" }],
    User: [
        { id: "u-player", role: "8", id_person: "player-a1", email: "player@x.test", password: "h", activation: true },
        { id: "u-manager-c", role: "2", id_person: "manager-c", email: "manager-c@x.test", password: "h", activation: true },
    ],
});
const { WHO, context, contextOf, as, seed, CLUB_A, TEAM_A1, check, title, done } = accessWorld(server, extra);
const EVERYONE_SIGNED = Object.keys(WHO).filter((who) => !["anonymous", "portal"].includes(who));

/** ما يقرؤه كلٌّ من السائلين: يُقارن بالمتوقَّع لكلٍّ منهم. */
const reads = async (label, source, pick, expected) => {
    title(label);
    for (const who of Object.keys(WHO)) {
        const { data, error } = await as(who, source);
        const got = error ? `خطأ ${error.code}` : pick(data);
        const want = typeof expected === "function" ? expected(who) : expected[who] ?? expected.others;
        check(`${label}: ${WHO[who]}`, got, want);
    }
};

// ══ البيانات الشخصية ══
const PLAYER = "{ player(id: \"pl-q\") { nationalID person { first_name card_number phone card_last4 } } }";
const sees = new Set(["owner", ...CLUB_A, ...TEAM_A1, "league-a", "official"]);   // والبوّابة لصاحب pl-a1 لا pl-q
await reads("اللاعب: الرقم المدني والهاتف وصورة البطاقة", PLAYER,
    (data) => [data.player.person.first_name, data.player.person.card_number, data.player.person.phone, data.player.nationalID ? "front.jpg" : null],
    (who) => (sees.has(who) ? ["هادئ", "55556666", "91000009", "front.jpg"] : ["هادئ", null, null, null]));
await reads("اللاعب: آخر أربعة أرقام لكل حساب", PLAYER, (data) => data.player.person.card_last4,
    (who) => (EVERYONE_SIGNED.includes(who) ? "6666" : null));
{
    server.load(seed());
    const self = { isAuth: true, user: { id: "u-player", role: "8", id_person: "player-a1" }, req: { ip: "x", headers: {} } };
    check("وصاحب السجلّ بحسابه يرى نفسه", (await server.ask(self, PLAYER.replace("pl-q", "pl-a1"))).data.player.person.card_number, "11112222");
}
const pii = async (who, typeName, row) => {
    server.load(seed());
    return Boolean(await canReadPii(context(who), typeName, row));
};
title("عضو الجمعية وهاتف الحجز");
for (const who of Object.keys(WHO)) {
    check(`عضو جمعية نادي أ: ${WHO[who]}`, await pii(who, "Assembly", server.row("Assembly", "as-a1")), ["owner", ...CLUB_A, ...TEAM_A1].includes(who));
    check(`هاتف حجز ملعب فريق أ1: ${WHO[who]}`, await pii(who, "Reservations", server.row("Reservations", "rv-a1")), ["owner", ...CLUB_A, ...TEAM_A1].includes(who));
    check(`هاتف حجز ملعب المالك: ${WHO[who]}`, await pii(who, "Reservations", server.row("Reservations", "rv-own")), ["owner", "stadium"].includes(who));
}
check("وبريد مسؤول الدوري لنادي الدوري", [await pii("manager-a", "User", server.row("User", "u-league-a")), await pii("manager-b", "User", server.row("User", "u-league-a"))], [true, false]);
await reads("البحث عن شخص: خارج النادي الاسم وآخر أربعة أرقام",
    "{ searchPersons(query: \"هادئ\") { first_name card_number phone card_last4 } }",
    (data) => (data.searchPersons || []).map((row) => [row.first_name, row.card_number, row.phone, row.card_last4])[0] ?? null,
    (who) => (["owner", ...CLUB_A, ...TEAM_A1, "league-a", "official"].includes(who) ? ["هادئ", "55556666", "91000009", "6666"]
        : EVERYONE_SIGNED.includes(who) ? ["هادئ", null, null, "6666"] : "خطأ UNAUTHENTICATED"));

// ── أطراف الانتقال والإعارة وإخلاء الطرف (جداولها تعرض الهاتف والرقم وتبحث بهما) ──
{
    const callers = { ...Object.fromEntries(Object.keys(WHO).map((who) => [who, context(who)])), "club-c": contextOf("u-manager-c") };
    const readers = async (query) => {
        const seen = [];
        for (const [who, ctx] of Object.entries(callers)) {
            server.load(seed());
            const { data } = await server.ask(ctx, query);
            const row = Object.values(data || {})[0];
            if (row?.person?.card_number) seen.push(who);
        }
        return seen.sort();
    };
    const player = (id) => `{ player(id: "${id}") { person { card_number } } }`;
    const sorted = (list) => [...new Set(list)].sort();
    title("أطراف الانتقال والإعارة والإخلاء");
    check("لاعبٌ قادم إلى أ2 والطلب معلّق: ناديه وفريقه، والنادي المستقبِل وفريقه — لا نادٍ ثالث",
        await readers(player("pl-in")), sorted(["owner", ...CLUB_A, "coach-a2", "manager-b", "coach-b1"]));
    check("لاعبٌ أعاره أ1 إلى ب1: المستعير، والنادي المُعير وفريقه بعد خروجه",
        await readers(player("pl-out")), sorted(["owner", ...CLUB_A, ...TEAM_A1, "manager-b", "coach-b1"]));
    check("لاعبٌ أخلى أ1 طرفه: ناديه السابق وفريقه",
        await readers(player("pl-rel")), sorted(["owner", ...CLUB_A, ...TEAM_A1]));
    check("طلبٌ قديم مرفوض بلا نوادٍ مكتوبة: يُعرف الطرف من فريقه",
        await readers(player("pl-old")), sorted(["owner", ...CLUB_A, "coach-a2", "manager-b", "coach-b1"]));
    check("وعضو جهازٍ فني في إعارةٍ منتهية: طرفاها",
        await readers(`{ technicalApparatus(id: "te-mv") { person { card_number } } }`), sorted(["owner", ...CLUB_A, ...TEAM_A1, "manager-b", "coach-b1"]));
    check("والنادي الثالث لا يرى أحداً منهم", (await Promise.all(["pl-in", "pl-out", "pl-rel", "pl-old"].map(async (id) => {
        server.load(seed());
        return (await server.ask(callers["club-c"], player(id))).data?.player?.person?.card_number ?? null;
    }))), [null, null, null, null]);
    server.load(seed());
    check("ويرى لاعبيه هو", Boolean(await canReadPii(callers["club-c"], "Player", { id: "x", id_team: "c1" })), true);
}

// ══ السجلّات الإدارية والمالية ══
const size = (field) => (data) => {
    const value = data?.[field];
    return Array.isArray(value) ? value.length : value ? 1 : 0;
};
const only = (allowed, count = 1) => (who) => (who === "anonymous" || who === "portal" ? "خطأ UNAUTHENTICATED" : allowed.includes(who) ? count : 0);
await reads("allUser", "{ allUser { id } }", size("allUser"), (who) => (who === "anonymous" || who === "portal" ? "خطأ UNAUTHENTICATED" : who === "owner" ? 18 : "خطأ FORBIDDEN"));
await reads("user: حساب فريق أ1", "{ user(id: \"u-coach-a1\") { id } }", size("user"), only(["owner", ...CLUB_A, ...TEAM_A1]));
await reads("permission: صلاحيات فريق أ1", "{ permission(id: \"perm-coach-a1\") { id } }", size("permission"), only(["owner", ...CLUB_A, ...TEAM_A1]));
await reads("permission: صلاحيات مدير نادي ب", "{ permission(id: \"perm-manager-b\") { id } }", size("permission"), only(["owner", "manager-b"]));
await reads("clubManagement: مشرف نادي أ", "{ clubManagement(id: \"cm-helper-a\") { id } }", size("clubManagement"), only(["owner", ...CLUB_A]));
await reads("allClubManagement: نادي أ", "{ allClubManagement(idClub: \"club-a\") { id } }", size("allClubManagement"), (who) => only(["owner", ...CLUB_A], 2)(who));
await reads("ActionLog: سجلّ نادي أ", "{ ActionLog(id: \"log-a\") { id } }", size("ActionLog"), only(["owner", ...CLUB_A]));
await reads("allActionLogsClub: نادي ب", "{ allActionLogsClub(idClub: \"club-b\") { id } }", size("allActionLogsClub"), only(["owner", "manager-b"]));
await reads("expense: مصروف فريق أ1", "{ expense(id: \"ex-a1\") { id } }", size("expense"), only(["owner", ...CLUB_A, ...TEAM_A1]));
await reads("allExpensesClub: نادي أ", "{ allExpensesClub(idClub: \"club-a\") { id } }", size("allExpensesClub"), only(["owner", ...CLUB_A], 2));
await reads("allExpensesTeam: فريق أ1", "{ allExpensesTeam(idTeam: \"a1\") { id } }", size("allExpensesTeam"), only(["owner", ...CLUB_A, ...TEAM_A1]));
await reads("expenseSummary: بلا نادٍ ولا فريق", "{ expenseSummary { net } }", (data) => (data?.expenseSummary ? "ملخّص" : null),
    (who) => (who === "anonymous" || who === "portal" ? "خطأ UNAUTHENTICATED" : who === "owner" ? "ملخّص" : "خطأ FORBIDDEN"));
await reads("expenseSummary: فريق أ1", "{ expenseSummary(idTeam: \"a1\") { net } }", (data) => (data?.expenseSummary ? "ملخّص" : null),
    (who) => (who === "anonymous" || who === "portal" ? "خطأ UNAUTHENTICATED" : ["owner", ...CLUB_A, ...TEAM_A1].includes(who) ? "ملخّص" : "خطأ FORBIDDEN"));
await reads("memberAccountsTeam: فريق أ1", "{ memberAccountsTeam(idTeam: \"a1\") { totalPaid } }", size("memberAccountsTeam"), only(["owner", ...CLUB_A, ...TEAM_A1], 3));
await reads("playerPayments: لاعب أ1", "{ playerPayments(idPlayer: \"pl-a1\") { totalPaid } }", size("playerPayments"), only(["owner", ...CLUB_A, ...TEAM_A1]));
// حسابات أعضاء النادي كله: كانت تُعطى للفريق أيضاً (callerClubId يعيد له نادي فريقه).
await reads("clubMemberAccounts: حساب النادي وحده", "{ clubMemberAccounts { members teams { team } } }",
    (data) => (data?.clubMemberAccounts ? (data.clubMemberAccounts.teams.length ? "يرى" : "فارغ") : null),
    (who) => (who === "anonymous" || who === "portal" ? "خطأ UNAUTHENTICATED" : ["manager-a", "helper-a"].includes(who) ? "يرى" : "فارغ"));
await reads("request: شكوى لاعب أ1", "{ request(id: \"rq-a1\") { id } }", size("request"), only(["owner", ...CLUB_A, ...TEAM_A1]));
await reads("allRequests: شكاوى لاعب أ1", "{ allRequests(idPlayer: \"pl-a1\", type: \"complaint\") { id } }", size("allRequests"), only(["owner", ...CLUB_A, ...TEAM_A1]));
await reads("allRequestsTeam: فريق أ1", "{ allRequestsTeam(idTeam: \"a1\") { id } }", size("allRequestsTeam"), only(["owner", ...CLUB_A, ...TEAM_A1]));
await reads("transfer: انتقالٌ داخل نادي أ", "{ transfer(id: \"tr-1\") { id } }", size("transfer"), only(["owner", "manager-a", "helper-a", ...TEAM_A1, "coach-a2"]));
await reads("allTransferTeam: فريق أ1", "{ allTransferTeam(idTeam: \"a1\", transitionType: [\"transition\"]) { id } }", size("allTransferTeam"), only(["owner", ...CLUB_A, ...TEAM_A1], 4));
await reads("allPlayerReleases: بلا تسمية", "{ allPlayerReleases { id } }", size("allPlayerReleases"),
    (who) => (who === "anonymous" || who === "portal" ? "خطأ UNAUTHENTICATED" : who === "owner" ? 3
        : [...CLUB_A, ...TEAM_A1].includes(who) ? 2 : ["manager-b", "coach-b1"].includes(who) ? 1 : 0));
// ونادٍ آخر وفرقه يُرفضون صراحةً كما كانوا (FORBIDDEN_RELEASE)، ومن سواهم لا يجد شيئاً.
await reads("playerRelease: طلب فريق أ1", "{ playerRelease(id: \"rl-a1\") { id } }", size("playerRelease"),
    (who) => (["manager-b", "coach-b1"].includes(who) ? "خطأ FORBIDDEN_RELEASE" : only(["owner", ...CLUB_A, ...TEAM_A1])(who)));
await reads("allCommittees: لجان نادي أ", "{ allCommittees(idClub: \"club-a\") { id } }", size("allCommittees"), only(["owner", ...CLUB_A]));
await reads("committee", "{ committee(id: \"co-a\") { id } }", size("committee"), only(["owner", ...CLUB_A]));

done();
