// نظام المراسلات: حالة المعاملة، والأولوية، والبحث والفلترة (العميل، 2026-12-08).
//
// العميل: حالة المعاملة «مكتملة / قيد الانتظار / مؤرشفة / الإجراءات اللازمة»،
// والبحث «برقم المعاملة، والموضوع، والجهة المرسلة أو المستقبلة، والتاريخ»،
// والمسودات في الصادر.
//
// الملف نفسه في لوحتي النادي والفريق — يُعدَّل فيهما معاً.

export const MESSAGE_STATUSES = [
    { value: "pending",         label: "قيد الانتظار",       color: "yellow" },
    { value: "action_required", label: "الإجراءات اللازمة", color: "red" },
    { value: "completed",       label: "مكتملة",             color: "green" },
    { value: "archived",        label: "مؤرشفة",             color: "gray" },
] as const;

export type MessageStatus = typeof MESSAGE_STATUSES[number]["value"];

export const messageStatusLabel = (value?: string | null): string | null =>
    MESSAGE_STATUSES.find((status) => status.value === value)?.label || null;

export const messageStatusColor = (value?: string | null): string =>
    MESSAGE_STATUSES.find((status) => status.value === value)?.color || "gray";

export const MESSAGE_PRIORITIES = [
    { value: "normal",      label: "عادي",     color: "green" },
    { value: "urgent",      label: "عاجل",     color: "violet" },
    { value: "very_urgent", label: "عاجل جدا", color: "red" },
] as const;

export const messagePriority = (value?: string | null) =>
    MESSAGE_PRIORITIES.find((priority) => priority.value === value) || null;

export const DRAFT_LABEL = "مسودة";

/** «رد: الموضوع» — مرة واحدة، لا «رد: رد: …». */
export const replySubject = (subject?: string | null): string => {
    const text = String(subject ?? "").trim();
    return /^رد\s*:/.test(text) ? text : `رد: ${text}`;
};

export type MessageBox = "inbox" | "outbox";
export type MessageFilter = "all" | "unread" | "drafts" | MessageStatus;

/**
 * خيارات فلتر الحالة لكل صندوق. «الكل» بلا المسودات وبلا ما أرشفته أنت —
 * لهما خياراهما. وفي الصادر الحالة حالةُ المعاملة عند المستقبِل، و«مؤرشفة» ما
 * أرشفته من صادرك.
 */
export const messageFilterOptions = (box: MessageBox): { value: MessageFilter; label: string }[] => {
    const statuses = MESSAGE_STATUSES.filter((status) => status.value !== "archived")
        .map(({ value, label }) => ({ value: value as MessageFilter, label }));
    const archived = { value: "archived" as MessageFilter, label: "مؤرشفة" };
    return box === "inbox"
        ? [{ value: "all", label: "الكل" }, { value: "unread", label: "غير مقروءة" }, ...statuses, archived]
        : [{ value: "all", label: "الكل" }, { value: "drafts", label: "مسودات" }, ...statuses, archived];
};

/** فلترٌ من رابط («الطلبات» تفتح على ما عدّته) — أو «الكل». */
export const messageFilterFrom = (value: unknown, box: MessageBox): MessageFilter => {
    const wanted = Array.isArray(value) ? value[0] : value;
    return messageFilterOptions(box).some((option) => option.value === wanted) ? (wanted as MessageFilter) : "all";
};

/** واردةٌ لم تُقرأ — وما سبق نظام المعاملات (بلا رقم) لا يُعلَّم. */
export const isUnreadMessage = (row: any): boolean =>
    Boolean(row && !row.is_draft && row.reference && !row.read_at);

/** ما أرشفته أنت: في الوارد حالة المعاملة عندك، وفي الصادر نسختك. */
export const isArchivedFor = (row: any, box: MessageBox): boolean =>
    box === "inbox" ? row?.status === "archived" : Boolean(row?.sender_archived);

export const messageSenderName = (row: any): string =>
    row?.club_sender?.name || row?.team_sender?.name || "";

/** المستقبِل: الفريق، أو نادي الفريق المُرسِل، أو «جميع فرق النادي» للتعميم. */
export const messageReceiverName = (row: any): string =>
    row?.team_receiver?.name
    || row?.club_receiver?.name
    || (row?.club_sender ? "جميع فرق النادي" : row?.team_sender ? "النادي" : "");

// العربية تُكتب بأكثر من وجه: الهمزات، والتاء المربوطة، والأرقام الهندية
// (٢٠٢٦)، والتاريخ بشرطة أو بخط مائل.
const fold = (text: unknown): string => String(text ?? "")
    .toLowerCase()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[ً-ْ]/g, "")
    .replace(/\//g, "-")
    .replace(/\s+/g, " ")
    .trim();

/**
 * بحثٌ واحد: رقم المعاملة، الموضوع، النادي أو الفريق المرسل والمستقبِل، اسم
 * كاتبها، وتاريخ الإرسال (YYYY-MM-DD أو جزء منه). كل كلمةٍ في البحث تطابق
 * شيئاً منها: «الشباب 2026-12» رسائل فريق الشباب في ديسمبر.
 */
export const matchesMessage = (row: any, query: string): boolean => {
    const terms = fold(query).split(" ").filter(Boolean);
    if (!terms.length) return true;
    const fields = [
        row?.reference,
        row?.subject,
        row?.club_sender?.name,
        row?.team_sender?.name,
        row?.team_receiver?.name,
        row?.club_receiver?.name,
        row?.sender_name,
        String(row?.createdAt ?? "").slice(0, 10),
    ].map(fold);
    return terms.every((term) => fields.some((field) => field.includes(term)));
};

/** الصندوق كما يُعرض: فلتر الحالة ثم البحث. */
export const filterMessages = (
    rows: any[],
    { box, status = "all", search = "" }: { box: MessageBox; status?: MessageFilter; search?: string },
): any[] => (rows || []).filter((row) => {
    if (!row) return false;
    const draft = Boolean(row.is_draft);
    const archived = !draft && isArchivedFor(row, box);
    switch (status) {
        case "drafts":   if (!draft) return false; break;
        case "archived": if (!archived) return false; break;
        case "unread":   if (box !== "inbox" || archived || !isUnreadMessage(row)) return false; break;
        case "all":      if (draft || archived) return false; break;
        default:         if (draft || archived || row.status !== status) return false;
    }
    return matchesMessage(row, search);
});

/** عدد الواردة الجديدة — على تبويب الوارد. */
export const unreadCount = (rows: any[]): number =>
    (rows || []).filter((row) => isUnreadMessage(row) && row?.status !== "archived").length;

// مجموعات الرسائل في عدّاد «الطلبات» (pendingRequests.mjs في الخادم) — يجمعها
// الشريط على بند «الرسائل».
export const MESSAGE_GROUP_KEYS = ["messagesUnread", "messagesAction", "messagesPending"];

export const pendingMessagesCount = (groups: { key?: string | null; count?: number | null }[] = []): number =>
    (groups || []).filter((group) => MESSAGE_GROUP_KEYS.includes(String(group?.key)))
        .reduce((sum, group) => sum + (Number(group?.count) || 0), 0);
