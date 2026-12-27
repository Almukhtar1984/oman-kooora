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
    entity_type?: string | null;
    stage?: string | null;
    done?: boolean | null;
    actor?: string | null;
    side?: string | null;
    fee_waived?: boolean | null;
    suggestedAmount?: number | null;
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
        approve: has((action) => action.to === APPROVED),
        bill: has((action) => action.kind === "bill") && Number(flow?.suggestedAmount) > 0,
        waive: has((action) => action.kind === "waive"),
    };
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
