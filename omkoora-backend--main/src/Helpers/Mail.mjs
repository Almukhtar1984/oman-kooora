/**
 * بريد المنصة: رابط «نسيت كلمة المرور»، ورابط تأكيد البريد.
 *
 * يُرسَل من حساب SMTP تحدّده البيئة — لا عنوان ولا مستلم مكتوب هنا:
 *   SMTP_USER / SMTP_PASS   حساب الإرسال (في Gmail: «كلمة مرور التطبيق» لا كلمة الحساب)
 *   SMTP_HOST / SMTP_PORT   الافتراضي smtp.gmail.com على 465
 *   MAIL_FROM / MAIL_FROM_NAME   عنوان المُرسِل واسمه، والافتراضي SMTP_USER و«منصة الطموح»
 *   MAIL_EXTRA_DOMAINS      نطاقات بريد حقيقية أخرى، بينها فواصل
 * ويضبطها deploy/new-server/set-mail.sh.
 */

import nodemailer from "nodemailer";

import { appUrl } from "../Config/runtime.mjs";

// ───────────────────────── إلى أين يُرسَل ─────────────────────────

// أكثر حسابات الأندية والفرق مسجّلة ببريد مخترع (فريق@ناديه.com). وهذه النطاقات
// يملكها غرباء أو يستطيعون شراءها: رابط تغيير كلمة المرور لا يُرسل إليها أبداً.
const REAL_MAIL_DOMAINS = new Set([
    "gmail.com", "googlemail.com",
    "hotmail.com", "hotmail.co.uk", "hotmail.fr", "outlook.com", "outlook.sa", "live.com", "msn.com",
    "yahoo.com", "yahoo.co.uk", "ymail.com", "rocketmail.com",
    "icloud.com", "me.com", "mac.com",
    "proton.me", "protonmail.com",
]);

export const isRealMailbox = (email, env = process.env) => {
    const match = /^[^\s@<>"',;:]+@([a-z0-9-]+(?:\.[a-z0-9-]+)+)$/i.exec(String(email ?? "").trim());
    if (!match) return false;
    const domain = match[1].toLowerCase();
    const extra = String(env.MAIL_EXTRA_DOMAINS || "").toLowerCase().split(",").map((d) => d.trim()).filter(Boolean);
    return REAL_MAIL_DOMAINS.has(domain) || domain.endsWith(".om") || extra.includes(domain);
};

// ───────────────────────── صفحة الرابط ─────────────────────────

// اللوحات التي فيها صفحتا «تغيير كلمة المرور» و«تأكيد البريد».
const APPS_WITH_PAGES = ["admin", "club", "team", "player"];
const APP_OF_ROLE = { 1: "admin", 2: "club", 3: "team" };

/** يعود المستخدم إلى اللوحة التي طلب منها، أو لوحة دوره إن لم يُعرف مصدر الطلب. */
export const mailLink = (type, token, { appKey, role, origin } = {}) => {
    const app = APPS_WITH_PAGES.includes(appKey) ? appKey : APP_OF_ROLE[role] || "club";
    const page = type === "Verification" ? "verification" : "changePassword";
    return `${appUrl(app, origin)}/login/${page}/${encodeURIComponent(token)}`;
};

// ───────────────────────── نص الرسالة ─────────────────────────

const TEXTS = {
    Forget: {
        subject: "تغيير كلمة المرور — منصة الطموح",
        title: "تغيير كلمة المرور",
        body: "وصلنا طلب لتغيير كلمة مرور حسابك في منصة الطموح. اضغط الزر لتكتب كلمة مرور جديدة.",
        button: "تغيير كلمة المرور",
        note: "الرابط صالح ساعة واحدة، ويعمل مرة واحدة. إن لم تطلب ذلك فتجاهل هذه الرسالة، وتبقى كلمة مرورك كما هي.",
    },
    Verification: {
        subject: "تأكيد البريد الإلكتروني — منصة الطموح",
        title: "تأكيد البريد الإلكتروني",
        body: "اضغط الزر لتأكيد أن هذا البريد لك.",
        button: "تأكيد البريد",
        note: "إن لم تطلب ذلك فتجاهل هذه الرسالة.",
    },
};

export const mailContent = (type, link) => {
    const t = TEXTS[type] || TEXTS.Forget;
    const font = "font-family: Tahoma, 'Segoe UI', Arial, sans-serif;";
    return {
        subject: t.subject,
        text: `${t.title}\n\n${t.body}\n\n${link}\n\n${t.note}`,
        html: `<!doctype html>
<html lang="ar" dir="rtl">
<body style="margin: 0; padding: 24px 12px; background: #f2f4f4; ${font}">
  <div dir="rtl" style="max-width: 480px; margin: 0 auto; padding: 28px 24px; background: #ffffff; border-radius: 12px; text-align: right;">
    <p style="margin: 0 0 20px; color: #217670; font-size: 15px; font-weight: bold;">منصة الطموح</p>
    <h1 style="margin: 0 0 12px; color: #1f2933; font-size: 20px;">${t.title}</h1>
    <p style="margin: 0 0 24px; color: #3e4c59; font-size: 15px; line-height: 1.8;">${t.body}</p>
    <a href="${link}" style="display: inline-block; padding: 12px 28px; background: #217670; color: #ffffff; font-size: 16px; text-decoration: none; border-radius: 8px;">${t.button}</a>
    <p style="margin: 24px 0 0; color: #616e7c; font-size: 13px; line-height: 1.8;">${t.note}</p>
    <p style="margin: 16px 0 0; color: #616e7c; font-size: 12px; line-height: 1.8;">إن لم يعمل الزر فانسخ هذا الرابط في المتصفح:<br><span dir="ltr" style="word-break: break-all;">${link}</span></p>
  </div>
</body>
</html>`,
    };
};

// ───────────────────────── الإرسال ─────────────────────────

/** إعداد الإرسال من البيئة، أو null ما لم يُضبط الحساب. */
export const mailConfig = (env = process.env) => {
    const user = String(env.SMTP_USER || "").trim();
    const pass = String(env.SMTP_PASS || "").trim();
    if (!user || !pass) return null;
    const port = Number(env.SMTP_PORT) || 465;
    return {
        from: { name: env.MAIL_FROM_NAME || "منصة الطموح", address: env.MAIL_FROM || user },
        transport: {
            host: env.SMTP_HOST || "smtp.gmail.com",
            port,
            secure: port === 465,
            // 587 يبدأ بلا تشفير ثم يرتقي: لا تُرسل كلمة المرور إن لم يرتقِ.
            requireTLS: port !== 465,
            auth: { user, pass },
            connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
        },
    };
};

/** خطأ إرسالٍ له رمز يقرؤه المستدعي. */
export class MailError extends Error {
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}

/**
 * يرسل الرسالة وينتظر قبول خادم البريد لها، أو يرمي MailError:
 *   MAIL_ADDRESS_NOT_REAL  بريد الحساب مخترع أو غير معروف
 *   MAIL_NOT_CONFIGURED    لم يُضبط حساب الإرسال على الخادم
 *   MAIL_NOT_SENT          رفضه خادم البريد أو لم يُجب
 */
export const createMail = async (
    { type, to, token, role, appKey, origin },
    { env = process.env, createTransport = nodemailer.createTransport } = {}
) => {
    if (!isRealMailbox(to, env)) throw new MailError("MAIL_ADDRESS_NOT_REAL", "account address is not a known mail provider");

    const config = mailConfig(env);
    if (!config) throw new MailError("MAIL_NOT_CONFIGURED", "SMTP_USER / SMTP_PASS are not set");

    const content = mailContent(type, mailLink(type, token, { appKey, role, origin }));
    try {
        await createTransport(config.transport).sendMail({ from: config.from, to: String(to).trim(), ...content });
    } catch (error) {
        // رمز الخطأ وحده: نصّ خادم البريد قد يحمل عنوان صاحب الحساب.
        throw new MailError("MAIL_NOT_SENT", `${error?.code || "ERROR"} ${error?.responseCode || ""}`.trim());
    }
};
