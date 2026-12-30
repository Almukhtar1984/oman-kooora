// تاريخ الميلاد في ملف اللاعبين (uploadPlayersSheet) — بملفات Excel حقيقية.
//
// الخلل: خانة التاريخ بتنسيق Excel القصير (m/d/yy) كانت تُقرأ من عرضها «3/25/08» يوماً/شهراً:
// ما يومه فوق 12 يُحفظ فارغاً، وما يومه 12 أو أقل يُقلب (2008-03-05 يصير 2008-05-03).
// هذا الاختبار لا يستورد شيئاً من الإصلاح: يشغَّل كما هو على main فيفشل.

import xlsx from "xlsx";
import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();

// ما أفسده الخلل من قبل: لاعبون في فريق أ1 وفي فريق ب1، وسجلّات عضويتهم.
const broken = () => ({
    Person: [
        { id: "p-empty", first_name: "فارغ", card_number: "71000001", date_birth: "" },
        { id: "p-swap", first_name: "مقلوب", card_number: "71000002", date_birth: "2008-05-03" },
        { id: "p-other", first_name: "مختلف", card_number: "71000003", date_birth: "2007-01-01" },
        { id: "p-b1", first_name: "فريق آخر", card_number: "71000004", date_birth: "" },
        { id: "p-same", first_name: "يومه شهره", card_number: "71000005", date_birth: "2008-04-04" },
        { id: "p-right", first_name: "صحيح", card_number: "71000006", date_birth: "2008-03-05" },
    ],
    Players: [
        { id: "pl-empty", id_team: "a1", id_person: "p-empty", status: "accepted" },
        { id: "pl-swap", id_team: "a1", id_person: "p-swap", status: "waiting" },
        { id: "pl-other", id_team: "a1", id_person: "p-other", status: "accepted" },
        { id: "pl-b1", id_team: "b1", id_person: "p-b1", status: "accepted" },
        { id: "pl-same", id_team: "a1", id_person: "p-same", status: "accepted" },
        { id: "pl-right", id_team: "a1", id_person: "p-right", status: "accepted" },
    ],
    Assembly: [
        { id: "as-swap-a", id_club: "club-a", card_number: "71000002", date_birth: "2008-05-03" },
        { id: "as-empty-a", id_club: "club-a", card_number: "71000001", date_birth: null },
        { id: "as-swap-b", id_club: "club-b", card_number: "71000002", date_birth: "2008-05-03" },
        { id: "as-other-a", id_club: "club-a", card_number: "71000003", date_birth: null },
        { id: "as-right-a", id_club: "club-a", card_number: "71000006", date_birth: "2008-03-05" },
    ],
});
const { as, check, title, done } = accessWorld(server, broken);

// خانة تاريخٍ كما يكتبها Excel: رقمٌ بتنسيق التاريخ القصير (numFmtId 14 = m/d/yy).
const SHORT_DATE = "m/d/yy";
const serial = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
const dateCell = (y, m, d) => ({ t: "n", v: serial(y, m, d), z: SHORT_DATE });

const HEADER = ["الاسم", "الرقم المدني", "تاريخ الميلاد", "رقم الهاتف"];
const ROWS = [
    ["لاعب جديد يومه فوق 12", "70000001", dateCell(2008, 3, 25), 99112233],
    ["لاعب جديد يومه 12 أو أقل", "70000002", dateCell(2008, 3, 5), 99112234],
    ["تاريخ مكتوب يوماً/شهراً", "70000003", "25/03/2008", 99112235],
    ["تاريخ مكتوب لا يُقرأ", "70000004", "غير معروف", 99112236],
    ["رقم مدني طويل", 123456789012, dateCell(2010, 11, 30), 96899112237],
    ["فارغ من قبل", "71000001", dateCell(2008, 3, 25), ""],
    ["مقلوب من قبل", "71000002", dateCell(2008, 3, 5), ""],
    ["تاريخه مختلف", "71000003", dateCell(2008, 6, 7), ""],
    ["في فريق آخر", "71000004", dateCell(2008, 3, 25), ""],
    ["يومه شهره", "71000005", dateCell(2008, 4, 4), ""],
];

const book = (rows, { date1904 = false } = {}) => {
    const sheet = xlsx.utils.aoa_to_sheet([HEADER, ...rows.map((row) => row.map((cell) => (cell && typeof cell === "object" ? null : cell)))]);
    rows.forEach((row, r) => row.forEach((cell, c) => {
        if (cell && typeof cell === "object") sheet[xlsx.utils.encode_cell({ r: r + 1, c })] = { ...cell };
    }));
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheet, "اللاعبون");
    if (date1904) wb.Workbook = { WBProps: { date1904: true } };
    return wb;
};
const bytes = (wb, bookType) => xlsx.write(wb, { type: "buffer", bookType });

const upload = "mutation ($file: Upload!, $teamId: ID!) { uploadPlayersSheet(file: $file, teamId: $teamId) { created duplicates failed total birthUnread birthUpdated } }";
const run = async (name, content) => as("manager-a", upload, async () => ({ teamId: "a1", file: await server.upload(name, content) }));
const personBy = (card) => server.rows("Person").find((row) => row.card_number === card);
const birthOf = (card) => personBy(card)?.date_birth ?? "∅";
const member = (id) => server.row("Assembly", id)?.date_birth ?? null;

// ——— xlsx ———
title("xlsx: خانة التاريخ من قيمتها");
{
    const content = bytes(book(ROWS), "xlsx");
    const { data, error } = await run("players.xlsx", content);
    check("الملف يُقبل", error, null);
    check("يومه فوق 12 لا يُحفظ فارغاً", birthOf("70000001"), "2008-03-25");
    check("ويومه 12 أو أقل لا يُقلب", birthOf("70000002"), "2008-03-05");
    check("والتاريخ المكتوب نصّاً يبقى يوماً/شهراً", birthOf("70000003"), "2008-03-25");
    check("وما لا يُقرأ يُحفظ فارغاً ويُعدّ في النتيجة", [birthOf("70000004"), data?.uploadPlayersSheet?.birthUnread], ["", 1]);

    // الرقم المدني والهاتف من قيمتي خانتيهما (2026-12-30): الرقم الطويل بأرقامه كلها.
    check("الرقم المدني الطويل من قيمة خانته", personBy("123456789012")?.card_number, "123456789012");
    check("والهاتف من قيمة خانته", personBy("70000001")?.phone, "99112233");

    title("xlsx: إعادة رفع الملف تصلح ما أفسده الخلل");
    check("لاعب الفريق بتاريخٍ فارغ يُملأ من الملف", birthOf("71000001"), "2008-03-25");
    check("وتاريخٌ هو تاريخ الملف مقلوب اليوم والشهر يُصحَّح", birthOf("71000002"), "2008-03-05");
    check("وتاريخٌ مختلف لا يُلمس", birthOf("71000003"), "2007-01-01");
    check("ولاعبٌ في فريقٍ آخر لا يُلمس أبداً", birthOf("71000004"), "");
    check("وما يومه شهره لا يتغيّر", birthOf("71000005"), "2008-04-04");
    check("ويُعدّ ما صُحّح، ولا يُضاف الموجودون ثانية", [data?.uploadPlayersSheet?.birthUpdated, data?.uploadPlayersSheet?.created, data?.uploadPlayersSheet?.duplicates], [2, 5, 5]);
    check("وسجل العضوية في نادي الفريق بالشرط نفسه",
        [member("as-swap-a"), member("as-empty-a")], ["2008-03-05", "2008-03-25"]);
    check("ولا يُلمس سجلّ عضويةٍ في نادٍ آخر، ولا سجلّ من لم يُصحَّح تاريخه",
        [member("as-swap-b"), member("as-other-a")], ["2008-05-03", null]);
}

// ——— xls ———
title("xls: الشيء نفسه");
{
    const { error } = await run("players.xls", bytes(book(ROWS), "biff8"));
    check("الملف يُقبل", error, null);
    check("التاريخان من قيمتيهما", [birthOf("70000001"), birthOf("70000002"), birthOf("70000003")], ["2008-03-25", "2008-03-05", "2008-03-25"]);
    check("والإصلاح بإعادة الرفع", [birthOf("71000001"), birthOf("71000002"), birthOf("71000004")], ["2008-03-25", "2008-03-05", ""]);
}

// ——— تقويم 1904 (ملفات Mac القديمة) ———
title("xlsx بتقويم 1904");
{
    const shift = 1462; // أيام 1900-01-01 → 1904-01-01 في عدّ Excel
    const rows1904 = ROWS.map((row) => row.map((cell) => (cell && typeof cell === "object" ? { ...cell, v: cell.v - shift } : cell)));
    const { error } = await run("players-1904.xlsx", bytes(book(rows1904, { date1904: true }), "xlsx"));
    check("الملف يُقبل", error, null);
    check("التاريخ بتقويم الملف", [birthOf("70000001"), birthOf("70000002")], ["2008-03-25", "2008-03-05"]);
}

// ——— CSV: نصٌّ كتبه صاحبه ———
title("csv: يبقى كما كان (يوماً/شهراً)");
{
    const csv = [HEADER.join(","), "س,70000001,25/03/2008,99112233", "ص,70000002,05/03/2008,99112234"].join("\n");
    // كما يصدّره Excel («CSV UTF-8»): بعلامة BOM، وبلاها يُقرأ العنوان العربي خطأً (على main كذلك).
    const { error } = await run("players.csv", Buffer.from(`\uFEFF${csv}`, "utf8"));
    check("الملف يُقبل", error, null);
    check("25/03/2008 و05/03/2008 يوماً/شهراً", [birthOf("70000001"), birthOf("70000002")], ["2008-03-25", "2008-03-05"]);
}

// ——— النصّ لا يصحّح تاريخاً مخزَّناً ———
// «3/5/2008» نصّاً يُقرأ يوماً/شهراً (3 مايو)، فإن كتبه صاحبه بالصيغة الأمريكية (5 مارس) قُرئ
// مقلوباً. فالمقلوب يُصحَّح من خانة تاريخٍ حقيقية وحدها، والنصّ يملأ الفارغ فقط.
title("النصّ لا يحلّ محلّ تاريخٍ صحيح");
const csvOf = (...rows) => Buffer.from(`\uFEFF${[HEADER.join(","), ...rows].join("\n")}`, "utf8");
for (const [label, written] of [["CSV فيه 3/5/08", "3/5/08"], ["CSV فيه 3/5/2008", "3/5/2008"]]) {
    const { data, error } = await run("players.csv", csvOf(`صحيح,71000006,${written},`));
    check(`${label}: التاريخ الصحيح 2008-03-05 يبقى`, [error, birthOf("71000006"), data?.uploadPlayersSheet?.birthUpdated], [null, "2008-03-05", 0]);
    check(`${label}: وسجل عضويته يبقى`, member("as-right-a"), "2008-03-05");
}
{
    const { error } = await run("players.xlsx", bytes(book([["صحيح", "71000006", "3/5/2008", ""]]), "xlsx"));
    check("xlsx فيه النصّ «3/5/2008»: التاريخ الصحيح يبقى", [error, birthOf("71000006"), member("as-right-a")], [null, "2008-03-05", "2008-03-05"]);
}
{
    const { error } = await run("players.xlsx", bytes(book([["صحيح", "71000006", dateCell(2008, 3, 5), ""]]), "xlsx"));
    check("xlsx بخانة تاريخ حقيقية: يبقى صحيحاً", [error, birthOf("71000006")], [null, "2008-03-05"]);
}
{
    const { data } = await run("players.csv", csvOf("مقلوب من قبل,71000002,05/03/2008,", "فارغ من قبل,71000001,25/03/2008,"));
    check("والنصّ لا يصحّح المقلوب أيضاً: يُترك لخانة تاريخٍ حقيقية", [birthOf("71000002"), member("as-swap-a")], ["2008-05-03", "2008-05-03"]);
    check("لكن ملء الفارغ من CSV باقٍ، ومعه سجل العضوية الفارغ", [birthOf("71000001"), member("as-empty-a"), data?.uploadPlayersSheet?.birthUpdated], ["2008-03-25", "2008-03-25", 1]);
}

done();
