// الاستمارات الإلكترونية الموقّعة — القرارات (العميل، 2026-12-20، الطلب 6).
//
// «حين يوافق الفريق يظهر في الاستمارة مباشرة اسم الرئيس أو أمين السر، حسب المفوَّض، مع
// توقيعه وختم الفريق. ثم يضع النادي توقيعه وختمه الإلكترونيين كذلك».
//
// الاستمارة مستندٌ محفوظ مرقّم يُولَّد من طلب المسار نفسه، ولكل طرفٍ فيه خانة توقيع تُفتح
// حين يحين دوره:
//
//   انتقال وإعارة  الفريق المُرسِل عند التقديم، والفريق المستقبِل والنادي المُرسِل (إن كان
//                  نادياً آخر) حين يتّفق الناديان («مقبول مبدئياً»)، والنادي المعتمِد عند
//                  الاعتماد النهائي.
//   استقالة       الفريق عند التقديم، والنادي عند الاعتماد النهائي.
//   ولي الأمر     في «تسجيل عضو جديد» لمن دون 18 سنة: الفريق ثم النادي كذلك.
//   طلب العضوية   في كل «تسجيل عضو جديد» بأي عمر (المالك، 2026-12-29): الفريق ثم النادي كذلك.
//                  فللطلب الواحد أكثر من استمارة: كلّ نوعٍ مستندٌ برقمه وإصداراته.
//
// واللاعب وولي الأمر يوقّعان باليد على الورقة المطبوعة. والتوقيع لا يُلزم أحداً: طلبٌ لا
// مفوَّض توقيعٍ عند جهته يمضي كما هو، والاستمارة «بانتظار التوقيع» حتى يوقّعها المفوَّض.
//
// قرارات محضة: لا قاعدة بيانات.

import crypto from "crypto";

import { needsGuardian } from "./memberRegistration.mjs";
import {
    APPROVED, AWAITING_PAYMENT, CANCELLED, CLUB_PROCESSING, PAID_REVIEW, REJECTED_FINAL, REJECTED_INITIAL, SUBMITTED,
} from "./requestFlow.mjs";

export const DOC_TYPE = "e_form";

// ——— المرحلة، لا الحدث الذي أوصل إليها ———
//
// المنطق كله على المرحلة التي فيها الطلب الآن، لا على اسم ما قبلها: «إرجاعٌ للفريق
// للتعديل» من أي مرحلة يُعامل كالمرفوض مبدئياً، والمطالبة التلقائية (القبول والمطالبة
// خطوةً واحدة) تفتح ما يفتحه القبول، وإعادة فتح الملغى أو المرفوض نهائياً تصدر إصداراً.
// مرحلة إرجاعٍ جديدة تُضاف إلى RETURNED_STAGES سطراً واحداً.
export const RETURNED_STAGES = [REJECTED_INITIAL];
export const CLOSED_STAGES = [REJECTED_FINAL, CANCELLED];
export const isReturned = (stage) => RETURNED_STAGES.includes(stage);
export const isClosed = (stage) => CLOSED_STAGES.includes(stage);

// أسباب الإلغاء الآلي — تظهر على النسخة الملغاة.
export const CANCEL_REASONS = {
    returned: "أُلغيت: أُعيد الطلب للتعديل بعد توقيعها — يصدر إصدارٌ جديد حين يُعاد إرساله",
    changed: "أُلغيت: تغيّرت بيانات الطلب بعد توقيعها — صدر إصدارٌ جديد بانتظار التوقيع",
    cancelled: "أُلغيت: أُلغي الطلب",
    rejected: "أُلغيت: رُفض الطلب نهائياً",
    unneeded: "أُلغيت: لم يعد الطلب يحتاجها",
    // عضويةٌ جديدة على طلبه القديم نفسه (openTransferMembership): ما وُقّع للأولى لا يُحسب لها.
    rejoined: "أُلغيت: عضويةٌ جديدة بعد عودته بانتقالٍ دائم — ما وُقّع لعضويته الأولى لا يُحسب لها",
};
export const closedReason = (stage) => (stage === REJECTED_FINAL ? CANCEL_REASONS.rejected : CANCEL_REASONS.cancelled);
export const TEMPLATE = "v1";

// قالب النص لكل نوع — الاسم الذي تُقرأ به اللقطة في الواجهة (lib/helpers/eForms.ts: EFORM_TEMPLATES).
// نصّ «استمارة طلب العضوية» مؤقّت حتى يصل نموذج العميل المعتمد: يُكتب قالباً جديداً في الواجهة
// (EFORM_TEMPLATES.v2)، ثم membership: "v2" هنا سطراً واحداً — فالجديدة به، وما وُقّع يبقى بقالبه.
export const TEMPLATE_OF = { membership: "v1" };
export const templateOf = (formType) => TEMPLATE_OF[formType] || TEMPLATE;
export const ACTIVE = "active";
export const CANCELLED_FORM = "cancelled";

export const FORM_LABELS = {
    transfer: "استمارة انتقال",
    loan: "استمارة إعارة",
    resignation: "استمارة استقالة",
    guardian: "موافقة ولي الأمر",
    membership: "استمارة طلب العضوية",
};

// ترتيب الاستمارات في الطلب الواحد: استمارة العضوية أولاً ثم موافقة ولي الأمر.
export const FORM_ORDER = ["membership", "guardian", "transfer", "loan", "resignation"];
export const byFormOrder = (a, b) => FORM_ORDER.indexOf(a) - FORM_ORDER.indexOf(b);

/**
 * الاستمارات التي يحملها هذا الطلب، بترتيبها — وقد لا يحمل شيئاً.
 * «تسجيل عضو جديد»: استمارة طلب العضوية بأي عمر، ومعها موافقة ولي الأمر لمن دون 18.
 */
export const formTypesFor = (requestType, { birth = null, now = new Date() } = {}) => {
    if (requestType === "transfer") return ["transfer"];
    if (requestType === "loan") return ["loan"];
    if (requestType === "player_release") return ["resignation"];
    if (requestType === "member_registration") return needsGuardian(birth, now) ? ["membership", "guardian"] : ["membership"];
    return [];
};

// لا أثر رجعي (المالك، 2026-12-29): استمارة العضوية لا تُولَّد لطلبٍ قائم قبلها ولا تُرسل له
// إشعارات — تُولَّد حين يُفتح الطلب (openFlow، وعضويةٌ جديدة بعد العودة بانتقالٍ دائم)، ثم تُتابَع
// إصداراتها كغيرها لأن للطلب منها إصداراً. والأنواع الأولى تُولَّد للطلب المفتوح عند أول انتقالٍ له
// (قرار 2026-12-27، كما نُشرت).
export const OPENING_ONLY = ["membership"];

/** هل يُولَّد أول إصدارٍ من هذا النوع لطلبٍ لا إصدار له منه؟ */
export const mayIssueFirst = (formType, { opening = false } = {}) => opening || !OPENING_ONLY.includes(formType);

// ——— الخانات ———

// متى تُفتح الخانة: عند التقديم، أو حين يتّفق الناديان، أو عند الاعتماد النهائي.
const OPENS = { submitted: "عند تقديم الطلب", agreed: "حين يقبل الناديان الطلب مبدئياً", approved: "عند الاعتماد النهائي" };
const REACHED = {
    submitted: [SUBMITTED, CLUB_PROCESSING, AWAITING_PAYMENT, PAID_REVIEW, APPROVED],
    agreed: [CLUB_PROCESSING, AWAITING_PAYMENT, PAID_REVIEW, APPROVED],
    approved: [APPROVED],
};

// أسماء الخانات كما في القالب v1 (lib/helpers/eForms.ts في اللوحتين): المفتاح هو الرابط
// بين النص والتوقيع، فالنص يتغيّر والمفتاح يبقى.
const SLOT_LABELS = {
    transfer: { team_from: "رئيس الفريق المُرسِل", team_to: "رئيس الفريق المستقبِل", club_from: "اعتماد النادي المُرسِل", club: "اعتماد النادي والختم" },
    loan: { team_from: "رئيس الفريق المُعير", team_to: "رئيس الفريق المستعير", club_from: "اعتماد النادي المُعير", club: "اعتماد النادي والختم" },
    resignation: { team_from: "رئيس الفريق", club: "اعتماد النادي والختم" },
    guardian: { team_from: "رئيس الفريق", club: "اعتماد النادي والختم" },
    membership: { team_from: "رئيس الفريق", club: "اعتماد النادي والختم" },
};

const same = (a, b) => Boolean(a) && Boolean(b) && String(a) === String(b);
const isMove = (type) => type === "transfer" || type === "loan";

/**
 * خانات التوقيع الإلكتروني في هذه الاستمارة، بترتيبها.
 * @returns {{key:string, kind:"team"|"club", id:string|null, label:string, opens:string}[]}
 */
export const slotsOf = (form) => {
    const labels = SLOT_LABELS[form?.form_type] || SLOT_LABELS.resignation;
    const slots = [{ key: "team_from", kind: "team", id: form?.id_team_from || null, label: labels.team_from, opens: "submitted" }];
    if (isMove(form?.form_type)) {
        slots.push({ key: "team_to", kind: "team", id: form?.id_team_to || null, label: labels.team_to, opens: "agreed" });
        // النادي المُرسِل خانةٌ وحده حين يكون نادياً آخر؛ وفي الانتقال الداخلي النادي واحد.
        if (form?.id_club_from && !same(form.id_club_from, form.id_club)) {
            slots.push({ key: "club_from", kind: "club", id: form.id_club_from, label: labels.club_from, opens: "agreed" });
        }
    }
    slots.push({ key: "club", kind: "club", id: form?.id_club || null, label: labels.club, opens: "approved" });
    return slots;
};

export const opensLabel = (opens) => OPENS[opens] || "";

/** هل فُتحت الخانة في هذه المرحلة؟ */
export const slotOpen = (slot, stage) => Boolean(slot?.id) && (REACHED[slot?.opens] || []).includes(stage);

/** توقيع هذه الخانة من بين التوقيعات: الفريق بفريقه، والنادي بناديه بلا فريق. */
export const signatureOf = (slot, signatures = []) => signatures.find((row) => (slot.kind === "team"
    ? same(row.id_team, slot.id)
    : same(row.id_club, slot.id) && !row.id_team)) || null;

/** خانة المستدعي في الاستمارة، بنطاقه — أو null. */
export const slotFor = (slots, scope) => {
    if (!scope) return null;
    return slots.find((slot) => (scope.kind === "team"
        ? slot.kind === "team" && same(slot.id, scope.id_team)
        : slot.kind === "club" && same(slot.id, scope.id_club))) || null;
};

/**
 * لماذا لا يوقّع المستدعي الاستمارة الآن (بغير الرمز والتخويل) — أو null.
 * @returns {{code:string, message:string}|null}
 */
export const signProblem = ({ form, stage, slot, signatures = [] }) => {
    if (!form || form.status !== ACTIVE) return { code: "EFORM_CANCELLED", message: form?.cancel_reason || "هذه الاستمارة أُلغيت — صدر إصدارٌ أحدث منها" };
    if (!slot) return { code: "EFORM_NOT_PARTY", message: "ليس لجهتك خانة توقيع في هذه الاستمارة" };
    if (signatureOf(slot, signatures)) return { code: "EFORM_ALREADY_SIGNED", message: "وقّعت جهتك هذه الاستمارة من قبل" };
    if (isReturned(stage)) return { code: "EFORM_RETURNED", message: "الطلب أُعيد للتعديل — تُوقَّع استمارته بعد إعادة إرساله" };
    if (isClosed(stage)) return { code: "EFORM_CLOSED", message: "الطلب أُغلق بلا اعتماد، فلا تُوقَّع استمارته" };
    if (!slotOpen(slot, stage)) return { code: "EFORM_NOT_YET", message: `خانة ${slot.label} تُفتح ${opensLabel(slot.opens)}` };
    return null;
};

/** حال الاستمارة بكلمات: ملغاة، أو مكتملة التوقيع، أو بانتظار مَن. */
export const statusOf = ({ form, stage, signatures = [] }) => {
    if (form?.status === CANCELLED_FORM) return { code: "cancelled", label: form.cancel_reason || "ملغاة — صدر إصدارٌ أحدث" };
    const slots = slotsOf(form);
    const waiting = slots.filter((slot) => slot.id && !signatureOf(slot, signatures));
    if (!waiting.length) return { code: "complete", label: "مكتملة التوقيع" };
    if (isClosed(stage)) return { code: "closed", label: "أُغلق الطلب بلا اعتماد" };
    if (isReturned(stage)) return { code: "returned", label: "الطلب أُعيد للتعديل — تُوقَّع بعد إعادة إرساله" };
    const open = waiting.filter((slot) => slotOpen(slot, stage));
    if (!open.length) {
        return signatures.length
            ? { code: "partial", label: "موقّعة جزئياً — تكتمل خاناتها مع مراحل الطلب" }
            : { code: "pending", label: "بانتظار التوقيع" };
    }
    return { code: "awaiting", label: `بانتظار توقيع: ${open.map((slot) => slot.label).join("، ")}` };
};

// ——— من يرى ———

/** أطراف الاستمارة وحدهم يرونها — والسوبر أدمن. */
export const mayReadForm = (form, { role, idClub = null, idTeam = null } = {}) => {
    if (String(role) === "1") return true;
    if (!form) return false;
    if (idTeam && (same(form.id_team_from, idTeam) || same(form.id_team_to, idTeam))) return true;
    if (String(role) === "2" && idClub && (same(form.id_club, idClub) || same(form.id_club_from, idClub))) return true;
    return false;
};

/**
 * هل المستدعي طرفٌ في الطلب نفسه — قبل أن تكون له استمارة؟ parties: { teams, clubs } من
 * flowParties (eFormDocuments.mjs). ومن ليس طرفاً لا يُولِّد لطلبٍ غيره استمارةً ولا إشعاراً.
 */
export const mayTouchFlow = ({ teams = [], clubs = [] } = {}, { role, idClub = null, idTeam = null } = {}) => {
    if (String(role) === "1") return true;
    if (idTeam && teams.some((id) => same(id, idTeam))) return true;
    return String(role) === "2" && Boolean(idClub) && clubs.some((id) => same(id, idClub));
};

// ——— اللقطة والرقم ———

/** JSON بمفاتيح مرتّبة: لقطتان متساويتان تعطيان النص نفسه. */
export const canonical = (value) => {
    if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
    if (value && typeof value === "object") {
        return `{${Object.keys(value).sort().filter((key) => value[key] !== undefined)
            .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(",")}}`;
    }
    return JSON.stringify(value ?? null);
};

export const parseSnapshot = (text) => {
    try { return JSON.parse(text || "{}") || {}; } catch { return {}; }
};

// ما يظهر في الاستمارة من بيانات الطلب نفسه: الشخص (الاسم والرقم المدني وتاريخ الميلاد
// والهاتف)، وما تزيده استمارة العضوية (الجنس — member)، ومدة الإعارة، وسبب الاستقالة، وتاريخ
// الطلب. والفريقان والناديان بمعرّفاتهم لا بأسمائهم: تغيّرُ اسم فريقٍ أو نادٍ أو شعاره في ملفه
// ليس تغيّراً في الطلب. ولقطةٌ بلا member (ما قبل 2026-12-29) تساوي حيّةً بلا member.
const substanceOf = (snapshot = {}) => ({
    person: snapshot?.player?.person || null,
    member: snapshot?.member ?? null,
    startDate: snapshot?.startDate ?? null,
    endDate: snapshot?.endDate ?? null,
    reason: snapshot?.reason ?? null,
    date: snapshot?.date ?? null,
});

export const PARTY_COLUMNS = ["id_team_from", "id_team_to", "id_club_from", "id_club"];

/**
 * ما تغيّر في الطلب منذ لقطة الاستمارة.
 *
 * @returns {{changed: boolean, added: object}}
 *   changed — تغيّر ما يظهر فيها: شخصٌ أو مدةٌ أو سبب، أو طرفٌ تبدّل أو أُزيل. يلغي الموقَّعة.
 *   added   — أطرافٌ كانت فارغة فسُمّيت (فريقٌ مستقبِل سمّاه ناديه): طرفٌ يُضاف ولا يتبدّل، فلا
 *             يُسقط توقيع من وقّع قبله. { id_team_to: … }
 */
export const requestChange = (form, live) => {
    const changed = canonical(substanceOf(parseSnapshot(form?.snapshot))) !== canonical(substanceOf(live?.snapshot || {}));
    const added = {};
    let replaced = false;
    for (const column of PARTY_COLUMNS) {
        const before = form?.[column] || null;
        const after = live?.parties?.[column] || null;
        if (String(before || "") === String(after || "")) continue;
        if (!before && after) added[column] = after;
        else replaced = true;
    }
    return { changed: changed || replaced, added };
};

/** بصمة ما يُوقَّع عليه: القالب والنوع والرقم والإصدار واللقطة. */
export const formHash = (form) => crypto
    .createHash("sha256")
    .update(canonical([form?.template, form?.form_type, form?.serial, Number(form?.version) || 1, parseSnapshot(form?.snapshot)]))
    .digest("hex");

export const eFormSerial = (year, number) => `EF-${year}-${String(number).padStart(4, "0")}`;

// ——— الإشعار ———

export const awaitingNotice = ({ form_type, serial, subject }) =>
    `${FORM_LABELS[form_type] || "استمارة"} ${serial}${subject ? ` — ${subject}` : ""}: بانتظار توقيع المفوَّض من جهتكم`
        .slice(0, 255);

/** لمن وقّع إصداراً أُلغي لتغيّر بيانات الطلب — بلا اسمٍ ولا رقمٍ مدني. */
export const reissuedNotice = ({ form_type, serial, version }) =>
    `${FORM_LABELS[form_type] || "استمارة"} ${serial}: تغيّرت بيانات الطلب بعد توقيعكم — صدر الإصدار ${version} بانتظار التوقيع من جديد`
        .slice(0, 255);

const formsList = (forms) => forms.map((form) => `${FORM_LABELS[form.form_type] || "استمارة"} ${form.serial}`).join("، ");

// إشعارٌ واحد للجهة في المزامنة الواحدة: طلب عضوٍ دون 18 يفتح استمارتين معاً، فلا جرسان.
const formsCount = (count) => (count === 2 ? "استمارتان" : `${count} استمارات`);

// والحقول بأسمائها لا بنشر النسخة: نسخة Sequelize تحمل حقولها في مُحصِّلات لا ينسخها {...form}.
export const awaitingNoticeOf = (forms, subject) => (forms.length === 1
    ? awaitingNotice({ form_type: forms[0].form_type, serial: forms[0].serial, subject })
    : `${formsCount(forms.length)}${subject ? ` — ${subject}` : ""} بانتظار توقيع المفوَّض من جهتكم: ${formsList(forms)}`.slice(0, 255));

export const reissuedNoticeOf = (forms) => (forms.length === 1
    ? reissuedNotice(forms[0])
    : `تغيّرت بيانات الطلب بعد توقيعكم — صدرت إصداراتٌ جديدة بانتظار التوقيع من جديد: ${forms
        .map((form) => `${FORM_LABELS[form.form_type] || "استمارة"} ${form.serial} (الإصدار ${form.version})`).join("، ")}`.slice(0, 255));

export const parseNotified = (text) => String(text || "").split(",").map((key) => key.trim()).filter(Boolean);
