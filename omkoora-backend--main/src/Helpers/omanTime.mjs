/**
 * توقيت عُمان — مرجع الأوقات كلها في المنصة.
 *
 * عملية الخادم تعمل بتوقيت برلين، وقاعدة البيانات تُكتب وتُقرأ بإزاحة ثابتة
 * (+02:00 في Config/DBContact). اللحظة المخزّنة صحيحة، والخطأ كان في كتابتها
 * بساعة العملية. فما يقرؤه الناس يمرّ من هنا، ولا يتأثر بتوقيت الخادم.
 */

// مسقط UTC+4 بلا توقيت صيفي.
export const MUSCAT_OFFSET_MS = 4 * 60 * 60 * 1000;

/** تاريخ أجزاؤه بـgetUTC* هي ساعة مسقط. للكتابة فقط، لا للمقارنة. */
export const muscatClock = (date) => new Date(new Date(date).getTime() + MUSCAT_OFFSET_MS);

/** «YYYY-MM-DD» بتوقيت مسقط. */
export const muscatDate = (date = new Date()) => muscatClock(date).toISOString().slice(0, 10);
/** «HH:MM» بتوقيت مسقط. */
export const muscatTime = (date = new Date()) => muscatClock(date).toISOString().slice(11, 16);
/** السنة كما يراها النادي: ليلة رأس السنة تبدأ في مسقط قبل برلين. */
export const muscatYear = (date = new Date()) => muscatClock(date).getUTCFullYear();

/** «YYYY-MM-DD HH:MM» بتوقيت مسقط، أو null. */
export const muscatStamp = (date) => {
    if (!date || Number.isNaN(new Date(date).getTime())) return null;
    return `${muscatDate(date)} ${muscatTime(date)}`;
};
