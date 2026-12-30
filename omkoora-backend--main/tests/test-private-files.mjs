// المستندات المرفوعة لا يفتحها إلا رابطٌ موقّع يأخذه من يقرأ سجلّها بحسابه.
//
// بلا قاعدة بيانات: المخطّط من تعريفاته الحقيقية، والمسار ‎/images‎ على خادمٍ صغير
// حقيقي ومجلدين مؤقتين، ونقل الملفات القديمة على المجلدين نفسيهما.
//
//   node tests/test-private-files.mjs

import assert from "assert/strict";
import express from "express";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync, existsSync, rmSync } from "fs";
import os from "os";
import path from "path";
import { Readable } from "stream";
import { fileURLToPath, pathToFileURL } from "url";
import { graphql, parse, Kind } from "graphql";
import { makeExecutableSchema } from "@graphql-tools/schema";

process.env.SECRET_JWT = "test-secret";

const files = await import("../src/Helpers/privateFiles.mjs");
const move = await import("../scripts/secure-private-files.mjs");
const { assemble } = await import("../src/Helpers/requestFile.mjs");
const directives = await import("../src/Graphql/Directives/index.mjs");

let pass = 0, fail = 0;
const check = async (label, body) => {
    try { await body(); pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    catch (error) { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — ${error.message}`); }
};

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(path.join(os.tmpdir(), "omk-private-"));
const publicDir = path.join(tmp, "uploads");
const privateDir = path.join(tmp, "private/files");
mkdirSync(path.join(publicDir, ".print-cache"), { recursive: true });
mkdirSync(privateDir, { recursive: true });
const dirs = { publicDir, privateDir };

const CARD = "11111111-1111-4111-8111-111111111111.JPG";
const LOGO = "22222222-2222-4222-8222-222222222222.PNG";
const FORM = "33333333-3333-4333-8333-333333333333.PDF";
writeFileSync(path.join(privateDir, CARD), "CARD-BYTES");
writeFileSync(path.join(publicDir, LOGO), "LOGO-BYTES");
writeFileSync(path.join(publicDir, FORM), "FORM-BYTES"); // رُفع قديماً ولم يُنقل بعد

// ── التوقيع ────────────────────────────────────────────────────────────
const HOUR = 3600 * 1000;
const NOON = Date.UTC(2026, 11, 20, 12, 0, 0);

await check("الرابط يحمل اسم الملف آخراً بامتداده — الواجهات تقرأ نوعه منه", () =>
    assert.match(files.signFileName(CARD), /^s\/\d+\/[\w-]{43}\/11111111-.*\.JPG$/));
await check("والرابط نفسه يعود داخل النافذة، فلا تُنزَّل الصورة مع كل تحديث", () =>
    assert.equal(files.signFileName(CARD, { now: NOON + 1000 }), files.signFileName(CARD, { now: NOON + 5 * HOUR })));
await check("صالحٌ ست ساعات على الأقل، ولا يبلغ اثنتي عشرة", () => {
    for (let t = NOON; t < NOON + 7 * HOUR; t += HOUR / 3) {
        const link = files.signFileName(CARD, { now: t });
        assert.equal(files.readSignedLink(link, { now: t + 6 * HOUR - 1000 }).name, CARD);
        assert.equal(files.readSignedLink(link, { now: t + 12 * HOUR }).problem, "expired");
    }
});
await check("اسمٌ آخر بالتوقيع نفسه يُردّ", () =>
    assert.equal(files.readSignedLink(files.signFileName(CARD).replace(CARD, FORM)).problem, "invalid"));
await check("وأجلٌ مُدّد يُردّ", () =>
    assert.equal(files.readSignedLink(files.signFileName(CARD).replace(/^s\/(\d+)/, (_, e) => `s/${Number(e) + 99999}`)).problem, "invalid"));
await check("وتوقيعٌ بمفتاحٍ آخر يُردّ", () =>
    assert.equal(files.readSignedLink(files.signFileName(CARD, { secret: "other" })).problem, "invalid"));
await check("ولا مسار ولا ملفّ مخفيّ", () => {
    for (const bad of ["../.env", "a/b.png", "a\\b.png", ".env", "", null, "x\u0000.png"]) assert.equal(files.isPlainFileName(bad), false, String(bad));
});

// ── ما تردّه الواجهة (oldNationalID) ────────────────────────────────────
await check("ما أخذته الواجهة موقّعاً وردّته يُقرأ اسمه، ولو انتهى أجله", () =>
    assert.equal(files.nameFromSignedLink(files.signFileName(CARD, { now: NOON - 72 * HOUR })), CARD));
await check("واسمٌ عارٍ أو توقيعٌ مخترع لا يُقبل: لا يُوقَّع لأحدٍ ما يعرف اسمه", () => {
    assert.equal(files.nameFromSignedLink(CARD), null);
    assert.equal(files.nameFromSignedLink(`s/9999999999/${"A".repeat(43)}/${CARD}`), null);
    assert.equal(files.nameFromSignedLink(null), null);
});

// ── المسار ‎/images‎ ─────────────────────────────────────────────────────
const app = express();
app.use("/images", files.signedFileHandler(dirs), express.static(publicDir), (req, res) => res.status(404).end());
const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
const get = async (rel, options) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/images/${rel}`, options);
    return { status: res.status, text: await res.text(), type: res.headers.get("content-type"), cache: res.headers.get("cache-control") };
};

await check("المستند باسمه العاري: غير موجود", async () => assert.equal((await get(CARD)).status, 404));
await check("وبرابطه الموقّع: يُفتح بنوعه", async () => {
    const res = await get(files.signFileName(CARD));
    assert.deepEqual([res.status, res.text, res.type], [200, "CARD-BYTES", "image/jpeg"]);
    assert.match(res.cache, /^private, max-age=\d+$/);
});
await check("ومن رمّز الشرطة المائلة (%2F) يُفتح له كذلك", async () =>
    assert.equal((await get(encodeURIComponent(files.signFileName(CARD)))).status, 200));
await check("وجزءٌ منه (Range) لعارض PDF", async () => {
    const res = await get(files.signFileName(CARD), { headers: { Range: "bytes=0-3" } });
    assert.deepEqual([res.status, res.text], [206, "CARD"]);
});
await check("والنسخة المصغّرة (‎?w=‎) من المجلد الخاص، وتُمحى مع أصلها", async () => {
    const { default: sharp } = await import("sharp");
    const photo = "77777777-7777-4777-8777-777777777777.JPG";
    writeFileSync(path.join(privateDir, photo), await sharp({ create: { width: 900, height: 600, channels: 3, background: "#1f6f8b" } }).jpeg().toBuffer());
    const res = await fetch(`http://127.0.0.1:${server.address().port}/images/${files.signFileName(photo)}?w=300`);
    const meta = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    assert.deepEqual([res.status, meta.width, meta.height, meta.isProgressive], [200, 300, 200, false]);
    assert.match(res.headers.get("cache-control"), /^private/);
    assert.deepEqual(readdirSync(path.join(privateDir, ".print-cache")), [`300xauto-${photo}.jpg`]);
    assert.equal(existsSync(path.join(publicDir, ".print-cache", `300xauto-${photo}.jpg`)), false);
    assert.equal((await get(`.print-cache/300xauto-${photo}.jpg`)).status, 404);
    await files.removeFile(photo, dirs);
    assert.deepEqual(readdirSync(path.join(privateDir, ".print-cache")), []);
});
await check("الشعار يبقى عاماً باسمه", async () => assert.equal((await get(LOGO)).text, "LOGO-BYTES"));
await check("ما لم يُنقل بعد يُفتح برابطه الموقّع من المجلد العام", async () =>
    assert.equal((await get(files.signFileName(FORM))).text, "FORM-BYTES"));
await check("المنتهي: 403 ويقول ما العمل", async () => {
    const res = await get(files.signFileName(CARD, { now: Date.now() - 24 * HOUR }));
    assert.equal(res.status, 403);
    assert.match(res.text, /انتهت صلاحية الرابط/);
    assert.equal(res.cache, "no-store");
});
await check("والمزوّر: 403", async () => assert.equal((await get(`s/9999999999/${"A".repeat(43)}/${CARD}`)).status, 403));
await check("والموقّع لملفٍ محذوف: 404", async () =>
    assert.equal((await get(files.signFileName("44444444-4444-4444-8444-444444444444.PNG"))).status, 404));
await check("ولا يخرج من المجلد ولو وُقّع له", async () =>
    assert.notEqual((await get(files.signFileName("../../secret.txt"))).status, 200));

// ── الحفظ والحذف ───────────────────────────────────────────────────────
const upload = (filename, body) => Promise.resolve({ filename, createReadStream: () => Readable.from([Buffer.from(body)]) });
await check("المستند الجديد يُكتب في الخاص كاملاً، لا يقرؤه إلا صاحب الخادم", async () => {
    const name = await files.savePrivateUpload(upload("بطاقة.pdf", "NEW-DOC"), { dir: privateDir });
    const full = path.join(privateDir, name);
    assert.equal(readFileSync(full, "utf8"), "NEW-DOC");
    assert.equal(statSync(full).mode & 0o777, 0o600);
    assert.equal(existsSync(path.join(publicDir, name)), false);
    assert.equal(await files.removeFile(name, dirs), true);
    assert.equal(existsSync(full), false);
});
await check("وصفحةٌ أو سكربت لا تُحفظ", () => assert.rejects(files.savePrivateUpload(upload("x.html", "<script>"), { dir: privateDir })));
await check("حذف ما ليس موجوداً لا يرمي", async () => assert.equal(await files.removeFile("none.png", dirs), false));
await check("المجلد الخاص لا يُقبل داخل uploads", () =>
    assert.throws(() => files.resolvePrivateFilesDir(path.join(backend, "uploads/private"))));

// ── المخطّط: كل حقل مستندٍ موقّع، ولا يُوقَّع لمجهول ─────────────────────
const schemaDir = path.join(backend, "src/Graphql/Schemas");
const docs = [];
for (const file of readdirSync(schemaDir).filter((name) => name.endsWith(".mjs"))) {
    const mod = await import(pathToFileURL(path.join(schemaDir, file)).href);
    // index.mjs يعيد تصدير التعريفات كلها: يُؤخذ كلٌّ مرة.
    for (const value of Object.values(mod)) if (value?.kind === Kind.DOCUMENT && !docs.includes(value)) docs.push(value);
}
docs.unshift(parse(readFileSync(path.join(backend, "src/Graphql/index.mjs"), "utf8").match(/const typeDefs\s*=\s*gql`([\s\S]*?)`;/)[1]));

const marked = [];
const fileLike = [];
for (const def of docs.flatMap((doc) => doc.definitions)) {
    if (!["ObjectTypeDefinition", "ObjectTypeExtension"].includes(def.kind) || ["Query", "Mutation"].includes(def.name.value)) continue;
    for (const field of def.fields || []) {
        const key = `${def.name.value}.${field.name.value}`;
        const named = field.type.kind === Kind.NON_NULL_TYPE ? field.type.type : field.type;
        if (field.directives.some((d) => d.name.value === "privateFile")) marked.push(key);
        else if (named.name?.value === "String"
            && (/image|photo|picture|logo|file|attachment|receipt|letter|nationalid|approval|testimony|_form$/i.test(field.name.value)
                || (field.name.value === "content" && /attachment/i.test(def.name.value)))) fileLike.push(key);
    }
}
await check("حقول المستندات كلها موسومة @privateFile", () => assert.deepEqual(marked.sort(), [
    "Assembly.guardian_form", "Assembly.membership_form", "Assembly.nationalID", "Assembly.nationalIDBack",
    "Attachment.content", "AttachmentPlayer.content", "AttachmentTechnical.content", "ClubPayout.attachment",
    "ClubRegulation.file", "ClubRegulationVersion.file",
    "Expense.attachment", "Form.file", "Message.logo", "Person.card_image",
    "Player.nationalID", "Player.nationalIDBack", "Player.parentApproval", "PlayerRelease.letter",
    "RequestFileDocument.file", "RequestPayment.receipt", "TechnicalApparatus.testimony_experience",
    // ملف Excel الأصلي لكل استيراد (2026-12-30): للسوبر أدمن وللنادي الذي رفعه.
    "SheetImport.file",
].sort()));
// حقلٌ جديد يشبه اسمه ملفاً يُكسر هذا الاختبار: يُوسم @privateFile، أو يُضاف هنا لأنه عامّ عن قصد.
await check("وما سواها صورٌ عامة أو ليست ملفاً مرفوعاً", () => assert.deepEqual(fileLike.sort(), [
    "Academy.images", "Academy.logo", "AcademyNews.image", "Assembly.personal_picture", "AttachmentBlog.content",
    "Club.logo", "EFormSlot.signatureImage", "EFormSlot.stampImage", "Event.images", "File.filename", "MeetingReport.clubLogo", "MeetingReport.teamLogo",
    "MemberPayment.receipt_url", "MembershipRow.personal_picture", "MinutesDocument.clubLogo", "MinutesDocument.teamLogo",
    "MinutesSigner.signatureImage", "MinutesSigner.stampImage", "OfficialLetter.clubLogo", "OfficialLetter.signatureImage",
    "OfficialLetter.stampImage", "OfficialLetter.teamLogo", "Person.personal_picture", "PortalPayment.receipt_url", "Product.images",
    "RequestFile.photo", "Stadium.attachments", "Stadium.images", "Store.images", "Store.logo", "Team.logo",
    // شهادة الانتساب: شعار النادي العام، وصورتا التوقيع والختم data URL للفريق وناديه (كالخطاب).
    // وكذلك صورتا التوقيع والختم في خانات الاستمارة (EFormSlot أعلاه): data URL لأطرافها وحدهم.
    "TeamCertificate.clubLogo", "TeamCertificate.signatureImage", "TeamCertificate.stampImage",
    // تحصيلات الفريق (2026-12-27): رقم الإيصال الإلكتروني نصٌّ (R-2612-…)، لا ملفٌ مرفوع.
    "CollectionPayer.receipt_no", "CollectionReceipt.receipt_no",
    // سجلّ الاستيراد (2026-12-30): اسم الملف كما رفعه صاحبه، والملف نفسه في SheetImport.file.
    "SheetImport.file_name",
].sort()));

let schema = makeExecutableSchema({
    typeDefs: docs,
    resolvers: {
        Query: {
            player: () => ({ id: "pl", id_person: "p1", nationalID: CARD, parentApproval: "", attachmentsPlayer: [{ id: "x", content: FORM }] }),
            allAssemblyClub: () => [{ id: "a", nationalID: CARD, personal_picture: LOGO }],
        },
        Player: { person: () => Promise.resolve({ id: "p1", card_image: CARD, personal_picture: LOGO }) },
    },
});
for (const step of ["date", "auth", "imgUrl", "privateFile", "pii"]) schema = directives[`${step}DirectiveTransformer`](schema);
const ask = async (contextValue) => (await graphql({
    schema, contextValue,
    source: `{ player(id: "pl") { nationalID parentApproval attachmentsPlayer { content } person { card_image personal_picture } } }`,
})).data.player;

// حسابٌ يبلغ اللاعب — السوبر أدمن هنا؛ ومن يبلغه من الأندية والفرق في test-reads-scope.mjs.
await check("حساب اللوحة يأخذ رابطاً موقّعاً يُفتح", async () => {
    const player = await ask({ isAuth: true, user: { id: "u", role: "1" } });
    assert.equal((await get(player.nationalID)).text, "CARD-BYTES");
    assert.equal((await get(player.attachmentsPlayer[0].content)).text, "FORM-BYTES");
    assert.equal(player.parentApproval, null);
    assert.equal(player.person.personal_picture, LOGO);
});
await check("وصاحب البوّابة بطاقته هو", async () => {
    const player = await ask({ isAuth: false, portalPerson: { id: "p1" } });
    assert.equal((await get(player.person.card_image)).status, 200);
});
await check("والمجهول لا رابط له", async () => {
    const player = await ask({ isAuth: false });
    assert.deepEqual([player.nationalID, player.attachmentsPlayer, player.person.card_image], [null, null, null]);
    assert.equal(player.person.personal_picture, LOGO);
});
await check("وحقلٌ بلا @pii لا يوقّع لمجهول كذلك", () => {
    assert.equal(files.maySignFor({ isAuth: false }), false);
    assert.equal(files.maySignFor({ isAuth: true }), false);
    assert.equal(files.maySignFor(undefined), false);
});
await check("ملف الطلب: الصورة الشخصية عامة، والبطاقة موقّعة", () => {
    const { documents } = assemble({ photo: LOGO, documents: [["الصورة الشخصية", LOGO], ["البطاقة", CARD]] });
    assert.deepEqual(documents.map((doc) => doc.isPublic), [true, false]);
});

// ── لا مستند يُكتب في uploads ────────────────────────────────────────────
// من يكتب في uploads: الشعارات والصور الشخصية والأخبار والأنشطة والملاعب والمتاجر والأكاديميات.
await check("من يكتب في المجلد العام معدودون", () => {
    const dir = path.join(backend, "src/Graphql/Resolvers");
    const writers = readdirSync(dir).filter((name) => name.endsWith(".mjs")
        // writeUpload (uploadLimits.mjs) حلّ محلّ pipe(createWriteStream) غير المنتظَر (2026-12-30).
        && /pipe\(\s*createWriteStream|[^e]saveUpload\(|\bsaveUpload :|\bwriteUpload\(stream, pathName/.test(readFileSync(path.join(dir, name), "utf8")));
    assert.deepEqual(writers.sort(), ["Academy.mjs", "Assembly.mjs", "Blog.mjs", "Club.mjs", "Event.mjs", "Portal.mjs",
        "Stadium.mjs", "Store.mjs", "Team.mjs", "User.mjs"]);
});

// ── نقل القديم ──────────────────────────────────────────────────────────
const old = new Date(Date.now() - 5 * HOUR);
const ORPHAN = "55555555-5555-4555-8555-555555555555.JPEG";
const FRESH = "66666666-6666-4666-8666-666666666666.PNG";
writeFileSync(path.join(publicDir, ORPHAN), "ORPHAN");
writeFileSync(path.join(publicDir, FRESH), "FRESH");
for (const name of [LOGO, FORM, ORPHAN]) utimesSync(path.join(publicDir, name), old, old);
for (const name of [`512xauto-${LOGO}.jpg`, `512x640-${ORPHAN}.jpg`]) writeFileSync(path.join(publicDir, ".print-cache", name), "T");
mkdirSync(path.join(publicDir, "events/e1"), { recursive: true });
writeFileSync(path.join(publicDir, "events/e1/a.jpg"), "EVENT");

await check("يبقى العام، ويُنقل المستند وما لا سجلّ له، ويُنتظر بما رُفع للتوّ", async () => {
    const plan = await move.planMove(new Set(move.namesIn([LOGO, "gone.png,https://old.example/images/x.png"])), { publicDir });
    assert.deepEqual([plan.stay, plan.move.sort(), plan.fresh], [[LOGO], [FORM, ORPHAN].sort(), [FRESH]]);
    const done = await move.moveFiles(plan.move, publicDir, privateDir, { mode: 0o600 });
    assert.deepEqual(done, { moved: 2, conflicts: 0, gone: 0 });
    assert.equal((await get(FORM)).status, 404);
    assert.equal((await get(files.signFileName(FORM))).text, "FORM-BYTES");
    assert.equal((await get(LOGO)).status, 200);
    assert.equal((await get("events/e1/a.jpg")).text, "EVENT");
});
await check("ونسخةٌ مصغّرة من مستندٍ نُقل تُمحى، ونسخة الشعار تبقى", async () => {
    assert.equal(await move.dropStaleThumbnails(publicDir), 1);
    assert.deepEqual(readdirSync(path.join(publicDir, ".print-cache")), [`512xauto-${LOGO}.jpg`]);
});
await check("لا يكتب فوق ملفٍ موجود، وتشغيله ثانيةً لا يضرّ", async () => {
    writeFileSync(path.join(publicDir, FORM), "OTHER");
    assert.deepEqual(await move.moveFiles([FORM, "not-there.png"], publicDir, privateDir), { moved: 0, conflicts: 1, gone: 1 });
    assert.equal(readFileSync(path.join(privateDir, FORM), "utf8"), "FORM-BYTES");
    rmSync(path.join(publicDir, FORM));
});
await check("والتراجع يعيدها عامةً كما كانت", async () => {
    await move.moveFiles([FORM, ORPHAN], privateDir, publicDir, { mode: 0o644 });
    assert.equal((await get(FORM)).text, "FORM-BYTES");
});
await check("عمود ملفاتٍ جديد لم يُصنَّف يوقف النقل", () => {
    assert.deepEqual(move.unclassified(["players.medical_report_file", "players.name", "clubs.logo", "players_backup_2026.nationalID"]),
        ["players.medical_report_file"]);
});

server.close();
rmSync(tmp, { recursive: true, force: true });
console.log(`\n${pass} نجح، ${fail} فشل`);
process.exit(fail ? 1 : 0);
