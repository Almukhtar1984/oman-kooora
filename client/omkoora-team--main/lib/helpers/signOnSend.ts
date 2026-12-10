// «الختم والتوقيع» في نافذة إضافة الرسالة (العميل، 2026-12-10): زرٌّ بين
// «حفظ كمسودة» و«المعاينة»، فتُرسل الرسالة موقّعة — ومختومة إن شاء.
//
// الرمز يُكتب هنا ويُرسل مع «تأكيد الإرسال»، والخادم يتحقق منه قبل أن يكتب
// شيئاً (prepareSignOnSend): رمزٌ خاطئ لا يُرسل الرسالة. وما يقوله هذا الملف
// قبل ذلك تيسيرٌ لا حماية — الخادم يعيد كل فحص. الملف نفسه في اللوحتين.

export type SignIntent = { pin: string; withStamp: boolean };

/** لماذا لا يوقّع هذا الحساب الآن — من «إعدادات التوقيع والختم» — أو null. */
export const signOnSendBlocker = (settings: any): string | null => {
    if (!settings) return null;
    const me = settings.me || {};
    if (!me.canSign) return "حسابك غير مخوّل بالتوقيع — يخوّله مدير الحساب من «إعدادات التوقيع والختم»";
    if (!me.personalSignature?.id && !settings.signature?.id) {
        return "لم تُرفع صورة التوقيع بعد — من «إعدادات التوقيع والختم»";
    }
    if (!settings.pin?.hasPin) return "عيّن رمز التوقيع أولاً — من «إعدادات التوقيع والختم»";
    if (settings.pin?.locked) return "رمز التوقيع مقفل مؤقتاً بعد محاولات خاطئة متكرّرة";
    return null;
};

/** الختم متاح: الحساب مخوَّل به، وصورة الختم مرفوعة. */
export const canStampOnSend = (settings: any) => Boolean(settings?.me?.canStamp && settings?.stamp?.id);

/** ما يُكتب على الزر وفي المعاينة. */
export const signIntentLabel = (intent?: SignIntent | null) =>
    intent ? (intent.withStamp ? "موقّعة ومختومة" : "موقّعة") : "الختم والتوقيع";

// ما يرفض به الخادم توقيعاً عند الإرسال: يُمحى الرمز ويُعاد إدخاله، والرسالة لم تُرسل.
const SIGN_CODES = [
    "WRONG_PIN", "PIN_LOCKED", "PIN_NOT_SET", "SIGN_NOT_GRANTED", "STAMP_NOT_GRANTED",
    "NO_SIGNATURE_IMAGE", "NO_STAMP_IMAGE", "NOT_SENDER", "SIGNATURE_SCOPE_REQUIRED",
];
export const isSignError = (error: any) => SIGN_CODES.includes(error?.graphQLErrors?.[0]?.extensions?.code);

/** متغيّر sign كما يقبله الخادم — أو undefined بلا توقيع. */
export const signVariable = (intent?: SignIntent | null) =>
    intent ? { pin: intent.pin, withStamp: Boolean(intent.withStamp) } : undefined;
