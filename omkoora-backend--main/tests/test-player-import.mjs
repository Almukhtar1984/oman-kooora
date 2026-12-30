// ملف اللاعبين (uploadPlayersSheet) بعد تحسينه (2026-12-30) — بملفات Excel وCSV حقيقية.
//
// المعاينة قبل الحفظ (والخطة نفسها تُكتب)، والكتابة معاملةٌ واحدة بعد قفل الفريق، والرقم المدني
// والهاتف من قيمتي خانتيهما موحَّدين، وتواريخ الميلاد غير المعقولة لا تُحفظ، والمكرّر بصفّه
// ومكانه، وسجلّ الاستيراد وملفّه الأصلي. وإعادة رفع الملف القديم تكمل التواريخ ولا تكرّر.
//
//   node tests/test-player-import.mjs

import fs from "node:fs";
import path from "node:path";
import xlsx from "xlsx";
import sequelize from "sequelize";
import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";
import { muscatDate } from "../src/Helpers/omanTime.mjs";

const server = await memoryServer();
const { purgeOldImportFiles } = await import("../src/Helpers/importLog.mjs");
const { birthVerdict, readCivil, readPhone, dateOrderEvidence, arabicDate, csvText } = await import("../src/Helpers/sheetImport.mjs");

// ما في القاعدة قبل الرفع: لاعبو فريق أ1 وفريق أ2 (النادي نفسه) وفريق ب1 (نادٍ آخر)،
// ومحذوف، وشخصٌ بلا صفة، ورقمٌ مخزَّن بأرقامٍ عربية ومسافة.
const extra = () => ({
    Person: [
        { id: "p-team", first_name: "في الفريق", card_number: "71000010", date_birth: "" },
        { id: "p-arabic", first_name: "مخزّن بالعربية", card_number: "٧١٠٠ ٠٠١١", date_birth: "" },
        { id: "p-club", first_name: "في أ2", card_number: "71000012", date_birth: "2008-01-01" },
        { id: "p-other", first_name: "في ب1", card_number: "71000013", date_birth: "2008-01-01" },
        { id: "p-deleted", first_name: "محذوف", card_number: "71000014", date_birth: "" },
        { id: "p-none", first_name: "بلا صفة", card_number: "71000015", date_birth: "" },
        { id: "p-name", first_name: "سالم", second_name: "خالد", third_name: "ناصر", tribe: "التجريبي", card_number: null, date_birth: "" },
    ],
    Players: [
        { id: "pl-team", id_team: "a1", id_person: "p-team", status: "accepted" },
        { id: "pl-arabic", id_team: "a1", id_person: "p-arabic", status: "accepted" },
        { id: "pl-club", id_team: "a2", id_person: "p-club", status: "accepted" },
        { id: "pl-other", id_team: "b1", id_person: "p-other", status: "accepted" },
        { id: "pl-deleted", id_team: "a1", id_person: "p-deleted", status: "accepted", deletedAt: new Date("2026-11-15") },
        { id: "pl-name", id_team: "a1", id_person: "p-name", status: "accepted" },
    ],
    Assembly: [
        { id: "as-team", id_club: "club-a", card_number: "71000010", date_birth: null },
        { id: "as-team-b", id_club: "club-b", card_number: "71000010", date_birth: null },
    ],
});
const { check, title, done, contextOf, as, WHO, CLUB_A, TEAM_A1, seed } = accessWorld(server, extra);

// ── الملفات ──
const SHORT_DATE = "m/d/yy";
const serial = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
const dateCell = (y, m, d) => ({ t: "n", v: serial(y, m, d), z: SHORT_DATE });
const HEADER = ["الاسم", "الرقم المدني", "تاريخ الميلاد", "رقم الهاتف"];
const sheetOf = (rows) => {
    const sheet = xlsx.utils.aoa_to_sheet([HEADER, ...rows.map((row) => row.map((cell) => (cell && typeof cell === "object" ? null : cell)))]);
    rows.forEach((row, r) => row.forEach((cell, c) => {
        if (cell && typeof cell === "object") sheet[xlsx.utils.encode_cell({ r: r + 1, c })] = { ...cell };
    }));
    return sheet;
};
const bookOf = (rows, { more = null } = {}) => {
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, sheetOf(rows), "اللاعبون");
    if (more) xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet(more), "ملاحظات");
    return xlsx.write(wb, { type: "buffer", bookType: "xlsx" });
};

const [ty] = muscatDate().split("-").map(Number);
const ROWS = [
    /*  2 */ ["لاعب جديد أول", 70000101, dateCell(2008, 3, 25), 99112233],
    /*  3 */ ["لاعب بأرقام عربية", "٧٠٠٠ ٠١٠٢", dateCell(2009, 1, 2), "٩٩١١ ٢٢٣٤"],
    /*  4 */ ["لاعب بحروف", "70A00103", "", ""],
    /*  5 */ ["لاعب رقمه قصير", "12345", "", "+968 9911-2235"],
    /*  6 */ ["لاعب مستقبلي", 70000105, dateCell(ty + 3, 1, 1), ""],
    /*  7 */ ["لاعب رضيع", 70000106, dateCell(ty - 1, 1, 1), ""],
    /*  8 */ ["لاعب معمر", 70000107, dateCell(1900, 1, 1), ""],
    /*  9 */ ["لاعب هجري", 70000108, "1430/05/10", ""],
    /* 10 */ ["لاعب سنته وحدها", 70000109, 2008, ""],
    /* 11 */ ["مكرر في الملف", "70000101", "", ""],
    /* 12 */ ["في هذا الفريق", "71000010", dateCell(2007, 6, 7), ""],
    /* 13 */ ["مخزن بأرقام عربية", "71000011", dateCell(2006, 2, 3), ""],
    /* 14 */ ["في فريق آخر", "71000012", "", ""],
    /* 15 */ ["في نادٍ آخر", "71000013", "", ""],
    /* 16 */ ["محذوف", "71000014", "", ""],
    /* 17 */ ["بلا صفة", "71000015", "", ""],
    /* 18 */ ["سالم خالد ناصر التجريبي", "", "", ""],
    /* 19 */ ["اسم بلا رقم", "", "", ""],
    /* 20 */ ["اسم بلا رقم", "", "", ""],
    /* 21 */ ["", "70000120", "", ""],
    /* 22 */ ["عبدالرحمنالطويلجداجداجداجدا التجريبي", "70000121", "", ""],
    /* 23 */ ["لاعب هاتفه نص", "70000122", "", "9911 أب"],
];
const FILE = bookOf(ROWS, { more: [["ملاحظة"], ["هذه الورقة لا تُقرأ"]] });

const FIELDS = `dryRun created toCreate duplicates rejected warnings total birthUpdated membersBirthUpdated birthUnread tooLong importId
    sheetName notices dateOrderNeeded dateOrderQuestion dateOrder sample { line name civil birth birthNote phone } issues { line name kind message } issuesTotal`;
const upload = `mutation ($file: Upload!, $teamId: ID!, $dryRun: Boolean, $dateOrder: String) {
    uploadPlayersSheet(file: $file, teamId: $teamId, dryRun: $dryRun, dateOrder: $dateOrder) { ${FIELDS} } }`;
const send = async (who, content, { name = "players.xlsx", teamId = "a1", dryRun = false, dateOrder = null } = {}) =>
    server.ask(contextOf(`u-${who}`), upload, { teamId, dryRun, dateOrder, file: await server.upload(name, content) });
const issueAt = (result, line) => result?.issues?.filter((issue) => issue.line === line).map((issue) => `${issue.kind}: ${issue.message}`) || [];
const personBy = (card) => server.rows("Person").find((row) => row.card_number === card);
const privateDir = process.env.PRIVATE_FILES_DIR;
const privateFiles = () => (fs.existsSync(privateDir) ? fs.readdirSync(privateDir).filter((name) => name.startsWith("import-")) : []);

// ══ القواعد ══
title("الرقم المدني والهاتف والتاريخ: القواعد");
check("أرقام عربية ومسافات وفواصل تُوحَّد", [readCivil("٧١٠٠ ٠٠١١").key, readCivil("7100-0011").key, readCivil("7,100,0011").key, readCivil("\u200f71000011\u200e").key],
    ["71000011", "71000011", "71000011", "71000011"]);
check("وفيه حروف: يُرفض", Boolean(readCivil("70A00103").reject), true);
check("وطولٌ غير معتاد: تنبيهٌ لا رفض", [readCivil("12345").reject, Boolean(readCivil("12345").warning), readCivil("123456789012").reject, Boolean(readCivil("123456789012").warning), readCivil("71000011").warning],
    [null, true, null, true, null]);
check("الهاتف موحَّداً، ونصٌّ بلا رقم ليس هاتفاً", [readPhone("٩٩١١ ٢٢٣٤").value, readPhone("+968 9911-2235").value, readPhone("متوفي").value, readPhone("متوفي").warning],
    ["99112234", "+96899112235", null, null]);
check("وهاتفٌ فيه حروف أو أطول من خانته: لا يُحفظ ويُنبَّه", [readPhone("9911 أب").value, Boolean(readPhone("9911 أب").warning), readPhone("1234567890123456").value],
    [null, true, null]);
const today = "2026-12-30";
check("تاريخٌ في المستقبل لا يُحفظ", [birthVerdict("2027-01-01", { today }).birth, /المستقبل/.test(birthVerdict("2027-01-01", { today }).warning)], [null, true]);
check("وعمرٌ أقل من 3 أو أكثر من 100 لا يُحفظ", [birthVerdict("2025-01-01", { today }).birth, birthVerdict("1925-01-01", { today }).birth, birthVerdict("2023-12-30", { today }).birth, birthVerdict("1926-12-30", { today }).birth],
    [null, null, "2023-12-30", "1926-12-30"]);
check("وسنة 1430 تُقال هجرية", /هجرية/.test(birthVerdict("1430-05-10", { today }).warning), true);
check("الشهر باسمه", arabicDate("2008-03-25"), "25 مارس 2008");
check("تواريخ شهر/يوم تُكتشف، ويوم/شهر لا تُسأل",
    [dateOrderEvidence(["3/25/2008", "1/2/2008"]).needed, dateOrderEvidence(["25/3/2008", "1/2/2008"]).needed, dateOrderEvidence(["2008-03-25"]).needed], [true, false, false]);

// ══ المعاينة ══
title("المعاينة: لا تكتب شيئاً، وتقول كل صفٍّ برقمه وسببه");
server.load(seed());
const preview = await send("manager-a", FILE, { dryRun: true });
const p = preview.data?.uploadPlayersSheet;
check("تمرّ بلا خطأ ولا كتابة", [preview.error, preview.writes, privateFiles().length], [null, [], 0]);
check("سيُضاف 10، ومكرّر 9، ومرفوض 3", [p?.toCreate, p?.created, p?.duplicates, p?.rejected, p?.total], [10, 0, 9, 3, 22]);
check("أول الصفوف كما قرأها النظام — التاريخ باسم الشهر", p?.sample?.slice(0, 2), [
    { line: 2, name: "لاعب جديد أول", civil: "70000101", birth: "25 مارس 2008", birthNote: null, phone: "99112233" },
    { line: 3, name: "لاعب بأرقام عربية", civil: "70000102", birth: "2 يناير 2009", birthNote: null, phone: "99112234" },
]);
check("الورقة الأخرى ذات البيانات يُنبَّه إليها", [p?.sheetName, p?.notices?.length, /«ملاحظات»/.test(p?.notices?.[0] || "")], ["اللاعبون", 1, true]);
check("رقمٌ فيه حروف: مرفوضٌ بصفّه وسببه", issueAt(p, 4).length === 1 && /^rejected: الرقم المدني «70A00103» فيه حروف/.test(issueAt(p, 4)[0]), true);
check("طولٌ غير معتاد: تنبيه، ويُضاف", /^warning: الرقم المدني 12345 من 5 أرقام/.test(issueAt(p, 5)[0] || ""), true);
check("تاريخٌ في المستقبل، ورضيع، ومعمّر، وهجري: تنبيه", [6, 7, 8, 9].map((line) => /^warning: .*لم يُحفظ التاريخ/.test(issueAt(p, line)[0] || "")), [true, true, true, true]);
check("وسنةٌ وحدها: تبقى 1 يناير مع تنبيه", issueAt(p, 10), ["warning: سنة الميلاد وحدها في الملف — حُفظت 1 يناير 2008"]);
check("مكرّر في الملف نفسه", issueAt(p, 11), ["duplicate: الرقم المدني مكرّر في الملف مع الصف 2"]);
check("في هذا الفريق — ويُكمَل تاريخه", issueAt(p, 12), ["duplicate: مسجّل في هذا الفريق — يُكمَل تاريخ ميلاده 7 يونيو 2007"]);
check("والمخزَّن بأرقامٍ عربية يُكتشف بعد التوحيد", issueAt(p, 13), ["duplicate: مسجّل في هذا الفريق — يُكمَل تاريخ ميلاده 3 فبراير 2006"]);
check("في فريقٍ آخر من النادي باسمه", issueAt(p, 14), ["duplicate: مسجّل في فريق «الثاني» من النادي"]);
check("في نادٍ آخر — دون تسمية النادي", issueAt(p, 15), ["duplicate: مسجّل في نادٍ آخر"]);
check("محذوفٌ من هذا الفريق", issueAt(p, 16), ["duplicate: لاعبٌ محذوف سابقاً من هذا الفريق — لم يُضف من جديد"]);
check("شخصٌ بلا صفة", issueAt(p, 17), ["duplicate: الرقم المدني مسجّل في المنصة لشخصٍ ليس لاعباً في أي فريق — لم يُضف"]);
check("بالاسم في هذا الفريق، ولا رقم في الصف", issueAt(p, 18), ["duplicate: مسجّل في هذا الفريق بالاسم نفسه (لا رقم مدني في الصف)"]);
check("الاسم نفسه مرتين في الملف بلا رقم", [issueAt(p, 19), issueAt(p, 20)], [[], ["duplicate: الاسم نفسه في الصف 19، ولا رقم مدني يميّزه"]]);
check("صفٌّ بلا اسم، واسمٌ أطول من خانته", [issueAt(p, 21), /^rejected: «الاسم الأول» في الملف/.test(issueAt(p, 22)[0] || "")], [["rejected: لا اسم في الصف"], true]);
check("هاتفٌ لا يُقرأ: تنبيه", issueAt(p, 23), ["warning: رقم الهاتف «9911 أب» لم يُقرأ — تُرك فارغاً"]);
check("وسيُكمَل تاريخا لاعبَين في الفريق", p?.birthUpdated, 2);

// ══ الكتابة ══
title("الكتابة: الخطة نفسها، في معاملةٍ واحدة، وسجلّ الاستيراد وملفّه");
const written = await send("manager-a", FILE);
const w = written.data?.uploadPlayersSheet;
check("تمرّ، وأُضيف ما قالته المعاينة", [written.error, w?.dryRun, w?.created, w?.toCreate, w?.duplicates, w?.rejected], [null, false, 10, 10, 9, 3]);
check("والصفوف وأسبابها هي التي عُرضت", JSON.stringify(w?.issues), JSON.stringify(p?.issues));
check("الرقم المدني والهاتف موحَّدان", [personBy("70000102")?.phone, personBy("12345")?.phone, personBy("70000101")?.phone], ["99112234", "+96899112235", "99112233"]);
check("والتاريخ غير المعقول لا يُحفظ، والسنة وحدها 1 يناير",
    ["70000105", "70000106", "70000107", "70000108", "70000109", "70000101"].map((card) => personBy(card)?.date_birth),
    ["", "", "", "", "2008-01-01", "2008-03-25"]);
check("ولا يُضاف المرفوض ولا المكرّر", [personBy("70A00103"), personBy("70000120"), server.rows("Person").filter((row) => row.card_number === "70000101").length], [undefined, undefined, 1]);
check("تاريخ لاعب الفريق وسجل عضويته في ناديه يُكمَلان — لا في نادٍ آخر",
    [server.row("Person", "p-team").date_birth, server.row("Assembly", "as-team").date_birth, server.row("Assembly", "as-team-b").date_birth],
    ["2007-06-07", "2007-06-07", null]);
check("والمخزَّن بأرقامٍ عربية يُكمَل ولا يُكرَّر", [server.row("Person", "p-arabic").date_birth, server.rows("Person").filter((row) => row.card_number === "71000011").length], ["2006-02-03", 0]);
check("والآخرون لا يُلمسون", [server.row("Person", "p-other").date_birth, server.row("Person", "p-club").date_birth], ["2008-01-01", "2008-01-01"]);
{
    const [log] = server.rows("SheetImport");
    check("سجلّ الاستيراد: النوع والنادي والفريق والمستخدم واسم الملف والأعداد",
        [server.rows("SheetImport").length, log?.kind, log?.id_club, log?.id_team, log?.id_user, log?.file_name, log?.created, log?.duplicates, log?.rejected, log?.updated, w?.importId === log?.id],
        [1, "players", "club-a", "a1", "u-manager-a", "players.xlsx", 10, 9, 3, 2, true]);
    const stored = path.join(privateDir, log?.stored_file || "∅");
    check("والملف الأصلي في المجلد الخاص كما رُفع، لصاحبه وحده (0600)",
        [fs.existsSync(stored), fs.existsSync(stored) && Buffer.compare(fs.readFileSync(stored), FILE) === 0, fs.existsSync(stored) && (fs.statSync(stored).mode & 0o777)],
        [true, true, 0o600]);
    const entries = server.rows("SheetImportEntry");
    const players = entries.filter((e) => e.entity_type === "player");
    check("وكلّ لاعبٍ مربوطٌ بالاستيراد الذي أدخله، بصفّه",
        [players.length, players.every((e) => e.id_import === log.id && e.action === "created"), players.map((e) => e.line).slice(0, 3),
            players.every((e) => server.row("Players", e.entity_id)?.id_team === "a1")],
        [10, true, [2, 3, 5], true]);
    check("وما حُدّث يُكتب ومعه ما كان قبله",
        entries.filter((e) => e.action === "updated").map((e) => [e.entity_type, e.entity_id, JSON.parse(e.changes)]),
        [["person", "p-team", { date_birth: ["", "2007-06-07"] }], ["member", "as-team", { date_birth: ["", "2007-06-07"] }],
            ["person", "p-arabic", { date_birth: ["", "2006-02-03"] }]]);
    const flows = server.rows("RequestFlow").filter((flow) => players.some((e) => e.entity_id === flow.entity_id));
    check("استيراد النادي: مقبولون مباشرة، معفَون، بطلبٍ معتمد",
        [flows.length, flows.every((flow) => flow.stage === "approved" && flow.fee_waived), players.every((e) => server.row("Players", e.entity_id)?.status === "accepted")],
        [10, true, true]);
}

title("إعادة رفع الملف نفسه: لا تكرّر شيئاً");
{
    const again = (await send("manager-a", FILE)).data?.uploadPlayersSheet;
    check("لا لاعب جديد، والذين أُضيفوا يُرون في هذا الفريق", [again?.created, again?.birthUpdated, issueAt(again, 2)], [0, 0, ["duplicate: مسجّل في هذا الفريق"]]);
    check("واسمٌ بلا رقم أُضيف من قبل لا يُضاف ثانية", issueAt(again, 19), ["duplicate: مسجّل في هذا الفريق بالاسم نفسه (لا رقم مدني في الصف)"]);
}

// ══ الفريق يستورد ══
title("استيراد الفريق: طلباتٌ على الطريق");
{
    server.load(seed());
    const team = await send("coach-a1", bookOf([["لاعب من الفريق", 70000201, "", ""]]));
    const player = server.rows("Players").find((row) => row.id_person === personBy("70000201")?.id);
    const flow = server.rows("RequestFlow").find((row) => row.entity_id === player?.id);
    check("بانتظار النادي، بطلبٍ مقدَّم غير معفى", [team.error, player?.status, flow?.stage, Boolean(flow?.fee_waived)], [null, "waiting", "submitted", false]);
}

// ══ الملف كله أو لا شيء ══
title("فشلٌ في منتصف الكتابة: لا يُكتب شيء، ويُمحى الملف المحفوظ");
{
    server.load(seed());
    const { Players } = server.models;
    const real = Players.create;
    let calls = 0;
    Players.create = async (...args) => {
        if (++calls === 3) throw new sequelize.DatabaseError(Object.assign(new Error("boom"), { sql: "INSERT" }));
        return real(...args);
    };
    const before = privateFiles().length;
    const failed = await send("manager-a", FILE);
    Players.create = real;
    check("خطأٌ عربي، ولا شخص ولا لاعب ولا طلب ولا سجلّ", [
        failed.error?.code, failed.error?.message,
        server.rows("Person").length, server.rows("Players").length, server.rows("RequestFlow").length, server.rows("SheetImport").length, server.rows("SheetImportEntry").length,
        server.row("Person", "p-team").date_birth,
    ], ["PLAYERS_SHEET_FAILED", "تعذّر حفظ الملف — لم يُضف أي لاعب، حاول مرة أخرى",
        seed().Person.length, seed().Players.length, seed().RequestFlow.length, 0, 0, ""]);
    check("والملف الذي حُفظ قبل المعاملة يُمحى", privateFiles().length, before);
}

// ══ القفل ══
title("ضغطتان على «تأكيد» معاً: استيرادٌ واحد");
{
    server.load(seed());
    const [one, two] = await Promise.all([send("manager-a", FILE), send("manager-a", FILE)]);
    const created = [one.data?.uploadPlayersSheet?.created, two.data?.uploadPlayersSheet?.created].sort();
    check("الثاني ينتظر الأول ثم يرى ما كتبه مكرّراً", [one.error, two.error, created, server.rows("Person").filter((row) => row.card_number === "70000101").length],
        [null, null, [0, 10], 1]);
}

// ══ ترتيب التاريخ ══
title("تواريخ مكتوبة شهراً/يوماً: يُسأل المستخدم ولا يُخمَّن");
{
    const texts = bookOf([["شهر أولاً", 70000301, "3/25/2008", ""], ["غامض", 70000302, "3/5/2008", ""]]);
    server.load(seed());
    const asked = (await send("manager-a", texts, { dryRun: true })).data?.uploadPlayersSheet;
    check("المعاينة تسأل، وتذكر المثال", [asked?.dateOrderNeeded, /«3\/25\/2008»/.test(asked?.dateOrderQuestion || ""), asked?.dateOrder], [true, true, null]);
    const refused = await send("manager-a", texts);
    check("والكتابة بلا ترتيبٍ مختار تُرفض ولا تكتب شيئاً", [refused.error?.code, refused.writes, privateFiles().length >= 0], ["DATE_ORDER_REQUIRED", [], true]);
    const monthFirst = (await send("manager-a", texts, { dryRun: true, dateOrder: "mdy" })).data?.uploadPlayersSheet;
    check("شهر/يوم: المعاينة تقرؤها كما اختار", monthFirst?.sample?.map((row) => row.birth), ["25 مارس 2008", "5 مارس 2008"]);
    const done1 = await send("manager-a", texts, { dateOrder: "mdy" });
    check("وتُكتب كذلك، ويُحفظ الترتيب في السجلّ",
        [done1.error, personBy("70000301")?.date_birth, personBy("70000302")?.date_birth, server.rows("SheetImport").at(-1)?.date_order], [null, "2008-03-25", "2008-03-05", "mdy"]);
    server.load(seed());
    await send("manager-a", texts, { dateOrder: "dmy" });
    check("ويوم/شهر: «3/25/2008» لا يُقرأ، و«3/5/2008» 3 مايو", [personBy("70000301")?.date_birth, personBy("70000302")?.date_birth], ["", "2008-05-03"]);
    const bad = await send("manager-a", texts, { dateOrder: "ymd" });
    check("وترتيبٌ غير معروف يُرفض", [bad.error?.code, bad.writes], ["BAD_DATE_ORDER", []]);
}

// ══ CSV ══
title("CSV: UTF-8 بلا BOM، وwindows-1256، وما لا يُقرأ");
{
    // ترميز windows-1256 من فكّه نفسه: كل بايتٍ فوق 0x7F وحرفه. (ولا أرقام عربية فيه: Excel يكتبها لاتينية.)
    const cp1256 = new Map();
    const decoder = new TextDecoder("windows-1256");
    for (let byte = 0x80; byte <= 0xff; byte++) cp1256.set(decoder.decode(Uint8Array.of(byte)), byte);
    const encode1256 = (text) => Buffer.from([...text].map((ch) => (ch.charCodeAt(0) < 0x80 ? ch.charCodeAt(0) : cp1256.get(ch))));
    const csv = [HEADER.join(","), "لاعب من CSV,70000401,25/03/2008,99112233", "لاعب ثانٍ,70000402,05/03/2008,"].join("\r\n");

    server.load(seed());
    const ansi = await send("manager-a", encode1256(csv), { name: "players.csv" });
    check("windows-1256: الأسماء العربية والتواريخ صحيحة",
        [ansi.error, personBy("70000401")?.first_name, personBy("70000401")?.date_birth, personBy("70000402")?.date_birth], [null, "لاعب", "2008-03-25", "2008-03-05"]);
    check("ويُعرف ترميزه", csvText(encode1256(csv)).encoding, "windows-1256");

    server.load(seed());
    const plain = await send("manager-a", Buffer.from(csv, "utf8"), { name: "players.csv" });
    check("UTF-8 بلا BOM: يُقرأ العنوان العربي (كان يُرفض)", [plain.error, plain.data?.uploadPlayersSheet?.created], [null, 2]);

    server.load(seed());
    const garbage = await send("manager-a", Buffer.from([0x80, 0x82, 0x84, 0x2c, 0x61, 0x0a, 0x85, 0x89]), { name: "players.csv" });
    check("وما لا حرف عربياً فيه بأيّ ترميز: رسالةٌ واضحة ولا كتابة", [garbage.error?.code, /CSV UTF-8/.test(garbage.error?.message || ""), garbage.writes], ["PLAYERS_SHEET_UNREADABLE", true, []]);
}

// ══ إعادة رفع الملف القديم ══
// ثلاثة أندية ستعيد رفع ملفاتها لتملأ 7,256 تاريخاً فارغاً: لا يتكرّر لاعب، ويُكمل الفارغ، ويُصحَّح
// المقلوب من خانة تاريخٍ حقيقية، ولا يُلمس الصحيح — وإعادتها مرّةً ثانية لا تغيّر شيئاً.
title("إعادة رفع الملف القديم: تملأ التواريخ الفارغة ولا تكرّر اللاعبين");
{
    const OLD = () => ({
        Person: [
            { id: "o-1", first_name: "قديم", second_name: "أول", card_number: "72000001", date_birth: "" },
            { id: "o-2", first_name: "قديم", second_name: "مقلوب", card_number: "72000002", date_birth: "2008-05-03" },
            { id: "o-3", first_name: "قديم", second_name: "صحيح", card_number: "72000003", date_birth: "2009-09-09" },
            { id: "o-4", first_name: "قديم", second_name: "مخزّن بالعربية", card_number: "٧٢٠٠٠٠٠٤", date_birth: "" },
            { id: "o-5", first_name: "قديم", second_name: "بلا رقم", tribe: "التجريبي", card_number: null, date_birth: "" },
        ],
        Players: ["o-1", "o-2", "o-3", "o-4", "o-5"].map((id) => ({ id: `pl-${id}`, id_team: "a1", id_person: id, status: "accepted" })),
    });
    const world = seed();
    server.load({ ...world, Person: [...world.Person, ...OLD().Person], Players: [...world.Players, ...OLD().Players] });
    const people = server.rows("Person").length, players = server.rows("Players").length;
    const oldFile = bookOf([
        ["قديم أول", 72000001, dateCell(2008, 3, 25), ""],
        ["قديم مقلوب", 72000002, dateCell(2008, 3, 5), ""],
        ["قديم صحيح", 72000003, dateCell(2009, 1, 1), ""],
        ["قديم مخزّن بالعربية", "72000004", dateCell(2010, 10, 10), ""],
        ["قديم بلا رقم التجريبي", "", dateCell(2011, 11, 11), ""],
    ]);
    const first = (await send("manager-a", oldFile)).data?.uploadPlayersSheet;
    check("لا لاعب ولا شخص جديد", [first?.created, server.rows("Person").length, server.rows("Players").length], [0, people, players]);
    check("الفارغ يُملأ، والمقلوب يُصحَّح، والصحيح لا يُلمس، والمخزَّن بالعربية يُكمَل — وبلا رقمٍ مدني بالاسم",
        ["o-1", "o-2", "o-3", "o-4", "o-5"].map((id) => server.row("Person", id).date_birth), ["2008-03-25", "2008-03-05", "2009-09-09", "2010-10-10", "2011-11-11"]);
    check("وكلّ ما تغيّر في سجلّ الاستيراد بما كان قبله", server.rows("SheetImportEntry").map((e) => [e.entity_id, JSON.parse(e.changes).date_birth]),
        [["o-1", ["", "2008-03-25"]], ["o-2", ["2008-05-03", "2008-03-05"]], ["o-4", ["", "2010-10-10"]], ["o-5", ["", "2011-11-11"]]]);
    const second = (await send("manager-a", oldFile)).data?.uploadPlayersSheet;
    check("ورفعه مرّةً ثانية لا يغيّر شيئاً", [second?.created, second?.birthUpdated, server.rows("Person").length, server.row("Person", "o-2").date_birth], [0, 0, people, "2008-03-05"]);
}

// ══ بلا رقمٍ مدني: يُكمَل التاريخ بالاسم ══
// 4,613 من 7,256 تاريخاً فارغاً على الإنتاج للاعبين بلا رقمٍ مدني (2026-12-30): إعادة الرفع تكملها بالاسم
// حين لا شكّ في صاحبه — لاعبٌ واحد بهذا الاسم في الفريق، بلا رقم، وتاريخه فارغ، والاسم لا يتكرّر في الملف.
title("صفٌّ بلا رقم مدني: يُكمَل تاريخ اللاعب الوحيد بهذا الاسم في الفريق، الفارغ وحده");
{
    const NAMED = () => ({
        Person: [
            { id: "n-empty", first_name: "سعيد", second_name: "ناصر", third_name: "حمد", tribe: "التجريبي", card_number: null, date_birth: "" },
            { id: "n-swapped", first_name: "خالد", second_name: "ناصر", third_name: "حمد", tribe: "التجريبي", card_number: "", date_birth: "2008-05-03" },
            { id: "n-twin-1", first_name: "علي", second_name: "سالم", third_name: "", tribe: "التجريبي", card_number: null, date_birth: "" },
            { id: "n-twin-2", first_name: "علي", second_name: "سالم", third_name: "", tribe: "التجريبي", card_number: null, date_birth: "" },
            { id: "n-carded", first_name: "حمود", second_name: "سالم", third_name: "", tribe: "التجريبي", card_number: "73000044", date_birth: "" },
            { id: "n-repeat", first_name: "منصور", second_name: "سالم", third_name: "", tribe: "التجريبي", card_number: null, date_birth: "" },
            { id: "n-other-team", first_name: "يوسف", second_name: "سالم", third_name: "", tribe: "التجريبي", card_number: null, date_birth: "" },
        ],
        Players: [
            ...["n-empty", "n-swapped", "n-twin-1", "n-twin-2", "n-carded", "n-repeat"].map((id) => ({ id: `pl-${id}`, id_team: "a1", id_person: id, status: "accepted" })),
            { id: "pl-n-other-team", id_team: "a2", id_person: "n-other-team", status: "accepted" },
        ],
        Assembly: [{ id: "as-named", id_club: "club-a", first_name: "سعيد", second_name: "ناصر", third_name: "حمد", tribe: "التجريبي", card_number: null, date_birth: null }],
    });
    const world = seed();
    const load = () => server.load({ ...world, Person: [...world.Person, ...NAMED().Person], Players: [...world.Players, ...NAMED().Players], Assembly: [...world.Assembly || [], ...NAMED().Assembly] });
    const named = bookOf([
        /* 2 */ ["سعيد ناصر حمد التجريبي", "", dateCell(2009, 4, 14), ""],
        /* 3 */ ["خالد ناصر حمد التجريبي", "", dateCell(2008, 3, 5), ""],
        /* 4 */ ["علي سالم التجريبي", "", dateCell(2010, 1, 1), ""],
        /* 5 */ ["حمود سالم التجريبي", "", dateCell(2010, 2, 2), ""],
        /* 6 */ ["منصور سالم التجريبي", "", dateCell(2010, 3, 3), ""],
        /* 7 */ ["منصور سالم التجريبي", "", dateCell(2010, 3, 3), ""],
        /* 8 */ ["يوسف سالم التجريبي", "", dateCell(2010, 4, 4), ""],
    ]);
    load();
    const people = server.rows("Person").length;
    const preview = (await send("manager-a", named, { dryRun: true })).data?.uploadPlayersSheet;
    check("المعاينة: يُكمَل تاريخ اللاعب الوحيد بهذا الاسم وبلا رقم وتاريخه فارغ", [preview?.birthUpdated, issueAt(preview, 2)],
        [1, ["duplicate: مسجّل في هذا الفريق بالاسم نفسه — يُكمَل تاريخ ميلاده 14 أبريل 2009"]]);
    check("وتاريخٌ موجود لا يُصحَّح بالاسم وحده ولو كان مقلوباً", issueAt(preview, 3), ["duplicate: مسجّل في هذا الفريق بالاسم نفسه (لا رقم مدني في الصف)"]);
    check("ولاعبان بالاسم نفسه في الفريق: لا يُكمَل، ويُقال لماذا", issueAt(preview, 4),
        ["duplicate: في هذا الفريق 2 لاعبين بالاسم نفسه — لم يُكمَل تاريخ الميلاد: اكتب الرقم المدني في الصف ليُعرف صاحبه"]);
    check("ولاعبٌ بالاسم نفسه له رقمٌ مدني: لا يُكمَل بالاسم", issueAt(preview, 5), ["duplicate: مسجّل في هذا الفريق بالاسم نفسه (لا رقم مدني في الصف)"]);
    check("والاسم مكرّر في الملف: لا يُكمَل، ويُقال لماذا", [issueAt(preview, 6), issueAt(preview, 7)],
        [["duplicate: مسجّل في هذا الفريق بالاسم نفسه (لا رقم مدني في الصف) — والاسم مكرّر في الملف، فلم يُكمَل تاريخ ميلاده: اكتب الرقم المدني في الصف"],
            ["duplicate: الاسم نفسه في الصف 6، ولا رقم مدني يميّزه"]]);
    check("ولاعبٌ بالاسم نفسه في فريقٍ آخر من النادي لا يُلمس: يُضاف هنا لاعباً جديداً", [preview?.toCreate, issueAt(preview, 8)], [1, []]);

    const written = (await send("manager-a", named)).data?.uploadPlayersSheet;
    check("والكتابة هي المعاينة", [JSON.stringify(written?.issues), written?.birthUpdated, written?.created], [JSON.stringify(preview?.issues), 1, 1]);
    check("يُكمَل الفارغ وحده، وتبقى البقية كما كانت",
        ["n-empty", "n-swapped", "n-twin-1", "n-twin-2", "n-carded", "n-repeat", "n-other-team"].map((id) => server.row("Person", id).date_birth),
        ["2009-04-14", "2008-05-03", "", "", "", "", ""]);
    check("وفي سجلّ الاستيراد بما كان قبله، وسجلّ العضوية لا يُلمس — لا رابط له غير الاسم",
        [server.rows("SheetImportEntry").filter((e) => e.action === "updated").map((e) => [e.entity_type, e.entity_id, JSON.parse(e.changes).date_birth]), server.row("Assembly", "as-named").date_birth],
        [[["person", "n-empty", ["", "2009-04-14"]]], null]);
    const again = (await send("manager-a", named)).data?.uploadPlayersSheet;
    check("ورفعه مرّةً ثانية لا يغيّر شيئاً", [again?.created, again?.birthUpdated, server.row("Person", "n-empty").date_birth, server.rows("Person").length],
        [0, 0, "2009-04-14", people + 1]);
}

// ══ الصفر في أول الرقم المدني ══
// 461 شخصاً على الإنتاج رقمهم يبدأ بصفر، و366 منهم لهم شخصٌ آخر بالرقم نفسه بلاه (2026-12-30).
title("الصفر في أول الرقم المدني: يُقارَن بلا أصفار البداية في الاتجاهين، ويُحفظ كما كُتب");
{
    const Z = () => ({
        Person: [
            { id: "z-stored", first_name: "صفر", second_name: "مخزّن", card_number: "07400001", date_birth: "" },
            { id: "z-plain", first_name: "بلا", second_name: "صفر", card_number: "7400002", date_birth: "" },
        ],
        Players: [{ id: "pl-z-stored", id_team: "a1", id_person: "z-stored", status: "accepted" }, { id: "pl-z-plain", id_team: "a1", id_person: "z-plain", status: "accepted" }],
    });
    const world = seed();
    server.load({ ...world, Person: [...world.Person, ...Z().Person], Players: [...world.Players, ...Z().Players] });
    const people = server.rows("Person").length;
    const zero = { t: "n", v: 7400003, z: "00000000" };
    const file = bookOf([
        /* 2 */ ["صفر مخزّن", 7400001, dateCell(2008, 1, 2), ""],          // خانةٌ رقمية أسقطت الصفر، والمخزَّن به
        /* 3 */ ["بلا صفر", "07400002", dateCell(2008, 2, 3), ""],         // نصٌّ بالصفر، والمخزَّن بلاه
        /* 4 */ ["جديد بتنسيق الأصفار", zero, "", ""],                       // خانةٌ رقمية بتنسيق «00000000»
        /* 5 */ ["جديد بتنسيق الأصفار مكرر", "7400003", "", ""],            // ونفسه بلا صفر في الملف نفسه
    ]);
    const preview = (await send("manager-a", file, { dryRun: true })).data?.uploadPlayersSheet;
    check("المعاينة: المخزَّن بصفرٍ وبلاه يُعرفان، والمكرّر بصفرٍ في الملف يُكتشف",
        [issueAt(preview, 2), issueAt(preview, 3), issueAt(preview, 5), preview?.toCreate],
        [["duplicate: مسجّل في هذا الفريق — يُكمَل تاريخ ميلاده 2 يناير 2008"], ["duplicate: مسجّل في هذا الفريق — يُكمَل تاريخ ميلاده 3 فبراير 2008"],
            ["duplicate: الرقم المدني مكرّر في الملف مع الصف 4"], 1]);
    const written = (await send("manager-a", file)).data?.uploadPlayersSheet;
    check("والكتابة: لا شخص ثانٍ، والمخزَّن لا يتغيّر رقمه، والجديد يُحفظ كما كُتب (بصفره)",
        [written?.created, server.rows("Person").length - people, server.row("Person", "z-stored").card_number, server.row("Person", "z-plain").card_number,
            server.rows("Person").some((p) => p.card_number === "07400003"), server.row("Person", "z-stored").date_birth],
        [1, 1, "07400001", "7400002", true, "2008-01-02"]);
}

title("رقمٌ مدني لا نعرفه، وفي الفريق لاعبٌ بالاسم نفسه بلا رقم: يُضاف بتنبيه");
{
    const world = seed();
    server.load({ ...world, Person: [...world.Person, { id: "s-1", first_name: "سالم", second_name: "خالد", third_name: "ناصر", tribe: "التجريبي", card_number: null, date_birth: "" }],
        Players: [...world.Players, { id: "pl-s-1", id_team: "a1", id_person: "s-1", status: "accepted" }] });
    const preview = (await send("manager-a", bookOf([["سالم خالد ناصر التجريبي", 75500001, "", ""]]), { dryRun: true })).data?.uploadPlayersSheet;
    check("تنبيهٌ في المعاينة، ويبقى يُضاف", [preview?.toCreate, issueAt(preview, 2)], [1, ["warning: في الفريق لاعب بالاسم نفسه بلا رقم مدني — قد يكون هو نفسه"]]);
    await send("manager-a", bookOf([["سالم خالد ناصر التجريبي", 75500001, "", ""]]));
    check("ولا يُملأ رقم ذاك تلقائياً", [server.row("Person", "s-1").card_number, server.rows("Person").filter((p) => p.card_number === "75500001").length], [null, 1]);
}

// ══ الأبواب ══
title("أبواب المعاينة: من لا يستورد إلى الفريق لا يرى ملفه");
{
    const small = bookOf([["لاعب باب", 70000501, "", ""]]);
    for (const [who, name] of Object.entries(WHO)) {
        const { error, writes, data } = await as(who, upload, async () => ({ teamId: "a1", dryRun: true, file: await server.upload("p.xlsx", small) }));
        const allowed = [...CLUB_A, ...TEAM_A1].includes(who);
        check(`معاينة فريق أ1: ${allowed ? "يمرّ" : "يُرفض"} ${name}`, [Boolean(error), writes, allowed ? data?.uploadPlayersSheet?.toCreate : null], [!allowed, [], allowed ? 1 : null]);
    }
}

title("سجلّ الاستيراد: للسوبر أدمن، وللنادي في ناديه وحده");
{
    const list = "query ($idClub: ID) { sheetImports(idClub: $idClub) { id id_club team_name uploaded_by file_name file created } }";
    const IMPORTS = [
        { id: "imp-a", kind: "players", id_club: "club-a", id_team: "a1", id_user: "u-manager-a", file_name: "a.xlsx", stored_file: "import-11111111-1111-4111-8111-111111111111.xlsx", created: 3, createdAt: new Date("2026-12-01") },
        { id: "imp-b", kind: "players", id_club: "club-b", id_team: "b1", id_user: "u-manager-b", file_name: "b.xlsx", stored_file: "import-22222222-2222-4222-8222-222222222222.xlsx", created: 1, createdAt: new Date("2026-12-02") },
    ];
    const ask = async (who, variables = {}) => {
        server.load({ ...seed(), SheetImport: IMPORTS });
        return server.ask(contextOf(`u-${who}`), list, variables);
    };
    const ids = (result) => result.data?.sheetImports?.map((row) => row.id) || null;
    // الترتيب (الأحدث أولاً) تصنعه القاعدة؛ والذاكرة لا ترتّب.
    check("السوبر أدمن يرى الكل", ids(await ask("owner"))?.sort(), ["imp-a", "imp-b"]);
    const club = await ask("manager-a");
    check("والنادي ناديه وحده، ومعه الفريق ومن رفع والملف برابطٍ موقّع",
        [ids(club), club.data?.sheetImports?.[0]?.team_name, club.data?.sheetImports?.[0]?.uploaded_by, /^s\/\d+\/[^/]+\/import-1111/.test(club.data?.sheetImports?.[0]?.file || "")],
        [["imp-a"], "الأول", "manager-a", true]);
    check("ونادٍ آخر لا يرى ملف هذا النادي", [(await ask("manager-b", { idClub: "club-a" })).error?.code, ids(await ask("manager-b"))], ["FORBIDDEN", ["imp-b"]]);
    for (const who of ["coach-a1", "helper-a1", "league-a", "store", "anonymous"]) {
        const result = await server.ask(who === "anonymous" ? { isAuth: false, req: { ip: "1", headers: {} } } : contextOf(`u-${who}`), list, {});
        check(`ويُرفض ${WHO[who]}`, [Boolean(result.error), result.data?.sheetImports ?? null], [true, null]);
    }
}

title("الملف الأصلي يُحذف بعد 12 شهراً، ويبقى السجلّ");
{
    fs.mkdirSync(privateDir, { recursive: true });
    const oldName = "import-33333333-3333-4333-8333-333333333333.xlsx", newName = "import-44444444-4444-4444-8444-444444444444.xlsx";
    for (const name of [oldName, newName]) fs.writeFileSync(path.join(privateDir, name), "x");
    server.load({
        SheetImport: [
            { id: "old", kind: "players", stored_file: oldName, file_removed_at: null, createdAt: new Date("2025-12-01") },
            { id: "new", kind: "players", stored_file: newName, file_removed_at: null, createdAt: new Date("2026-06-01") },
        ],
    });
    const removed = await purgeOldImportFiles(server.models.SheetImport, { now: new Date("2026-12-30T12:00:00Z") });
    check("القديم وحده يُحذف ملفّه، ويُكتب وقت حذفه",
        [removed, fs.existsSync(path.join(privateDir, oldName)), fs.existsSync(path.join(privateDir, newName)), server.row("SheetImport", "old").stored_file, Boolean(server.row("SheetImport", "old").file_removed_at), server.row("SheetImport", "new").stored_file],
        [1, false, true, null, true, newName]);
}

title("المهمة اليومية: 03:40 بتوقيت مسقط، ولا تحذف إلا ما يعرفه جدول الاستيراد");
{
    const { cleanUp } = await import("../src/Schedule/importFilesCleanup.mjs");
    const known = "import-55555555-5555-4555-8555-555555555555.xlsx";
    const stray = ["import-66666666-6666-4666-8666-666666666666.xlsx", "card-front.PNG"];
    for (const name of [known, ...stray]) fs.writeFileSync(path.join(privateDir, name), "x");
    const old = new Date("2025-01-01");
    for (const name of stray) fs.utimesSync(path.join(privateDir, name), old, old);
    server.load({
        SheetImport: [{ id: "old2", kind: "members", stored_file: known, file_removed_at: null, createdAt: old, created: 7, rows_total: 9 }],
    });
    const removed = await cleanUp({ now: new Date("2026-12-30T00:00:00Z") });
    check("يُحذف ملف الاستيراد القديم، ويبقى سجلّه وأعداده",
        [removed, fs.existsSync(path.join(privateDir, known)), server.row("SheetImport", "old2").created, server.row("SheetImport", "old2").rows_total], [1, false, 7, 9]);
    check("وملفاتٌ في المجلد لا يعرفها الجدول تبقى — ولو كانت قديمة", stray.map((name) => fs.existsSync(path.join(privateDir, name))), [true, true]);
    const schedule = fs.readFileSync(new URL("../src/Schedule/index.mjs", import.meta.url), "utf8");
    check("ومسجّلةٌ كل يوم في 03:40 بتوقيت مسقط، وتحترم DISABLE_CRON",
        /if \(process\.env\.DISABLE_CRON !== "true"\) \{\s*cron\.schedule\('40 3 \* \* \*', \(\) => \{\s*void removeOldImportFiles\(\);\s*\}, \{ timezone: 'Asia\/Muscat' \}\);/.test(schedule), true);
}

done();
