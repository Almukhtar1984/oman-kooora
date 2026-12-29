// قائمة أسعار النادي («أسعار الرسوم»): مجموعاتها، وسطر السعر تحت اسمه (2026-12-29).

export type Draft = { amount: number; active: boolean };

// الأسعار بمجموعاتها (2026-12-29): «تسجيل لاعب — تحت 18» و«رسوم العضوية — تحت 18» متجاوران بلا فرق
// مكتوب، فسعّر موظفٌ الأول وظنّه الثاني — وطولب قاصرٌ بسعر العضوية العام. ما لا مجموعة له يُعرض آخراً.
export const FEE_GROUPS: { title: string; note: string; types: string[] }[] = [
    {
        title: "طلبات اللاعبين",
        note: "يدفعها الفريق عن لاعبٍ يسجّله أو ينقله أو يعيره أو يستقيل — ليست اشتراك العضوية.",
        types: ["player_registration", "player_registration_under18", "transfer", "transfer_external", "loan", "loan_external", "player_release"],
    },
    {
        title: "العضوية في النادي",
        note: "اشتراكٌ سنوي يُطلب مع «تسجيل عضو جديد» — غير رسوم تسجيل اللاعب، ولو كان العضو لاعباً.",
        types: ["member_registration", "member_registration_under18"],
    },
    { title: "الفريق", note: "انتساب الفريق للنادي كل سنة، والتسجيل في المسابقات.", types: ["team_registration", "competition_registration"] },
];

// ما يُقال تحت السطرين اللذين يُخلط بينهما.
export const FEE_HINTS: Record<string, string> = {
    player_registration_under18: "عند تسجيل لاعبٍ دون 18 سنة في فريق — لا تُطلب مع العضوية.",
    member_registration_under18: "اشتراك العضوية السنوي لمن دون 18 سنة — يُطلب مع «تسجيل عضو جديد».",
};

/**
 * سطر السعر تحت اسمه. غير المسعَّر ذو النوع العام (الخادم: fallbackLabel) يُطالَب الآن بسعر ذلك النوع:
 * يُقال صراحةً بمبلغه — كان يقول «لا رسوم على هذا الطلب» وطلباته تُطالَب بسعر العضوية العام.
 */
export const feeLine = (fee: any, draft: Draft, touched: boolean): { text: string; warn: boolean } => {
    if (!fee?.id && fee?.fallbackLabel && !touched) {
        return {
            warn: true,
            text: fee.fallbackAmount != null
                ? `غير مسعّر — طلباته تُطالَب الآن بسعر «${fee.fallbackLabel}»: ${Number(fee.fallbackAmount).toLocaleString("en-US")} ر.ع. حدّد سعره هنا إن كان مختلفاً.`
                : `غير مسعّر — ولا سعر مفعّل لـ«${fee.fallbackLabel}» أيضاً: لا مطالبة تلقائية، ويكتب ناديك المبلغ عند كل طلب.`,
        };
    }
    return {
        warn: false,
        text: draft.active ? `يُطالب الفريق بـ ${draft.amount.toLocaleString("en-US")} ر.ع عند هذا الطلب` : "لا رسوم على هذا الطلب",
    };
};

/** الأسعار في مجموعاتها بترتيبها، وما لا مجموعة له في «أخرى». */
export const groupsOf = (fees: any[] = []) => {
    const grouped = FEE_GROUPS.map((group) => ({
        title: group.title, note: group.note, fees: group.types.map((type) => fees.find((fee) => fee.fee_type === type)).filter(Boolean),
    }));
    const known = new Set(FEE_GROUPS.flatMap((group) => group.types));
    const rest = fees.filter((fee) => !known.has(fee.fee_type));
    return [...grouped, ...(rest.length ? [{ title: "أخرى", note: "", fees: rest }] : [])].filter((group) => group.fees.length);
};

