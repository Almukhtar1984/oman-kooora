// أقسام النادي — ما يظهر للنادي وفرقه وما لا يظهر، يقرّره السوبر أدمن وحده.
//
// العميل أراد باقات ثلاثاً: «أخبار فقط»، وأقسام مختارة (المالية، المحاضر،
// المراسلات…)، و«المنصة كاملة» (2026-12-02). والمستخدم رأى نظام صلاحيات أوسع
// منها: لكل نادٍ مفتاح لكل قسم، والباقات أزرارٌ جاهزة فوقه.
//
// يُخزَّن ما أُطفئ، لا ما شُغّل: النادي بلا قائمة يرى كل شيء — فلا يتغيّر شيء
// للأندية الحالية، وقسمٌ يُضاف بعد اليوم يظهر لها تلقائياً.
//
// قرارات محضة: لا قاعدة بيانات.

/** الأقسام بترتيب عرضها في لوحة السوبر أدمن. */
export const CLUB_MODULES = [
    { key: "teams",        label: "الفرق واللاعبون والطلبات", hint: "الفرق، اللاعبون، الأجهزة، الانتقالات والإعارات، الطلبات والرسوم" },
    { key: "members",      label: "الأعضاء والجمعية العمومية", hint: "سجلات الأعضاء، العضوية، تسجيل عضو جديد، حسابات الأعضاء" },
    { key: "messages",     label: "المراسلات",                hint: "الرسائل الواردة والصادرة" },
    { key: "meetings",     label: "الاجتماعات والمحاضر",      hint: "الاجتماعات ومحاضرها" },
    { key: "news",         label: "الأخبار",                  hint: "أخبار النادي وفرقه" },
    { key: "forms",        label: "الاستمارات",               hint: "الاستمارات والنماذج، واللوائح والأنظمة" },
    { key: "finance",      label: "المصروفات",                hint: "مصروفات الفرق" },
    { key: "competitions", label: "المسابقات",                hint: "المسابقات والدوريات" },
];

export const MODULE_KEYS = CLUB_MODULES.map((module) => module.key);

/** الباقات الجاهزة: ما يبقى مُشغَّلاً في كلّ منها. */
export const MODULE_PRESETS = [
    { key: "full",      label: "المنصة كاملة", enabled: MODULE_KEYS },
    { key: "news_only", label: "أخبار فقط",    enabled: ["news"] },
];

// قسمٌ لا يعمل بغير آخر: الفريق لا يضيف لاعباً إلا من «تسجيل عضو جديد»، ثم
// «اختيار التصنيف» (العميل، 2026-11-19) — فالفرق بلا الأعضاء لا تضيف أحداً.
export const MODULE_REQUIRES = { teams: ["members"] };

/** سبب رفض هذا الاختيار لقسمٍ يحتاج قسماً مُطفأً، أو null. */
export const requirementProblem = (disabledKeys) => {
    const disabled = disabledKeys || [];
    for (const [key, needs] of Object.entries(MODULE_REQUIRES)) {
        if (disabled.includes(key)) continue;
        const missing = needs.filter((need) => disabled.includes(need));
        if (missing.length) {
            const label = (k) => CLUB_MODULES.find((module) => module.key === k)?.label || k;
            return `«${label(key)}» يحتاج «${missing.map(label).join("»، «")}»: الفرق تضيف لاعبيها من «تسجيل عضو جديد»`;
        }
    }
    return null;
};

export const MODULE_DISABLED_CODE = "MODULE_DISABLED";
export const moduleDisabledMessage = (key) => {
    const label = CLUB_MODULES.find((module) => module.key === key)?.label || "هذا القسم";
    return `قسم «${label}» غير مفعّل لناديكم — للتفعيل تواصلوا مع إدارة المنصة`;
};

/**
 * ما أُطفئ لهذا النادي، كما خُزِّن (نص JSON أو مصفوفة أو لا شيء).
 * القيمة التالفة تُقرأ «لا شيء مُطفأ»: خطأٌ في عمود لا يغلق نادياً.
 */
export const parseDisabled = (stored) => {
    let list = stored;
    if (typeof stored === "string") {
        try { list = JSON.parse(stored); } catch { return []; }
    }
    if (!Array.isArray(list)) return [];
    return [...new Set(list.filter((key) => MODULE_KEYS.includes(key)))];
};

/** يُخزَّن: مصفوفة مرتّبة بترتيب الأقسام، أو null حين لا شيء مُطفأ. */
export const serializeDisabled = (keys) => {
    const clean = MODULE_KEYS.filter((key) => (keys || []).includes(key));
    return clean.length ? JSON.stringify(clean) : null;
};

/** أسماء غير معروفة تُرفض صراحةً، لا تُبتلع: السوبر أدمن يرى ما أخطأ فيه. */
export const unknownModules = (keys) => (keys || []).filter((key) => !MODULE_KEYS.includes(key));

export const isModuleEnabled = (stored, key) => !parseDisabled(stored).includes(key);

/** عرض الأقسام لنادٍ: كل قسم ومفتاحه. */
export const modulesView = (stored) => {
    const disabled = parseDisabled(stored);
    return CLUB_MODULES.map((module) => ({ ...module, enabled: !disabled.includes(module.key) }));
};

/** اسم الباقة التي تطابق هذا الاختيار، أو «custom». */
export const presetOf = (stored) => {
    const disabled = parseDisabled(stored);
    const enabled = MODULE_KEYS.filter((key) => !disabled.includes(key));
    const match = MODULE_PRESETS.find((preset) =>
        preset.enabled.length === enabled.length && preset.enabled.every((key) => enabled.includes(key)));
    return match?.key || "custom";
};

// عمليات كل قسم (Mutation) — يرفضها الخادم لنادٍ أطفأ قسمها، ولفرقه.
//
// إخفاء الصفحة وحده لا يكفي: من يعرف الرابط أو الطلب يصل إليه. والقراءة تبقى:
// ما في النادي من بيانات قسمٍ أُطفئ يبقى له، يرجع إليه كاملاً حين يُشغَّل.
// والإنشاء العام (صفحة «تسجيل لاعب» بلا حساب) لا يمرّ من هنا: المنع لحسابات
// النادي (دور ٢) والفريق (دور ٣) وحدها.
export const MODULE_MUTATIONS = {
    teams: [
        "createTeam", "createTeamWithAdmin", "updateTeam", "deleteTeam", "uploadPlayersSheet",
        "createPlayer", "updatePlayer", "changeStatusPlayer", "changeStatusPlayersBulk",
        "deletePlayer", "addAttachmentPlayer", "updateAttachmentPlayer", "deleteAttachmentPlayer",
        "convertPlayerToTechnical", "convertTechnicalToPlayer", "associatePlayer",
        "createTechnicalApparatus", "updateTechnicalApparatus", "changeStatusTechnicalApparatus",
        "changeStatusTechnicalApparatusBulk", "changeClassificationTechnicalApparatusBulk",
        "deleteTechnicalApparatus", "addAttachmentTechnical", "deleteAttachmentTechnical",
        "createMember", "createAdminMember", "updateAdminMember", "updateMember", "changeStatusMember",
        "changeStatusMembersBulk", "deleteMember", "changeMemberClassification",
        // «حدّد المنصب» (الفئات العمرية، 2026-11-22): يكتب صفة العضو كالتصنيف.
        "setMemberRole",
        "createTransfer", "updateTransfer", "deleteTransfer", "BackToOldTeamTransfer", "updateLoan",
        "createRequest", "updateRequest", "deleteRequest", "createRequestExternal",
        "createPlayerRelease", "decidePlayerRelease",
        "saveClubFee", "createRequestPayment", "submitPaymentReceipt", "submitPaymentsReceipt", "decidePayment",
        "createRequestPayments", "withdrawRequestPayment", "updateRequestPaymentAmount",
        // الدفع الإلكتروني (2026-12-21): يسدّد المطالبة نفسها التي يسدّدها الإيصال.
        "startOnlinePayment", "refreshOnlinePayment",
        "advanceRequestFlow",
        // شهادة انتساب الفريق (العميل، 2026-12-20): توقيعها وإصدارها وإلغاؤها وبياناتها من
        // «الفرق»، كصفحتها ومدفوعاتها.
        "signTeamCertificates", "issueTeamCertificate", "cancelTeamCertificate", "saveClubCertificateInfo",
        // استمارة الطلب الموقّعة (العميل، 2026-12-20): جزءٌ من طلب المسار، كرسومه.
        "signEForm",
        // تجديد انتساب الفرق بمهلةٍ وقفل (العميل، 2026-12-31): من «الطلبات» في «الفرق»، كمطالباتها.
        "saveRenewalDays", "sendRenewalReminders", "extendRenewal", "waiveRenewal", "withdrawRenewalReminder",
    ],
    members: [
        "createAssembly", "registerMember", "updateAssembly", "deleteMemberAttachment", "removeMemberDocument", "deleteAssembly", "addClubPeopleToAssembly",
        "uploadAssemblySheet", "createMemberPayment", "deleteMemberPayment", "attachMemberToTeam", "openTransferMembership",
        "setMemberAttachmentRequirements",
        // «يقبل استمارة العضوية الإلكترونية بدل الورقة» (2026-12-29) — من «مرفقات تسجيل العضو».
        "setMemberEFormAccepted",
    ],
    messages: [
        "createMessage", "updateMessage", "deleteMessage", "createComment", "updateComment", "deleteComment",
        "draftMessage",
        // نظام المراسلات (العميل، 2026-12-08): إرسال المسودة، وحالة المعاملة،
        // وأرشفة المُرسِل، والقراءة.
        "sendMessage", "setMessageStatus", "archiveMessage", "markMessageRead",
        // التوقيع والختم الرسمي (العميل، 2026-12-08): قسم المراسلات المُطفأ لا يوقّع رسالة.
        // وإعدادات التوقيع نفسها في SHARED_MODULE_MUTATIONS: تخدم الشهادات أيضاً.
        "signMessage",
    ],
    meetings: [
        "createMeeting", "updateMeeting", "deleteMeeting",
        // نظام الاجتماعات (وثيقة العميل 2026-12-10): الاجتماع، والدعوات والحضور، وجدول
        // الأعمال ومرفقاته، وأنواع الاجتماعات.
        "scheduleMeeting", "editMeeting", "setMeetingStatus", "sendMeetingInvitations",
        "respondMeetingInvitation", "recordMeetingAttendance",
        "saveMeetingAgendaItem", "deleteMeetingAgendaItem", "reorderMeetingAgenda",
        "addMeetingFiles", "deleteMeetingFile", "saveMeetingType", "deleteMeetingType",
        // المرحلة الثانية: المحضر ودورة اعتماده وتوقيعه.
        "createMeetingMinutes", "saveMeetingMinutes", "submitMeetingMinutes", "returnMeetingMinutes",
        "forwardMeetingMinutes", "approveMeetingMinutes", "reopenMeetingMinutes", "deleteMeetingMinutes",
        "addMeetingMinutesNote", "signMeetingMinutes", "saveMinutesSigners",
        // المرحلة الثالثة: القرارات والتوصيات ومتابعة تنفيذها.
        "saveMeetingDecision", "deleteMeetingDecision", "deleteMeetingDecisionFile", "updateMeetingDecision",
        "assignMeetingDecision", "closeMeetingDecision", "returnMeetingDecision", "cancelMeetingDecision",
        "reactivateMeetingDecision",
        // محضر الفريق إلى ناديه، وما يفعله النادي به.
        "sendMinutesToClub", "receiveTeamMinutes", "reviewTeamMinutes", "approveTeamMinutes", "returnTeamMinutes",
    ],
    news: ["createBlog", "updateBlog", "deleteBlog", "draftNews", "generateMatchNews", "draftMatchNews"],
    forms: [
        "createForm", "updateForm", "deleteForm",
        // «اللوائح والأنظمة» (العميل، 2026-12-24): «بفكرة الاستمارات نفسها»، ومكانها بجانبها.
        "createClubRegulation", "updateClubRegulation", "setClubRegulationStatus", "deleteClubRegulation",
    ],
    finance: [
        "createExpense", "updateExpense", "deleteExpense",
        // تحصيلات الفريق (2026-12-27): «المدفوعات والمطالبات المالية».
        "createTeamCollection", "addCollectionPayers", "cancelTeamCollection",
    ],
    competitions: [
        "createParticipatingTeams", "updateParticipatingTeams", "deleteParticipatingTeams",
        "createParticipatingPlayers", "updateParticipatingPlayers", "deleteParticipatingPlayers",
        "createParticipatingTechnicalStaff", "updateParticipatingTechnicalStaff", "deleteParticipatingTechnicalStaff",
    ],
};

// عملياتٌ يكفيها أحد قسمين (العميل، 2026-12-20): إعدادات التوقيع والختم تخدم المراسلات
// وشهادات الانتساب (من «الفرق»). فنادٍ أُطفئت مراسلاته يدير توقيعه ما دام قسم «الفرق»
// مُشغَّلاً — ولا تُرفض إلا حين يُطفأ القسمان كلاهما. وعمليات الشهادة نفسها للفرق وحدها.
export const SHARED_MODULE_MUTATIONS = [
    {
        modules: ["messages", "teams"],
        names: ["uploadSignatureAsset", "removeSignatureAsset", "setSignatureNameInImage", "setSignatureGrant", "setSignaturePin"],
    },
    // حساب Paymob للجهة (2026-12-27): للنادي من «الفرق» (رسومه ومطالباته)، وللفريق من
    // «المصروفات» (تحصيلاته). فيكفيه أحدهما.
    {
        modules: ["teams", "finance"],
        names: ["saveMyPaymentAccount", "setMyPaymentAccountActive", "testMyPaymentAccount"],
    },
];

const MODULE_OF = new Map(
    Object.entries(MODULE_MUTATIONS).flatMap(([key, names]) => names.map((name) => [name, key])),
);

const SHARED_OF = new Map(
    SHARED_MODULE_MUTATIONS.flatMap(({ modules, names }) => names.map((name) => [name, modules])),
);

/**
 * قسم هذه العملية، أو null لعمليةٍ لا تتبع قسماً بعينه (الحساب، الإشعارات،
 * الصلاحيات…) أو يكفيها أحد قسمين (modulesOfMutation).
 */
export const moduleOfMutation = (name) => MODULE_OF.get(name) || null;

/** الأقسام التي يكفي أحدها لهذه العملية — [] لعمليةٍ لا تتبع قسماً. */
export const modulesOfMutation = (name) => (MODULE_OF.has(name) ? [MODULE_OF.get(name)] : [...(SHARED_OF.get(name) || [])]);

/** أيُّ قسمٍ من هذه مُشغَّل لهذا النادي؟ */
export const isAnyModuleEnabled = (stored, keys) => (keys || []).some((key) => isModuleEnabled(stored, key));

/** «قسما «المراسلات» و«الفرق…» غير مفعّلين» — أو رسالة القسم الواحد. */
export const modulesDisabledMessage = (keys) => {
    const list = keys || [];
    if (list.length <= 1) return moduleDisabledMessage(list[0]);
    const label = (key) => CLUB_MODULES.find((module) => module.key === key)?.label || key;
    return `هذه العملية تحتاج قسم «${list.map(label).join("» أو «")}» — وكلاهما غير مفعّل لناديكم. للتفعيل تواصلوا مع إدارة المنصة`;
};
