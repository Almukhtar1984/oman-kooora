// نسخةٌ مصغّرة من صورةٍ مرفوعة: ‎/images/…?w=360&h=…‎
//
// Uploaded photos are stored raw — often multi-MB *progressive* JPEGs
// (phone/WhatsApp defaults). @react-pdf/renderer (pdfkit) can only decode
// *baseline* JPEGs, so the print app's player photos rendered blank while
// small baseline logos rendered fine. When a size is requested we transcode
// on the fly via sharp to a downscaled, EXIF-rotated *baseline* JPEG and cache
// it on disk, so react-pdf always gets a photo it can render (and the payload
// shrinks ~10x for large leagues). Requests without ?w get the original.
//
// النسخة تُحفظ بجوار أصلها (‎<المجلد>/.print-cache‎): نسخةُ مستندٍ خاص تبقى في المجلد الخاص.

import { promises as fs } from "fs";
import path from "path";
import sharp from "sharp";

export const CACHE_FOLDER = ".print-cache";

const RESIZABLE = ["JPEG", "JPG", "PNG"];
const CACHED = /^\d+x(?:\d+|auto)-(.+)\.jpg$/;

const cacheName = (name, w, h) => `${w}x${h || "auto"}-${name}.jpg`;

/** اسم الأصل من اسم نسخته، أو null. */
export const originalOf = (cached) => CACHED.exec(cached)?.[1] ?? null;

/**
 * مسار النسخة المطلوبة، أو null حين لا يُطلب حجم أو لا تُصغَّر — فيُخدَم الأصل.
 * الاسم اسمُ ملفٍ في `dir` مباشرةً؛ والمستدعي يتحقق من ذلك قبلها.
 */
export const resizedImage = async (dir, name, query = {}) => {
    const w = parseInt(query.w, 10);
    if (!w) return null;
    const h = parseInt(query.h, 10) || null;
    if (!RESIZABLE.includes(String(name).split(".").pop().toUpperCase())) return null;

    const source = path.join(dir, name);
    const cachePath = path.join(dir, CACHE_FOLDER, cacheName(name, w, h));
    try {
        // الأصل أولاً: نسخةٌ باقية من ملفٍ نُقل إلى المجلد الخاص أو مُحي لا تُعرض.
        await fs.access(source);
        try {
            await fs.access(cachePath);
        } catch {
            await fs.mkdir(path.dirname(cachePath), { recursive: true });
            await sharp(source)
                .rotate()
                .resize(w, h, { fit: "inside", withoutEnlargement: true })
                // NB: do NOT enable mozjpeg — its preset turns on
                // optimiseScans, which forces *progressive* output and
                // defeats the whole purpose (react-pdf needs baseline).
                .jpeg({ progressive: false, quality: 82 })
                .toFile(cachePath);
        }
        return cachePath;
    } catch {
        return null; // source missing / undecodable → the original, or its 404
    }
};

/** يمحو نسخ ملفٍ مُحي أصله. */
export const dropResized = async (dir, name) => {
    const folder = path.join(dir, CACHE_FOLDER);
    const cached = await fs.readdir(folder).catch(() => []);
    await Promise.all(cached.filter((file) => originalOf(file) === name)
        .map((file) => fs.rm(path.join(folder, file), { force: true })));
};
