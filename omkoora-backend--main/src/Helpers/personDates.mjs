// تاريخ الميلاد كما يصل من نوافذ الإضافة والتعديل (2026-12-29).
//
// كانت النوافذ ترسل لتاريخ ميلادٍ فارغ النصّ «Invalid Date» (dayjs(null).format())، فحُفظ في
// people.date_birth — والعمود نصٌّ حرّ (STRING NOT NULL) لا يرفضه. ويُعامَل الآن كما يعامل
// readPlayerSheet ما لا يُقرأ: في التعديل يبقى المحفوظ كما هو، وفي الإنشاء يُترك فارغاً —
// ولا يسقط الحفظ كله. والفارغ (null أو "") يُكتب "" لأن العمود لا يقبل null.
//
// لا قراءة صيغٍ هنا: «Invalid Date» وأخواتها مما تنتجه النوافذ وحده. قارئ تاريخ الميلاد
// (Helpers/birthDate.mjs في fix/birth-dates) هو من يقرأ الصيغ القديمة والمقلوبة.
//
// وتواريخ العضوية (membership_date…) ينظّفها النموذج نفسه (sanitizeDate في ClubManagement
// وMembers وTechnicalApparatus): «Invalid Date» والفارغ null.

import { formatBirthDate } from "./birthDate.mjs";
import { muscatDate } from "./omanTime.mjs";

const BROKEN = /^(invalid date|nan(-nan)*|undefined|null)$/i;

/** هل هذا نصّ تاريخٍ مكسور مما تنتجه نافذة؟ («Invalid Date»، «NaN-NaN-NaN»، Date غير صالح) */
export const isBrokenDate = (value) => (value instanceof Date
    ? Number.isNaN(value.getTime())
    : typeof value === "string" && BROKEN.test(value.trim()));

const empty = (value) => value === null || (typeof value === "string" && value.trim() === "");

/**
 * رقعة الشخص للتعديل: تاريخ ميلادٍ مكسور لا يُكتب (يبقى المحفوظ)، والفارغ "".
 * @returns {object} نسخةٌ من الرقعة
 */
export const personPatchDates = (patch) => {
    if (!patch || typeof patch !== "object" || !("date_birth" in patch)) return patch;
    const out = { ...patch };
    if (out.date_birth === undefined || isBrokenDate(out.date_birth)) delete out.date_birth;
    else if (empty(out.date_birth)) out.date_birth = "";
    return out;
};

/** الشخص للإنشاء: تاريخ ميلادٍ مكسور أو فارغ يُترك فارغاً "". */
export const personCreateDates = (person) => {
    if (!person || typeof person !== "object") return person;
    const out = { ...person };
    if (out.date_birth === undefined || empty(out.date_birth) || isBrokenDate(out.date_birth)) out.date_birth = "";
    return out;
};

// ── تاريخ بداية العضوية للأعضاء والجهاز الفني (2026-12-29) ──
//
// members.membership_date وtechnical_apparatus.membership_date عمودان NOT NULL. فإضافة عضوٍ أو
// فنيٍّ بلا تاريخ بداية، أو مسحه في التعديل، كانت تُسقط الحفظ — وفي التعديل بعد أن يُحفظ الشخص،
// فيُحفظ نصف التعديل. يُرفض قبل أي كتابة برسالةٍ واضحة. (لإدارة النادي يقبل النموذج null.)

export const MEMBERSHIP_START_MISSING = "اختر تاريخ بداية العضوية";

const readableDate = (value) => {
    if (value instanceof Date) return !Number.isNaN(value.getTime());
    if (typeof value !== "string") return false;
    const text = value.trim();
    if (!text || isBrokenDate(text)) return false;
    return !Number.isNaN(new Date(text).getTime());
};

/**
 * لماذا لا يُكتب هذا العضو أو الفني بتاريخ بدايته — أو null. في الإنشاء مطلوب؛ وفي التعديل
 * لا يُسأل عمّا لم يُرسَل (يبقى المحفوظ)، ويُرفض ما أُرسل فارغاً أو لا يُقرأ.
 */
export const membershipStartProblem = (content, { creating = false } = {}) => {
    const sent = Boolean(content) && Object.prototype.hasOwnProperty.call(content, "membership_date")
        && content.membership_date !== undefined;
    if (!sent) return creating ? MEMBERSHIP_START_MISSING : null;
    return readableDate(content.membership_date) ? null : MEMBERSHIP_START_MISSING;
};

// ── تاريخ ميلادٍ في المستقبل (2026-12-30) ──
//
// نافذةٌ كانت تحفظ تاريخ ميلادٍ في المستقبل (اختيارٌ خاطئ في التقويم، أو سنةٌ قُلبت)، فيُحسب
// للشخص عمرٌ سالب وفئةٌ عمرية خاطئة. يُرفض قبل أي كتابة برسالةٍ عربية — دون أن يمنع تعديل سجلٍّ
// قديم لم يُلمس تاريخه: ما أُرسل كما هو مخزَّنٌ لا يُسأل عنه.


export const BIRTH_IN_FUTURE = "تاريخ الميلاد في المستقبل — اختر تاريخ الميلاد الصحيح ثم احفظ";

/**
 * لماذا لا يُحفظ تاريخ الميلاد هذا — أو null. stored: المخزَّن الآن (في التعديل)؛ إن أُرسل هو نفسه
 * لا يُسأل عنه. والفارغ والمكسور وما لا يُقرأ لا يُسأل عنها هنا (لها قواعدها أعلاه).
 */
export const futureBirthProblem = (sent, { stored = undefined, today = muscatDate() } = {}) => {
    if (sent === undefined || sent === null || empty(sent) || isBrokenDate(sent)) return null;
    const date = formatBirthDate(sent);
    if (!date) return null;
    if (stored !== undefined && stored !== null && formatBirthDate(stored) === date) return null;
    return date > today ? BIRTH_IN_FUTURE : null;
};
