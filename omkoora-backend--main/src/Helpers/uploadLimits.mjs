// حدّ الملف المرفوع، وما يحدث حين يُتجاوز.
//
// سجل الإنتاج 2026-12-29 18:55–19:01: نحو عشر محاولات رفعٍ من لوحة الفريق رجعت 502، وفي السجل
// «PayloadTooLargeError: File truncated as it exceeds the 10000000 byte size limit». فالسبب ليس
// الاتصال: graphql-upload يقطع الملف عند الحدّ ويُطلق 'error' على تيّار القراءة، وأبواب الرفع
// القديمة كانت تكتب `await stream.pipe(createWriteStream(path))` بلا مستمعٍ للخطأ — فخطأٌ بلا مستمع
// يُسقط عملية Node كلها («Unhandled 'error' event»)، ويعيدها pm2، ويرى nginx الاتصال مقطوعاً:
// 502 لصاحب الملف ولكل من كان طلبه جارياً معه. أُعيد إنتاجه محلياً بملفٍ من 12 ميجا (2026-12-30).

import { promises as fs, createWriteStream } from "fs";
import { ApolloError } from "apollo-server-express";

/**
 * حدّ الملف الواحد بالبايت كما يقيسه graphql-upload: عشرة ملايين، لا 10 × 1024². وbusboy يقطع
 * الملف حين يبلغ الحدّ نفسه، فأكبر ملفٍ يمرّ 9,999,999 بايت — والواجهات تفحص «أصغر من الحدّ».
 */
export const MAX_UPLOAD_BYTES = 10_000_000;
export const MAX_UPLOAD_FILES = 10;

export const megabytes = (bytes) => {
    const value = bytes / 1_000_000;
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
};

export const fileTooLargeMessage = (name) =>
    `${name ? `الملف «${name}»` : "الملف"} أكبر من ${megabytes(MAX_UPLOAD_BYTES)} ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه`;

const ENGLISH_LIMIT = /exceeds the \d+ byte size limit/;
const OUR_MESSAGE = /(?:الملف «[^»]*»|الملف) أكبر من [\d.]+ ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه/;

/** خطأ الحدّ كما يرميه graphql-upload (413)، أو رسالتنا، أو أيٌّ منهما نصّاً بعد أن لُفّ في ApolloError. */
export const isTooLarge = (error) => {
    if (!error) return false;
    if (error.code === "FILE_TOO_LARGE" || error.extensions?.code === "FILE_TOO_LARGE") return true;
    const text = String(error?.message ?? error);
    return ENGLISH_LIMIT.test(text) || OUR_MESSAGE.test(text);
};

/** الرسالة العربية لخطأ الحدّ أينما وصل: باسم الملف إن قيل، وإلا بلا اسم. */
export const tooLargeText = (error) => {
    const text = String(error?.message ?? error);
    return text.match(OUR_MESSAGE)?.[0] || fileTooLargeMessage();
};

export const fileTooLargeError = (name) => new ApolloError(fileTooLargeMessage(name), "FILE_TOO_LARGE", { maxBytes: MAX_UPLOAD_BYTES });

/**
 * يكتب تيّار ملفٍ مرفوع إلى target وينتظر تمامه. خطأ القراءة أو الكتابة يرفض الوعد ويمحو ما
 * كُتب نصفه، فلا يُسقط العملية ولا يبقى ملفٌ مبتور؛ وتجاوز الحدّ يصير FILE_TOO_LARGE بالعربية.
 */
export const writeUpload = async (readStream, target, { mode = 0o644, name } = {}) => {
    try {
        await new Promise((resolve, reject) => {
            const writeStream = createWriteStream(target, { mode });
            readStream.on("error", (error) => {
                readStream.unpipe(writeStream);
                writeStream.destroy();
                reject(error);
            });
            writeStream.on("error", reject);
            writeStream.on("finish", resolve);
            readStream.pipe(writeStream);
        });
    } catch (error) {
        await fs.rm(target, { force: true }).catch(() => {});
        if (isTooLarge(error)) throw fileTooLargeError(name);
        throw error;
    }
};

/** يقرأ الملف المرفوع كله إلى الذاكرة؛ وتجاوز الحدّ FILE_TOO_LARGE بالعربية. */
export const readUploadBuffer = async (readStream, { name } = {}) => {
    const chunks = [];
    try {
        for await (const chunk of readStream) chunks.push(chunk);
    } catch (error) {
        if (isTooLarge(error)) throw fileTooLargeError(name);
        throw error;
    }
    return Buffer.concat(chunks);
};
