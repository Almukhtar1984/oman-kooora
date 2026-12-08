// خزنة صور التوقيع والختم — خارج /images.
//
// كل ما يُرفع اليوم يُخدَم علناً من /images/<file> (express.static في app.mjs):
// من يعرف اسم الملف ينزّله بلا حساب. والعميل (2026-12-08): «حماية صور التوقيع
// والختم من الوصول المباشر والتنزيل غير المصرّح به». فالصور هنا في مجلدٍ خاص
// لا يخدمه أي مسار، تُقرأ في الخادم وحده: تُدمج data URL في خطابٍ موقّع لطرفيه،
// أو تُعرض معاينةً مصغّرةً مخطّطة لمدير الإعدادات — لا تصلح نسخةً نظيفة.

import { promises as fs } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { v4 as UUID } from "uuid";

import { UPLOADS_DIR } from "./Upload.mjs";
import { ASSET_MAX_BYTES, assetProblem } from "./signatureAccess.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));

/** هل يقع `child` داخل `parent` (أو هو نفسه)؟ */
export const isInside = (child, parent) => {
    const rel = path.relative(path.resolve(parent), path.resolve(child));
    return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

/**
 * المجلد الخاص. SIGNATURES_DIR يغيّره على الخادم؛ ولا يُقبل أبداً داخل مجلد
 * الرفع العام — وإلا عادت الصور تُخدَم علناً.
 */
export const resolveVaultDir = (configured = process.env.SIGNATURES_DIR) => {
    const dir = path.resolve(configured || path.join(here, "../../private_uploads/signatures"));
    if (isInside(dir, UPLOADS_DIR)) {
        throw new Error("SIGNATURES_DIR must be outside the public uploads directory");
    }
    return dir;
};

// اسم الملف كما نكتبه نحن وحدنا: UUID.png — فلا مسار ولا «..» يمرّ إلى القراءة.
const FILE_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.png$/;
export const isVaultFileName = (name) => FILE_NAME.test(String(name || ""));

const vaultPath = (name, dir = resolveVaultDir()) => {
    if (!isVaultFileName(name)) throw new Error("invalid signature file name");
    return path.join(dir, name);
};

/** يقرأ الملف المرفوع إلى الذاكرة بحدٍّ أقصى — لا يُكتب شيء قبل التحقق. */
const readUpload = async (file, limit) => new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    const stream = file.createReadStream();
    stream.on("data", (chunk) => {
        size += chunk.length;
        if (size > limit) {
            stream.destroy();
            reject(Object.assign(new Error("حجم الصورة أكبر من 2 ميغابايت"), { code: "ASSET_TOO_LARGE" }));
            return;
        }
        chunks.push(chunk);
    });
    stream.on("error", reject);
    stream.on("end", () => resolve(Buffer.concat(chunks)));
});

/**
 * يحفظ صورة توقيع أو ختم في الخزنة بعد تطبيعها: sharp يعيد ترميزها PNG
 * (بشفافيتها، فتُطبع فوق النص)، ويرفض ما ليس صورةً حقاً، ويمحو بياناتها الوصفية.
 *
 * @returns {Promise<{file: string, bytes: number}>}
 */
export const storeAsset = async (upload, { kind, forUser = false, dir = resolveVaultDir() } = {}) => {
    const file = await upload;
    if (!file || typeof file.createReadStream !== "function") {
        throw Object.assign(new Error("ملف غير صالح"), { code: "INVALID_UPLOAD" });
    }
    const early = assetProblem({ kind, filename: file.filename, size: 0, forUser });
    if (early) throw Object.assign(new Error(early), { code: "INVALID_SIGNATURE_IMAGE" });

    const raw = await readUpload(file, ASSET_MAX_BYTES);
    const png = await normalizeImage(raw);

    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    const name = `${UUID()}.png`;
    await fs.writeFile(vaultPath(name, dir), png, { mode: 0o600 });
    return { file: name, bytes: png.length };
};

/** صورةٌ حقيقية أو رفض: PNG بحدٍّ أقصى 1200 بكسل، بلا بيانات وصفية. */
export const normalizeImage = async (buffer) => {
    const { default: sharp } = await import("sharp");
    try {
        return await sharp(buffer)
            .rotate()
            .resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true })
            .png()
            .toBuffer();
    } catch {
        throw Object.assign(new Error("الملف ليس صورةً صالحة"), { code: "INVALID_SIGNATURE_IMAGE" });
    }
};

/** الصورة كاملةً data URL — للخطاب الموقّع وحده. */
export const assetDataUrl = async (name, dir = resolveVaultDir()) => {
    try {
        const bytes = await fs.readFile(vaultPath(name, dir));
        return `data:image/png;base64,${bytes.toString("base64")}`;
    } catch {
        return null;
    }
};

// خطوطٌ مائلة فوق المعاينة: تكفي للتعرّف على الصورة، ولا تصلح للنسخ.
const stripes = (width, height) => Buffer.from(`
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
  <defs>
    <pattern id="p" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="7" height="14" fill="rgba(37,99,235,0.28)"/>
    </pattern>
  </defs>
  <rect width="100%" height="100%" fill="url(#p)"/>
</svg>`);

/** معاينة مصغّرة مخطّطة للإعدادات — JPEG صغير، لا الصورة نفسها. */
export const assetPreviewDataUrl = async (name, dir = resolveVaultDir()) => {
    try {
        const { default: sharp } = await import("sharp");
        const bytes = await fs.readFile(vaultPath(name, dir));
        const small = await sharp(bytes)
            .resize({ width: 220, height: 140, fit: "inside", withoutEnlargement: true })
            .flatten({ background: "#ffffff" })
            .toBuffer({ resolveWithObject: true });
        const { width, height } = small.info;
        const preview = await sharp(small.data)
            .composite([{ input: stripes(width, height), top: 0, left: 0 }])
            .jpeg({ quality: 55 })
            .toBuffer();
        return `data:image/jpeg;base64,${preview.toString("base64")}`;
    } catch {
        return null;
    }
};
