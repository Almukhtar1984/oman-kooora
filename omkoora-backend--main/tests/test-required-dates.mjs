// تواريخ لا يقوم السجلّ بدونها (2026-12-29).
//
//   1) طلب الإعارة بتاريخَي بدايةٍ ونهاية، والنهاية بعد البداية: loanCleanup يعيد اللاعب حين تمضي
//      نهاية إعارته، وNULL لا يطابقه أبداً. والانتقال بلا تواريخ يمرّ كما هو.
//   2) تاريخ بداية العضوية للأعضاء والجهاز الفني (العمود NOT NULL): يُرفض قبل أي كتابة — لا بعد
//      حفظ الشخص فيُحفظ نصف التعديل.
//
//   node tests/test-required-dates.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);

const server = await memoryServer();
const L = await load("src/Helpers/loanDates.mjs");
const D = await load("src/Helpers/personDates.mjs");

const world = accessWorld(server, () => ({
    Members: [{ id: "m-x", id_team: "a1", id_person: "member-a1", membership_date: "2025-01-01", status: "accepted" }],
    TechnicalApparatus: [{ id: "te-a1", id_team: "a1", id_person: "tech-a1", membership_date: "2025-01-01", status: "accepted" }],
}));
const { check, title, done, as } = world;
const kinds = (writes) => writes.map(([name]) => name);

// ══ 1) الإعارة ══

title("1) طلب الإعارة بتاريخين");
check("القاعدة", [
    L.loanDatesProblem({}), L.loanDatesProblem({ date_start: "2026-01-01" }), L.loanDatesProblem({ date_start: "2026-01-01", date_end: "Invalid Date" }),
    L.loanDatesProblem({ date_start: "2026-02-01", date_end: "2026-01-01" }), L.loanDatesProblem({ date_start: "2026-01-01", date_end: "2026-01-01" }),
    L.loanDatesProblem({ date_start: "2026-01-01", date_end: "2026-02-30" }), L.loanDatesProblem({ date_start: "2026-01-01T00:00:00Z", date_end: "2026-06-30" }),
], [L.LOAN_DATES_MISSING, L.LOAN_DATES_MISSING, L.LOAN_DATES_MISSING, L.LOAN_DATES_ORDER, null, L.LOAN_DATES_MISSING, null]);

const CREATE = "mutation ($c: contentTransfer!) { createTransfer(content: $c) { id status } }";
const move = (over) => ({ c: { id_player: "pl-a1", id_team_from: "a1", id_team_to: "b1", transition_type: "loan", type: "external", ...over } });
let r = await as("manager-a", CREATE, move({}));
check("إعارةٌ بلا تاريخين: تُرفض برسالة نسخة الفريق ولا يُكتب شيء", [r.error?.code, r.error?.message, r.writes], ["LOAN_DATES_INVALID", "حدد تاريخ بداية ونهاية الإعارة", []]);
r = await as("coach-a1", CREATE, move({ date_start: "2026-03-01" }));
check("ولا بتاريخ بدايةٍ وحده", [r.error?.code, r.writes], ["LOAN_DATES_INVALID", []]);
r = await as("manager-a", CREATE, move({ date_start: "2026-03-01", date_end: "2026-02-01" }));
check("ولا بنهايةٍ قبل البداية", [r.error?.message, r.writes], ["تاريخ النهاية يجب أن يكون بعد تاريخ البداية", []]);
r = await as("manager-a", CREATE, move({ date_start: "2026-03-01", date_end: "2026-09-01" }));
const loan = server.rows("Transfer").find((row) => row.id === r.data?.createTransfer?.id);
check("والإعارة السليمة تمرّ بتاريخيها", [r.error, loan?.date_start, loan?.date_end], [null, "2026-03-01", "2026-09-01"]);
r = await as("manager-a", CREATE, move({ transition_type: "transition" }));
check("وطلب الانتقال بلا تواريخ يمرّ كما هو", [r.error, kinds(r.writes).includes("Transfer.create")], [null, true]);

// ══ 2) تاريخ بداية العضوية ══

title("2) تاريخ بداية العضوية للأعضاء والجهاز الفني");
check("القاعدة: مطلوبٌ في الإنشاء، ولا يُسأل في التعديل عمّا لم يُرسل", [
    D.membershipStartProblem({}, { creating: true }), D.membershipStartProblem({ membership_date: "2026-01-01" }, { creating: true }),
    D.membershipStartProblem({}), D.membershipStartProblem({ membership_date: "" }), D.membershipStartProblem({ membership_date: null }),
    D.membershipStartProblem({ membership_date: "Invalid Date" }), D.membershipStartProblem({ membership_date: "2026-01-01" }),
], [D.MEMBERSHIP_START_MISSING, null, null, D.MEMBERSHIP_START_MISSING, D.MEMBERSHIP_START_MISSING, D.MEMBERSHIP_START_MISSING, null]);

const person = { first_name: "جديد", card_number: "9100001", phone: "91000001" };
const CREATE_MEMBER = "mutation ($c: contentMember!) { createMember(content: $c) { id } }";
r = await as("coach-a1", CREATE_MEMBER, { c: { occupation: "عضو", id_team: "a1", person } });
check("إضافة عضوٍ بلا تاريخ بداية: رسالةٌ واضحة ولا يُكتب شخصٌ ولا عضو", [r.error?.code, r.error?.message, r.writes], ["MEMBERSHIP_DATE_REQUIRED", "اختر تاريخ بداية العضوية", []]);
r = await as("coach-a1", CREATE_MEMBER, { c: { occupation: "عضو", id_team: "a1", membership_date: "2026-01-01", person } });
check("وبه يُضاف", [r.error, kinds(r.writes).includes("Members.create")], [null, true]);

const UPDATE_MEMBER = "mutation ($c: contentMember!) { updateMember(id: \"m-x\", idPerson: \"member-a1\", content: $c) { status } }";
r = await as("manager-a", UPDATE_MEMBER, { c: { membership_date: "", person: { first_name: "تعديل" } } });
check("مسحه في التعديل: يُرفض قبل حفظ الشخص — لا نصف تعديل", [r.error?.code, r.writes, server.row("Person", "member-a1")?.first_name],
    ["MEMBERSHIP_DATE_REQUIRED", [], "member-a1"]);
r = await as("manager-a", UPDATE_MEMBER, { c: { person: { first_name: "تعديل" } } });
check("وتعديلٌ لا يرسله يمرّ ويبقى المحفوظ", [r.error, server.row("Person", "member-a1")?.first_name, server.row("Members", "m-x")?.membership_date],
    [null, "تعديل", "2025-01-01"]);

const UPDATE_ADMIN = "mutation ($c: contentAdminMember!) { updateAdminMember(id: \"m-x\", idPerson: \"member-a1\", content: $c) { status } }";
r = await as("manager-a", UPDATE_ADMIN, { c: { membership_date: "Invalid Date", user: { person: { first_name: "تعديل" } } } });
check("ومن نافذة مديري الفرق: «Invalid Date» يُرفض قبل أي كتابة", [r.error?.code, r.writes], ["MEMBERSHIP_DATE_REQUIRED", []]);

const CREATE_ADMIN = "mutation ($c: contentAdminMember!) { createAdminMember(content: $c) { id } }";
r = await as("manager-a", CREATE_ADMIN, { c: { occupation: "مدير الفريق", id_team: "a1", user: { email: "n@x.test", password: "pw", role: "3", person } } });
check("وإضافة مدير فريقٍ بلا تاريخ بداية", [r.error?.code, r.writes], ["MEMBERSHIP_DATE_REQUIRED", []]);

const CREATE_TECH = "mutation ($c: contentTechnicalApparatus!) { createTechnicalApparatus(content: $c) { id } }";
r = await as("coach-a1", CREATE_TECH, { c: { occupation: "مدرب", id_team: "a1", person } });
check("والجهاز الفني: الإضافة بلا تاريخ بداية", [r.error?.code, r.writes], ["MEMBERSHIP_DATE_REQUIRED", []]);
const UPDATE_TECH = "mutation ($c: contentTechnicalApparatus!) { updateTechnicalApparatus(id: \"te-a1\", idPerson: \"tech-a1\", content: $c) { status } }";
r = await as("manager-a", UPDATE_TECH, { c: { membership_date: null, person: { first_name: "تعديل" } } });
check("والتعديل بمسحه — قبل حفظ الشخص", [r.error?.code, r.writes, server.row("Person", "tech-a1")?.first_name], ["MEMBERSHIP_DATE_REQUIRED", [], "tech-a1"]);
r = await as("manager-a", UPDATE_TECH, { c: { membership_date: "2025-02-01", person: { first_name: "تعديل" } } });
check("وبتاريخٍ يمرّ", [r.error, server.row("Technical" + "Apparatus", "te-a1")?.membership_date], [null, "2025-02-01"]);

done();
