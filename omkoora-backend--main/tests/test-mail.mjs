// بريد «نسيت كلمة المرور»: إلى من يذهب، وأين يفتح الرابط، ومتى يُقال إنه أُرسل.
//
// كان الكود منقولاً من مشروع آخر: مستلمٌ ثابت لا علاقة له بالمنصة، ورابطٌ إلى
// localhost، ونتيجةٌ لا ينتظرها أحد — فالصفحة تقول «أُرسلت» ولم يخرج شيء. ولو وُضع
// مفتاح الإرسال لذهبت روابط تغيير كلمات المرور كلها إلى ذلك المستلم.

import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createMail, isRealMailbox, mailConfig, mailContent, mailLink } from "../src/Helpers/Mail.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const same = JSON.stringify(got) === JSON.stringify(want);
    if (same) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

const env = { SMTP_USER: "sender@gmail.com", SMTP_PASS: "app-password" };
const run = async (mail, { reject, env: e = env } = {}) => {
    const sent = [];
    const createTransport = (transport) => ({
        sendMail: async (message) => { if (reject) throw reject; sent.push({ transport, message }); },
    });
    const error = await createMail({ type: "Forget", token: "a.b.c", ...mail }, { env: e, createTransport })
        .then(() => null, (err) => err);
    return { sent, code: error?.code ?? null, message: error?.message ?? null };
};

// ── المستلم ────────────────────────────────────────────────────────────────
const ok = await run({ to: " person@gmail.com ", appKey: "club", role: "2" });
check("تذهب إلى صاحب الحساب وحده", [ok.sent.length, ok.sent[0]?.message.to], [1, "person@gmail.com"]);
check("ولا نسخة لأحد", [ok.sent[0].message.cc, ok.sent[0].message.bcc], [undefined, undefined]);
check("والمُرسِل حساب المنصة باسمها", ok.sent[0].message.from, { name: "منصة الطموح", address: "sender@gmail.com" });
const source = readFileSync(new URL("../src/Helpers/Mail.mjs", import.meta.url), "utf8");
check("ولا عنوان بريد مكتوباً في الكود", source.match(/[a-z0-9._-]+@[a-z0-9-]+\.[a-z]+/gi), null);
check("ولا رابط إلى جهاز المطوّر", /localhost/.test(source), false);

// ── البريد المخترع ─────────────────────────────────────────────────────────
for (const real of ["a@gmail.com", "A.B+c@Hotmail.com", "x@outlook.sa", "x@omantel.net.om", "x@icloud.com"])
    check(`بريد حقيقي: ${real}`, isRealMailbox(real, {}), true);
for (const fake of ["a@team.com", "a@match.omkoora", "a@club.example", "a@gmail.com.evil.com", "a@b@gmail.com", "a b@gmail.com",
    "a@gmail.com,b@gmail.com", "<a@gmail.com>", "gmail.com", "", null])
    check(`لا يُرسل إلى: ${JSON.stringify(fake)}`, isRealMailbox(fake, {}), false);
check("ونطاقٌ يضيفه الخادم يُقبل", isRealMailbox("a@real-club.com", { MAIL_EXTRA_DOMAINS: "x.com, Real-Club.com" }), true);
const fake = await run({ to: "manager@team.com" });
check("حسابٌ ببريد مخترع: لا تخرج رسالة، ويُقال السبب", [fake.sent.length, fake.code], [0, "MAIL_ADDRESS_NOT_REAL"]);

// ── الفشل لا يُخفى ─────────────────────────────────────────────────────────
check("بلا حساب إرسال: خطأ لا نجاح", (await run({ to: "a@gmail.com" }, { env: {} })).code, "MAIL_NOT_CONFIGURED");
check("وبنصف إعداد كذلك", mailConfig({ SMTP_USER: "x@gmail.com", SMTP_PASS: " " }), null);
const refused = await run({ to: "a@gmail.com" }, { reject: Object.assign(new Error("535 a@gmail.com not accepted"), { code: "EAUTH", responseCode: 535 }) });
check("رفض خادم البريد يصل إلى المستدعي", refused.code, "MAIL_NOT_SENT");
check("وسجلّه بلا عنوان صاحب الحساب", refused.message, "EAUTH 535");
check("الافتراضي Gmail بقناة مشفّرة", [ok.sent[0].transport.host, ok.sent[0].transport.port, ok.sent[0].transport.secure], ["smtp.gmail.com", 465, true]);
const relay = mailConfig({ ...env, SMTP_HOST: "smtp.example.com", SMTP_PORT: "587", MAIL_FROM: "no-reply@example.com" });
check("و587 لا يرسل كلمة المرور بلا تشفير", [relay.transport.secure, relay.transport.requireTLS, relay.from.address], [false, true, "no-reply@example.com"]);

// ── الرابط ─────────────────────────────────────────────────────────────────
const prod = spawnSync(process.execPath, ["--input-type=module", "-e", `
    const { mailLink } = await import(${JSON.stringify(new URL("../src/Helpers/Mail.mjs", import.meta.url).href)});
    console.log(JSON.stringify([
        mailLink("Forget", "T", { appKey: "club", role: "2" }),
        mailLink("Forget", "T", { appKey: "team", role: "3" }),
        mailLink("Forget", "T", { appKey: "player", role: "3" }),
        mailLink("Forget", "T", { appKey: "default", role: "1" }),
        mailLink("Forget", "T", { appKey: "default", role: "3" }),
        mailLink("Forget", "T", { appKey: "league", role: "5" }),
        mailLink("Verification", "T", { appKey: "team" }),
        mailLink("Forget", "T", { appKey: "club", origin: "https://evil.example" }),
        mailLink("Forget", "T", { appKey: "club", origin: "http://localhost:3050" }),
    ]));
`], { env: { ...process.env, NODE_ENV: "production" }, encoding: "utf8" });
check("روابط الإنتاج إلى لوحات المنصة وحدها", JSON.parse(prod.stdout.trim().split("\n").pop() || "null"), [
    "https://club.omkooora.com/login/changePassword/T",
    "https://team.omkooora.com/login/changePassword/T",
    "https://player.omkooora.com/login/changePassword/T",
    "https://super-admin.omkooora.com/login/changePassword/T",
    "https://team.omkooora.com/login/changePassword/T",
    "https://club.omkooora.com/login/changePassword/T",
    "https://team.omkooora.com/login/verification/T",
    "https://club.omkooora.com/login/changePassword/T",
    "https://club.omkooora.com/login/changePassword/T",
]);
check("ومحلياً تعود إلى اللوحة المحلية", mailLink("Forget", "T", { appKey: "club", origin: "http://localhost:3050" }),
    "http://localhost:3050/login/changePassword/T");

const forget = mailContent("Forget", "https://club.omkooora.com/login/changePassword/T");
check("الرسالة عربية وفيها الرابط نصّاً وزرّاً", [/dir="rtl"/.test(forget.html), forget.html.split("changePassword/T").length - 1, forget.text.includes("changePassword/T")], [true, 2, true]);
check("والموضوع يذكر المنصة", forget.subject, "تغيير كلمة المرور — منصة الطموح");

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
