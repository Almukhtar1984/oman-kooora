// حدود الخانات النصية القصيرة: ما يزيد على عموده يُقال لكاتبه قبل الكتابة، باسم الخانة وحدّها.
//
// «تعذّر إرسال طلب التسجيل إلى النادي — لم يُسجَّل العضو، حاول مرة أخرى» (2026-12-30): أربع
// محاولاتٍ لتسجيل عضوٍ سقطت على «Data too long for column 'first_name'»، فالعمود varchar(20)،
// والمستخدم لم يُقل له ما الخطأ ولا أين. والإعادة لا تصلح شيئاً.
//
// الحدّ من تعريف النموذج نفسه (types.STRING(20))، لا من رقمٍ يُكتب هنا ثانيةً: إن اتّسع عمودٌ
// في النموذج اتّسع فحصه معه. ولا يُقصّ شيء: ما لا يتّسع له العمود يُرفض بسببه.

import { ApolloError } from "apollo-server-express";

/** أسماء الخانات كما يراها المستخدم في النماذج. */
export const FIELD_LABELS = {
    first_name: "الاسم الأول",
    second_name: "الاسم الثاني",
    third_name: "الاسم الثالث",
    tribe: "القبيلة",
    phone: "رقم الهاتف",
    card_number: "الرقم المدني",
    membership_number: "رقم العضوية",
    occupation: "الوظيفة",
    classification: "الصفة",
    job: "العمل",
    activity: "النشاط",
    player_center: "مركز لاعب",
    number: "رقم القميص",
    type: "النوع",
    note: "الملاحظة",
    email: "البريد الإلكتروني",
    name: "الاسم",
    manager_name: "اسم المدير",
};

/** عدد الحروف كما يعدّها عمود utf8mb4: حرفٌ لكل رمز، لا لكل وحدة UTF-16. */
export const charCount = (value) => [...String(value ?? "")].length;

// المسافات في آخر النص لا تُفشل الكتابة: MySQL يقصّها من VARCHAR بلا خطأ.
const counted = (value) => charCount(String(value).replace(/ +$/, ""));

/** «20 حرفاً»، «5 أحرف»، «100 حرف». */
export const letters = (n) => {
    const tail = n % 100;
    if (tail >= 3 && tail <= 10) return `${n} أحرف`;
    if (tail >= 11 && tail <= 99) return `${n} حرفاً`;
    return `${n} حرف`;
};

/** طول العمود النصي في النموذج، أو null لغير النصي (TEXT، تاريخ، رقم…). */
export const columnLimit = (Model, field) => {
    const type = Model?.rawAttributes?.[field]?.type;
    if (!type || !["STRING", "CHAR"].includes(type.key)) return null;
    const length = type.options?.length ?? type._length;
    return Number.isInteger(length) && length > 0 ? length : null;
};

export const tooLongMessage = ({ label, max, length }) =>
    `«${label}» ${letters(max)} على الأكثر، والمكتوب ${letters(length)} — اختصره ثم أرسل`;

/**
 * أول خانةٍ في values أطول من عمودها في Model: { field, label, max, length, message } أو null.
 * fields يحصر الفحص (وإلا فكل خانةٍ نصية في values لها عمود)، وlabels يسمّي ما ليس في FIELD_LABELS.
 */
export const tooLongProblem = (Model, values, { fields, labels = {} } = {}) => {
    if (!values || typeof values !== "object") return null;
    for (const field of fields || Object.keys(values)) {
        const value = values[field];
        if (typeof value !== "string") continue;
        const max = columnLimit(Model, field);
        if (!max) continue;
        const length = counted(value);
        if (length <= max) continue;
        const label = labels[field] || FIELD_LABELS[field] || field;
        return { field, label, max, length, message: tooLongMessage({ label, max, length }) };
    }
    return null;
};

/** أول مشكلةٍ في عدّة أزواج [Model, values]. */
export const firstTooLong = (...pairs) => {
    for (const [Model, values, options] of pairs) {
        const problem = tooLongProblem(Model, values, options);
        if (problem) return problem;
    }
    return null;
};

export const tooLongError = (problem) =>
    new ApolloError(problem.message, "FIELD_TOO_LONG", { field: problem.field, max: problem.max });

const DATA_TOO_LONG = /Data too long for column '([^']+)'/;

/**
 * ما فات الفحص فرفضته القاعدة («Data too long for column 'x'»): الرسالة نفسها بالعربية، والحدّ
 * من النماذج إن اتّفقت كلها على طول العمود. models: النماذج التي يُبحث فيها.
 */
export const tooLongFromDatabase = (error, models = {}) => {
    const text = String(error?.original?.sqlMessage || error?.parent?.sqlMessage || error?.message || error || "");
    const match = text.match(DATA_TOO_LONG);
    if (!match) return null;
    const field = match[1];
    const label = FIELD_LABELS[field] || field;
    const limits = new Set(Object.values(models).map((Model) => columnLimit(Model, field)).filter(Boolean));
    const max = limits.size === 1 ? [...limits][0] : null;
    return {
        field, label, max, length: null,
        message: max
            ? `«${label}» ${letters(max)} على الأكثر — اختصره ثم أرسل`
            : `«${label}» أطول مما تتّسع له خانته — اختصره ثم أرسل`,
    };
};
