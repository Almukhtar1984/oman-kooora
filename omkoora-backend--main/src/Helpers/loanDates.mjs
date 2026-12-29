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

// ——— تعديل التاريخين والاعتماد النهائي (2026-12-29) ———
//
// ست إعارات على الطريق مضت نهايتها قبل اعتمادها، وثلاث منها تنتهي يوم إرسالها: لو اعتُمدت لعاد
// لاعبها في الجولة الليلية نفسها. فإعارةٌ لم تُقبل بعد لا تأخذ نهايةً مضت، ولا تُعتمد نهائياً
// بنهايةٍ غائبة أو مضت. واليوم بتوقيت عُمان (omanTime.muscatDate): ما يراه النادي في تقويمه.

export const LOAN_END_PASSED_EDIT = "تاريخ نهاية الإعارة مضى — اختر تاريخاً من اليوم فصاعداً";
export const LOAN_END_PASSED_APPROVE = "تاريخ نهاية الإعارة مضى — عدّله من صفحة الإعارات ← تمديد، ثم اعتمد";
export const LOAN_END_MISSING_APPROVE = "لا تاريخ نهاية لهذه الإعارة — حدّده من صفحة الإعارات ← تمديد، ثم اعتمد";

/** نهايةٌ مضت لإعارةٍ لم تُقبل بعد: لا تُكتب. والمقبولة تُصحَّح كما شاء طرفاها. */
export const loanEditProblem = ({ status, date_end } = {}, today) => {
    const end = isoDay(date_end);
    if (status !== "accepted" && end && today && end < today) return LOAN_END_PASSED_EDIT;
    return null;
};

/** ما يمنع الاعتماد النهائي لإعارة — { code, message } أو null. */
export const loanApprovalProblem = ({ date_end } = {}, today) => {
    const end = isoDay(date_end);
    if (!end) return { code: "LOAN_END_MISSING", message: LOAN_END_MISSING_APPROVE };
    if (today && end < today) return { code: "LOAN_END_PASSED", message: LOAN_END_PASSED_APPROVE };
    return null;
};
