#!/usr/bin/env node
/**
 * ينقل المستندات المرفوعة قديماً من uploads العام إلى المجلد الخاص (Helpers/privateFiles.mjs).
 *
 *     node scripts/secure-private-files.mjs          # يعدّ ولا ينقل شيئاً
 *     node scripts/secure-private-files.mjs --move   # ينقل
 *     node scripts/secure-private-files.mjs --undo   # يعيد كل ما في المجلد الخاص إلى uploads
 *
 * القاعدة: يبقى في uploads ما تشير إليه أعمدة الصور العامة (PUBLIC_COLUMNS) وحده، وما سواه
 * يُنقل — ومنه ملفاتٌ لم يعد يشير إليها سجلّ: بطاقةٌ استُبدلت أو حُذف مرفقها تبقى على القرص.
 * وعمودٌ يشبه اسمه عمود ملفات وليس في القائمتين يوقف النقل: يُصنَّف أولاً.
 *
 * يُشغَّل بعد نشر الـAPI الذي يوقّع الروابط، لا قبله. والرجوع إلى نسخةٍ أقدم منه يسبقه --undo.
 * النقل إعادة تسمية على القرص نفسه: لا نسخ ولا حذف، ويُعاد تشغيله بلا ضرر.
 */

import { promises as fs } from "fs";
import path from "path";
import { pathToFileURL } from "url";

import { UPLOADS_DIR } from "../src/Helpers/Upload.mjs";
import { isPlainFileName, resolvePrivateFilesDir } from "../src/Helpers/privateFiles.mjs";
import { CACHE_FOLDER, originalOf } from "../src/Helpers/resizedImage.mjs";

// ما يعرضه الموقع وتطبيق الجوال للزائر بلا حساب.
export const PUBLIC_COLUMNS = [
    "clubs.logo", "teams.logo", "people.personal_picture", "assemblies.personal_picture",
    "attachment_blogs.content", "stadia.images", "stores.logo", "stores.images", "products.images",
    "academies.logo", "academies.images", "academy_news.image",
];
// مستندات: تُعدّ في التقرير، ونقلها لا يحتاج إليها.
export const PRIVATE_COLUMNS = [
    "assemblies.nationalID", "assemblies.nationalIDBack", "assemblies.membership_form", "assemblies.guardian_form",
    "players.nationalID", "players.nationalIDBack", "players.parentApproval", "people.card_image",
    "technical_apparatus.testimony_experience", "attachment_people.content", "attachments.content",
    "expenses.attachment", "forms.file", "messages.logo", "player_releases.letter", "request_payments.receipt",
];
// تشبه أعمدة الملفات وليست أسماء ملفات في uploads.
const NOT_UPLOADS = [
    "clubs.member_attachments",          // أسماء المرفقات المطلوبة
    "stadia.attachments",                // ملحقات الملعب نصاً
    "events.images",                     // مجلد uploads/events/<…>، لا يمسّه النقل
    "member_payments.receipt_url",       // رابط إيصالٍ خارجي
    "meeting_files.file_name", "signature_assets.file",  // في مجلديهما الخاصين أصلاً
    "schema_migrations.filename",
];
const FILE_LIKE = /image|photo|picture|logo|avatar|cover|banner|attachment|receipt|letter|nationalid|approval|testimony|_form$|^file|file$|file_?name/i;

/** ملفٌ أحدث من هذا قد يكون رُفع ولم يُكتب سجلّه بعد: يُترك للتشغيل التالي. */
export const FRESH_MS = 60 * 60 * 1000;

/** أعمدةٌ تشبه أعمدة الملفات ولم يُصنّفها أحد. */
export const unclassified = (columns) => {
    const known = new Set([...PUBLIC_COLUMNS, ...PRIVATE_COLUMNS, ...NOT_UPLOADS]);
    return columns.filter((column) => !known.has(column) && FILE_LIKE.test(column.split(".")[1])
        // جداول النسخ الاحتياطية اليدوية: players_wrongclub_backup_20261024 …
        && !/backup/i.test(column.split(".")[0]));
};

/** قيم عمودٍ إلى أسماء ملفات: «a.png,b.png» أسماءٌ عدة، والرابط القديم اسمه آخره. */
export const namesIn = (values) => values
    .flatMap((value) => String(value ?? "").split(","))
    .map((part) => part.trim().split("/").pop())
    .filter(isPlainFileName);

const listFiles = async (dir) => {
    try {
        return (await fs.readdir(dir, { withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => entry.name);
    } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
    }
};

/** يقسم ما في uploads: يبقى، يُنقل، يُنتظر به. */
export const planMove = async (publicNames, { publicDir = UPLOADS_DIR, now = Date.now() } = {}) => {
    const plan = { stay: [], move: [], fresh: [] };
    for (const name of await listFiles(publicDir)) {
        if (publicNames.has(name)) plan.stay.push(name);
        else if (now - (await fs.stat(path.join(publicDir, name))).mtimeMs < FRESH_MS) plan.fresh.push(name);
        else plan.move.push(name);
    }
    return plan;
};

/** ينقل الأسماء من مجلدٍ إلى آخر، ولا يكتب فوق ملفٍ موجود. */
export const moveFiles = async (names, from, to, { mode } = {}) => {
    const done = { moved: 0, conflicts: 0, gone: 0 };
    for (const name of names) {
        const target = path.join(to, name);
        const exists = await fs.access(target).then(() => true, () => false);
        if (exists) { done.conflicts += 1; continue; }
        try {
            await fs.rename(path.join(from, name), target);
        } catch (error) {
            if (error.code === "ENOENT") { done.gone += 1; continue; }
            throw error;
        }
        if (mode) await fs.chmod(target, mode);
        done.moved += 1;
    }
    return done;
};

/** النسخ المصغّرة التي لم يعد أصلها صورةً عامة: نسخةُ بطاقةٍ تُمحى مع نقل البطاقة. */
export const dropStaleThumbnails = async (publicDir = UPLOADS_DIR) => {
    const cache = path.join(publicDir, CACHE_FOLDER);
    const originals = new Set(await listFiles(publicDir));
    let dropped = 0;
    for (const name of await listFiles(cache)) {
        const source = originalOf(name);
        if (source && originals.has(source)) continue;
        await fs.unlink(path.join(cache, name));
        dropped += 1;
    }
    return dropped;
};

/** المجلد الخاص بملكية uploads نفسها: الـAPI يعمل بحساب www، وقد يُشغَّل هذا بحساب root. */
const ensurePrivateDir = async (dir) => {
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    if (process.getuid?.() !== 0) return;
    const { uid, gid } = await fs.stat(UPLOADS_DIR);
    await fs.chown(path.dirname(dir), uid, gid);
    await fs.chown(dir, uid, gid);
};

const main = async () => {
    const mode = process.argv[2];
    if (mode && !["--move", "--undo"].includes(mode)) throw new Error(`unknown option ${mode}`);
    const privateDir = resolvePrivateFilesDir();

    if (mode === "--undo") {
        const names = await listFiles(privateDir);
        const done = await moveFiles(names, privateDir, UPLOADS_DIR, { mode: 0o644 });
        console.log(`undo: ${done.moved} of ${names.length} back in uploads, ${done.conflicts} conflicts`);
        return;
    }

    const { default: db } = await import("../src/Config/DBContact.mjs");
    try {
        const [columns] = await db.query(`
            SELECT CONCAT(c.TABLE_NAME, '.', c.COLUMN_NAME) AS name
            FROM information_schema.COLUMNS c
            JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME
            WHERE c.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE = 'BASE TABLE'
              AND c.DATA_TYPE IN ('varchar', 'char', 'text', 'mediumtext', 'longtext', 'json')`);
        const existing = new Set(columns.map((row) => row.name));
        const unknown = unclassified([...existing]);
        if (unknown.length) throw new Error(`classify these columns first (PUBLIC_COLUMNS or PRIVATE_COLUMNS): ${unknown.join(", ")}`);

        // السطر المحذوف ليّناً يُقرأ كذلك: يُستعاد يوماً، وصورته معه.
        const read = async (column) => {
            if (!existing.has(column)) throw new Error(`column ${column} is missing from this database`);
            const [table, field] = column.split(".");
            const [rows] = await db.query(`SELECT DISTINCT \`${field}\` AS value FROM \`${table}\` WHERE \`${field}\` IS NOT NULL AND \`${field}\` <> ''`);
            return namesIn(rows.map((row) => row.value));
        };
        const publicNames = new Set();
        for (const column of PUBLIC_COLUMNS) (await read(column)).forEach((name) => publicNames.add(name));
        const documents = new Set();
        for (const column of PRIVATE_COLUMNS) (await read(column)).forEach((name) => documents.add(name));

        const plan = await planMove(publicNames);
        const referenced = plan.move.filter((name) => documents.has(name)).length;
        console.log(`uploads: ${plan.stay.length} public stay, ${plan.move.length} to move `
            + `(${referenced} documents, ${plan.move.length - referenced} no record points to), ${plan.fresh.length} uploaded in the last hour wait`);
        const both = plan.stay.filter((name) => documents.has(name)).length;
        if (both) console.log(`WARNING: ${both} documents are also used as a public picture — they stay public`);
        if (mode !== "--move") { console.log("nothing moved — run with --move"); return; }

        // لا صورة عامة واحدة على القرص: قاعدة بياناتٍ غير قاعدة هذه الملفات.
        if (!plan.stay.length && plan.move.length) throw new Error("no public picture found for these uploads — wrong database?");

        await ensurePrivateDir(privateDir);
        const done = await moveFiles(plan.move, UPLOADS_DIR, privateDir, { mode: 0o600 });
        const thumbnails = await dropStaleThumbnails();
        console.log(`moved ${done.moved}, conflicts ${done.conflicts}, vanished ${done.gone}, stale thumbnails removed ${thumbnails}`);
        if (done.conflicts) process.exitCode = 3;
    } finally {
        await db.close();
    }
};

if (import.meta.url === pathToFileURL(process.argv[1] || "").href) {
    main().catch((error) => { console.error(`FAILED: ${error.message}`); process.exit(1); });
}
