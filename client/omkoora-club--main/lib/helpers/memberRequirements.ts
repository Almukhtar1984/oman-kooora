// مرفقات «تسجيل عضو جديد» بأسمائها، والنادي يكتب ما يطلبه (العميل، 2026-12-06).
//
// «البطاقة المدنية الوجه الأمامي والخلفي… هذا مسؤولية قانونية، نلغيها».
// «خلي النادي هو يكتب ايش المرفقات… يجب أن يرفق كذا وكذا بناءً على طلب النادي».
// «يرفق ويكتب اسمه: مرفق رقم واحد، مرفق رقم اثنين…».
//
// والخادم يقرّر الشيء نفسه (memberRegistration.mjs) — الملف نفسه في لوحتي النادي والفريق.

/** بنود النادي: خمسة على الأكثر. */
export const MAX_REQUIREMENTS = 5;
export const MAX_REQUIREMENT_LENGTH = 100;
/** طلب الرفع يحمل عشرة ملفات: الصورة الشخصية والاستمارتان، وسبعة للمرفقات. */
export const MAX_ATTACHMENTS = 7;

export const cleanLabel = (value: string | null | undefined) =>
    String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_REQUIREMENT_LENGTH);

/** البنود كما تُحفظ: نظيفة، بلا فارغ ولا تكرار، خمسة على الأكثر. */
export const cleanRequirements = (items: (string | null | undefined)[] = []) => {
    const seen = new Set<string>();
    return items.map(cleanLabel)
        .filter((item) => item && !seen.has(item) && Boolean(seen.add(item)))
        .slice(0, MAX_REQUIREMENTS);
};

/** هل تغيّر ما في النموذج عمّا حُفظ؟ */
export const requirementsChanged = (saved: string[] = [], draft: string[] = []) =>
    JSON.stringify(cleanRequirements(saved)) !== JSON.stringify(cleanRequirements(draft));

export type OtherAttachment = { label: string; file: File | null };

/** كم مرفقاً آخر يبقى للفريق بعد بنود النادي. */
export const otherSlots = (requirementsCount: number) => Math.max(0, MAX_ATTACHMENTS - requirementsCount);

/** بنود النادي التي لم يُرفق لها ملف. */
export const missingRequired = (requirements: string[], files: Record<string, File | null | undefined>) =>
    requirements.filter((item) => !files[item]);

/** المرفق الآخر يُرفق ويُسمّى: ملفٌ بلا اسم أو اسمٌ بلا ملف ناقص. */
export const otherProblem = (other: OtherAttachment) => {
    if (other.file && !cleanLabel(other.label)) return "اكتب اسم المرفق";
    if (!other.file && cleanLabel(other.label)) return "أرفق الملف";
    return null;
};

/**
 * ما يُرسل: الملفات بترتيبها وأسماؤها بالترتيب نفسه — بنود النادي أولاً، ثم
 * المرفقات الأخرى. الخادم يطابق كل بندٍ باسمه.
 */
export const buildAttachments = (
    requirements: string[],
    requiredFiles: Record<string, File | null | undefined>,
    others: OtherAttachment[],
) => {
    const files: File[] = [];
    const labels: string[] = [];
    requirements.forEach((item) => {
        const file = requiredFiles[item];
        if (file) { files.push(file); labels.push(item); }
    });
    others.forEach((other) => {
        if (other.file) { files.push(other.file); labels.push(cleanLabel(other.label)); }
    });
    return {files, labels};
};
