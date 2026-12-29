// تاريخا الإعارة (2026-12-29).
//
// loanCleanup (Schedule) يعيد اللاعب حين تمضي نهاية إعارته (date_end < الآن)، وNULL لا يطابقه
// أبداً: إعارةٌ بلا نهاية تُقبل ولا يعود لاعبها إلى فريقه، بلا أي تنبيه. وكانت إعارة النادي بلا
// تاريخين تُكتب بتاريخ اليوم (dayjs(undefined)) فيعود اللاعب في الجولة التالية. فطلب الإعارة لا
// يُكتب بلا تاريخَي بداية ونهاية، ولا بنهايةٍ قبل البداية — برسالة نسخة الفريق نفسها.

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** YYYY-MM-DD لتاريخٍ قائم في التقويم (والوقت بعده يُترك)، أو null. */
export const isoDay = (value) => {
    if (value === null || value === undefined) return null;
    const text = (value instanceof Date ? (Number.isNaN(value.getTime()) ? "" : value.toISOString()) : String(value)).trim().slice(0, 10);
    const match = ISO.exec(text);
    if (!match) return null;
    const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? text : null;
};

export const LOAN_DATES_MISSING = "حدد تاريخ بداية ونهاية الإعارة";
export const LOAN_DATES_ORDER = "تاريخ النهاية يجب أن يكون بعد تاريخ البداية";

/** لماذا لا يُكتب طلب الإعارة بهذين التاريخين — أو null. */
export const loanDatesProblem = ({ date_start, date_end } = {}) => {
    const start = isoDay(date_start);
    const end = isoDay(date_end);
    if (!start || !end) return LOAN_DATES_MISSING;
    if (end < start) return LOAN_DATES_ORDER;
    return null;
};
