// حدود خانات الاسم وما يجاورها كما في أعمدة قاعدة البيانات: ما يزيد يُقال تحت خانته قبل
// الإرسال، باسمها وحدّها. والخادم يفحص الشيء نفسه (Helpers/fieldLimits.mjs) فيرفض ما فات.
//
// «تعذّر إرسال طلب التسجيل إلى النادي — لم يُسجَّل العضو، حاول مرة أخرى» (2026-12-30): الاسم
// كاملاً كُتب في «الاسم الأول»، والعمود 20 حرفاً، فسقط الطلب أربع مرات ولم يُقل لماذا.

type Limit = { label: string; max: number };

/** الخانة باسمها أينما كانت في النموذج («first_name» أو «person.first_name»). */
const BY_NAME: Record<string, Limit> = {
    first_name: { label: "الاسم الأول", max: 20 },
    second_name: { label: "الاسم الثاني", max: 20 },
    third_name: { label: "الاسم الثالث", max: 20 },
    tribe: { label: "القبيلة", max: 20 },
    card_number: { label: "الرقم المدني", max: 50 },
    occupation: { label: "الوظيفة", max: 50 },
};

/** وما يختلف حدّه بجدوله: هاتف الشخص (people) 15، وهاتف سجلّ العضوية 20. */
const BY_PATH: Record<string, Limit> = {
    "person.phone": { label: "رقم الهاتف", max: 15 },
    "manager.phone": { label: "رقم الهاتف", max: 15 },
    "user.person.phone": { label: "رقم الهاتف", max: 15 },
};

export const limitFor = (path: string): Limit | null => {
    if (BY_PATH[path]) return BY_PATH[path];
    const name = path.split(".").pop() || "";
    return BY_NAME[name] || null;
};

/** عدد الحروف كما يعدّها عمود utf8mb4: حرفٌ لكل رمز. */
export const charCount = (value: unknown) => Array.from(String(value ?? "")).length;

/** «20 حرفاً»، «5 أحرف»، «100 حرف». */
export const letters = (n: number) => {
    const tail = n % 100;
    if (tail >= 3 && tail <= 10) return `${n} أحرف`;
    if (tail >= 11 && tail <= 99) return `${n} حرفاً`;
    return `${n} حرف`;
};

export const tooLongText = ({ label, max }: Limit, length: number) =>
    `${label} ${letters(max)} على الأكثر، والمكتوب ${letters(length)} — اختصره`;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
    Boolean(value) && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;

/** أخطاء الخانات الأطول من أعمدتها، بمسار Mantine («person.first_name»): { مسار: رسالة }. */
export const fieldLengthErrors = (values: unknown, prefix = ""): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!isPlainObject(values)) return errors;
    for (const [key, value] of Object.entries(values)) {
        const path = prefix ? `${prefix}.${key}` : key;
        if (isPlainObject(value)) {
            Object.assign(errors, fieldLengthErrors(value, path));
            continue;
        }
        if (typeof value !== "string") continue;
        const limit = limitFor(path);
        // المسافات في آخر النص لا تُحتسب: القاعدة تقصّها بلا خطأ.
        const length = charCount(value.replace(/ +$/, ""));
        if (limit && length > limit.max) errors[path] = tooLongText(limit, length);
    }
    return errors;
};
