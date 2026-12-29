// تاريخ الميلاد من نوافذ الإضافة والتعديل (2026-12-29): «Invalid Date» لا يُحفظ تاريخَ ميلاد.
//
// كانت النوافذ ترسل لتاريخٍ فارغ «Invalid Date» (dayjs(null).format())، فحُفظ في people.date_birth.
// يُعامَل الآن كما يعامل readPlayerSheet ما لا يُقرأ: في التعديل يبقى المحفوظ، وفي الإنشاء يُترك
// فارغاً، ولا يسقط الحفظ كله. والفارغ "" (العمود NOT NULL).
//
//   node tests/test-person-dates.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);

const server = await memoryServer();
const D = await load("src/Helpers/personDates.mjs");

const world = accessWorld(server, (rows) => ({
    Person: rows.Person.map((row) => (row.id === "helper-a" ? { ...row, date_birth: "1990-05-01" } : row.id === "member-a1" ? { ...row, date_birth: "15/03/2008" } : row)),
}));
const { check, title, done, as } = world;

title("1) القاعدة");
check("المكسور: «Invalid Date» وأخواته، وDate غير صالح — لا التواريخ", [
    D.isBrokenDate("Invalid Date"), D.isBrokenDate(" invalid date "), D.isBrokenDate("NaN-NaN-NaN"), D.isBrokenDate(new Date("x")),
    D.isBrokenDate("2001-02-03"), D.isBrokenDate("15/03/2008"), D.isBrokenDate("2008-25-03"), D.isBrokenDate(""), D.isBrokenDate(null),
], [true, true, true, true, false, false, false, false, false]);
check("التعديل: المكسور لا يُكتب، والفارغ \"\"، وغيرهما كما هو، وما لم يُرسل لا يُمسّ", [
    D.personPatchDates({ first_name: "س", date_birth: "Invalid Date" }), D.personPatchDates({ date_birth: null }),
    D.personPatchDates({ date_birth: "" }), D.personPatchDates({ date_birth: "15/03/2008" }), D.personPatchDates({ first_name: "س" }),
], [{ first_name: "س" }, { date_birth: "" }, { date_birth: "" }, { date_birth: "15/03/2008" }, { first_name: "س" }]);
check("والإنشاء: المكسور والفارغ \"\"", [
    D.personCreateDates({ date_birth: "Invalid Date" }).date_birth, D.personCreateDates({ date_birth: null }).date_birth,
    D.personCreateDates({ date_birth: "2001-02-03" }).date_birth,
], ["", "", "2001-02-03"]);

title("2) عبر النوافذ نفسها: لا يُسقط الحفظ كله");
const birthOf = (id) => server.row("Person", id)?.date_birth;
const UPDATE_CM = `mutation($id: ID!, $c: contentClubManagement!){ updateClubManagement(id: $id, idPerson: "helper-a", content: $c){ status } }`;
let r = await as("manager-a", UPDATE_CM, { id: "cm-helper-a", c: { user: { person: { first_name: "مشرف", date_birth: "Invalid Date" } } } });
check("إدارة النادي: «Invalid Date» لا يمحو تاريخ ميلادٍ محفوظ، وبقية الحقول تُحفظ", [r.error, birthOf("helper-a"), server.row("Person", "helper-a")?.first_name],
    [null, "1990-05-01", "مشرف"]);
r = await as("manager-a", UPDATE_CM, { id: "cm-helper-a", c: { user: { person: { date_birth: null } } } });
check("والفارغ الصريح يُحفظ فارغاً (العمود لا يقبل null)", [r.error, birthOf("helper-a")], [null, ""]);
r = await as("manager-a", UPDATE_CM, { id: "cm-helper-a", c: { user: { person: { date_birth: "1991-06-02" } } } });
check("والتاريخ يُحفظ", birthOf("helper-a"), "1991-06-02");

const UPDATE_MEMBER = `mutation($id: ID!, $c: contentMember!){ updateMember(id: $id, idPerson: "member-a1", content: $c){ status } }`;
r = await as("coach-a1", UPDATE_MEMBER, { id: "m-member-a1", c: { person: { phone: "90007777", date_birth: "Invalid Date" } } });
check("عضو مجلس الإدارة: تاريخٌ بصيغةٍ قديمة لا يمحوه «Invalid Date»", [r.error, birthOf("member-a1"), server.row("Person", "member-a1")?.phone],
    [null, "15/03/2008", "90007777"]);

done();
