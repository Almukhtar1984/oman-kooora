// عدّاد محاولات في الذاكرة: نافذة ثابتة لكل مفتاح (عنوان IP، بريد، رقم مدني).
//
// الخادم عملية واحدة (ecosystem.config.cjs: fork، instance واحدة)، فالعدّاد في الذاكرة
// يكفي، وإعادة التشغيل تمسحه — وهذا مقبول لكبح التخمين. لو صار الخادم عدّة عمليات
// فكل عملية تعدّ وحدها، فيتضاعف الحدّ الفعلي بعددها.
//
// قرارٌ محض: الساعة تُمرَّر (now) فيُختبر بلا انتظار في tests/test-rate-limit.mjs.

/**
 * @param {object}   options
 * @param {number}   options.limit     كم محاولة تُقبل في النافذة
 * @param {number}   options.windowMs  طول النافذة بالمللي ثانية
 * @param {Function} [options.now]     الساعة (للاختبار)
 * @param {number}   [options.maxKeys] حين تكبر الخريطة تُنظَّف من النوافذ المنتهية
 */
export const createRateLimiter = ({ limit, windowMs, now = () => Date.now(), maxKeys = 10000 }) => {
    const entries = new Map();   // key → { count, first }

    const live = (key, at) => {
        const entry = entries.get(key);
        if (!entry) return null;
        if (at - entry.first >= windowMs) {
            entries.delete(key);
            return null;
        }
        return entry;
    };

    const prune = (at) => {
        for (const [key, entry] of entries) {
            if (at - entry.first >= windowMs) entries.delete(key);
        }
    };

    return {
        /** يسجّل محاولة، ويقول هل تجاوز المفتاح حدّه بها. */
        hit(key) {
            const at = now();
            let entry = live(key, at);
            if (!entry) {
                if (entries.size >= maxKeys) prune(at);
                entry = { count: 0, first: at };
                entries.set(key, entry);
            }
            entry.count += 1;
            return entry.count > limit;
        },

        /** هل استنفد المفتاح حدّه — بلا تسجيل محاولة. */
        blocked(key) {
            const entry = live(key, now());
            return Boolean(entry && entry.count >= limit);
        },

        /** كم ثانية حتى تنتهي نافذة المفتاح (0 إن لم يكن محجوباً). */
        retryAfterSeconds(key) {
            const at = now();
            const entry = live(key, at);
            if (!entry || entry.count < limit) return 0;
            return Math.max(1, Math.ceil((entry.first + windowMs - at) / 1000));
        },

        /** دخولٌ ناجح يمسح محاولات المفتاح الفاشلة. */
        reset(key) {
            entries.delete(key);
        },

        size() {
            return entries.size;
        },
    };
};
