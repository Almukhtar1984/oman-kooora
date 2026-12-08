// نظام المراسلات: رقم المعاملة، وحالتها، ومن يرسل ومن يستقبل ومن يملك ماذا.
//
// العميل (2026-12-08):
//   - «إنشاء رقم معاملة تلقائي عند تسجيل أي مراسلة» — رقمٌ واحد للإرسال الواحد،
//     وإن ذهب إلى عدة فرق، والرد يحمل رقم المعاملة الأصلية.
//   - حالة المعاملة: مكتملة / قيد الانتظار / مؤرشفة / الإجراءات اللازمة.
//   - الرسائل الجديدة تظهر في «الطلبات»، والبحث برقم المعاملة والموضوع والجهة
//     والتاريخ، والمعاينة والمسودة قبل الإرسال.
//
// قرارات محضة: لا قاعدة بيانات. الـresolver يجلب الرسالة والمستدعي وما يلزم
// (نادي الفريق المُرسِل، فرق النادي)، وهنا يُقرَّر.

// ───────────────────────── رقم المعاملة ─────────────────────────

// «MSG-2026-000123» لا «م-2026-000123»: الحروف اللاتينية لا تنقلب في سطرٍ عربي
// (الحرف العربي بين أرقام وشَرَطات يعيد المتصفح ترتيبه فيُقرأ «000123-2026-م»)،
// وتُكتب من أي لوحة مفاتيح، وتوافق الرقم المرجعي للطلبات «REQ-…» القائم.
export const TRANSACTION_PREFIX = "MSG";

/** رقم المعاملة كما يُعرض ويُبحث به: MSG-السنة-التسلسل بستّ خانات. */
export const formatTransactionNumber = (year, serial) => {
    const y = Number(year);
    const n = Number(serial);
    if (!Number.isInteger(y) || y < 2000 || y > 9999) throw new Error("سنة المعاملة غير صالحة");
    if (!Number.isInteger(n) || n < 1) throw new Error("تسلسل المعاملة غير صالح");
    return `${TRANSACTION_PREFIX}-${y}-${String(n).padStart(6, "0")}`;
};

/** { year, serial } من رقمٍ مكتوب، أو null لما ليس رقم معاملة. */
export const parseTransactionNumber = (value) => {
    const match = /^MSG-(\d{4})-(\d{6,})$/.exec(String(value ?? "").trim().toUpperCase());
    return match ? { year: Number(match[1]), serial: Number(match[2]) } : null;
};

// سنة المعاملة بتوقيت مسقط (UTC+4 بلا توقيت صيفي): رسالةٌ أُرسلت ليلة رأس السنة
// بعد منتصف الليل في عُمان معاملةٌ من السنة الجديدة، وإن كانت الساعة في UTC قبله.
const MUSCAT_OFFSET_MS = 4 * 60 * 60 * 1000;
export const transactionYear = (date = new Date()) =>
    new Date(new Date(date).getTime() + MUSCAT_OFFSET_MS).getUTCFullYear();

// ───────────────────────── حالة المعاملة ─────────────────────────

// يغيّرها المستقبِل. والمسودة ليست حالةً من هذه: تُحفظ في عمودها (is_draft)
// ولا يراها المستقبِل أصلاً.
export const MESSAGE_STATUSES = [
    { value: "pending",         label: "قيد الانتظار" },
    { value: "action_required", label: "الإجراءات اللازمة" },
    { value: "completed",       label: "مكتملة" },
    { value: "archived",        label: "مؤرشفة" },
];
export const MESSAGE_STATUS_VALUES = MESSAGE_STATUSES.map((status) => status.value);
export const DEFAULT_MESSAGE_STATUS = "pending";
export const isMessageStatus = (value) => MESSAGE_STATUS_VALUES.includes(value);
export const messageStatusLabel = (value) =>
    MESSAGE_STATUSES.find((status) => status.value === value)?.label || null;

// ───────────────────────── الأطراف ─────────────────────────

const same = (a, b) => Boolean(a && b && String(a) === String(b));

/**
 * من يستقبل هذا الصف.
 *
 *   - فريقٌ مستقبِل محدّد            → { type: "team", id }
 *   - من النادي بلا فريق (التعميم)    → { type: "club_teams", id: النادي } — كل فرقه
 *   - من فريقٍ بلا فريق مستقبِل       → { type: "club", id: نادي الفريق المُرسِل }
 *
 * @param {object} ctx  { senderTeamClub } — نادي الفريق المُرسِل، حين يكون المُرسِل فريقاً
 */
export const messageAudience = (message, { senderTeamClub = null } = {}) => {
    if (!message) return null;
    if (message.id_team_receiver) return { type: "team", id: String(message.id_team_receiver) };
    if (message.id_club_receiver) return { type: "club", id: String(message.id_club_receiver) };
    if (message.id_club_sender) return { type: "club_teams", id: String(message.id_club_sender) };
    if (message.id_team_sender && senderTeamClub) return { type: "club", id: String(senderTeamClub) };
    return null;
};

/**
 * المستدعي: { kind: "admin" | "club" | "team" | null, idClub, idTeam, isHead, permission }
 * — idClub للفريق هو نادي فريقه.
 */
export const isMessageSender = (message, caller) => {
    if (!message || !caller) return false;
    if (caller.kind === "club") return same(message.id_club_sender, caller.idClub);
    if (caller.kind === "team") return same(message.id_team_sender, caller.idTeam);
    return false;
};

/** هل وصلت هذه الرسالة إلى المستدعي؟ المسودة لا تصل أحداً. */
export const isMessageReceiver = (message, caller, ctx = {}) => {
    if (!message || !caller || message.is_draft) return false;
    const audience = messageAudience(message, ctx);
    if (!audience) return false;
    if (caller.kind === "team") {
        if (audience.type === "team") return same(audience.id, caller.idTeam);
        if (audience.type === "club_teams") return same(audience.id, caller.idClub);
        return false;
    }
    if (caller.kind === "club") return audience.type === "club" && same(audience.id, caller.idClub);
    return false;
};

/** يراها مُرسِلها ومستقبِلها ومدير النظام — والمسودة مُرسِلها وحده. */
export const canSeeMessage = (message, caller, ctx = {}) => {
    if (!message || !caller?.kind) return false;
    if (caller.kind === "admin") return true;
    if (isMessageSender(message, caller)) return true;
    return isMessageReceiver(message, caller, ctx);
};

/**
 * إيصال المستقبِل الذي تُقرأ منه حالة هذا الصف وتاريخ قراءته — لهذا المستدعي.
 *
 * للصف مستقبِلٌ واحد (فريق، أو نادي الفريق المُرسِل): إيصاله هو، يراه الطرفان.
 * والتعميم لكل فرق النادي صفٌّ واحد: لكل فريقٍ إيصاله، فيُقرأ للفريق المستقبِل
 * إيصاله هو، ولا إيصال واحداً للمُرسِل.
 *
 * @returns {{ type: "team" | "club", id: string } | null}
 */
export const receiptKeyFor = (message, caller, ctx = {}) => {
    if (!message || message.is_draft) return null;
    const audience = messageAudience(message, ctx);
    if (!audience) return null;
    if (audience.type === "team" || audience.type === "club") return { type: audience.type, id: audience.id };
    if (caller?.kind === "team" && same(audience.id, caller.idClub) && caller.idTeam) {
        return { type: "team", id: String(caller.idTeam) };
    }
    return null;
};

/**
 * حالة الصف كما تُعرض: حالة الإيصال، أو «قيد الانتظار» لمعاملةٍ لم يُغيّرها أحد.
 * والرسائل التي سبقت نظام المعاملات (بلا رقم) لا حالة لها حتى يضعها المستقبِل.
 */
export const effectiveStatus = (message, receipt) => {
    if (!message || message.is_draft) return null;
    if (receipt?.status) return receipt.status;
    return message.reference ? DEFAULT_MESSAGE_STATUS : null;
};

// ───────────────────────── الصلاحيات ─────────────────────────

// رموز صلاحيات صندوقي الوارد والصادر كما في نوافذ الصلاحيات (AddPowerModal) —
// وتختلف بين اللوحتين: صادر الفريق بلا «حذف».
export const MESSAGE_PERMISSIONS = {
    club: {
        inbox:  { view: "1", open: "2", comment: "3" },
        outbox: { view: "1", add: "2", delete: "3", open: "4", comment: "5" },
    },
    team: {
        inbox:  { view: "1", open: "2", comment: "3" },
        outbox: { view: "1", add: "2", open: "3", comment: "4" },
    },
};

const codesOf = (value) => String(value ?? "").split(",").map((code) => code.trim()).filter(Boolean);

/**
 * هل يملك المستدعي هذا الإجراء في هذا الصندوق؟ مدير النادي (دور ١ في إدارة
 * النادي) ورئيس الفريق يملكان كل شيء — كما تقرّر اللوحتان. وصندوقا الوارد
 * والصادر منفصلان: «التعليقات» في الوارد (٣) ليست «الحذف» في صادر النادي (٣).
 */
export const hasMessagePermission = (caller, box, action) => {
    if (!caller?.kind) return false;
    if (caller.kind === "admin") return true;
    const code = MESSAGE_PERMISSIONS[caller.kind]?.[box]?.[action];
    if (!code) return false;
    if (caller.isHead) return true;
    return codesOf(caller.permission?.[box]).includes(code);
};

// ───────────────────────── القرارات ─────────────────────────

export const MESSAGE_FORBIDDEN = "MESSAGE_FORBIDDEN";
const problem = (code, message) => ({ code, message });
const NOT_FOUND = problem("MESSAGE_NOT_FOUND", "الرسالة غير موجودة");
const NO_ADD = problem(MESSAGE_FORBIDDEN, "لا تملك صلاحية إضافة الرسائل");

/** لماذا لا يكتب هذا المستدعي رسالة — أو null. */
export const composeProblem = (caller) => {
    if (caller?.kind !== "club" && caller?.kind !== "team") {
        return problem(MESSAGE_FORBIDDEN, "الرسائل تُرسل من حساب نادٍ أو فريق");
    }
    if (caller.kind === "club" && !caller.idClub) return problem(MESSAGE_FORBIDDEN, "تعذّر تحديد ناديك — سجّل الدخول مرة أخرى");
    if (caller.kind === "team" && !caller.idTeam) return problem(MESSAGE_FORBIDDEN, "تعذّر تحديد فريقك — سجّل الدخول مرة أخرى");
    return hasMessagePermission(caller, "outbox", "add") ? null : NO_ADD;
};

/** تعديل المسودة وإرسالها: مُرسِلها وحده، بصلاحية الإضافة — والمرسلة لا تُعدَّل. */
export const draftProblem = (message, caller) => {
    if (!message) return NOT_FOUND;
    if (!message.is_draft) {
        return problem("MESSAGE_ALREADY_SENT", "الرسالة أُرسلت ولا تُعدَّل بعد الإرسال — أرسل رداً أو رسالة جديدة");
    }
    if (!isMessageSender(message, caller)) return problem(MESSAGE_FORBIDDEN, "هذه المسودة ليست لك");
    return hasMessagePermission(caller, "outbox", "add") ? null : NO_ADD;
};

/** ما ينقص الرسالة كي تُرسل — أو null. المسودة تُحفظ بموضوعها وحده. */
export const sendableProblem = ({ subject, priority } = {}, { draft = false } = {}) => {
    if (!String(subject ?? "").trim()) return problem("MESSAGE_INVALID", "الموضوع مطلوب");
    if (!draft && !["normal", "urgent", "very_urgent"].includes(priority)) {
        return problem("MESSAGE_INVALID", "اختر الأولوية");
    }
    return null;
};

/**
 * الحذف: مُرسِلها وحده. المسودة بصلاحية الإضافة، والمرسلة بصلاحية الحذف في صادر
 * النادي — وصادر الفريق لا حذف فيه، فما أرسله الفريق يبقى.
 */
export const deleteProblem = (message, caller) => {
    if (!message) return NOT_FOUND;
    if (!isMessageSender(message, caller)) return problem(MESSAGE_FORBIDDEN, "لا يحذف الرسالة إلا مُرسِلها");
    if (message.is_draft) return hasMessagePermission(caller, "outbox", "add") ? null : NO_ADD;
    if (!MESSAGE_PERMISSIONS[caller.kind]?.outbox?.delete) {
        return problem(MESSAGE_FORBIDDEN, "الرسالة المرسلة لا تُحذف — أرشفها من صندوقك");
    }
    return hasMessagePermission(caller, "outbox", "delete")
        ? null
        : problem(MESSAGE_FORBIDDEN, "لا تملك صلاحية حذف الرسائل");
};

/** تغيير حالة المعاملة: المستقبِل وحده، بصلاحية فتح الوارد. */
export const statusProblem = (message, caller, status, ctx = {}) => {
    if (!message) return NOT_FOUND;
    if (!isMessageStatus(status)) return problem("MESSAGE_INVALID_STATUS", "حالة المعاملة غير معروفة");
    if (!isMessageReceiver(message, caller, ctx)) {
        return isMessageSender(message, caller)
            ? problem(MESSAGE_FORBIDDEN, "حالة المعاملة يغيّرها المستقبِل — ولك أن تؤرشف نسختك")
            : problem(MESSAGE_FORBIDDEN, "هذه الرسالة لم تصلك");
    }
    return hasMessagePermission(caller, "inbox", "open")
        ? null
        : problem(MESSAGE_FORBIDDEN, "لا تملك صلاحية فتح الرسائل الواردة");
};

/** أرشفة المُرسِل نسخته من صادره. */
export const archiveProblem = (message, caller) => {
    if (!message) return NOT_FOUND;
    if (message.is_draft) return problem("MESSAGE_DRAFT", "المسودة لا تُؤرشف — احذفها أو أرسلها");
    if (!isMessageSender(message, caller)) return problem(MESSAGE_FORBIDDEN, "يؤرشف المُرسِل نسخته وحده");
    return hasMessagePermission(caller, "outbox", "view")
        ? null
        : problem(MESSAGE_FORBIDDEN, "لا تملك صلاحية صندوق الصادر");
};

/**
 * إلى من يذهب الرد — إلى مُرسِل الرسالة، بالرقم نفسه.
 *
 * يردّ من وصلته الرسالة: النادي على فريقٍ كتب إليه، والفريق على ناديه أو على
 * فريقٍ كتب إليه. ورسالة الفريق بلا فريقٍ مستقبِل تصل ناديه.
 *
 * @returns {{ target: { id_club_sender, id_team_sender, id_team_receiver } } | { problem }}
 */
export const replyTarget = (parent, caller, ctx = {}) => {
    if (!parent) return { problem: NOT_FOUND };
    if (!isMessageReceiver(parent, caller, ctx)) {
        return { problem: problem(MESSAGE_FORBIDDEN, "يُرَدّ على رسالةٍ وصلتك") };
    }
    if (!hasMessagePermission(caller, "outbox", "add")) return { problem: NO_ADD };
    if (caller.kind === "club") {
        return { target: { id_club_sender: String(caller.idClub), id_team_sender: null, id_team_receiver: String(parent.id_team_sender) } };
    }
    return {
        target: {
            id_club_sender: null,
            id_team_sender: String(caller.idTeam),
            id_team_receiver: parent.id_team_sender ? String(parent.id_team_sender) : null,
        },
    };
};

/** «رد: الموضوع» — مرة واحدة، لا «رد: رد: …». */
export const replySubject = (subject) => {
    const text = String(subject ?? "").trim();
    return /^رد\s*:/.test(text) ? text : `رد: ${text}`;
};

/**
 * إلى من تُكتب صفوف الإرسال: لكل فريقٍ مستقبِل صفّه، أو صفٌّ واحد بلا فريق.
 *
 * النادي: الفرق التي اختارها — من فرقه وحدها — أو التعميم لكل فرقه (null).
 * الفريق: فريقٌ آخر من فرق ناديه، أو ناديه (null).
 *
 * @param {object} choice  { picked: [id], single: id | null }
 * @param {object} ctx     { clubTeamIds: [id] } — فرق نادي المستدعي
 * @returns {{ receivers: (string|null)[] } | { problem }}
 */
export const resolveReceivers = (caller, { picked = [], single = null } = {}, { clubTeamIds = [] } = {}) => {
    const own = new Set((clubTeamIds || []).map(String));
    if (caller?.kind === "club") {
        const wanted = [...new Set([...(picked || []), single].filter(Boolean).map(String))];
        if (wanted.length) {
            if (wanted.some((id) => !own.has(id))) {
                return { problem: problem("MESSAGE_TEAMS_REQUIRED", "اختر فريقاً واحداً على الأقل من فرق ناديك") };
            }
            return { receivers: wanted };
        }
        if (!own.size) return { problem: problem("MESSAGE_NO_TEAMS", "لا توجد فرق في ناديك لتصلها الرسالة") };
        return { receivers: [null] };
    }
    if (caller?.kind === "team") {
        if (!single) return { receivers: [null] };
        if (same(single, caller.idTeam)) return { problem: problem("MESSAGE_SELF", "لا تُرسل الرسالة إلى فريقك نفسه") };
        if (!own.has(String(single))) return { problem: problem("MESSAGE_TEAMS_REQUIRED", "اختر فريقاً من فرق ناديك") };
        return { receivers: [String(single)] };
    }
    return { problem: problem(MESSAGE_FORBIDDEN, "الرسائل تُرسل من حساب نادٍ أو فريق") };
};

/** فرق المسودة المختارة، كما خُزّنت (نص JSON) — والتالف لا شيء. */
export const parseDraftReceivers = (stored) => {
    let list = stored;
    if (typeof stored === "string") {
        try { list = JSON.parse(stored); } catch { return []; }
    }
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter(Boolean).map(String))];
};

export const serializeDraftReceivers = (ids) => {
    const clean = parseDraftReceivers(ids);
    return clean.length ? JSON.stringify(clean) : null;
};

// ───────────────────────── الإشعار والعدّاد ─────────────────────────

/**
 * من يُخبَر بصفوفٍ أُرسلت: كل مستقبِل مرةً واحدة.
 *
 * كان الإشعار يُبنى من مدخلات الواجهة، والواجهتان ترسلان id_team_receiver دائماً
 * (null لـ«جميع الفرق» ولرسالة الفريق إلى ناديه) — فيُكتب الإشعار بلا فريق ولا
 * يصل أحداً. الآن يُبنى من الصفوف المكتوبة نفسها.
 *
 * @param {object} ctx  { clubTeams: [id] } فرق النادي المُرسِل للتعميم،
 *                      { senderTeamClub } نادي الفريق المُرسِل
 */
export const notificationTargets = (rows = [], { clubTeams = [], senderTeamClub = null } = {}) => {
    const out = new Map();
    for (const row of rows || []) {
        if (!row || row.is_draft) continue;
        const audience = messageAudience(row, { senderTeamClub });
        if (!audience) continue;
        if (audience.type === "team") out.set(`team:${audience.id}`, { id_team: audience.id });
        else if (audience.type === "club") out.set(`club:${audience.id}`, { id_club: audience.id });
        else for (const team of clubTeams || []) out.set(`team:${team}`, { id_team: String(team) });
    }
    return [...out.values()];
};

/** نصّ الإشعار: الموضوع ورقم المعاملة، كي يُعرف أيّ معاملةٍ هي قبل الفتح. */
export const messageNotice = ({ subject, reference, reply = false } = {}) => {
    const head = reply ? "رد على معاملة" : "رسالة جديدة";
    const title = String(subject ?? "").trim().slice(0, 80);
    return `${head}${title ? ` «${title}»` : ""}${reference ? ` — رقم المعاملة ${reference}` : ""}`;
};

/**
 * ما ينتظر المستقبِل من الرسائل الواردة: غير المقروءة، والمقروءة التي ما زالت
 * «قيد الانتظار» أو تحتاج «الإجراءات اللازمة». المكتملة والمؤرشفة لا تُعدّ.
 *
 * ورسائل ما قبل نظام المعاملات (بلا رقم) لا تُعدّ: لا يُفاجأ النادي يوم التحديث
 * بعدّادٍ فيه كل ما وصله منذ البداية.
 *
 * @param {object[]} messages  الصفوف الواردة: { id, reference, is_draft }
 * @param {object[]} receipts  إيصالات هذا المستقبِل: { id_message, status, read_at }
 */
export const countIncoming = (messages = [], receipts = []) => {
    const byMessage = new Map((receipts || []).map((receipt) => [String(receipt.id_message), receipt]));
    const counts = { unread: 0, pending: 0, action: 0 };
    for (const message of messages || []) {
        if (!message || message.is_draft || !message.reference) continue;
        const receipt = byMessage.get(String(message.id));
        const status = receipt?.status || DEFAULT_MESSAGE_STATUS;
        if (status === "completed" || status === "archived") continue;
        if (!receipt?.read_at) counts.unread++;
        else if (status === "action_required") counts.action++;
        else counts.pending++;
    }
    return counts;
};
