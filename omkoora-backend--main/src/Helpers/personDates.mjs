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
