// كبح التخمين على أبواب الدخول والاستعادة والبحث بالهوية.
//
// كل باب له عدّادان: العنوان (IP) — فلا يجرّب جهازٌ واحد آلاف البريدات أو الأرقام —
// والمُعرِّف (البريد أو الرقم المدني) — فلا يُخمَّن حسابٌ واحد من عناوين كثيرة.
//
//   - الدخول (countEvery: false): تُعدّ المحاولات الفاشلة وحدها على الاثنين، ويمسح
//     الدخول الناجح فشلَ المُعرِّف. فمستخدمو شبكة الجوال خلف عنوانٍ واحد (CGNAT)،
//     أو موظفو مكتب نادٍ، لا يحجب بعضهم بعضاً بدخولٍ صحيح.
//   - الاستعادة والبحث (countEvery: true): تُعدّ كل محاولة، لأن كل واحدة ترسل بريداً
//     أو تكشف أن الشخص موجود.

import { ApolloError } from "apollo-server-express";

import { createRateLimiter } from "./rateLimit.mjs";
import { normalizeCardNumber } from "./PortalIdentity.mjs";

const MINUTE = 60 * 1000;

export const THROTTLE_LIMITS = {
    // authenticateUser: البريد + كلمة المرور.
    login:         { ip: { limit: 30, windowMs: 15 * MINUTE }, id: { limit: 10, windowMs: 15 * MINUTE }, countEvery: false },
    // authenticatePortalPerson: الهاتف + الرقم المدني (ليسا سرّاً).
    portal:        { ip: { limit: 30, windowMs: 10 * MINUTE }, id: { limit: 8, windowMs: 10 * MINUTE }, countEvery: false },
    // forgetPassword / resendVerificationEmail / changePassword: كل واحدة ترسل بريداً أو تغيّر كلمة مرور.
    passwordReset: { ip: { limit: 10, windowMs: 60 * MINUTE }, id: { limit: 5, windowMs: 60 * MINUTE }, countEvery: true },
    // personExternal / authexternal: البحث عن شخص بهاتفه ورقمه المدني.
    lookup:        { ip: { limit: 20, windowMs: 10 * MINUTE }, id: { limit: 5, windowMs: 10 * MINUTE }, countEvery: true },
    // createMember / createTechnicalApparatus بلا دخول: نموذج الموقع العام. كل تسجيلٍ يُعدّ.
    registration:  { ip: { limit: 30, windowMs: 10 * MINUTE }, id: { limit: 30, windowMs: 10 * MINUTE }, countEvery: true },
};

/**
 * عدّادا بابٍ واحد.
 *
 * @param {object}   limits  { ip: {limit, windowMs}, id: {limit, windowMs}, countEvery }
 * @param {Function} [now]   الساعة (للاختبار)
 */
export const createThrottle = (limits, now) => {
    const byIp = createRateLimiter({ ...limits.ip, now });
    const byId = createRateLimiter({ ...limits.id, now });
    return {
        /** قبل المحاولة: true إن وجب رفضها. */
        attempt({ ip, id } = {}) {
            const address = ip || "unknown";
            if (!limits.countEvery) return byIp.blocked(address) || Boolean(id && byId.blocked(id));
            const ipOver = byIp.hit(address);
            const idOver = id ? byId.hit(id) : false;
            return ipOver || idOver;
        },
        /** محاولة دخول فاشلة: تُعدّ على العنوان وعلى المُعرِّف. */
        failed({ ip, id } = {}) {
            if (limits.countEvery) return;
            byIp.hit(ip || "unknown");
            if (id) byId.hit(id);
        },
        /** دخولٌ ناجح يمسح فشل المُعرِّف (لا العنوان: لا يُصفّر المهاجم عدّاده بحسابه هو). */
        succeeded({ id } = {}) {
            if (id && !limits.countEvery) byId.reset(id);
        },
    };
};

export const loginThrottle = createThrottle(THROTTLE_LIMITS.login);
export const portalThrottle = createThrottle(THROTTLE_LIMITS.portal);
export const passwordResetThrottle = createThrottle(THROTTLE_LIMITS.passwordReset);
export const lookupThrottle = createThrottle(THROTTLE_LIMITS.lookup);
export const registrationThrottle = createThrottle(THROTTLE_LIMITS.registration);

/** عنوان المستدعي كما يراه Express خلف nginx (trust proxy). */
export const clientIp = (context) => context?.req?.ip || context?.req?.socket?.remoteAddress || "unknown";

/** البريد مُعرِّفاً: بلا مسافات ولا فرق بين الحروف الكبيرة والصغيرة. */
export const emailKey = (email) => {
    const value = String(email ?? "").trim().toLowerCase();
    return value ? `email:${value}` : null;
};

/** الرقم المدني مُعرِّفاً: أرقامه وحدها، كما يقارنها دخول البوّابة. */
export const cardKey = (card) => {
    const value = normalizeCardNumber(card ?? "");
    return value ? `card:${value}` : null;
};

/** الخطأ الذي يراه من تجاوز الحدّ. */
export const tooManyAttempts = (code = "TOO_MANY_ATTEMPTS") =>
    new ApolloError("محاولات كثيرة — انتظر قليلاً ثم حاول مرة أخرى", code);
