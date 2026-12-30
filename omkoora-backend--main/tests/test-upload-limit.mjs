// ملفٌ أكبر من 10 ميجا (سجل الإنتاج 2026-12-29 18:55–19:01): نحو عشر محاولات رفعٍ من لوحة الفريق
// رجعت 502، وفي السجل «PayloadTooLargeError: File truncated as it exceeds the 10000000 byte size limit».
//
// السبب أُعيد إنتاجه: graphql-upload يقطع الملف عند الحدّ ويُطلق 'error' على تيّار القراءة، وأبواب
// الرفع القديمة (`await stream.pipe(createWriteStream(path))`) لا تستمع له — فيسقط Node كله («Unhandled
// 'error' event») ويعيده pm2، وnginx يرى الاتصال مقطوعاً: 502 لصاحب الملف ولمن كان طلبه جارياً معه.
//
// هنا الطريق نفسه: HTTP حقيقي، وgraphql-upload بحدّه، والمخطط الحقيقي بأبوابه. والمطلوب:
//   1) لا سقوط: الخادم يجيب الطلب الذي بعده.
//   2) جوابٌ مفهوم: FILE_TOO_LARGE بالعربية وبالحدّ، وباسم الملف حيث يُعرف.
//   3) لا ملفٌ مبتور يبقى على القرص. وأكبر ما يمرّ (9,999,999 بايت) يُحفظ كاملاً.
//   4) وكذلك رفعٌ ينقطع في منتصفه، وطلبٌ بأكثر من عشرة ملفات، وجسم JSON فوق حدّه (خارج الرفع).
//
//   node tests/test-upload-limit.mjs

import fs from "node:fs";
import nodeHttp from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

import { memoryServer } from "./support/memoryServer.mjs";
import { accessWorld } from "./support/accessWorld.mjs";

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const load = (file) => import(pathToFileURL(path.join(backend, file)).href);
const require = createRequire(path.join(backend, "package.json"));

const server = await memoryServer();
const { default: DB } = await load("src/Config/DBContact.mjs");
let serial = 0;
DB.query = async (sql) => {
    if (/INSERT INTO meeting_counters/.test(sql)) { serial += 1; return []; }
    if (/LAST_INSERT_ID/.test(sql)) return [{ serial }];
    throw new Error(`unexpected query: ${sql}`);
};
const { MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES, fileTooLargeMessage } = await load("src/Helpers/uploadLimits.mjs");
const { friendlyError } = await load("src/Helpers/clientErrors.mjs");
const { default: graphqlUploadExpress } = await import(pathToFileURL(require.resolve("graphql-upload/graphqlUploadExpress.mjs")).href);
const express = require("express");
const { ApolloServer } = require("apollo-server-express");

const { seed, context, check, title, done } = accessWorld(server, () => ({
    Assembly: [], RequestFlow: [], RequestFlowEvent: [], RequestPayment: [], Attachment: [], Notification: [], EForm: [], SignatureGrant: [],
}));

// ما كان يُسقط الخادم يُسجَّل هنا بدل أن يُسقط الاختبار، فيُقال أيّ بابٍ أسقطه.
const crashes = [];
process.on("uncaughtException", (error) => crashes.push(error.message));

// ── الخادم كما في app.mjs: graphql-upload بحدّه، ثم Apollo بالمخطط الحقيقي ──
const app = express();
let who = "coach-a1";
const apollo = new ApolloServer({
    schema: server.schema,
    context: () => context(who),
    formatError: (formatted) => friendlyError(formatted, server.models) || formatted,
    csrfPrevention: false,
});
await apollo.start();
// كما في app.mjs: جسم JSON بحدّه، ثم graphql-upload بحدّه.
app.use(express.json({ limit: "2mb" }));
app.use(graphqlUploadExpress({ maxFileSize: MAX_UPLOAD_BYTES, maxFiles: MAX_UPLOAD_FILES }));
apollo.applyMiddleware({ app, path: "/graphql" });
const http = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const URL = `http://127.0.0.1:${http.address().port}/graphql`;

const send = async (as, query, variables, filePath, { bytes, name, extra = [] }) => {
    server.load(seed());
    who = as;
    const form = new FormData();
    form.append("operations", JSON.stringify({ query, variables }));
    form.append("map", JSON.stringify({ 0: [filePath], ...Object.fromEntries(extra.map(([extraPath], index) => [index + 1, [extraPath]])) }));
    form.append("0", new Blob([Buffer.alloc(bytes, 0x41)]), name);
    extra.forEach(([, extraName], index) => form.append(String(index + 1), new Blob([Buffer.from("small")]), extraName));
    try {
        const res = await fetch(URL, { method: "POST", body: form, signal: AbortSignal.timeout(8000) });
        const body = await res.json();
        return { status: res.status, code: body.errors?.[0]?.extensions?.code ?? null, message: body.errors?.[0]?.message ?? null, data: body.data };
    } catch (error) {
        return { status: "NETWORK", code: String(error?.cause?.code || error?.name), message: null, data: null };
    }
};
const alive = async () => {
    try {
        const res = await fetch(URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query: "{ __typename }" }), signal: AbortSignal.timeout(3000) });
        return (await res.json()).data?.__typename === "Query";
    } catch { return false; }
};
const filesIn = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory()
    ? filesIn(path.join(dir, entry.name)) : [path.join(dir, entry.name)])) : []);
const uploads = path.join(server.root, "uploads");
const privateDir = process.env.PRIVATE_FILES_DIR;

const OVER = MAX_UPLOAD_BYTES + 1;
const doors = [
    ["الصورة الشخصية (addPersonImage)", "coach-a1", "mutation($image: Upload){ addPersonImage(id: \"coach-a1\", image: $image){ url } }", {}, "variables.image", "big.png"],
    ["شعار الفريق (updateTeam)", "manager-a", "mutation($c: contentTeam!){ updateTeam(id: \"a1\", content: $c){ status } }", { c: { name: "الأول" } }, "variables.c.logo", "logo.png"],
    ["صور الفعالية (createEvent)", "coach-a1", "mutation($c: contentEvent!){ createEvent(content: $c){ id } }", { c: { name: "فعالية", id_team: "a1" } }, "variables.c.images.0", "photo.jpg"],
    ["استمارة «تسجيل عضو جديد» (registerMember)", "coach-a1", "mutation($c: contentAssembly!){ registerMember(content: $c){ id } }",
        { c: { first_name: "تجربة", second_name: "محلية", tribe: "الاختبار", phone: "90001111", date_birth: "1990-05-01", card_number: "72990001" } },
        "variables.c.membership_form", "form.pdf"],
    ["البطاقة في «إضافة لاعب» (createPlayer)", "coach-a1", "mutation($c: contentPlayer!){ createPlayer(content: $c){ id } }",
        { c: { id_team: "a1", activity: "قدم", player_center: "مهاجم", job: "طالب", person: { first_name: "جديد", second_name: "اسم", tribe: "الاختبار", card_number: "n-card", phone: "99999999", date_birth: "1990-01-01" } } },
        "variables.c.nationalID", "id.png", [["variables.c.nationalIDBack", "back.png"]]],
    ["ملف Excel للاعبين (uploadPlayersSheet)", "manager-a", "mutation($file: Upload!){ uploadPlayersSheet(file: $file, teamId: \"a1\"){ created } }", {}, "variables.file", "players.xlsx"],
];

title("ملفٌ أكبر من الحدّ بِبايتٍ واحد: لا سقوط، وجوابٌ بالعربية، ولا ملفٌ مبتور");
for (const [label, as, query, variables, filePath, name, extra] of doors) {
    const before = crashes.length;
    const answer = await send(as, query, variables, filePath, { bytes: OVER, name, extra });
    check(`${label}: لا يسقط الخادم`, [crashes.slice(before), await alive()], [[], true]);
    check(`${label}: FILE_TOO_LARGE بالحدّ`, [answer.status, answer.code, /أكبر من 10 ميجابايت — اختر ملفاً أصغر/.test(answer.message || "")],
        [200, "FILE_TOO_LARGE", true]);
}
check("ولا يبقى على القرص شيءٌ مما قُطع", [...filesIn(uploads), ...filesIn(privateDir)], []);
{
    const answer = await send("coach-a1", doors[3][2], doors[3][3], doors[3][4], { bytes: OVER, name: "form.pdf" });
    check("وباسم الملف حيث يُعرف", answer.message, fileTooLargeMessage("form.pdf"));
}

title("والحدّ نفسه: busboy يقطع ما بلغه، فأكبر ملفٍ يمرّ أصغر منه ببايت");
{
    let answer = await send("coach-a1", doors[0][2], {}, "variables.image", { bytes: MAX_UPLOAD_BYTES, name: "exact.png" });
    check("10,000,000 بايت تماماً: يُرفض كما تفحصه الواجهات (size >= الحدّ)", [answer.code, filesIn(uploads)], ["FILE_TOO_LARGE", []]);
    answer = await send("coach-a1", doors[0][2], {}, "variables.image", { bytes: MAX_UPLOAD_BYTES - 1, name: "fits.png" });
    check("9,999,999 بايت: تُحفظ الصورة كاملة", [answer.code, Boolean(answer.data?.addPersonImage?.url), filesIn(uploads).map((file) => fs.statSync(file).size)],
        [null, true, [MAX_UPLOAD_BYTES - 1]]);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

title("رفعٌ ينقطع في منتصفه: المتصفح أُغلق أو انقطعت الشبكة");
for (const [label, as, query, variables, filePath, name] of doors.slice(0, 3)) {
    server.load(seed());
    who = as;
    const before = crashes.length;
    const boundary = `----omk${Date.now()}`;
    const head = [
        `--${boundary}\r\nContent-Disposition: form-data; name="operations"\r\n\r\n${JSON.stringify({ query, variables })}\r\n`,
        `--${boundary}\r\nContent-Disposition: form-data; name="map"\r\n\r\n${JSON.stringify({ 0: [filePath] })}\r\n`,
        `--${boundary}\r\nContent-Disposition: form-data; name="0"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`,
    ].join("");
    const request = nodeHttp.request(URL, { method: "POST", headers: {
        "content-type": `multipart/form-data; boundary=${boundary}`, "content-length": Buffer.byteLength(head) + 8_000_000 } });
    request.on("error", () => {});
    request.write(head);
    request.write(Buffer.alloc(3_000_000, 0x41));
    await sleep(200);
    request.destroy();
    await sleep(400);
    // على القرص الصورة الكاملة من الفحص السابق وحدها.
    check(`${label}: انقطع بعد 3 ميجا — لا يسقط الخادم ولا يبقى ملفٌ مبتور`,
        [crashes.slice(before), await alive(), filesIn(uploads).map((file) => fs.statSync(file).size)], [[], true, [MAX_UPLOAD_BYTES - 1]]);
}

title("أكثر من عشرة ملفات في طلبٍ واحد");
{
    server.load(seed());
    who = "coach-a1";
    const before = crashes.length;
    const form = new FormData();
    const images = Array.from({ length: MAX_UPLOAD_FILES + 1 }, () => null);
    form.append("operations", JSON.stringify({ query: doors[2][2], variables: { c: { ...doors[2][3].c, images } } }));
    form.append("map", JSON.stringify(Object.fromEntries(images.map((_, index) => [index, [`variables.c.images.${index}`]]))));
    images.forEach((_, index) => form.append(String(index), new Blob([Buffer.alloc(200_000, 0x41)]), `photo-${index}.jpg`));
    let status;
    try { status = (await fetch(URL, { method: "POST", body: form, signal: AbortSignal.timeout(8000) })).status; }
    catch (error) { status = `NETWORK ${error?.cause?.code || error?.name}`; }
    check("11 ملفاً: يُرفض الطلب ولا يسقط الخادم", [typeof status === "number" && status < 500, crashes.slice(before), await alive()], [true, [], true]);
}

title("وجسم JSON فوق حدّه (2 ميجا) — خارج الرفع");
{
    const before = crashes.length;
    const res = await fetch(URL, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ query: "{ __typename }", variables: { pad: "x".repeat(3_000_000) } }), signal: AbortSignal.timeout(8000) });
    check("413 ولا يسقط الخادم", [res.status, crashes.slice(before), await alive()], [413, [], true]);
}

title("formatError: ما وصل ملفوفاً يُقال بالعربية وبكوده");
{
    check("نصّ graphql-upload داخل «Internal server error»", friendlyError({ message: "PayloadTooLargeError: File truncated as it exceeds the 10000000 byte size limit.", extensions: { code: "INTERNAL_SERVER_ERROR" } }),
        { message: fileTooLargeMessage(), path: undefined, extensions: { code: "FILE_TOO_LARGE", maxBytes: MAX_UPLOAD_BYTES } });
    check("ورسالتنا ملفوفةً في ApolloError(error) تبقى باسم ملفها", friendlyError({ message: `Error: ${fileTooLargeMessage("صورة.png")}`, extensions: { code: "INTERNAL_SERVER_ERROR" } })?.message,
        fileTooLargeMessage("صورة.png"));
    check("وما سواهما يبقى كما هو", friendlyError({ message: "connection lost", extensions: { code: "INTERNAL_SERVER_ERROR" } }), null);
}

http.close();
await apollo.stop();
done();
