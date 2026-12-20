// المستندات المرفوعة — في مجلدٍ خاص، لا في /images.
//
// كل ما يُرفع كان يُكتب في uploads ويُخدَم من /images/<file> بلا حساب: بطاقات مدنية
// وموافقات أولياء أمور ومرفقات رسائل وإيصالات، يفتحها من عرف اسم الملف. وأسماؤها
// خرجت من استعلاماتٍ مفتوحة حتى 2026-12-09، فإغلاق الاستعلام لم يُغلق الملف.
//
// القاعدة هنا: في uploads ما يراه الزائر عمداً وحده (الشعارات والصور الشخصية وصور
// الأخبار والملاعب والأنشطة)، وما سواه في private_uploads/files ولا يُفتح إلا برابطٍ
// موقّع له أجل:
//
//     /images/s/<الأجل>/<التوقيع>/<اسم الملف>
//
// يصدره الموجّه @privateFile (Directives/PrivateFile.mjs) لمن يقرأ الحقل بحسابه. والحقل
// يُرجِع ما بعد /images/ لا الرابط كله، لأن كل الواجهات وتطبيق الجوال تبني الرابط هكذا:
// `${API}/images/${الحقل}` — فتعمل كما هي.

import crypto from "crypto";
import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { DEFAULT_ALLOWED_TYPES, UPLOADS_DIR, saveUpload } from "./Upload.mjs";
import { dropResized, resizedImage } from "./resizedImage.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

/** هل يقع `child` داخل `parent` (أو هو نفسه)؟ */
const isInside = (child, parent) => {
    const rel = path.relative(path.resolve(parent), path.resolve(child));
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

/** المجلد الخاص — ولا يُقبل أبداً داخل مجلد الرفع العام، وإلا عادت الملفات تُخدَم علناً. */
export const resolvePrivateFilesDir = (configured = process.env.PRIVATE_FILES_DIR) => {
    const dir = path.resolve(configured || path.join(here, "../../private_uploads/files"));
    if (isInside(dir, UPLOADS_DIR)) throw new Error("PRIVATE_FILES_DIR must be outside the public uploads directory");
    return dir;
};

// ───────────────────────── الملف ─────────────────────────

export const PRIVATE_FILE_TYPES = [...DEFAULT_ALLOWED_TYPES, "MP4"];

/** اسمُ ملفٍ في مجلده مباشرةً: لا مسار ولا ملفٌّ مخفي. */
export const isPlainFileName = (name) =>
    typeof name === "string" && name.length > 0 && name.length <= 255
    && !name.startsWith(".") && !/[/\\\u0000-\u001f]/.test(name);

/** يكتب مستنداً مرفوعاً في المجلد الخاص ويعيد اسمه بعد اكتمال الكتابة. */
export const savePrivateUpload = (upload, { allowed = PRIVATE_FILE_TYPES, dir = resolvePrivateFilesDir() } = {}) =>
    saveUpload(upload, { dir, allowed, fileMode: 0o600, dirMode: 0o700 });

/**
 * أين الملف الآن؟ الخاص أولاً ثم العام: ما رُفع قبل النقل يبقى رابطه الموقّع يعمل
 * إلى أن ينقله scripts/secure-private-files.mjs.
 *
 * @returns {Promise<string|null>} المجلد الذي هو فيه
 */
export const locateFile = async (name, { privateDir = resolvePrivateFilesDir(), publicDir = UPLOADS_DIR } = {}) => {
    if (!isPlainFileName(name)) return null;
    for (const dir of [privateDir, publicDir]) {
        try {
            if ((await fs.stat(path.join(dir, name))).isFile()) return dir;
        } catch { /* ليس هنا */ }
    }
    return null;
};

/** يمحو ملفاً من حيث هو، ونسخه المصغّرة معه. يعيد false حين لا يوجد. */
export const removeFile = async (name, dirs) => {
    const dir = await locateFile(name, dirs);
    if (!dir) return false;
    await fs.unlink(path.join(dir, name));
    await dropResized(dir, name);
    return true;
};

// ───────────────────────── التوقيع ─────────────────────────

/**
 * الأجل على حدود نافذةٍ ثابتة لا على لحظة الطلب: الرابط نفسه يعود ما دامت النافذة،
 * فلا يُنزّل المتصفح الصورة من جديد مع كل تحديثٍ للقائمة. ويبقى الرابط صالحاً بين
 * نافذةٍ ونافذتين: من 6 إلى 12 ساعة — يوم عملٍ لا أكثر.
 */
export const LINK_WINDOW_SECONDS = 6 * 60 * 60;
export const SIGNED_PREFIX = "s";

// المفتاح مشتقٌّ من سرٍّ موجود على الخادم لهذا الغرض وحده: لا يصلح توقيعاً لغيره.
const signingKey = (secret = process.env.PRIVATE_FILES_KEY || process.env.SECRET_JWT) => {
    if (!secret) throw new Error("PRIVATE_FILES_KEY or SECRET_JWT is required to sign file links");
    return crypto.createHash("sha256").update(`private-files:${secret}`).digest();
};

const signatureOf = (name, expires, secret) => crypto
    .createHmac("sha256", signingKey(secret))
    .update(`${expires}.${name}`)
    .digest("base64url");

export const linkExpiry = (now = Date.now()) =>
    (Math.floor(now / 1000 / LINK_WINDOW_SECONDS) + 2) * LINK_WINDOW_SECONDS;

/** ما بعد ‎/images/‎ لملفٍ خاص: s/<الأجل>/<التوقيع>/<الاسم>. */
export const signFileName = (name, { now = Date.now(), secret } = {}) => {
    const expires = linkExpiry(now);
    return `${SIGNED_PREFIX}/${expires}/${signatureOf(name, expires, secret)}/${name}`;
};

const parseSigned = (value) => {
    const match = /^s\/(\d{1,12})\/([A-Za-z0-9_-]{43})\/([^/\\]+)$/.exec(String(value ?? ""));
    return match ? { expires: Number(match[1]), signature: match[2], name: match[3] } : null;
};

const signatureHolds = ({ name, expires, signature }, secret) => {
    const expected = Buffer.from(signatureOf(name, expires, secret));
    const given = Buffer.from(signature);
    return given.length === expected.length && crypto.timingSafeEqual(given, expected);
};

/**
 * يفحص رابطاً موقّعاً: { name } حين يصحّ، أو { problem: "invalid" | "expired" }.
 */
export const readSignedLink = (value, { now = Date.now(), secret } = {}) => {
    const parsed = parseSigned(value);
    if (!parsed || !isPlainFileName(parsed.name) || !signatureHolds(parsed, secret)) return { problem: "invalid" };
    if (parsed.expires * 1000 <= now) return { problem: "expired" };
    return { name: parsed.name };
};

/**
 * اسم الملف من قيمةٍ أعادتها الواجهة إلينا (oldNationalID في «إضافة عضو»): تأخذها
 * من حقلٍ موقّع وتردّها كما هي. التوقيع وحده يُثبت أن الخادم أعطاها — واسمٌ عارٍ
 * يُردّ، وإلا كتب صاحب أي حساب اسماً يعرفه في سجلٍّ له فأخذ رابطه الموقّع. والأجل
 * لا يهمّ هنا: نافذةٌ فُتحت أمس تُحفظ اليوم.
 */
export const nameFromSignedLink = (value, { secret } = {}) => {
    const parsed = parseSigned(value);
    return parsed && isPlainFileName(parsed.name) && signatureHolds(parsed, secret) ? parsed.name : null;
};

/**
 * لمن يُوقَّع الرابط؟ لحساب لوحة، ولصاحب البوّابة، ولمن أثبت هويته في الطلب نفسه
 * (piiGrants). والحقل نفسه قرّر قبلها من يقرؤه (@auth و@pii) — وهذا حزامٌ فوقه:
 * حقلٌ نُسيت حراسته لا يُعطي المجهول رابطاً.
 */
export const maySignFor = (context) =>
    Boolean((context?.isAuth && context?.user) || context?.portalPerson || context?.piiGrants?.length);

// ───────────────────────── المسار ─────────────────────────

const MESSAGES = {
    invalid: [403, "الرابط غير صالح. افتح الملف من المنصة."],
    expired: [403, "انتهت صلاحية الرابط. ارجع إلى صفحة المنصة وحدّثها، ثم افتح الملف من جديد."],
    missing: [404, "الملف غير موجود."],
};

const refuse = (res, reason) => {
    const [status, text] = MESSAGES[reason];
    res.setHeader("Cache-Control", "no-store");
    return res.status(status).type("text/plain; charset=utf-8").send(text);
};

/**
 * ‎/images/s/…‎ — التوقيع هو الإذن. وكل طلبٍ آخر يمضي إلى الصور العامة.
 * يُركَّب على ‎/images‎ قبل التصغير والخدمة الثابتة.
 */
export const signedFileHandler = (dirs = {}) => async (req, res, next) => {
    let value;
    try { value = decodeURIComponent(req.path).replace(/^\/+/, ""); } catch { return next(); }
    if (!value.startsWith(`${SIGNED_PREFIX}/`)) return next();
    if (req.method !== "GET" && req.method !== "HEAD") return res.status(405).end();

    const link = readSignedLink(value);
    if (link.problem) return refuse(res, link.problem);

    const dir = await locateFile(link.name, dirs);
    if (!dir) return refuse(res, "missing");

    const left = Math.max(0, parseSigned(value).expires - Math.floor(Date.now() / 1000));
    res.setHeader("Cache-Control", `private, max-age=${left}`);
    res.setHeader("X-Robots-Tag", "noindex");
    const resized = await resizedImage(dir, link.name, req.query);
    const file = resized ? path.relative(dir, resized) : link.name;
    // cacheControl: false — وإلا كتب sendFile رأسه العام فوق رأسنا. والنسخة المصغّرة في
    // مجلدٍ مخفيّ اختاره الخادم لا الطلب، والاسم نفسه فُحص قبلها (isPlainFileName).
    return res.sendFile(file, { root: dir, cacheControl: false, dotfiles: "allow" }, (error) => {
        if (error && !res.headersSent) refuse(res, "missing");
    });
};
