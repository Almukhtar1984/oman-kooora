// تنبيه الرسوم في رئيسية الفريق (العميل، 2026-12-20).
//
// النادي «يرسل للفريق تعميماً: الرجاء سداد الرسوم… يظهر في الواجهة». والمطالبة
// نفسها هي التعميم: كل ما لم يُدفع بعد يظهر بارزاً أعلى الرئيسية، ويختفي وحده حين
// يُرفع إيصاله — بلا إدخالٍ مزدوج ولا نافذةٍ تفرض نفسها.
//
// قرارات محضة: لا واجهة.

export type FeeClaim = {
    id: string;
    label?: string | null;
    fee_type?: string | null;
    subject?: string | null;
    note?: string | null;
    amount?: number | string | null;
    status?: string | null;
    year?: number | null;
    decision_note?: string | null;
};

/**
 * ما على الفريق الآن: المطالبات التي تنتظر الدفع. والإيصال المرفوض يعيد مطالبته
 * إلى الانتظار (decidePayment)، فتعود إلى التنبيه مع سبب الرفض.
 */
export const owedClaims = (rows?: FeeClaim[] | null): FeeClaim[] =>
    (rows || []).filter((row) => row?.status === "waiting");

export const formatAmount = (amount?: number | string | null) =>
    `${(Number(amount) || 0).toLocaleString("en-US")} ر.ع`;

/** «رسوم انتساب فريق للنادي» — ومعها اللاعب إن كانت المطالبة عنه. */
export const claimTitle = (row: FeeClaim) =>
    `رسوم ${row.label || "مطلوبة"}${row.subject ? ` — ${row.subject}` : ""}`;

/** بيان المطالبة كما كتبه النادي، وإلا سنتها. */
export const claimDetail = (row: FeeClaim): string | null =>
    String(row.note ?? "").trim() || (row.year ? `لعام ${row.year}م` : null);

/** «رسوم انتساب فريق للنادي — رسوم انتساب الفريق للنادي لعام 2027م — 100 ر.ع» */
export const claimLine = (row: FeeClaim) =>
    [claimTitle(row), claimDetail(row), formatAmount(row.amount)].filter(Boolean).join(" — ");

export const owedTotal = (rows?: FeeClaim[] | null) =>
    Math.round(owedClaims(rows).reduce((sum, row) => sum + (Number(row.amount) || 0), 0) * 100) / 100;

/** صفحة المدفوعات مفتوحةً على هذه المطالبة. */
export const payHref = (row: FeeClaim) => `/payments?pay=${encodeURIComponent(row.id)}`;
