// حدّ الملف المرفوع كما يقيسه الخادم (graphql-upload، Helpers/uploadLimits.mjs): عشرة ملايين بايت،
// لا 10 × 1024². وbusboy يقطع الملف حين يبلغ الحدّ نفسه، فما يُقبل أصغر منه.
//
// ملفٌ أكبر من الحدّ كان يُسقط الخادم (502 لصاحبه ولغيره، 2026-12-29): يُقال هنا قبل أن يُرسل.

export const MAX_UPLOAD_BYTES = 10_000_000;
/** لخاصية maxSize في Dropzone (يرفض ما هو أكبر منها): أكبر ملفٍ يقبله الخادم. */
export const MAX_UPLOAD_SIZE = MAX_UPLOAD_BYTES - 1;
export const MAX_UPLOAD_MB = MAX_UPLOAD_BYTES / 1_000_000;

export const tooLargeForUpload = (file: Blob | null | undefined) => Boolean(file && file.size >= MAX_UPLOAD_BYTES);

const megabytes = (bytes: number) => {
    const value = bytes / 1_000_000;
    return value >= 100 || Number.isInteger(value) ? String(Math.round(value)) : value.toFixed(1);
};

/** الحدّ كما كُتب: 3 × 1024² «3»، وعشرة ملايين «10». */
const limitText = (bytes: number) => {
    const binary = bytes / 1024 ** 2;
    return Math.abs(binary - Math.round(binary)) < 0.001 ? String(Math.round(binary)) : megabytes(bytes);
};

const nameOf = (file: Blob) => (typeof File !== "undefined" && file instanceof File ? file.name : "");

/** «الملف «x.jpg» حجمه 12.4 ميجابايت، والحدّ 10 ميجابايت — …». limit: حدّ النموذج إن كان أصغر من حدّ الخادم. */
export const fileTooLargeText = (file?: Blob | null, limit = MAX_UPLOAD_BYTES) => {
    const name = file ? nameOf(file) : "";
    const size = file ? `حجمه ${megabytes(file.size)} ميجابايت، و` : "";
    return `${name ? `الملف «${name}»` : "الملف"} ${size}${size ? "الحدّ" : "أكبر من"} ${limitText(limit)} ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه`;
};

type Rejection = { file: File; errors: readonly { code: string }[] };

/** سبب رفض Dropzone بالعربية: الحجم بحدّ النموذج نفسه، أو النوع، أو العدد. */
export const rejectionText = (rejections: readonly Rejection[], maxSize = MAX_UPLOAD_SIZE) => {
    const [first] = rejections;
    if (!first) return null;
    const codes = first.errors.map((error) => error.code);
    if (codes.includes("file-too-large")) return fileTooLargeText(first.file, maxSize + 1);
    if (codes.includes("file-invalid-type")) return `نوع الملف «${first.file.name}» غير مقبول هنا`;
    if (codes.includes("too-many-files")) return "اختر عدداً أقل من الملفات";
    return `تعذّر قبول الملف «${first.file.name}»`;
};

const isBlob = (value: unknown): value is Blob => typeof Blob !== "undefined" && value instanceof Blob;

/** كل ملفٍ في متغيّرات الطلب يبلغ الحدّ — في أي عمقٍ ومصفوفة. */
export const oversizedFiles = (value: unknown, seen = new Set<unknown>()): Blob[] => {
    if (isBlob(value)) return tooLargeForUpload(value) ? [value] : [];
    if (!value || typeof value !== "object" || seen.has(value)) return [];
    seen.add(value);
    const children = Array.isArray(value) ? value : Object.values(value as Record<string, unknown>);
    return children.flatMap((child) => oversizedFiles(child, seen));
};
