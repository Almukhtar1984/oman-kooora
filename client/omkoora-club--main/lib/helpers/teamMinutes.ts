// محاضر الفرق الواردة إلى النادي (طلب العميل 2026-12-13) — قرارات الواجهة المحضة: أسماء
// الحالات عند كل طرف، وخطوات المتابعة، والتصفية. الخادم يقرّر الصلاحيات ويعيد كل فحص.
// الملف نفسه في لوحتي النادي والفريق.

export type SubmissionStatus = "sent" | "received" | "reviewed" | "approved" | "returned" | "superseded";

export const SUBMISSION_COLORS: Record<string, string> = {
    sent: "blue", received: "cyan", reviewed: "indigo", approved: "teal", returned: "orange", superseded: "gray",
};

/** كما يقرؤها النادي؛ والفريق يقرأ statusLabel من الخادم («استلمه النادي»). */
export const CLUB_STATUS_LABELS: Record<string, string> = {
    sent: "جديد", received: "مُستلَم", reviewed: "تمت مراجعته", approved: "معتمد", returned: "أُعيد للفريق", superseded: "حلّت محلّه نسخة أحدث",
};

/** تصفية النادي بالحالة. open: كل ما ينتظر قراره. */
export const CLUB_STATUS_FILTERS = [
    { value: "open", label: "بانتظار قرار النادي" },
    { value: "sent", label: "جديدة لم تُفتح" },
    { value: "received", label: "مُستلَمة" },
    { value: "reviewed", label: "تمت مراجعتها" },
    { value: "approved", label: "معتمدة" },
    { value: "returned", label: "أُعيدت للفرق" },
];
export const isClubStatusFilter = (value: unknown): value is string => CLUB_STATUS_FILTERS.some((s) => s.value === value);

/** تصفية القائمة تُحمل إلى المحضر وتعود منه: «محاضر الفرق» يرجع إلى الفريق والحالة نفسيهما. */
export const listQuery = ({ status, team }: { status?: unknown; team?: unknown }): string => {
    const parts = [isClubStatusFilter(status) ? `status=${status}` : "", typeof team === "string" && team ? `team=${encodeURIComponent(team)}` : ""].filter(Boolean);
    return parts.length ? `?${parts.join("&")}` : "";
};

/** «فريق الشباب» أو «الشباب» في بيانات الفرق: كلاهما يُقرأ «فريق الشباب». */
export const teamTitle = (name?: string | null): string => {
    const clean = String(name || "").trim();
    if (!clean) return "فريق";
    return /^(ال)?فريق/.test(clean) ? clean : `فريق ${clean}`;
};

export type TrackStep = { key: string; label: string; by: string | null; at: string | null };

/**
 * خطوات المتابعة: أُرسل ← استُلم ← رُوجع ← القرار، وعلى كلٍّ من فعلها ومتى. ما لم يحدث بعد
 * يُسمّى باسمه («استلام النادي») لا بصيغة ما حدث.
 */
export const trackSteps = (submission: any): TrackStep[] => [
    { key: "sent", label: "أُرسل إلى النادي", by: submission?.senderName || null, at: submission?.sentAt || null },
    { key: "received", label: submission?.receivedAt ? "استلمه النادي" : "استلام النادي", by: submission?.receiverName || null, at: submission?.receivedAt || null },
    { key: "reviewed", label: submission?.reviewedAt ? "راجعه النادي" : "مراجعة النادي", by: submission?.reviewerName || null, at: submission?.reviewedAt || null },
    {
        key: "decided", label: submission?.status === "returned" ? "أعاده للتعديل" : submission?.status === "approved" ? "اعتمده النادي" : "قرار النادي",
        by: submission?.deciderName || null, at: submission?.decidedAt || null,
    },
];

/** عدد الخطوات المكتملة. */
export const trackIndex = (status?: string | null): number =>
    ({ sent: 1, received: 2, reviewed: 3, approved: 4, returned: 4 } as Record<string, number>)[String(status)] ?? 1;

/** «لم يوقّعه بعد: سالم، ناصر» — من له حساب؛ ومن بلا حساب يوقّع على الورق. */
export const unsignedNames = (signers: { name: string; signed?: boolean | null; hasAccount?: boolean | null }[] = []): string[] =>
    signers.filter((signer) => signer.hasAccount && !signer.signed).map((signer) => signer.name);

/** كل مرفقات المحضر في قائمةٍ واحدة، ومع كلٍّ موضعه. */
export const documentFiles = (doc: any): { id: string; label: string; place: string | null }[] => [
    ...(doc?.files || []).map((f: any) => ({ id: f.id, label: f.label || "ملف", place: null })),
    ...(doc?.agenda || []).flatMap((item: any) => (item.files || []).map((f: any) => ({ id: f.id, label: f.label || "ملف", place: `البند ${item.number}` }))),
    ...(doc?.decisions || []).flatMap((d: any) => (d.files || []).map((f: any) => ({ id: f.id, label: f.label || "ملف", place: `القرار ${d.number}` }))),
];
