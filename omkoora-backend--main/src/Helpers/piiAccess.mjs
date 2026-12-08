// من يرى البيانات الشخصية: الرقم المدني والهاتف وتاريخ الميلاد وصور البطاقة والاستمارات.
//
// كثيرٌ من الاستعلامات عامّة عن قصد: صفحة التسجيل في الموقع، وتطبيق الجوال الذي
// يتصفّح الفرق واللاعبين والمسابقات بلا حساب. لكنها كانت تُرجع مع الأسماء الأرقامَ
// المدنية والهواتف وأسماء ملفات البطاقات لأي متصفّح مجهول. الحقول الموسومة بـ @pii
// في المخطّط تمرّ من هنا قبل أن تُقرأ:
//
//   - حساب لوحة مسجّل الدخول (نادٍ، فريق، دوري، مدير النظام…): يراها كما كان.
//   - صاحب السجلّ نفسه بتوكن البوّابة (الهاتف + الرقم المدني): يرى بياناته هو.
//   - من أثبت في الطلب نفسه أنه صاحب السجلّ (دخول البوّابة يمنح ذلك لنتيجته).
//   - وما سواهم: null — فتبقى الأسماء والشعارات، وتغيب البيانات الشخصية.
//
// قرارٌ محض بلا قاعدة بيانات: يُختبر وحده في tests/test-pii-guard.mjs.

import { normalizeCardNumber } from "./PortalIdentity.mjs";

const same = (a, b) => a !== null && a !== undefined && b !== null && b !== undefined && String(a) === String(b);

const sameCard = (a, b) => {
    const x = normalizeCardNumber(a ?? "");
    return Boolean(x) && x === normalizeCardNumber(b ?? "");
};

/**
 * صاحب السجلّ كما يحمله نوعه: معرّف شخصه، ورقمه المدني حين لا يرتبط بشخص.
 *
 * Person هو الشخص نفسه، وأغلب الأنواع (Player، Member، TechnicalApparatus، User)
 * تحمل id_person، وعضو الجمعية العمومية (Assembly) لا يرتبط بشخص إلا برقمه المدني.
 */
export const recordOwner = (typeName, source) => {
    if (!source) return { idPerson: null, card: null };
    if (typeName === "Person") {
        return { idPerson: source.id ?? null, card: source.card_number ?? null };
    }
    return {
        idPerson: source.id_person ?? null,
        card: typeName === "Assembly" ? source.card_number ?? null : null,
    };
};

/** من يُعرَف في هذا الطلب بشخصه: صاحب توكن البوّابة، ومن أثبت هويته فيه. */
const viewersOf = (context) => {
    const viewers = [];
    const portal = context?.portalPerson;
    if (portal) viewers.push({ id: portal.id ?? null, card: portal.card_number ?? null });
    for (const grant of context?.piiGrants || []) viewers.push(grant);
    return viewers;
};

/**
 * هل يُقرأ حقلٌ شخصي من هذا السجلّ في هذا الطلب؟
 *
 * @param {object} context  سياق GraphQL: { isAuth, user, portalPerson, piiGrants }
 * @param {string} typeName نوع السجلّ في المخطّط (Person، Assembly، Player…)
 * @param {object} source   السجلّ نفسه (صفّ Sequelize أو كائن عادي)
 */
export const mayReadPii = (context, typeName, source) => {
    if (context?.isAuth && context?.user) return true;
    const viewers = viewersOf(context);
    if (!viewers.length) return false;
    const owner = recordOwner(typeName, source);
    return viewers.some((viewer) =>
        same(owner.idPerson, viewer.id) || (owner.card && viewer.card && sameCard(owner.card, viewer.card)));
};

/**
 * من أثبت في هذا الطلب أنه صاحب السجلّ (الهاتف والرقم المدني معاً) يرى بياناته
 * في جواب الطلب نفسه — كما سيراها بعده بتوكن البوّابة.
 */
export const grantPii = (context, person) => {
    if (!context || !person) return;
    context.piiGrants = [...(context.piiGrants || []), { id: person.id ?? null, card: person.card_number ?? null }];
};
