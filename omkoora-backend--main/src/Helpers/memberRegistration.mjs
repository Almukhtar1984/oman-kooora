// «تسجيل عضو جديد» — بابٌ واحد بدل ثلاثة (العميل، 2026-11-08).
//
// كان الفريق يختار قبل أن يسجّل: لاعب؟ جهاز فني؟ مجلس إدارة؟ «في فرق ما عارفة…
// تقول هنا أروح اللاعب ولا الجهاز الفني ولا مجلس الإدارة». الآن يسجّل العضو
// فيدخل العضوية مباشرة، والنادي يعتمد العضوية — «النادي ما يهمه لاعب أو جهاز
// فني، أهم حاجة تسجيل عضو» — ثم يختار الفريق تصنيفه من بطاقته.
//
// قرارات محضة: لا قاعدة بيانات.

import { ageOn } from "./requestFile.mjs";

const toAsciiDigits = (text) => String(text ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/** الرقم المدني كما يُخزَّن: أرقام لاتينية بلا فراغات. */
export const normalizeCardNumber = (value) => toAsciiDigits(value).replace(/\s+/g, "").trim();

const REQUIRED = [
    ["first_name", "الاسم الأول"],
    ["second_name", "الاسم الثاني"],
    ["tribe", "القبيلة"],
    ["card_number", "الرقم المدني"],
    ["phone", "رقم الهاتف"],
    ["date_birth", "تاريخ الميلاد"],
];

/** ما ينقص طلب التسجيل، أو null حين يكتمل. */
export const registrationProblem = (content = {}) => {
    const missing = REQUIRED.filter(([key]) => !String(content?.[key] ?? "").trim()).map(([, label]) => label);
    if (missing.length) return `أكمل: ${missing.join("، ")}`;
    const card = normalizeCardNumber(content.card_number);
    if (!/^\d{6,12}$/.test(card)) return "الرقم المدني أرقامٌ من 6 إلى 12 خانة";
    const phone = normalizeCardNumber(content.phone);
    if (!/^\+?\d{8,15}$/.test(phone)) return "رقم الهاتف غير صالح";
    return null;
};

// مستندات الطلب (العميل، 2026-11-19): «استمارة طلب العضوية، وإذا كان أقل من 18
// تعهد ولي الأمر — هذا بالنسبة لتسجيل العضوية». فبغير الاستمارة لا يصل الطلب إلى
// النادي ناقصاً ثم يُرفض، والقاصر لا يُسجَّل بلا تعهد وليّه.

/** سنّ من يحتاج تعهد ولي الأمر: من هو دونها. */
export const GUARDIAN_AGE = 18;

// المرفقات بأسمائها، والنادي يكتب ما يطلبه (العميل، 2026-12-06).
//
// «البطاقة المدنية الوجه الأمامي والخلفي… هذا مسؤولية قانونية، نلغيها»: المنصة
// لا تطلب صور البطاقة المدنية. «خلي النادي هو يكتب ايش المرفقات… يجب أن يرفق
// كذا وكذا بناءً على طلب النادي»: النادي يكتب بنوده، والفريق يُرفق لكلٍّ منها
// ملفاً. وما زاد «مرفقات أخرى» يكتب الفريق اسم كلٍّ منها: «يرفق ويكتب اسمه».

/** طلب الرفع يحمل عشرة ملفات: الصورة الشخصية والاستمارتان، وسبعة للمرفقات. */
export const MAX_ATTACHMENTS = 7;
/** بنود النادي: خمسة على الأكثر، فيبقى للفريق مرفقان آخران على الأقل. */
export const MAX_CLUB_REQUIREMENTS = 5;
export const MAX_LABEL_LENGTH = 100;

const cleanLabel = (value) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LABEL_LENGTH);

/** بنود النادي كما خُزِّنت (JSON أو مصفوفة أو لا شيء) — نظيفة، بلا تكرار، خمسة على الأكثر. */
export const parseRequirements = (stored) => {
    let list = stored;
    if (typeof stored === "string") {
        try { list = JSON.parse(stored); } catch { return []; }
    }
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    return list.map(cleanLabel).filter((item) => item && !seen.has(item) && seen.add(item)).slice(0, MAX_CLUB_REQUIREMENTS);
};

/** ما يُخزَّن: JSON، أو null حين لا يطلب النادي شيئاً. */
export const serializeRequirements = (items) => {
    const clean = parseRequirements(items);
    return clean.length ? JSON.stringify(clean) : null;
};

/** لماذا تُرفض هذه البنود — أو null. */
export const requirementsProblem = (items) => {
    const list = (items || []).map(cleanLabel).filter(Boolean);
    if (list.length > MAX_CLUB_REQUIREMENTS) return `${MAX_CLUB_REQUIREMENTS} مرفقات مطلوبة على الأكثر`;
    if (new Set(list).size !== list.length) return "بندٌ مكرّر في المرفقات المطلوبة";
    if ((items || []).some((item) => String(item ?? "").trim().length > MAX_LABEL_LENGTH)) {
        return `اسم المرفق ${MAX_LABEL_LENGTH} حرف على الأكثر`;
    }
    return null;
};

/**
 * اسم كل مرفق كما يُحفظ: ما كتبه الفريق، أو «مرفق n» لما لم يُسمَّ.
 * القائمتان متوازيتان: الملف i اسمه labels[i].
 */
export const attachmentLabels = (count, labels = []) =>
    Array.from({ length: count }, (_, index) => cleanLabel(labels?.[index]) || `مرفق ${index + 1}`);

/** بنود النادي التي لم يُرفق لها ملف — بالاسم نفسه. */
export const missingRequirements = (requirements = [], labels = []) => {
    const attached = new Set((labels || []).map(cleanLabel));
    return parseRequirements(requirements).filter((item) => !attached.has(item));
};

/** هل يحتاج هذا العضو تعهد ولي الأمر؟ تاريخٌ لا يُقرأ لا يُلزم بشيء. */
export const needsGuardian = (birth, today = new Date()) => {
    const age = ageOn(birth, today);
    return age !== null && age < GUARDIAN_AGE;
};

/**
 * ما ينقص مستندات التسجيل، أو null حين تكتمل.
 * يكفي أن يكون الملف موجوداً: نوعه يُفحص حين يُحفظ.
 * requirements: بنود النادي، وlabels: أسماء المرفقات بترتيبها.
 * eformAccepted: النادي يقبل «استمارة طلب العضوية» الإلكترونية (تصدر مع الطلب) بدل الورقة.
 */
export const documentsProblem = (
    { date_birth, membership_form, guardian_form, attachments = [], labels = [], requirements = [], eformAccepted = false } = {},
    today = new Date(),
) => {
    const missing = [];
    if (!membership_form && !eformAccepted) missing.push("استمارة طلب العضوية");
    if (needsGuardian(date_birth, today) && !guardian_form) missing.push(`تعهد ولي الأمر (العضو دون ${GUARDIAN_AGE} سنة)`);
    const files = attachments || [];
    const named = attachmentLabels(files.length, labels);
    missing.push(...missingRequirements(requirements, named).map((item) => `${item} (بطلب النادي)`));
    if (missing.length) return `أرفق: ${missing.join("، ")}`;
    if (files.length > MAX_ATTACHMENTS) return `المرفقات ${MAX_ATTACHMENTS} ملفات على الأكثر`;
    return null;
};

// ما يُكتب في سجلّ العضوية عند «تعديل» — بلا الملفات المرفوعة.
//
// كانت نافذتا التعديل ترسلان الصورة التي لم تُرفع من جديد null، فيكتبها الخادم
// كما هي: يعدّل الفريق اسماً فتُمحى صورتا البطاقة. والملف يُستبدل بملفٍ يُرفع،
// ولا يُمحى بغيابه. والتاريخ الذي لا يُقرأ («Invalid Date» من حقلٍ فارغ) لا يُكتب.
const UPLOAD_KEYS = [
    "nationalID", "nationalIDBack", "personal_picture", "membership_form", "guardian_form", "attachments",
    "attachment_labels", "oldNationalID", "oldNationalIDBack", "oldPersonalPicture",
];
const DATE_KEYS = ["date_birth", "membership_date", "subscription_date"];

export const assemblyUpdateFields = (content = {}) => {
    const fields = { ...content };
    UPLOAD_KEYS.forEach((key) => { delete fields[key]; });
    // «عدم تغيير رقم العضوية عند تعديل بيانات العضو» (العميل، 2026-12-13).
    delete fields.membership_number;
    DATE_KEYS.forEach((key) => {
        const value = fields[key];
        if (value !== undefined && value !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) delete fields[key];
    });
    return fields;
};

/** العضو المعتمد يُصنَّف؛ ومن ينتظر النادي أو رُفض لا يُصنَّف بعد. NULL = عضو قديم معتمد. */
export const isAdmitted = (assembly) => !assembly?.status || assembly.status === "accepted";

export const CLASSIFY_TARGETS = {
    player: "لاعب",
    technical: "جهاز فني",
    member: "مجلس إدارة",
};

/**
 * لماذا لا يُصنَّف هذا العضو إلى هذا التصنيف — أو null إن جاز.
 *
 * @param {object} assembly           سجلّ العضوية
 * @param {string} toType             player | technical | member
 * @param {object} existing           ما للشخص نفسه: { player: {teamName}|null, technical: bool, member: bool }
 */
export const classifyProblem = (assembly, toType, existing = {}) => {
    if (!assembly) return "العضو غير موجود";
    if (!CLASSIFY_TARGETS[toType]) return "تصنيف غير معروف";
    if (assembly.status === "waiting_club") return "العضوية بانتظار اعتماد النادي — يُختار التصنيف بعد الاعتماد";
    if (assembly.status === "rejected") return "رفض النادي هذه العضوية، فلا تصنيف لها";
    if (!assembly.id_team) return "العضو غير مسجّل في فريق";
    // لاعبٌ في فريقٍ آخر لا يُسجَّل ثانيةً — ذلك انتقال.
    if (toType === "player" && existing.player) {
        return existing.player.sameTeam
            ? "مسجّل لاعباً في هذا الفريق بالفعل"
            : `مسجّل لاعباً في ${existing.player.teamName || "فريق آخر"} — ضمّه بطلب انتقال`;
    }
    if (toType === "technical" && existing.technical) return "مسجّل في الجهاز الفني لهذا الفريق بالفعل";
    if (toType === "member" && existing.member) return "مسجّل في مجلس إدارة هذا الفريق بالفعل";
    return null;
};
