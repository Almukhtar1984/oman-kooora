// «حدّد المنصب» (setMemberRole) على قواعد النطاق (Helpers/accessScope.mjs).
//
// كُتب يوم 2026-11-22 بفحوصٍ يدوية، قبل دفعات الأمان. الآن: السوبر أدمن، والنادي في فرق
// ناديه، والفريق في فريقه هو — وللفريق ما دام المنصب عامّاً («عضو»، «جهاز فني») ولو اعتُمد
// السجل: هذا بالضبط ما يُطلب منه. وتعديل المحدَّد بعده للنادي.
//
//   node tests/test-set-member-role.mjs

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const world = accessWorld(server, () => ({
    Members: [
        { id: "m-generic-a1", id_team: "a1", id_person: "member-a1", classification: "member", status: "accepted" },
        { id: "m-set-a1", id_team: "a1", id_person: "helper-a1", classification: "أمين السر", status: "accepted" },
        { id: "m-generic-b1", id_team: "b1", id_person: "member-b1", classification: "member", status: "accepted" },
    ],
    TechnicalApparatus: [
        { id: "te-generic-a1", id_team: "a1", id_person: "tech-a1", classification: "technical", status: "accepted" },
    ],
}));
const { as, check, title, door, done, CLUB_A, TEAM_A1 } = world;
const { moduleOfMutation } = await import("../src/Helpers/clubModules.mjs");

const SET = "mutation ($id: ID!, $type: String!, $c: String!) { setMemberRole(id: $id, type: $type, classification: $c) { status } }";
const role = (id, type, c) => [SET, { id, type, c }];

await door("setMemberRole: منصبٌ عامّ في فريق أ1 (عضو معتمد)", ...role("m-generic-a1", "member", "نائب الرئيس"), [...CLUB_A, ...TEAM_A1]);
await door("setMemberRole: صفةٌ عامّة في الجهاز الفني لفريق أ1", ...role("te-generic-a1", "technical", "مدرب"), [...CLUB_A, ...TEAM_A1]);
await door("setMemberRole: منصبٌ محدد في فريق أ1", ...role("m-set-a1", "member", "الرئيس"), CLUB_A);
await door("setMemberRole: فريق نادي ب", ...role("m-generic-b1", "member", "الرئيس"), ["owner", "manager-b", "coach-b1"]);

title("ما يُكتب، وما يُرفض بسببه");
let result = await as("coach-a1", ...role("m-generic-a1", "member", "نائب الرئيس"));
check("الفريق يحدّد منصب عضوه المعتمد ما دام عامّاً", [result.error, result.writes.map(([key, data]) => [key, data])],
    [null, [["Members.update", { classification: "نائب الرئيس" }]]]);
result = await as("coach-a1", ...role("m-set-a1", "member", "الرئيس"));
check("والمحدَّد يبقى للنادي", result.error?.code, "ROLE_ALREADY_SET");
result = await as("coach-a1", ...role("m-generic-b1", "member", "الرئيس"));
check("وعضو فريقٍ آخر خارج نطاقه", [result.error?.code, result.writes], ["FORBIDDEN", []]);
result = await as("manager-a", ...role("m-generic-a1", "member", ""));
check("وبلا منصب: DETAILS_REQUIRED", [result.error?.code, result.writes], ["DETAILS_REQUIRED", []]);
result = await as("manager-a", ...role("m-generic-a1", "player", "x"));
check("ونوعٌ غير معروف", result.error?.code, "INVALID_TYPE");
result = await as("manager-a", ...role("missing", "member", "الرئيس"));
check("وسجلٌّ لا وجود له", result.error?.code, "RECORD_NOT_FOUND");
check("وهو من قسم «الفرق» كالتصنيف: يُرفض لنادٍ أطفأه", moduleOfMutation("setMemberRole"), "teams");

title("«رئيس» يجعل صاحبه رأس الفريق — يعيّنه النادي");
// m-helper-a1 حسابٌ فرعي لفريق أ1 بلا منصب: كان يرفع نفسه «رئيساً» فيملك بريد حسابات
// الفريق وكلمات مرورها (isTeamHead).
for (const [who, id] of [["helper-a1", "m-helper-a1"], ["coach-a1", "m-generic-a1"]]) {
    for (const head of ["رئيس", "manager", " Manager "]) {
        result = await as(who, ...role(id, "member", head));
        check(`الفريق (${who}) لا يعيّن «${head.trim()}»`, [result.error?.code, result.writes], ["HEAD_IS_CLUBS", []]);
    }
}
result = await as("manager-a", ...role("m-generic-a1", "member", "رئيس"));
check("والنادي يعيّنه", [result.error, result.writes.length], [null, 1]);
result = await as("owner", ...role("m-generic-a1", "member", "رئيس"));
check("والسوبر أدمن كذلك", result.error, null);

done();
