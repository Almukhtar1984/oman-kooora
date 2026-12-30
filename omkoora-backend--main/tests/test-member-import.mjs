// ملف أعضاء النادي (uploadAssemblySheet) على قواعد ملف اللاعبين (2026-12-30) — من الباب كما
// يسأل المتصفّح: الرقم المدني موحَّداً، وفيه حروف يُتخطّى صفّه، وتاريخ ميلادٍ غير معقول لا يُكتب،
// وترتيب التاريخ يُسأل عنه، وCSV بترميز windows-1256، وسجلّ الاستيراد وملفّه الأصلي.
//
//   node tests/test-member-import.mjs

import fs from "node:fs";
import path from "node:path";
import xlsx from "xlsx";
import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const server = await memoryServer();
const { default: DB } = await import("../src/Config/DBContact.mjs");
// عدّاد أرقام العضوية في الذاكرة (membership_counters)، ولا جداول لإعادة الترقيم.
let counter = 0;
DB.query = async (sql, { replacements = {} } = {}) => {
    if (/INSERT INTO membership_counters/.test(sql)) { counter = Math.max(counter, Number(replacements.floor) || 0); return []; }
    if (/SELECT last_number FROM membership_counters/.test(sql)) return [{ last_number: counter }];
    if (/UPDATE membership_counters SET last_number/.test(sql)) { counter = Number(replacements.next); return []; }
    if (/MAX\(CAST\(membership_number/.test(sql)) {
        const top = Math.max(0, ...server.rows("Assembly").filter((m) => m.id_club === replacements.club).map((m) => Number(m.membership_number) || 0));
        return [{ top }];
    }
    if (/information_schema\.TABLES/.test(sql)) return [{ n: 0 }];
    throw new Error(`unexpected query: ${sql}`);
};

const A = "club-a";
const { check, title, done, contextOf, seed } = accessWorld(server, () => ({
    Assembly: [
        { id: "m-arabic", id_club: A, first_name: "سالم", second_name: "خالد", third_name: "", tribe: "التجريبي", card_number: "٧٣٠٠ ٠٠٠١", membership_number: "5", status: "accepted", date_birth: null, phone: null },
        { id: "m-plain", id_club: A, first_name: "ناصر", second_name: "علي", third_name: "", tribe: "التجريبي", card_number: "73000002", membership_number: "6", status: "accepted", date_birth: "1990-01-15", phone: null },
    ],
}));

const HEADER = ["الاسم", "الرقم المدني", "تاريخ الميلاد", "رقم الهاتف"];
const bookOf = (rows, { more = null } = {}) => {
    const wb = xlsx.utils.book_new();
    xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet([HEADER, ...rows]), "الأعضاء");
    if (more) xlsx.utils.book_append_sheet(wb, xlsx.utils.aoa_to_sheet(more), "قديم");
    return xlsx.write(wb, { type: "buffer", bookType: "xlsx" });
};
const FIELDS = "dryRun created updated skipped unchanged totalRows issues { line message skipped } sheetName notices sample { line name civil birth birthNote phone } dateOrderNeeded dateOrderQuestion dateOrder importId";
const upload = `mutation ($file: Upload!, $idClub: ID!, $dryRun: Boolean, $dateOrder: String) {
    uploadAssemblySheet(file: $file, idClub: $idClub, dryRun: $dryRun, dateOrder: $dateOrder) { ${FIELDS} } }`;
const send = async (content, { name = "members.xlsx", dryRun = false, dateOrder = null, who = "manager-a" } = {}) =>
    server.ask(contextOf(`u-${who}`), upload, { idClub: A, dryRun, dateOrder, file: await server.upload(name, content) });
const noteAt = (result, line) => result?.issues?.filter((issue) => issue.line === line).map((issue) => `${issue.skipped ? "skip" : "note"}: ${issue.message}`) || [];
const memberBy = (card) => server.rows("Assembly").find((row) => row.card_number === card);
const privateDir = process.env.PRIVATE_FILES_DIR;
const privateFiles = () => (fs.existsSync(privateDir) ? fs.readdirSync(privateDir).filter((n) => n.startsWith("import-")) : []);

const ROWS = [
    /* 2 */ ["سالم خالد التجريبي", "73000001", "1990-03-25", "٩١١١ ٢٢٢٢"],
    /* 3 */ ["عضو بحروف التجريبي", "73A00003", "", ""],
    /* 4 */ ["عضو مستقبلي التجريبي", "73000004", "2090-01-01", ""],
    /* 5 */ ["عضو هجري التجريبي", "73000005", "1430/05/10", ""],
    /* 6 */ ["ناصر علي التجريبي", "73000002", "2060-01-01", ""],
    /* 7 */ ["عضو رقمه طويل التجريبي", "784198712345671", "", ""],
];

title("المعاينة: لا تكتب، وتقول ما قرأته");
counter = 6;
server.load(seed());
{
    const preview = await send(bookOf(ROWS, { more: [["قديم"], ["صف"]] }), { dryRun: true });
    const p = preview.data?.uploadAssemblySheet;
    check("بلا خطأ ولا كتابة", [preview.error, preview.writes, privateFiles().length], [null, [], 0]);
    check("الرقم المخزَّن بأرقامٍ عربية ومسافة يُعرف: تحديثٌ لا عضوٌ جديد", [p?.updated, p?.created], [1, 3]);
    check("أول الصفوف — التاريخ باسم الشهر والرقم والهاتف موحَّدان", p?.sample?.[0],
        { line: 2, name: "سالم خالد التجريبي", civil: "73000001", birth: "25 مارس 1990", birthNote: null, phone: "91112222" });
    check("رقمٌ فيه حروف: يُتخطّى صفّه (كان يُضاف بلا رقم)", noteAt(p, 3), ["skip: الرقم المدني «73A00003» فيه حروف أو رموز — صحّحه في الملف ثم ارفعه"]);
    check("تاريخٌ في المستقبل لا يُكتب", noteAt(p, 4).length === 1 && /المستقبل — لم يُحفظ التاريخ/.test(noteAt(p, 4)[0]), true);
    check("وسنةٌ هجرية", /هجرية/.test(noteAt(p, 5)[0] || ""), true);
    check("وعضوٌ قائم تاريخه صحيح: لا يُستبدل بتاريخٍ في المستقبل", [noteAt(p, 6).length, p?.unchanged], [1, 1]);
    check("وطولٌ غير معتاد: تنبيه ويُضاف", /من 15 أرقام/.test(noteAt(p, 7)[0] || ""), true);
    check("والورقة الأخرى ذات البيانات يُنبَّه إليها", /«قديم»/.test(p?.notices?.[0] || ""), true);
}

title("الكتابة: سجلّ الاستيراد وملفّه، وما كان قبل كل تحديث");
{
    const file = bookOf(ROWS);
    const written = await send(file);
    const w = written.data?.uploadAssemblySheet;
    check("تمرّ", [written.error, w?.created, w?.updated], [null, 3, 1]);
    check("الهاتف موحَّداً والتاريخ غير المعقول لا يُكتب",
        [server.row("Assembly", "m-arabic").phone, server.row("Assembly", "m-arabic").date_birth, memberBy("73000004")?.date_birth ?? null, server.row("Assembly", "m-plain").date_birth, memberBy("73A00003")],
        ["91112222", "1990-03-25", null, "1990-01-15", undefined]);
    const [log] = server.rows("SheetImport");
    check("سجلّ الاستيراد", [log?.kind, log?.id_club, log?.id_team ?? null, log?.id_user, log?.file_name, log?.created, log?.updated, w?.importId === log?.id],
        ["members", A, null, "u-manager-a", "members.xlsx", 3, 1, true]);
    const stored = path.join(privateDir, log?.stored_file || "∅");
    check("والملف الأصلي في المجلد الخاص كما رُفع", [fs.existsSync(stored), fs.existsSync(stored) && Buffer.compare(fs.readFileSync(stored), file) === 0], [true, true]);
    const entries = server.rows("SheetImportEntry");
    check("وكلّ عضوٍ مربوطٌ بالاستيراد، والتحديث بما كان قبله",
        [entries.filter((e) => e.action === "created").length,
            entries.filter((e) => e.action === "created").every((e) => server.row("Assembly", e.entity_id)?.id_club === A),
            JSON.parse(entries.find((e) => e.entity_id === "m-arabic")?.changes || "{}")],
        [3, true, { phone: [null, "91112222"], date_birth: [null, "1990-03-25"] }]);
}

title("تواريخ شهر/يوم: يُسأل ولا يُخمَّن");
{
    counter = 6;
    server.load(seed());
    const texts = bookOf([["عضو شهر أولاً التجريبي", "73000101", "3/25/1990", ""]]);
    const asked = (await send(texts, { dryRun: true })).data?.uploadAssemblySheet;
    check("المعاينة تسأل", [asked?.dateOrderNeeded, /«3\/25\/1990»/.test(asked?.dateOrderQuestion || "")], [true, true]);
    const refused = await send(texts);
    check("والكتابة بلا ترتيبٍ تُرفض ولا تكتب ولا تحفظ ملفاً", [refused.error?.code, refused.writes, privateFiles().length], ["DATE_ORDER_REQUIRED", [], 1]);
    const chosen = await send(texts, { dateOrder: "mdy" });
    check("وبالترتيب المختار تُكتب", [chosen.error, memberBy("73000101")?.date_birth], [null, "1990-03-25"]);
}

title("CSV بترميز windows-1256");
{
    counter = 6;
    server.load(seed());
    const cp1256 = new Map();
    const decoder = new TextDecoder("windows-1256");
    for (let byte = 0x80; byte <= 0xff; byte++) cp1256.set(decoder.decode(Uint8Array.of(byte)), byte);
    const encode1256 = (text) => Buffer.from([...text].map((ch) => (ch.charCodeAt(0) < 0x80 ? ch.charCodeAt(0) : cp1256.get(ch))));
    const csv = [HEADER.join(","), "عضو من ملف قديم التجريبي,73000201,15/01/1990,91110000"].join("\r\n");
    const result = await send(encode1256(csv), { name: "members.csv" });
    check("يُقرأ صحيحاً", [result.error, memberBy("73000201")?.first_name, memberBy("73000201")?.date_birth], [null, "عضو", "1990-01-15"]);
}

title("الصفر في أول الرقم المدني: العضو المخزَّن بصفرٍ يُعرف من خانةٍ رقمية أسقطته، والعكس");
{
    counter = 6;
    const world = seed();
    server.load({ ...world, Assembly: [...world.Assembly,
        { id: "m-zero", id_club: A, first_name: "عضو", second_name: "بصفر", third_name: "", tribe: "التجريبي", card_number: "07300009", membership_number: "7", status: "accepted", phone: null },
        { id: "m-nozero", id_club: A, first_name: "عضو", second_name: "بلا صفر", third_name: "", tribe: "التجريبي", card_number: "7300010", membership_number: "8", status: "accepted", phone: null },
    ] });
    const before = server.rows("Assembly").length;
    const zeroCell = { t: "n", v: 7300011, z: "00000000" };
    const wb = xlsx.utils.book_new();
    const sheet = xlsx.utils.aoa_to_sheet([HEADER, ["عضو بصفر التجريبي", 7300009, "", "91234567"], ["عضو بلا صفر التجريبي", "07300010", "", "91234568"], ["عضو جديد بتنسيق الأصفار", null, "", ""], ["عضو جديد مكرر التجريبي", "7300011", "", ""]]);
    sheet[xlsx.utils.encode_cell({ r: 3, c: 1 })] = zeroCell;
    xlsx.utils.book_append_sheet(wb, sheet, "الأعضاء");
    const result = (await send(xlsx.write(wb, { type: "buffer", bookType: "xlsx" }))).data?.uploadAssemblySheet;
    check("يُحدَّث العضوان ولا يُضاف لهما ثانٍ، والمكرّر بصفرٍ في الملف يُكتشف",
        [result?.updated, result?.created, server.rows("Assembly").length - before, server.row("Assembly", "m-zero").phone, server.row("Assembly", "m-nozero").phone, noteAt(result, 5)],
        [2, 1, 1, "91234567", "91234568", ["skip: مكرّر في الملف مع الصف 4"]]);
    check("والمخزَّن لا يتغيّر رقمه، والجديد يُحفظ كما كُتب (بصفره)",
        [server.row("Assembly", "m-zero").card_number, server.row("Assembly", "m-nozero").card_number, server.rows("Assembly").some((m) => m.card_number === "07300011")],
        ["07300009", "7300010", true]);
}

title("فشلٌ في الكتابة: لا يُكتب شيء، ويُمحى الملف");
{
    counter = 6;
    server.load(seed());
    const { SheetImportEntry } = server.models;
    const real = SheetImportEntry.bulkCreate;
    const { default: sequelize } = await import("sequelize");
    SheetImportEntry.bulkCreate = async () => { throw new sequelize.DatabaseError(Object.assign(new Error("boom"), { sql: "INSERT" })); };
    const before = privateFiles().length;
    const failed = await send(bookOf(ROWS));
    SheetImportEntry.bulkCreate = real;
    check("رسالةٌ عربية، ولا عضو ولا سجلّ، والملف يُمحى",
        [failed.error?.code, server.rows("Assembly").length, server.rows("SheetImport").length, server.row("Assembly", "m-arabic").phone, privateFiles().length],
        ["ASSEMBLY_SHEET_FAILED", seed().Assembly.length, 0, null, before]);
}

done();
