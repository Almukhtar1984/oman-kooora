// كبح التخمين: عدّاد النافذة الثابتة، وعدّادا كل باب (العنوان والمُعرِّف)، وأن أبواب
// الدخول والاستعادة والبحث بالهوية تمرّ منه — وأن البحث يطلب الرقم المدني والهاتف معاً.
//
//   node tests/test-rate-limit.mjs

import { readFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { createRateLimiter } from "../src/Helpers/rateLimit.mjs";
import { THROTTLE_LIMITS, cardKey, clientIp, createThrottle, emailKey } from "../src/Helpers/authThrottle.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

// ساعة يدوية
let clock = 0;
const now = () => clock;

// ── العدّاد ──────────────────────────────────────────────────────────────
{
    clock = 0;
    const limiter = createRateLimiter({ limit: 3, windowMs: 1000, now });
    check("الأولى تُقبل", limiter.hit("a"), false);
    limiter.hit("a"); limiter.hit("a");
    check("بعد الثالثة بلغ الحدّ (3)", limiter.blocked("a"), true);
    check("والرابعة تُرفض", limiter.hit("a"), true);
    check("مفتاحٌ آخر مستقل", limiter.hit("b"), false);
    check("ينتظر ما بقي من النافذة", limiter.retryAfterSeconds("a"), 1);
    clock = 1000;
    check("وبعد النافذة يعود", limiter.hit("a"), false);
    limiter.reset("a");
    check("والمسح يُفرغ المفتاح", limiter.blocked("a"), false);
    clock = 5000;
    const small = createRateLimiter({ limit: 1, windowMs: 100, now, maxKeys: 2 });
    small.hit("x"); small.hit("y");
    clock = 5200;
    small.hit("z");
    check("الخريطة تُنظَّف من النوافذ المنتهية", small.size(), 1);
}

// ── الدخول: الفشل وحده يُعدّ على العنوان والبريد، والنجاح يمسح فشل البريد ──────
{
    clock = 0;
    const login = createThrottle({ ip: { limit: 100, windowMs: 60000 }, id: { limit: 3, windowMs: 60000 }, countEvery: false }, now);
    const id = emailKey("Club@Example.test ");
    check("البريد مُعرِّفٌ بلا فرق في الحروف والمسافات", id, "email:club@example.test");
    for (let i = 0; i < 3; i++) {
        check(`محاولة ${i + 1} تُقبل`, login.attempt({ ip: "1.1.1.1", id }), false);
        login.failed({ ip: "1.1.1.1", id });
    }
    check("بعد 3 فشل يُرفض البريد ولو من عنوان آخر", login.attempt({ ip: "2.2.2.2", id }), true);
    check("وبريدٌ آخر من العنوان نفسه يُقبل", login.attempt({ ip: "1.1.1.1", id: emailKey("other@example.test") }), false);
    login.succeeded({ id });
    check("الدخول الناجح يمسح فشل البريد", login.attempt({ ip: "1.1.1.1", id }), false);

    clock = 0;
    const shared = createThrottle({ ip: { limit: 2, windowMs: 60000 }, id: { limit: 99, windowMs: 60000 }, countEvery: false }, now);
    for (let i = 0; i < 10; i++) shared.attempt({ ip: "9.9.9.9", id: `email:ok${i}` });
    check("دخولٌ صحيح كثير خلف عنوانٍ واحد (CGNAT) لا يُحجب", shared.attempt({ ip: "9.9.9.9", id: "email:next" }), false);
    shared.failed({ ip: "9.9.9.9", id: "email:a" }); shared.failed({ ip: "9.9.9.9", id: "email:b" });
    check("وعنوانٌ يفشل على بريدات كثيرة يُرفض", shared.attempt({ ip: "9.9.9.9", id: "email:c" }), true);
    shared.succeeded({ id: "email:c" });
    check("ولا يصفّر عدّادَ العنوان دخولٌ ناجح", shared.attempt({ ip: "9.9.9.9", id: "email:d" }), true);
}

// ── الاستعادة والبحث: كل محاولة تُعدّ على المُعرِّف ─────────────────────────
{
    clock = 0;
    const reset = createThrottle({ ip: { limit: 100, windowMs: 60000 }, id: { limit: 2, windowMs: 60000 }, countEvery: true }, now);
    const id = emailKey("x@example.test");
    reset.attempt({ ip: "1", id }); reset.attempt({ ip: "2", id });
    check("البريد الثالث في الساعة يُرفض", reset.attempt({ ip: "3", id }), true);
    reset.succeeded({ id });
    check("والنجاح لا يمسح عدّاد الإرسال", reset.attempt({ ip: "4", id }), true);
    check("والطلب بلا مُعرِّف يُعدّ على العنوان وحده", reset.attempt({ ip: "5" }), false);
}

check("الرقم المدني مُعرِّفاً بأرقامه وحدها", cardKey(" ١٢٣-٤٥ "), "card:12345");
check("ولا مُعرِّف لرقمٍ فارغ", cardKey("  "), null);
check("عنوان المستدعي من Express", clientIp({ req: { ip: "10.0.0.1" } }), "10.0.0.1");
check("وبلا طلب: unknown", clientIp({}), "unknown");
check("حدود الدخول: الفاشلة وحدها", THROTTLE_LIMITS.login.countEvery, false);
check("حدود البحث بالهوية: كل محاولة", THROTTLE_LIMITS.lookup.countEvery, true);

// ── الأبواب تمرّ من العدّاد ────────────────────────────────────────────────
const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(path.join(backend, rel), "utf8");
const body = (source, name) => {
    const start = source.indexOf(`${name}: async`);
    return start === -1 ? "" : source.slice(start, source.indexOf("\n        },\n", start));
};
const user = read("src/Graphql/Resolvers/User.mjs");
check("authenticateUser يكبح قبل البحث", /loginThrottle\.attempt/.test(body(user, "authenticateUser"))
    && body(user, "authenticateUser").indexOf("loginThrottle.attempt") < body(user, "authenticateUser").indexOf("accountByEmail("), true);
check("ويعدّ كلمة المرور الخاطئة", /loginThrottle\.failed\(throttle\);\s*return new ApolloError\("Password not incorrect"/.test(body(user, "authenticateUser")), true);
check("ويعدّ البريد غير الموجود", /loginThrottle\.failed\(throttle\);\s*return new ApolloError\('User not found'/.test(body(user, "authenticateUser")), true);
for (const name of ["forgetPassword", "resendVerificationEmail", "changePassword"]) {
    check(`${name} يكبح`, /passwordResetThrottle\.attempt/.test(body(user, name)), true);
}
check("changePassword يقبل رمز «نسيت كلمة المرور» وحده (يحمل البريد)",
    /decodedToken\.email/.test(body(user, "changePassword")), true);
check("ويعمل الرابط مرة واحدة (بصمة كلمة المرور)",
    /decodedToken\.pf !== passwordFingerprint\(isExist\.password\)/.test(body(user, "changePassword")), true);

const personExternal = body(user, "personExternal");
check("personExternal يطلب الرقم المدني والهاتف معاً", /!cardNumber \|\| !phone/.test(personExternal), true);
check("ويكبح", /lookupThrottle\.attempt/.test(personExternal), true);
check("ويطابق الاثنين معاً", /findPersonByCredentials\(phone, cardNumber\)/.test(personExternal), true);
check("ويُرجع أقلّ ما يلزم", /minimalPerson\(person\)/.test(personExternal), true);

const authexternal = body(read("src/Graphql/Resolvers/Request.mjs"), "authexternal");
check("authexternal يطلب الرقم المدني والهاتف معاً", /!CardNumber \|\| !phoneNumber/.test(authexternal), true);
check("ويكبح", /lookupThrottle\.attempt/.test(authexternal), true);
check("ولا يُرجع صور البطاقة", /nationalID/.test(authexternal), false);

const portal = body(read("src/Graphql/Resolvers/Portal.mjs"), "authenticatePortalPerson");
check("دخول البوّابة يكبح بالعنوان والرقم المدني", /const throttle = \{ ip: clientIp\(context\), id: cardKey\(card_number\) \}/.test(portal) && /portalThrottle\.attempt\(throttle\)/.test(portal), true);
check("ويعدّ كل فشلٍ فيه", (portal.match(/portalThrottle\.failed\(throttle\)/g) || []).length, 3);
check("ويبقي رمز الخطأ الذي يعرفه تطبيق اللاعب", /tooManyAttempts\("PORTAL_TOO_MANY_ATTEMPTS"\)/.test(portal), true);

const search = body(read("src/Graphql/Resolvers/MobileStats.mjs"), "globalSearch");
check("globalSearch لا يبحث بالرقم المدني إلا لحساب لوحة", /\.\.\.\(byCard \? \[\{ card_number/.test(search) && /context\?\.isAuth && context\?\.user/.test(search), true);

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m من ${pass + fail}` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
