// مخاطبة خوادم Paymob: إنشاء طلب الدفع، والاستعلام عن عملية، واختبار المفاتيح.
//
// المفاتيح تُمرَّر من الحساب المحفوظ مشفّراً، ولا تُكتب في السجلّ — ولا client_secret.
import { PAYMOB_API } from "../Helpers/paymob.mjs";

const TIMEOUT_MS = 15000;

/** خطأٌ من Paymob: رمز الحالة ونصٌّ قصير للسجلّ — لا يُعرض للمستخدم. */
export class PaymobError extends Error {
    constructor(message, status = 0) {
        super(message);
        this.name = "PaymobError";
        this.status = status;
    }
}

const request = async (path, { method = "POST", headers = {}, body } = {}) => {
    let response, text;
    try {
        response = await fetch(`${PAYMOB_API}${path}`, {
            method,
            headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        text = await response.text();
    } catch (error) {
        throw new PaymobError(`no response from Paymob (${error?.name || "network"})`);
    }
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* صفحة خطأ لا JSON */ }
    if (!response.ok) throw new PaymobError(`HTTP ${response.status}: ${text.slice(0, 300)}`, response.status);
    return data;
};

const withSecret = (secretKey) => ({ Authorization: `Token ${secretKey}` });

/** ينشئ طلب الدفع. ولا يُقبل بلا رقم طلب Paymob: به وحده تُعرف العملية حين يصل إشعارها. */
export const createIntention = async (secretKey, body) => {
    const data = await request("/v1/intention/", { headers: withSecret(secretKey), body });
    const orderId = data?.intention_order_id ?? data?.payment_keys?.[0]?.order_id;
    if (!data?.client_secret || !orderId) throw new PaymobError("incomplete intention response");
    return { id: data.id ? String(data.id) : null, orderId: String(orderId), clientSecret: String(data.client_secret) };
};

const authToken = async (apiKey) => {
    const data = await request("/api/auth/tokens", { body: { api_key: apiKey } });
    if (!data?.token) throw new PaymobError("no auth token");
    return data.token;
};

/** آخر عمليةٍ على طلب Paymob هذا، أو null إن لم يُدفع عليه بعد. */
export const inquireByOrder = async (apiKey, orderId) => {
    const token = await authToken(apiKey);
    try {
        const data = await request("/api/ecommerce/orders/transaction_inquiry", { body: { auth_token: token, order_id: orderId } });
        return data?.id ? data : null;
    } catch (error) {
        if (error.status === 404) return null;
        throw error;
    }
};

const REJECTED = [401, 403];

/**
 * هل تقبل Paymob هذه المفاتيح؟ — { ok, message }.
 *
 * المفتاح السري يُختبر بطلب دفعٍ فارغ: المقبول يردّ بنقص الحقول (400) والمرفوض بـ401،
 * ولا يُنشأ شيء في الحالين. ومفتاح الـAPI بطلب رمز دخولٍ مؤقت.
 */
export const testKeys = async ({ secretKey, apiKey }) => {
    try {
        await request("/v1/intention/", { headers: withSecret(secretKey), body: {} });
    } catch (error) {
        if (REJECTED.includes(error.status)) return { ok: false, message: "رفضت Paymob المفتاح السري — تأكد منه ومن الوضع (تجريبي أو حقيقي)" };
        if (![400, 404, 422].includes(error.status)) return { ok: false, message: "تعذّر الوصول إلى Paymob الآن — حاول بعد قليل" };
    }
    if (!apiKey) {
        return { ok: true, message: "المفتاح السري مقبول. ومفتاح الـAPI غير محفوظ: بدونه لا نستعلم عن دفعةٍ تأخّر إشعارها" };
    }
    try {
        await authToken(apiKey);
    } catch (error) {
        return error.status >= 400 && error.status < 500
            ? { ok: false, message: "المفتاح السري مقبول، ورفضت Paymob مفتاح الـAPI" }
            : { ok: false, message: "المفتاح السري مقبول، وتعذّر اختبار مفتاح الـAPI الآن — حاول بعد قليل" };
    }
    return { ok: true, message: "الاتصال ناجح — المفتاح السري ومفتاح الـAPI مقبولان" };
};
