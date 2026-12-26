// إشعار Paymob بنتيجة العملية: POST /webhooks/paymob?hmac=…
//
// ولحساب كل جهة (2026-12-27): POST /webhooks/paymob/<رقم الحساب>?hmac=… — يُتحقق بسرّ
// ذلك الحساب وحده. والرابط الأول باقٍ لحسابَي المنصة وحدهما. ويُقبل الرقم في الاستعلام
// أيضاً (?account=…) لمن كتبه كذلك في لوحة Paymob.
//
// بلا رمز دخول: التوقيع هو الإذن. يُركَّب قبل وسيط الدخول وقبل GraphQL (app.mjs).
// ما لا يصحّ توقيعه يُكتب في السجلّ ويُرفض 401 ولا يمسّ دفعةً ولا مطالبة. وتعثّرنا نحن
// يردّ 500 فتعيد Paymob الإرسال، والإعادة لا تُحتسب مرتين.

import express from "express";

import logger from "../Config/logger.mjs";
import { recordEvent, settle, signingAccounts, WEBHOOK_ROUTE } from "./onlinePayments.mjs";
import { readTransaction } from "./paymob.mjs";
import { createRateLimiter } from "./rateLimit.mjs";

// الباب مفتوحٌ للإنترنت: ما لا يصحّ توقيعه لا يملأ الجدول — مئةٌ في الساعة لكل عنوان.
const unsigned = createRateLimiter({ limit: 100, windowMs: 60 * 60 * 1000 });

// رقم حساب الجهة: UUID — وما سواه يُرفض قبل أن يُسأل عنه الجدول.
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// رابطٌ كُتب في لوحة Paymob بالاستعلام (?account=…) تُلحق به Paymob «?hmac=…» ثانيةً،
// فيصل الرقم «<رقم>?hmac=<توقيع>». يُفصل كما قُصد.
const GLUED = /^([^?]+)\?hmac=(.+)$/;

/** رقم الحساب والتوقيع: الرقم null بلا رقم، وundefined لرقمٍ لا يصحّ. */
const signatureOf = (req) => {
    let account = req.params?.account ?? req.query?.account;
    let hmac = typeof req.query?.hmac === "string" ? req.query.hmac : "";
    if (typeof account === "string" && GLUED.test(account)) [, account, hmac] = GLUED.exec(account);
    if (account === undefined || account === null || account === "") return { account: null, hmac };
    return { account: typeof account === "string" && ACCOUNT_ID.test(account) ? account.toLowerCase() : undefined, hmac };
};

export const paymobWebhookHandler = async (req, res) => {
    try {
        const { type, obj } = req.body || {};
        if (!obj || typeof obj !== "object") return res.status(400).json({ error: "bad request" });

        const { account: accountId, hmac } = signatureOf(req);
        if (accountId === undefined) return res.status(400).json({ error: "bad request" });
        const accountIds = await signingAccounts(obj, hmac, { accountId });
        const verified = accountIds.length > 0;
        const facts = readTransaction(obj);

        if (verified || !unsigned.hit(req.ip || "unknown")) {
            await recordEvent({
                source: "webhook", verified, facts, type, ip: req.ip,
                payload: req.rawBody ?? JSON.stringify(req.body),
            });
        }
        if (!verified) {
            logger.warn(`paymob webhook: invalid hmac — order ${facts.orderId}`);
            return res.status(401).json({ error: "invalid hmac" });
        }

        await settle(facts, { accountIds });
        return res.status(200).json({ received: true });
    } catch (error) {
        logger.error(`paymob webhook: ${error?.message || error}`);
        return res.status(500).json({ error: "not processed" });
    }
};

export const mountPaymobWebhook = (app) => {
    app.post(
        [WEBHOOK_ROUTE, `${WEBHOOK_ROUTE}/:account`],
        // نصّ الإشعار كما وصل يُحفظ في السجلّ.
        express.json({ limit: "256kb", verify: (req, res, buffer) => { req.rawBody = buffer.toString("utf8"); } }),
        paymobWebhookHandler,
        // جسمٌ ليس JSON: يُرفض هنا بلا تفاصيل.
        (error, req, res, next) => res.status(error?.status === 413 ? 413 : 400).json({ error: "bad request" }), // eslint-disable-line no-unused-vars
    );
};
