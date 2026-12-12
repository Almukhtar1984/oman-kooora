// محاضر الاجتماعات (وثيقة العميل 2026-12-10، الأقسام 7 و10–13) — قرارات الواجهة المحضة:
// الحالات وألوانها، وما ينتظر المستخدم، ومسودة المحرّر. الخادم يقرّر الصلاحيات ويعيد كل
// فحص. والملف نفسه في لوحتي النادي والفريق.

export type MinutesStatus = "draft" | "review" | "approval" | "approved";
export type MinutesTab = "mine" | "all" | "draft" | "pending" | "approved";

/** خطوات الاعتماد كما في وثيقة العميل: مسودة ← المراجعة ← الاعتماد ← معتمد. */
export const MINUTES_STEPS: { value: MinutesStatus; label: string }[] = [
    { value: "draft", label: "مسودة" },
    { value: "review", label: "المراجعة" },
    { value: "approval", label: "الاعتماد" },
    { value: "approved", label: "معتمد" },
];

export const MINUTES_COLORS: Record<string, string> = { draft: "gray", review: "orange", approval: "yellow", approved: "teal" };

/** الخطوة الحالية لشريط الخطوات؛ والمعتمد اكتمل. */
export const stepIndex = (status?: string | null): number => {
    if (status === "approved") return MINUTES_STEPS.length;
    return Math.max(0, MINUTES_STEPS.findIndex((step) => step.value === status));
};

export const MINUTES_TABS: { value: MinutesTab; label: string }[] = [
    { value: "mine", label: "تنتظر إجراءك" },
    { value: "all", label: "كل المحاضر" },
    { value: "draft", label: "قيد الإعداد" },
    { value: "pending", label: "بانتظار الاعتماد" },
    { value: "approved", label: "الأرشيف (المعتمدة)" },
];
export const isMinutesTab = (value: unknown): value is MinutesTab => MINUTES_TABS.some((tab) => tab.value === value);

export const PENDING_LABELS: Record<string, string> = {
    write: "أكمل المحضر وأرسله", review: "بانتظار مراجعتك", approve: "بانتظار اعتمادك", sign: "بانتظار توقيعك",
};

export const NOTE_LABELS: Record<string, { label: string; color: string }> = {
    comment: { label: "ملاحظة", color: "blue" },
    return: { label: "إعادة للمقرر", color: "orange" },
    reopen: { label: "إعادة فتح", color: "grape" },
};

export const SIGNER_OPTIONS = [
    { value: "chair", label: "الرئيس" },
    { value: "secretary", label: "المقرر" },
    { value: "members", label: "الأعضاء الحاضرون" },
];

// ───────────────────────── مسودة المحرّر ─────────────────────────

export type MinutesDraft = { bodyHtml: string; closingNotes: string; endedAt: string };

export const draftFrom = (minutes: any): MinutesDraft => ({
    bodyHtml: minutes?.bodyHtml || "", closingNotes: minutes?.closingNotes || "", endedAt: minutes?.endedAt || "",
});

// المحرّر يكتب HTML نفسه بصيغةٍ قد تختلف قليلاً عمّا حُفظ (rel على الرابط، فقرةٌ فارغة):
// لا يُعدّ ذلك تعديلاً لم يُحفظ.
const comparable = (html: string) => String(html || "")
    .replace(/\s(target|rel|class)="[^"]*"/g, "")
    .replace(/<p><\/p>/g, "")
    .replace(/&nbsp;/g, " ")
    .trim();

export const isDirty = (draft: MinutesDraft, saved: MinutesDraft): boolean =>
    comparable(draft.bodyHtml) !== comparable(saved.bodyHtml)
    || draft.closingNotes.trim() !== saved.closingNotes.trim()
    || draft.endedAt !== saved.endedAt;

export const isBlankHtml = (html?: string | null): boolean =>
    !String(html || "").replace(/<[^>]*>/g, "").replace(/&nbsp;|\s/g, "");

/** ما ينقص المحضر قبل إرساله للمراجعة — أو null. */
export const submitProblemOf = (draft: MinutesDraft): string | null => {
    if (isBlankHtml(draft.bodyHtml)) return "اكتب نص المحضر أولاً";
    if (!draft.endedAt) return "اكتب وقت انتهاء الاجتماع";
    return null;
};

export const toMinutesInput = (draft: MinutesDraft) => ({
    bodyHtml: draft.bodyHtml, closingNotes: draft.closingNotes.trim() || null, endedAt: draft.endedAt || null,
});

/** خطأٌ لأن غيره حفظ قبله: ما كتبه يبقى في المحرّر، ولا يُحدَّث من تحته. */
export const isStaleError = (error: any): boolean => error?.graphQLErrors?.[0]?.extensions?.code === "STALE";

/** «لديك محضران ينتظران إجراءً منك». */
export const waitingMinutesText = (count: number): string => {
    if (count === 1) return "لديك محضرٌ ينتظر إجراءً منك";
    if (count === 2) return "لديك محضران ينتظران إجراءً منك";
    return `لديك ${count} ${count <= 10 ? "محاضر" : "محضراً"} تنتظر إجراءً منك`;
};

/** حال التوقيعات في سطر: «وقّع 1 من 2». */
export const signaturesSummary = (signers: { signed?: boolean | null }[] = []): string =>
    (signers.length ? `وقّع ${signers.filter((s) => s.signed).length} من ${signers.length}` : "");
