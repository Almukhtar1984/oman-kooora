// الطريق الذي يسلكه الطلب — وما بقي منه.
//
// المالك أراد الطلب يُتتبّع كما تُتتبّع الشحنة: لا شارةً تقول حالته الآن وتمحو
// ما قبلها، بل خطاً يُقرأ — ما مرّ، وأين يقف، وما بقي. الأحداث تقول ما مرّ،
// وهذا الملف يقول ما بقي، ومن عليه الدور.
//
// قرارات محضة: لا استعلام ولا واجهة.

export const DRAFT = "draft";
export const SUBMITTED = "submitted";
export const REJECTED_INITIAL = "rejected_initial";
export const CLUB_PROCESSING = "club_processing";
export const AWAITING_PAYMENT = "awaiting_payment";
export const PAID_REVIEW = "paid_review";
export const APPROVED = "approved";

// الطريق بترتيبه. والرفض والإلغاء ليسا منه: هما خروج عنه، ويظهران في الخط
// حيث وقعا لا في قائمة ما ينتظر. والسداد منه دائماً: «جميع الأندية تعتمد على
// هذا الشيء» — يُسدَّد أو يُعفى منه بقرار، ولا يُتخطّى.
export const ROAD = [SUBMITTED, CLUB_PROCESSING, AWAITING_PAYMENT, PAID_REVIEW, APPROVED];

// إجراءات تُقرَّر في لوحة الرسوم وسلسلة الناديين، لا بين أزرار الخط العامة.
export const SIDE_PANEL_KINDS = ["bill", "waive", "return_receipt", "transfer_accept", "transfer_reject"];

// أسباب الإعفاء الشائعة — تُختار بضغطة ويُكتب غيرها.
export const WAIVER_SUGGESTIONS = ["إعارة مجانية", "إعفاء بقرار النادي"];

export interface Flow {
    id?: string | null;
    entity_type?: string | null;
    subject?: string | null;
    request_label?: string | null;
    team?: { id?: string | null; name?: string | null } | null;
    stage?: string | null;
    done?: boolean | null;
    actor?: string | null;
    side?: string | null;
    fee_waived?: boolean | null;
    suggestedAmount?: number | null;
    // نوع رسوم الطلب باسمه في «أسعار الرسوم»، واسم النوع العام الذي أُخذ سعره إن لم يُسعَّر.
    suggestedFeeLabel?: string | null;
    suggestedFallback?: string | null;
    actions?: { to?: string | null; kind?: string | null }[] | null;
}

/**
 * ما يجوز في الطلب من القرارات التي تُتّخذ لعدّة طلبات معاً.
 *
 * ملف Excel يأتي بخمسين لاعباً، وموسم المسابقات بأكثر — وكلها تمرّ بالقرار
 * نفسه: مطالبةٌ بالسعر المعلن، أو إعفاءٌ بسبب واحد، أو اعتمادٌ بعد السداد.
 * والمطالبة جماعياً لا تكون إلا بسعر معلن: ما لا سعر له يُطالَب به من مساره
 * بمبلغه، فلا يُخترع له مبلغ.
 */
export const bulkMoves = (flow?: Flow | null) => {
    const actions = flow?.actions || [];
    const has = (match: (action: { to?: string | null; kind?: string | null }) => boolean) => actions.some(match);
    return {
        // القبول المبدئي جماعياً (2026-12-27) — لا الانتقال: يمضي بسلسلة الناديين.
        accept: has((action) => action.to === CLUB_PROCESSING) && flow?.entity_type !== "transfer",
        approve: has((action) => action.to === APPROVED),
        bill: has((action) => action.kind === "bill") && Number(flow?.suggestedAmount) > 0,
        waive: has((action) => action.kind === "waive"),
    };
};

/**
 * ملخّص القبول المبدئي الجماعي: كم طلباً، وكم منها يُطالَب تلقائياً بسعر النادي وبكم —
 * يُعرض في نافذة التأكيد قبل الضغط.
 */
export const acceptSummary = (flows: Flow[] = []) => {
    const round = (value: number) => Math.round(value * 100) / 100;
    const billed = flows.filter((flow) => Number(flow.suggestedAmount) > 0);
    const total = billed.reduce((sum, flow) => sum + Number(flow.suggestedAmount), 0);
    // بحسب السعر (2026-12-29): «كذا عضو بـ2، كذا بـ5» — مجموعٌ واحد كان يخفي أن قاصراً طولب بسعر الراشد.
    const byAmount = new Map<number, { amount: number; count: number; fallback: number }>();
    // وما أخذ سعر نوعه العام لأن نوعه غير مسعّر: كم، وأيّ نوع، وبسعر أيّ نوع.
    const byFallback = new Map<string, { feeLabel: string; fallbackLabel: string; count: number }>();
    for (const flow of billed) {
        const amount = round(Number(flow.suggestedAmount));
        const group = byAmount.get(amount) || { amount, count: 0, fallback: 0 };
        group.count += 1;
        if (flow.suggestedFallback) {
            group.fallback += 1;
            const key = `${flow.suggestedFeeLabel || ""}|${flow.suggestedFallback}`;
            const pair = byFallback.get(key) || { feeLabel: flow.suggestedFeeLabel || "", fallbackLabel: flow.suggestedFallback, count: 0 };
            pair.count += 1;
            byFallback.set(key, pair);
        }
        byAmount.set(amount, group);
    }
    return {
        count: flows.length,
        billed: billed.length,
        unbilled: flows.length - billed.length,
        total: round(total),
        groups: Array.from(byAmount.values()).sort((a, b) => a.amount - b.amount),
        fallback: Array.from(byFallback.values()),
    };
};

/**
 * ما يُقال بجانب مبلغ القبول المبدئي في درج الطلب (2026-12-29): سعر النادي لنوعه، أو أن نوعه غير
 * مسعّر وأُخذ سعر نوعه العام، أو لا سعر أصلاً. { text, warn } — warn: ما يستحق أن يُرى قبل الضغط.
 */
export const acceptAmountNote = (flow?: Flow | null): { text: string; warn: boolean } | null => {
    if (!flow?.suggestedFeeLabel) return null;
    const label = `«${flow.suggestedFeeLabel}»`;
    const amount = Number(flow.suggestedAmount);
    if (amount > 0 && flow.suggestedFallback) {
        return {
            text: `${label} غير مسعّرة في ناديك — المقترح سعر «${flow.suggestedFallback}» (${amount} ر.ع). عدّله إن شئت، أو حدّد سعرها من «أسعار الرسوم»`,
            warn: true,
        };
    }
    if (amount > 0) return { text: `سعر ناديك لـ${label}: ${amount} ر.ع — عدّله إن شئت`, warn: false };
    return { text: `لم تسعّر ${label} بعد — اكتب مبلغاً يُطالَب به مع القبول، أو اتركه فارغاً لتطالب لاحقاً`, warn: false };
};

// ——— البحث في «مسار الطلبات» (2026-12-27) ———
//
// بين عشرات الطلبات يُبحث عن الطلب باسم العضو أو الفريق، كما يُكتب بأي همزةٍ أو
// تاءٍ مربوطة، وبالأرقام العربية أو الإنجليزية. والرقم المدني يُبحث به على الخادم
// (requestFlowsByCard) فلا يُرسل مع القائمة.

const DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;

/** نصٌّ يُقارن: أرقامٌ إنجليزية، بلا تشكيل ولا تطويل، والهمزات ألفاً، والتاء المربوطة هاءً. */
export const normalizeSearch = (text?: string | null): string => String(text ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ؤ/g, "و")
    .replace(/[ئى]/g, "ي")
    .replace(/ة/g, "ه")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** الرقم المدني في نصّ البحث — أرقامٌ وحدها، أربعةٌ فأكثر — أو null. */
export const cardQuery = (text?: string | null): string | null => {
    const value = normalizeSearch(text).replace(/\s/g, "");
    return /^\d{4,}$/.test(value) ? value : null;
};

/** هل يطابق الطلبُ البحثَ؟ كل كلمةٍ في الاسم أو الفريق أو نوع الطلب. */
export const matchesFlow = (flow: Flow, text?: string | null): boolean => {
    const words = normalizeSearch(text).split(" ").filter(Boolean);
    if (!words.length) return true;
    const haystack = normalizeSearch([flow.subject, flow.team?.name, flow.request_label].filter(Boolean).join(" "));
    return words.every((word) => haystack.includes(word));
};

/**
 * ما بقي من الطريق بعد المرحلة التي يقف عندها الطلب.
 *
 * فارغ إن انتهى الطلب — اعتُمد أو رُفض نهائياً أو أُلغي — فلا يُوعد الفريق
 * بخطوات لن تأتي. والمرفوض مبدئياً يعود إلى أول الطريق: التعديل وإعادة
 * الإرسال، وهو ما قاله المالك نصّاً.
 */
export const remainingRoad = (flow?: Flow | null): string[] => {
    if (!flow || flow.done) return [];

    const stage = flow.stage || "";
    if (stage === DRAFT || stage === REJECTED_INITIAL) return [...ROAD];

    const at = ROAD.indexOf(stage);
    if (at < 0) return [];
    return ROAD.slice(at + 1);
};

const ACTOR = { team: "الفريق", club: "النادي" } as Record<string, string>;

/**
 * من عليه الدور، بلسان من يقرأ: «الدور عليك» أو «الدور على النادي».
 *
 * والنادي الذي يأتي دوره في سلسلة الناديين يُقال له ذلك صراحةً — المسار نفسه
 * عند النادي المستقبِل، والقرار الآن عند ناديه.
 */
export const turnText = (flow?: Flow | null): string | null => {
    if (!flow || flow.done) return null;
    if (flow.side === "chain") return "الدور على ناديك: موافقة أو رفض في سلسلة الناديين";
    if (flow.side === "observer") return "تتابع هذا الطلب — والقرار فيه لغيرك";
    if (flow.actor && flow.actor === flow.side) return "الدور عليك";
    return `الدور على ${ACTOR[flow.actor || ""] || "الطرف الآخر"}`;
};

// الطلبات التي يُعدّل الفريق ملفّها من درج الطلب نفسه: العضو واللاعب.
export const EDITABLE_ENTITIES = ["assembly", "player"];
// ما أُغلق لا يُعدَّل: اعتُمد، أو رُفض نهائياً، أو أُلغي.
const SEALED = [APPROVED, "rejected_final", "cancelled"];

/**
 * هل يعدّل المستدعي ملفّ هذا الطلب الآن؟
 *
 * «يكون هنا مقدّم الطلب… أيقونة التعديل تكون واضحة… إذا اعتُمد نهائياً خلاص،
 * التعديل يختفي» (العميل، 2026-12-01). كان الفريق يرى «مرفوض مبدئياً — الرجاء
 * إرفاق المستندات» ولا يعرف أين يذهب ليُرفقها. فالتعديل لمقدّم الطلب ما دام
 * الطلب مفتوحاً، ويختفي حين يُغلق.
 */
export const canEditRequest = (flow?: Flow | null): boolean => {
    if (!flow || flow.done) return false;
    if (flow.side !== "team") return false;
    if (!EDITABLE_ENTITIES.includes(flow.entity_type || "")) return false;
    return !SEALED.includes(flow.stage || "");
};

/**
 * عنوان رسوم المطالبة: «رسوم انتقال لاعب» — واسمٌ يبدأ بـ«رسوم» (رسوم العضوية) لا تُكرَّر
 * قبله، كما في claimName على الخادم (2026-12-27).
 */
export const feeTitle = (label?: string | null): string => {
    const text = String(label || "").trim();
    return text.startsWith("رسوم") ? text : `رسوم ${text}`;
};
