// ما ينتظر قرار النادي، مجموعاً في مكان واحد.
//
// A club chases its pending work across six screens today: new players, new
// technical staff, new board members, transfers, loans, news to approve — and
// now resignations. With forty-five teams sending requests, whatever is not on
// the screen in front of you is forgotten.
//
// The counter is deliberately a count of work, not of notifications: it is
// derived from the records that still need a decision, so it cannot fall by
// opening the list — only by deciding something. That is the rule the owner
// asked for, and deriving it is also the only way to keep it honest.
//
// Pure shaping only — no DB, no IO. The resolver counts, this names and orders.

// الوجهة تفتح على الطلب نفسه لا على الصفحة كلها: «يوديك مباشرة إلى طلب تسجيل
// اللاعب… لا تعرف أين مكان الطلب، لازم تدور واحد واحد» (العميل، 2026-11-05).
// `?pending=` تحمل مفتاح المجموعة، والصفحة تسأل clubPendingIds عمّا عدّه العدّاد.
// الإخلاء والمدفوعات تفتحان أصلاً على ما ينتظر النادي.
// مجموعات الرسائل الواردة — في عدّاد النادي وعدّاد الفريق معاً، وصفحة الرسائل
// تفتح على ما عُدّ منها.
//
// العدّاد يعدّ ما لم يُقرأ وما يحتاج «الإجراءات اللازمة» وحده (قرار المالك،
// 2026-12-08): الرسالة التي قُرئت وبقيت «قيد الانتظار» لا تبقى تُنبّه — وتظهر
// بفلتر «قيد الانتظار» في صفحة الرسائل.
export const MESSAGE_REQUEST_TYPES = [
    { key: "messagesUnread",  label: "رسائل واردة لم تُقرأ",                  href: "/messages?tab=inbox&status=unread" },
    { key: "messagesAction",  label: "معاملات واردة تحتاج الإجراءات اللازمة", href: "/messages?tab=inbox&status=action_required" },
];

/** مفاتيح مجموعات الرسائل — يجمعها الشريط على بند «الرسائل». */
export const MESSAGE_GROUP_KEYS = MESSAGE_REQUEST_TYPES.map((type) => type.key);

/** من عدّ countIncoming (messageTransactions.mjs) إلى مفاتيح المجموعات. */
export const messageCounts = ({ unread = 0, action = 0 } = {}) =>
    ({ messagesUnread: unread, messagesAction: action });

export const REQUEST_TYPES = [
    // «تسجيل عضو جديد» — الباب الواحد (العميل، 2026-11-08): يفتح على طلباته في «تتبع الطلبات».
    { key: "assembly",   label: "تسجيل أعضاء جدد",     href: "/tracking?type=member_registration" },
    { key: "players",    label: "تسجيل لاعبين",        href: "/players?pending=players" },
    { key: "technicals", label: "تسجيل جهاز فني",      href: "/technicalApparatus?pending=technicals" },
    { key: "members",    label: "تسجيل مجلس إدارة",    href: "/members?tab=members&pending=members" },
    { key: "transfers",  label: "انتقالات اللاعبين",   href: "/players_transfer?pending=transfers" },
    { key: "loans",      label: "إعارات اللاعبين",     href: "/players_loan?pending=loans" },
    { key: "releases",   label: "طلبات إخلاء الطرف",   href: "/releases" },
    { key: "teams",      label: "تسجيل فرق",           href: "/tracking?type=team_registration" },
    { key: "payments",   label: "إيصالات بانتظار الاعتماد", href: "/payments" },
    { key: "news",       label: "أخبار بانتظار الاعتماد", href: "/blog?pending=news" },
    // الرسائل الواردة (العميل، 2026-12-08: «الطلبات والإشعارات») — ما لم يُقرأ، وما
    // قُرئ وما زالت معاملته مفتوحة. تنزل حين تُفتح الرسالة أو تُغيَّر حالتها.
    ...MESSAGE_REQUEST_TYPES,
];

// وما ينتظر الفريق نفسه — الوجه الآخر للعدّاد. الفريق لا يقرّر في طلبات
// غيره؛ عمله أن يسدّد ما طُولب به، وأن يعدّل ما أعاده النادي ويعيد إرساله،
// وأن يردّ على طلبات لاعبيه.
export const TEAM_REQUEST_TYPES = [
    { key: "payments",       label: "رسوم بانتظار السداد",          href: "/payments" },
    { key: "returned",       label: "طلبات أعادها النادي للتعديل",  href: "/tracking" },
    { key: "playerRequests", label: "طلبات اللاعبين بانتظار ردّك",  href: "/requests?pending=1" },
    ...MESSAGE_REQUEST_TYPES,
];

const summarize = (types, counts = {}) => {
    const groups = types
        .map(({ key, label, href }) => ({ key, label, href, count: Number(counts[key]) || 0 }))
        .filter((group) => group.count > 0);

    return {
        total: groups.reduce((sum, group) => sum + group.count, 0),
        groups,
    };
};

/**
 * Turn raw counts into the list the club reads, newest concern first.
 *
 * Groups with nothing pending are dropped: a list of zeros is noise, and the
 * club is looking for what needs doing, not for a report.
 *
 * @param {Record<string, number>} counts  keyed by the types above
 */
export const summarizePending = (counts = {}) => summarize(REQUEST_TYPES, counts);

/** والشيء نفسه للفريق، بأنواعه هو. */
export const summarizeTeamPending = (counts = {}) => summarize(TEAM_REQUEST_TYPES, counts);

/**
 * المطالبات التي ما زالت تُطلب: ما أُلغي طلبه أو رُفض نهائياً لا يُطالَب برسومه،
 * وإن بقيت مطالبته «بانتظار السداد» في السجل. والمطالبة بلا طلبٍ — رسومٌ
 * يطالب بها النادي مباشرة — حيّةٌ حتى تُسدَّد.
 *
 * @param {{entity_type?: string, entity_id?: string}[]} payments  مطالبات بانتظار السداد
 * @param {{entity_type?: string, entity_id?: string}[]} closed    طلباتٌ انتهت بلا اعتماد
 */
export const liveCharges = (payments = [], closed = []) => {
    const key = (row) => `${row?.entity_type}:${row?.entity_id}`;
    const dead = new Set((closed || []).map(key));
    return (payments || []).filter((payment) => !(payment?.entity_id && dead.has(key(payment))));
};
