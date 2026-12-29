// «كشف الدفع الإلكتروني» (2026-12-25): قرارات محضة لصفحة النادي، بلا واجهة.
//
// المال كله يصل إلى حساب المنصة الواحد في Paymob، ثم تحوّل إدارة المنصة لكل نادٍ ما
// تحصّل له. الحساب في الخادم (Helpers/clubLedger.mjs)؛ وهنا ما يُعرض منه.

/** «1,234.500 ر.ع» — الريال ثلاث خانات. */
export const formatOmr = (value: number | null | undefined): string =>
    `${Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} ر.ع`;

/** حال المطالبة التي سدّدتها الدفعة، كما يقرؤها النادي. */
export const claimStatusOf = (status: string | null | undefined): { label: string; color: string } => {
    switch (status) {
        case "accepted": return { label: "معتمدة", color: "teal" };
        case "submitted": return { label: "بانتظار اعتمادك", color: "blue" };
        case "waiting": return { label: "بانتظار الدفع", color: "yellow" };
        case "rejected": return { label: "مرفوضة", color: "red" };
        case "deleted": return { label: "محذوفة", color: "gray" };
        default: return { label: status || "—", color: "gray" };
    }
};

/**
 * مفتاح «التجريبي» لا يظهر إلا لنادٍ جُرّب عليه الدفع: أكثر الأندية لا تجريبي لها،
 * ومفتاحٌ يفتح على كشفٍ فارغ لا يفيدها. ومن فتح التجريبي يبقى له المفتاح ليعود.
 */
export const showsTestSwitch = (statement: { has_test?: boolean } | null | undefined, mode: string): boolean =>
    mode === "test" || Boolean(statement?.has_test);

export const isCancelledPayout = (payout: { status?: string } | null | undefined): boolean =>
    payout?.status === "cancelled";
