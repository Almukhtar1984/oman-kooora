// مرفقات الاجتماعات — في مجلدٍ خاص، لا في /images.
//
// كل ما يُرفع إلى uploads يُخدَم علناً من /images/<file>: من عرف اسم الملف نزّله بلا
// حساب. ووثيقة العميل (القسم 18): «حماية المرفقات من الوصول غير المصرح به». فمرفقات
// الاجتماع تُكتب في private_uploads/meetings (MEETING_FILES_DIR يغيّره)، ولا يخدمها
// مسارٌ إلا برابطٍ موقّع: يطلبه من يملك الاطلاع على الاجتماع عبر GraphQL (بتوكنه)،
// فيأخذ رابطاً صالحاً دقائق معدودة، يفتحه المتصفح مباشرةً (PDF أو صورة أو تنزيل).

import crypto from "crypto";
import { createReadStream, createWriteStream, promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { v4 as UUID } from "uuid";

import { UPLOADS_DIR } from "./Upload.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

export const MEETING_FILE_TYPES = ["PDF", "DOC", "DOCX", "XLS", "XLSX", "PPT", "PPTX", "CSV", "JPG", "JPEG", "PNG", "ZIP"];
export const MEETING_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const MEETING_FILES_PER_UPLOAD = 10;
export const LABEL_MAX = 150;

const MIME = {
    PDF: "application/pdf",
    DOC: "application/msword",
    DOCX: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    XLS: "application/vnd.ms-excel",
    XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    PPT: "application/vnd.ms-powerpoint",
    PPTX: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    CSV: "text/csv",
    JPG: "image/jpeg",
    JPEG: "image/jpeg",
    PNG: "image/png",
    ZIP: "application/zip",
};
// ما يُعرض في المتصفح مباشرةً؛ وما سواه يُنزَّل.
const INLINE = ["PDF", "JPG", "JPEG", "PNG"];

export const extensionOf = (filename = "") => {
    const parts = String(filename).split(".");
    return parts.length > 1 ? parts.pop().toUpperCase() : "";
};

export const mimeOf = (filename) => MIME[extensionOf(filename)] || "application/octet-stream";
export const isInlineType = (filename) => INLINE.includes(extensionOf(filename));

/** سبب رفض ملفٍ قبل كتابته، أو null. */
export const meetingFileProblem = (filename) => {
    const ext = extensionOf(filename);
    if (!ext) return `«${filename || "ملف"}» بلا امتداد`;
    if (!MEETING_FILE_TYPES.includes(ext)) return `نوع الملف «${filename}» غير مقبول — المقبول: ${MEETING_FILE_TYPES.join("، ")}`;
    return null;
};

/** هل يقع `child` داخل `parent` (أو هو نفسه)؟ */
export const isInside = (child, parent) => {
    const rel = path.relative(path.resolve(parent), path.resolve(child));
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

/** المجلد الخاص — ولا يُقبل أبداً داخل مجلد الرفع العام، وإلا عادت الملفات تُخدَم علناً. */
export const resolveMeetingFilesDir = (configured = process.env.MEETING_FILES_DIR) => {
    const dir = path.resolve(configured || path.join(here, "../../private_uploads/meetings"));
    if (isInside(dir, UPLOADS_DIR)) throw new Error("MEETING_FILES_DIR must be outside the public uploads directory");
    return dir;
};

// اسم الملف كما نكتبه نحن وحدنا: UUID.ext — فلا مسار ولا «..» يمرّ إلى القراءة.
const FILE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[A-Z]{3,4}$/;
export const isStoredName = (name) => FILE_NAME.test(String(name || ""))
    && MEETING_FILE_TYPES.includes(extensionOf(name));

export const storedPath = (name, dir = resolveMeetingFilesDir()) => {
    if (!isStoredName(name)) throw new Error("invalid meeting file name");
    return path.join(dir, name);
};

/** اسم المرفق كما يظهر: اسم الملف الأصلي بلا مسار، بحدٍّ أقصى. */
export const labelOf = (filename) => String(filename || "")
    .split(/[\\/]/).pop()
    .replace(/[\u0000-\u001f]/g, "")
    .trim()
    .slice(0, LABEL_MAX) || null;

/**
 * يكتب ملفاً مرفوعاً في المجلد الخاص، بحدّ حجمٍ يُفحص أثناء القراءة، وينتظر
 * اكتمال الكتابة. ملفٌ تجاوز الحد يُمحى ولا يبقى منه شيء.
 *
 * @returns {Promise<{file_name, label, mime, size_bytes}>}
 */
export const storeMeetingFile = async (upload, { dir = resolveMeetingFilesDir(), limit = MEETING_FILE_MAX_BYTES } = {}) => {
    const file = await upload;
    if (!file || typeof file.createReadStream !== "function") {
        throw Object.assign(new Error("ملف غير صالح"), { code: "INVALID_UPLOAD" });
    }
    const problem = meetingFileProblem(file.filename);
    if (problem) throw Object.assign(new Error(problem), { code: "INVALID_ATTACHMENT" });

    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const fileName = `${UUID()}.${extensionOf(file.filename)}`;
    const target = storedPath(fileName, dir);

    let size = 0;
    try {
        await new Promise((resolve, reject) => {
            const read = file.createReadStream();
            const write = createWriteStream(target, { mode: 0o600 });
            read.on("data", (chunk) => {
                size += chunk.length;
                if (size > limit) {
                    read.unpipe(write);
                    write.destroy();
                    read.destroy(Object.assign(new Error(`حجم «${file.filename}» أكبر من ${Math.round(limit / 1024 / 1024)} ميغابايت`), { code: "FILE_TOO_LARGE" }));
                }
            });
            read.on("error", reject);
            write.on("error", reject);
            write.on("finish", resolve);
            read.pipe(write);
        });
    } catch (error) {
        await fs.rm(target, { force: true });
        throw error;
    }
    return { file_name: fileName, label: labelOf(file.filename), mime: mimeOf(file.filename), size_bytes: size };
};

export const removeStoredFile = async (name, dir = resolveMeetingFilesDir()) => {
    try { await fs.rm(storedPath(name, dir), { force: true }); } catch { /* اسمٌ غير صالح: لا شيء يُمحى */ }
};

// ───────────────────────── الرابط الموقّع ─────────────────────────

export const LINK_TTL_SECONDS = 5 * 60;
export const FILE_ROUTE = "/meeting-files";

// المفتاح مشتقٌّ من سرٍّ موجود على الخادم لهذا الغرض وحده: لا يصلح توقيعاً لغيره.
const signingKey = (secret = process.env.MEETING_FILES_KEY || process.env.SECRET_JWT) => {
    if (!secret) throw new Error("MEETING_FILES_KEY or SECRET_JWT is required to sign meeting file links");
    return crypto.createHash("sha256").update(`meeting-files:${secret}`).digest();
};

const signatureOf = (id, expires, secret) => crypto
    .createHmac("sha256", signingKey(secret))
    .update(`${id}.${expires}`)
    .digest("base64url");

/** رابط نسبي صالح ttl ثانية: /meeting-files/<id>/<expires>/<sig> */
export const signedFilePath = (id, { now = Date.now(), ttl = LINK_TTL_SECONDS, secret } = {}) => {
    const expires = Math.floor(now / 1000) + ttl;
    return { path: `${FILE_ROUTE}/${id}/${expires}/${signatureOf(id, expires, secret)}`, expires };
};

/** هل التوقيع صحيح وما زال صالحاً؟ مقارنةٌ بزمنٍ ثابت. */
export const verifyFileSignature = (id, expires, signature, { now = Date.now(), secret } = {}) => {
    const exp = Number(expires);
    if (!id || !Number.isInteger(exp) || !signature) return false;
    if (exp * 1000 < now) return false;
    if (exp * 1000 > now + (LINK_TTL_SECONDS + 60) * 1000) return false;
    let expected;
    try { expected = Buffer.from(signatureOf(String(id), exp, secret)); } catch { return false; }
    const given = Buffer.from(String(signature));
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
};

/** Content-Disposition بالاسم العربي (RFC 5987) واسمٍ لاتيني احتياطي. */
export const contentDisposition = (label, fileName) => {
    const name = label || fileName;
    const ascii = String(name).replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
    const kind = isInlineType(fileName) ? "inline" : "attachment";
    return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
};

/**
 * المسار: GET /meeting-files/:id/:expires/:sig — التوقيع هو الإذن، فلا يُقبل غيره.
 * findFile(id) يعيد صفّ meeting_files غير المحذوف أو null.
 */
export const meetingFileHandler = ({ findFile, dir } = {}) => async (req, res) => {
    const { id, expires, sig } = req.params || {};
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (!verifyFileSignature(id, expires, sig)) return res.status(403).send("الرابط غير صالح أو انتهت صلاحيته");
    try {
        const row = await findFile(id);
        if (!row || !isStoredName(row.file_name)) return res.status(404).send("الملف غير موجود");
        const full = storedPath(row.file_name, dir || resolveMeetingFilesDir());
        await fs.access(full);
        res.setHeader("Content-Type", mimeOf(row.file_name));
        res.setHeader("Content-Disposition", contentDisposition(row.label, row.file_name));
        createReadStream(full).on("error", () => res.status(404).end()).pipe(res);
    } catch {
        return res.status(404).send("الملف غير موجود");
    }
};
