// تجديد انتساب الفريق بمهلةٍ وقفل (العميل، 2026-12-31) — ما تعرضه لوحة الفريق، كما يقرّره الخادم
// (omkoora-backend--main/src/Helpers/teamRenewal.mjs). محضٌ: يُختبر بلا واجهة.

export const RENEWAL_DUE_CODE = "TEAM_RENEWAL_DUE";

/** «30 يوماً»، «يومان»، «يوم واحد». */
export const daysText = (n: number) => {
    if (n === 1) return "يوم واحد";
    if (n === 2) return "يومان";
    const tail = n % 100;
    if (tail >= 3 && tail <= 10) return `${n} أيام`;
    return `${n} يوماً`;
};

/** «بقي 12 يوماً»، «اليوم آخر يوم»، «مضى يومان». */
export const daysLeftText = (left: number | null | undefined) => {
    if (left === null || left === undefined) return "";
    if (left > 0) return `بقي ${daysText(left)}`;
    if (left === 0) return "اليوم آخر يوم";
    return `مضى ${daysText(-left)}`;
};

const yearOf = (claim: any) => (claim?.year ? ` لعام ${claim.year}` : "");

/**
 * تاريخٌ يُقرأ كما كُتب وسط النص العربي (2027-01-30 لا 30-01-2027)، ولا ينكسر سطره عند الشَّرطة على
 * الجوال: شَرطةٌ لا تنكسر (U+2011) بين عزلٍ من اليسار إلى اليمين.
 */
export const ltrDate = (day: string | null | undefined) => (day ? `\u2066${String(day).replace(/-/g, "\u2011")}\u2069` : "");

/** دفعةٌ تجريبية بلا مال. */
export const isTestPaid = (claim: any) => claim?.status === "submitted" && claim?.payment_method === "online_test";

/**
 * ما يقوله الشريط في رأس كل صفحة، أو null حين لا شيء.
 * tone: due (أحمر: ادفع)، review (أزرق: عند النادي).
 */
export const bannerOf = (claims: any[] | null | undefined) => {
    const claim = (claims || []).find((one) => one?.status === "waiting") || (claims || [])[0];
    if (!claim) return null;
    if (claim.status === "submitted") {
        return {
            tone: "review" as const,
            claim,
            text: isTestPaid(claim)
                ? `دفعتك لتجديد الانتساب${yearOf(claim)} تجريبية بلا مال — تنتظر قرار النادي`
                // بعد الموعد وهو عند النادي: رُفع في الموعد، وإلا لكانت اللوحة مقفلة (مراجعة 2026-12-31).
                : claim.days_left < 0
                    ? `مضى موعد تجديد الانتساب${yearOf(claim)} وإيصالك عند النادي للمراجعة — رفعته في الموعد فلا تُقفل لوحتك ما دام عنده، وإن رُفض أُقفلت حتى ترفع إيصالاً جديداً أو تدفع`
                    : `إيصال تجديد الانتساب${yearOf(claim)} عند النادي للمراجعة`,
        };
    }
    const when = claim.days_left < 0 ? `مضى الموعد (${ltrDate(claim.due_date)})` : `${daysLeftText(claim.days_left)} — آخر موعد ${ltrDate(claim.due_date)}`;
    return {
        tone: "due" as const,
        claim,
        text: `${claim.note || "الرجاء تجديد شهادة الانتساب"}: ${Number(claim.amount).toLocaleString("en-US")} ر.ع — ${when}`
            + (claim.lock_after_due && claim.days_left >= 0 ? " — وبعده تُقفل لوحة الفريق حتى التجديد" : ""),
    };
};

/** صفحاتٌ تعمل ولوحة الفريق مقفلة: نتيجة الدفع الإلكتروني بعد العودة من صفحة البوابة. */
export const LOCK_EXEMPT_PATHS = ["/payment/result/[[...ref]]", "/payment/success", "/payment/cancel"];
export const isLockExempt = (pathname: string) => LOCK_EXEMPT_PATHS.includes(pathname);

/** ما تعرضه صفحة القفل لكل مطالبة. */
export const lockCardState = (claim: any, canPay: boolean) => {
    if (claim?.status === "submitted") return isTestPaid(claim) ? "test" : "review";
    return canPay ? "pay" : "ask";
};

/** رسالة صفحة القفل من المطالبة التي تقفل اللوحة (وتاريخها لا ينكسر)، وإلا ما قاله الخادم. */
export const lockMessageOf = (claim: any, fallback?: string | null) => (claim?.due_date
    ? `انتهت مهلة تجديد انتساب الفريق${yearOf(claim)} في ${ltrDate(claim.due_date)} — لوحة الفريق مقفلة حتى التجديد: ادفع إلكترونياً أو ارفع الإيصال`
    : fallback || "انتهت مهلة تجديد انتساب الفريق — لوحة الفريق مقفلة حتى التجديد");
