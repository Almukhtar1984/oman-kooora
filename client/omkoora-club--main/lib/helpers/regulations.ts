// اللوائح والأنظمة (العميل، 2026-12-24) — قرارات محضة: لا واجهة. والملف نفسه في
// لوحتي النادي والفريق.
//
// النادي يضيف لائحةً (عنوان، وصف مختصر، ملف PDF)، يحفظها مسودةً أو ينشرها، فتظهر لكل
// فرقه. والخادم يقرّر ويرفض ما ليس PDF (Helpers/clubRegulations.mjs)؛ وهنا يُرفض قبل
// الرفع، كي لا ينتظر النادي رفع ملفٍ سيُردّ.

export type RegulationStatus = "draft" | "published";

export type Regulation = {
    id: string;
    title: string;
    description?: string | null;
    file?: string | null;
    version?: number | null;
    status?: RegulationStatus | string | null;
    published_at?: string | null;
    canEdit?: boolean | null;
    versions?: { id: string; version: number; file?: string | null; createdAt?: string | null }[] | null;
    createdAt?: string | null;
    updatedAt?: string | null;
};

// حدّ الخادم للرفع (graphqlUploadExpress، 10 MB).
export const MAX_PDF_BYTES = 10 * 1000 * 1000;
export const TITLE_MAX = 255;
export const DESCRIPTION_MAX = 2000;

export const STATUS_LABELS: Record<RegulationStatus, string> = {
    draft: "مسودة",
    published: "منشورة",
};

export const statusLabel = (status?: string | null) =>
    STATUS_LABELS[(status as RegulationStatus)] || STATUS_LABELS.draft;

export const isPublished = (regulation?: Pick<Regulation, "status"> | null) => regulation?.status === "published";

/** PDF بامتداده: نوع الملف في المتصفح لا يُعتمد عليه وحده (بعضها يرسله فارغاً). */
export const isPdfName = (name?: string | null) => /\.pdf$/i.test(String(name ?? "").trim());

/** ما يُقال عن ملفٍ قبل رفعه — أو null حين يصلح. */
export const pdfProblem = (file?: { name?: string; size?: number } | null): string | null => {
    if (!file) return "أرفق ملف اللائحة (PDF)";
    if (!isPdfName(file.name)) return "ملف اللائحة يجب أن يكون PDF — حوّله إلى PDF ثم ارفعه";
    // busboy يقطع الملف حين يبلغ الحدّ نفسه: ما يُقبل أصغر منه.
    if ((file.size ?? 0) >= MAX_PDF_BYTES) return "حجم الملف أكبر من 10 ميغابايت";
    return null;
};

/** ما يُقال عن النموذج قبل الحفظ — أو null حين يصلح. الملف مطلوب عند الإضافة وحدها. */
export const formProblem = (
    { title, file }: { title?: string | null; file?: { name?: string; size?: number } | null },
    { requireFile }: { requireFile: boolean },
): string | null => {
    if (!String(title ?? "").trim()) return "اكتب عنوان اللائحة";
    if (file || requireFile) return pdfProblem(file);
    return null;
};

const normalize = (text?: string | null) => String(text ?? "")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .toLowerCase().trim();

/** البحث في العنوان والوصف، بلا تشكيل ولا فرق بين الهمزات. */
export const searchRegulations = <T extends Pick<Regulation, "title" | "description">>(rows: T[], query: string): T[] => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    if (!words.length) return rows;
    return rows.filter((row) => {
        const text = normalize(`${row.title} ${row.description ?? ""}`);
        return words.every((word) => text.includes(word));
    });
};

/**
 * لحظةٌ كما يكتبها الخادم (@date): «2026-12-27 03:26:25» بتوقيت مسقط بلا منطقة. تُقرأ
 * +04:00 صراحةً — قراءتها بتوقيت المتصفح تجعلها ساعاتٍ في المستقبل أو الماضي خارج عُمان.
 */
export const muscatInstant = (value?: string | null): number => {
    const text = String(value ?? "").trim();
    if (!text) return NaN;
    const plain = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)$/.exec(text);
    return new Date(plain ? `${plain[1]}T${plain[2]}+04:00` : text).getTime();
};

/** «جديدة»: وصلت الفرقَ في الأيام الأخيرة — نشرها النادي أو أصدر لها ملفاً جديداً. */
export const RECENT_DAYS = 14;
// فرق ساعة المتصفح عن الخادم بدقائق لا يُسقط «جديدة» عمّا نُشر الآن.
const CLOCK_SKEW_MS = 10 * 60 * 1000;
export const isRecent = (publishedAt?: string | null, now: Date = new Date(), days = RECENT_DAYS) => {
    const at = muscatInstant(publishedAt);
    if (Number.isNaN(at)) return false;
    const age = now.getTime() - at;
    return age >= -CLOCK_SKEW_MS && age <= days * 24 * 60 * 60 * 1000;
};

/** نصّ رفض الخادم كما كتبه — أو جملةٌ عامة. */
export const serverMessage = (error: any, fallback = "تعذّر الحفظ — حاول مرة أخرى") =>
    error?.graphQLErrors?.[0]?.message || error?.message || fallback;
