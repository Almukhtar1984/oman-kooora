// نظام الاجتماعات (وثيقة العميل 2026-12-10) — قرارات الواجهة المحضة: النموذج، والمدعوّون،
// والتنسيق. الخادم يقرّر الصلاحيات ويتحقق من كل شيء؛ وهذا لكي يرى المستخدم الخطأ في
// مكانه قبل الإرسال. والملف نفسه في لوحتي النادي والفريق.

export type MeetingStatus = "scheduled" | "held" | "postponed" | "cancelled";
export type ParticipantRole = "chair" | "secretary" | "member" | "guest";
export type MeetingTab = "upcoming" | "all" | "held" | "cancelled" | "invitations";

export const STATUS_COLORS: Record<string, string> = {
    scheduled: "blue", held: "teal", postponed: "orange", cancelled: "red",
};
export const RESPONSE_COLORS: Record<string, string> = { pending: "gray", accepted: "teal", declined: "orange" };
export const ATTENDANCE_COLORS: Record<string, string> = { present: "teal", absent: "red", excused: "orange" };

export const ROLE_LABELS: Record<ParticipantRole, string> = {
    chair: "رئيس الاجتماع", secretary: "مقرر الاجتماع", member: "عضو", guest: "ضيف",
};

export const MODE_OPTIONS = [
    { value: "in_person", label: "حضوري" },
    { value: "remote", label: "عن بُعد" },
    { value: "hybrid", label: "مختلط" },
];

export const ATTENDANCE_OPTIONS = [
    { value: "present", label: "حاضر" },
    { value: "absent", label: "غائب" },
    { value: "excused", label: "معتذر" },
];

export const TABS: { value: MeetingTab; label: string }[] = [
    { value: "upcoming", label: "القادمة" },
    { value: "all", label: "كل الاجتماعات" },
    { value: "held", label: "المنعقدة" },
    { value: "cancelled", label: "الملغاة" },
    { value: "invitations", label: "دعواتي" },
];

export const isMeetingTab = (value: unknown): value is MeetingTab =>
    TABS.some((tab) => tab.value === value);

// ───────────────────────── التنسيق ─────────────────────────

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** «2026-12-20» → «20 ديسمبر 2026». */
export const formatArabicDate = (date?: string | null): string => {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date || ""));
    if (!match) return "";
    return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1] || ""} ${match[1]}`;
};

/** «18:30» → «6:30 م». */
export const formatTime = (time?: string | null): string => {
    const match = /^(\d{1,2}):(\d{2})/.exec(String(time || ""));
    if (!match) return "";
    const hours = Number(match[1]);
    const suffix = hours < 12 ? "ص" : "م";
    const h12 = hours % 12 === 0 ? 12 : hours % 12;
    return `${h12}:${match[2]} ${suffix}`;
};

export const timeRange = (start?: string | null, end?: string | null): string => {
    const from = formatTime(start);
    const to = formatTime(end);
    return from && to ? `${from} – ${to}` : from;
};

/** «الأحد، 20 ديسمبر 2026». */
export const formatMeetingDay = (meeting?: { weekday?: string | null; meeting_date?: string | null } | null): string => {
    const date = formatArabicDate(meeting?.meeting_date);
    if (!date) return "";
    return meeting?.weekday ? `${meeting.weekday}، ${date}` : date;
};

/** المكان كما يُعرض: المقر، أو «عن بُعد»، أو كلاهما. */
export const placeOf = (meeting?: { mode?: string | null; location?: string | null } | null): string => {
    if (!meeting) return "";
    if (meeting.mode === "remote") return "عن بُعد";
    if (meeting.mode === "hybrid") return [meeting.location, "وعن بُعد"].filter(Boolean).join(" ");
    return meeting.location || "";
};

export const formatBytes = (bytes?: number | null): string => {
    const n = Number(bytes || 0);
    if (n < 1024) return `${n} بايت`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} ك.ب`;
    return `${(n / 1024 / 1024).toFixed(1)} م.ب`;
};

/** الرابط الموقّع نسبيٌّ على خادم الـAPI. */
export const meetingFileUrl = (path: string, base?: string | null): string => {
    if (!path) return "";
    if (/^https?:\/\//.test(path)) return path;
    const root = (base ?? (process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_UPLOAD_URL || "")).replace(/\/+$/, "");
    return `${root}${path.startsWith("/") ? "" : "/"}${path}`;
};

// ───────────────────────── البحث ─────────────────────────

const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
/** نصٌّ للبحث: بلا تشكيل، والهمزات والتاء المربوطة والياء موحّدة، والأرقام لاتينية. */
export const normalizeArabic = (value?: string | null): string => String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim();

// ───────────────────────── «إضافة قرار» و«إعداد محضر» من الصفحة العامة ─────────────────────────

export type WritePurpose = "decisions" | "minutes";

/** ما يُقال بجانب الاجتماع في قائمة الاختيار؛ والجاهز (ready) لا يحتاج كلاماً. */
export const WRITE_NOTES: Record<string, { label: string; color: string }> = {
    attendance: { label: "ينتظر تسجيل الحضور", color: "orange" },
    upcoming: { label: "لم يأتِ يومه بعد", color: "gray" },
};

/** كل كلمةٍ في البحث موجودة في عنوان الاجتماع أو رقمه أو تاريخه أو نوعه. */
export const matchesMeeting = (meeting: any, query: string): boolean => {
    const haystack = normalizeArabic([meeting?.subject, meeting?.reference, meeting?.meeting_date, formatMeetingDay(meeting), meeting?.meetingType?.name].filter(Boolean).join(" "));
    return normalizeArabic(query).split(" ").filter(Boolean).every((word) => haystack.includes(word));
};

// ───────────────────────── المدعوّون ─────────────────────────

export type PersonOption = {
    key: string;
    source: string;
    sourceLabel: string;
    source_id: string;
    name: string;
    title?: string | null;
    hasAccount: boolean;
};

export type DraftParticipant = {
    key: string;
    role: ParticipantRole;
    source: string;
    source_id: string | null;
    name: string;
    title?: string | null;
    hasAccount?: boolean;
    sourceLabel?: string;
};

export const guestKey = (name: string) => `guest:${normalizeArabic(name)}`;

const fromPerson = (person: PersonOption, role: ParticipantRole): DraftParticipant => ({
    key: person.key, role, source: person.source, source_id: person.source_id, name: person.name,
    title: person.title ?? null, hasAccount: person.hasAccount, sourceLabel: person.sourceLabel,
});

/** صاحب الصفة (رئيس أو مقرر)، أو null. */
export const holderOf = (list: DraftParticipant[], role: "chair" | "secretary") =>
    list.find((p) => p.role === role) || null;

/** رئيسٌ واحد ومقررٌ واحد: من يأخذ الصفة يخرج من مكانه السابق، ومن كان فيها يُحذف منها. */
const setHolder = (list: DraftParticipant[], role: "chair" | "secretary", person: PersonOption | null) => {
    const rest = list.filter((p) => p.role !== role && (!person || p.key !== person.key));
    if (!person) return rest;
    const holder = fromPerson(person, role);
    // الرئيس أولاً ثم المقرر ثم البقية: هكذا تظهر في المحضر.
    const chair = role === "chair" ? [holder] : rest.filter((p) => p.role === "chair");
    const secretary = role === "secretary" ? [holder] : rest.filter((p) => p.role === "secretary");
    const others = rest.filter((p) => p.role !== "chair" && p.role !== "secretary");
    return [...chair, ...secretary, ...others];
};

export const setChair = (list: DraftParticipant[], person: PersonOption | null) => setHolder(list, "chair", person);
export const setSecretary = (list: DraftParticipant[], person: PersonOption | null) => setHolder(list, "secretary", person);

/** الأعضاء المدعوّون كما اختيروا؛ والرئيس والمقرر والضيوف باقون كما هم. */
export const setMembers = (list: DraftParticipant[], keys: string[], people: PersonOption[]) => {
    const byKey = new Map(people.map((p) => [p.key, p]));
    const leads = list.filter((p) => p.role === "chair" || p.role === "secretary");
    const taken = new Set(leads.map((p) => p.key));
    const previous = new Map(list.filter((p) => p.role === "member").map((p) => [p.key, p]));
    const members = keys
        .filter((key) => !taken.has(key))
        .map((key) => previous.get(key) || (byKey.get(key) ? fromPerson(byKey.get(key)!, "member") : null))
        .filter(Boolean) as DraftParticipant[];
    const guests = list.filter((p) => p.role === "guest");
    return [...leads, ...members, ...guests];
};

/** الضيف الخارجي باسمه — مرةً واحدة. */
export const addGuest = (list: DraftParticipant[], name: string, title?: string | null) => {
    const clean = String(name || "").trim().replace(/\s+/g, " ");
    if (!clean) return list;
    const key = guestKey(clean);
    if (list.some((p) => p.key === key)) return list;
    return [...list, { key, role: "guest" as const, source: "guest", source_id: null, name: clean, title: (title || "").trim() || null, hasAccount: false, sourceLabel: "ضيف" }];
};

export const removeParticipant = (list: DraftParticipant[], key: string) => list.filter((p) => p.key !== key);

/** خيارات القوائم مجمّعةً بمصدرها: إدارة النادي، إدارة الفريق، الجمعية العمومية… */
export const peopleOptions = (people: PersonOption[], exclude: string[] = []) => {
    const skip = new Set(exclude);
    return (people || [])
        .filter((person) => !skip.has(person.key))
        .map((person) => ({
            value: person.key,
            label: person.title ? `${person.name} — ${person.title}` : person.name,
            group: person.sourceLabel,
        }));
};

/** البحث في قائمة الأشخاص بلا همزة ولا تشكيل. */
export const filterPerson = (search: string, item: { label?: string }) =>
    normalizeArabic(item.label).includes(normalizeArabic(search));

// ───────────────────────── نموذج الاجتماع ─────────────────────────

export type MeetingForm = {
    title: string;
    id_meeting_type: string | null;
    id_committee: string | null;
    meeting_date: string;
    start_time: string;
    end_time: string;
    location: string;
    mode: string;
    remote_link: string;
    notes: string;
    participants: DraftParticipant[];
};

export const emptyForm = (): MeetingForm => ({
    title: "", id_meeting_type: null, id_committee: null, meeting_date: "", start_time: "", end_time: "",
    location: "", mode: "in_person", remote_link: "", notes: "", participants: [],
});

/** النموذج من اجتماعٍ محفوظ — للتعديل. */
export const formFromMeeting = (meeting: any): MeetingForm => ({
    title: meeting?.subject || "",
    id_meeting_type: meeting?.meetingType?.id || null,
    id_committee: meeting?.committee?.id || null,
    meeting_date: meeting?.meeting_date || "",
    start_time: meeting?.start_time || "",
    end_time: meeting?.end_time || "",
    location: meeting?.location || "",
    mode: meeting?.mode || "in_person",
    remote_link: meeting?.remote_link || "",
    notes: meeting?.notes || "",
    participants: (meeting?.participants || []).map((p: any) => ({
        key: p.source === "guest" ? guestKey(p.name) : `${p.source}:${p.source_id}`,
        role: p.role, source: p.source, source_id: p.source_id ?? null, name: p.name,
        title: p.title ?? null, hasAccount: Boolean(p.hasAccount), sourceLabel: p.sourceLabel,
    })),
});

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** أخطاء الحقول — بالنص الذي يقوله الخادم نفسه. */
export const formProblems = (form: MeetingForm): Record<string, string> => {
    const errors: Record<string, string> = {};
    if (!form.title.trim()) errors.title = "اكتب عنوان الاجتماع";
    else if (form.title.trim().length > 255) errors.title = "العنوان أطول من 255 حرفاً";
    if (!form.id_meeting_type) errors.id_meeting_type = "اختر نوع الاجتماع";
    if (!DATE.test(form.meeting_date)) errors.meeting_date = "اختر تاريخ الاجتماع";
    if (!TIME.test(form.start_time)) errors.start_time = "اختر وقت البداية";
    if (form.end_time) {
        if (!TIME.test(form.end_time)) errors.end_time = "وقت النهاية غير صالح";
        else if (TIME.test(form.start_time) && form.end_time <= form.start_time) errors.end_time = "وقت النهاية بعد وقت البداية";
    }
    if (form.mode !== "remote" && !form.location.trim()) errors.location = "اكتب مكان الاجتماع";
    if (form.remote_link.trim() && !/^https?:\/\//i.test(form.remote_link.trim())) errors.remote_link = "الرابط يبدأ بـ https://";
    if (!holderOf(form.participants, "chair")) errors.chair = "اختر رئيس الاجتماع";
    return errors;
};

/** ما يُرسل إلى الخادم: MeetingInput. */
export const toMeetingInput = (form: MeetingForm) => ({
    title: form.title.trim(),
    id_meeting_type: form.id_meeting_type,
    id_committee: form.id_committee,
    meeting_date: form.meeting_date,
    start_time: form.start_time,
    end_time: form.end_time || null,
    location: form.location.trim() || null,
    mode: form.mode,
    remote_link: form.mode === "in_person" ? null : (form.remote_link.trim() || null),
    notes: form.notes.trim() || null,
    participants: form.participants.map((p) => ({
        role: p.role,
        source: p.source,
        source_id: p.source === "guest" ? null : p.source_id,
        name: p.source === "guest" ? p.name : null,
        title: p.source === "guest" ? (p.title || null) : null,
    })),
});

/** «YYYY-MM-DD» من Date بالتقويم المحلي (DateInput يعطي منتصف الليل المحلي). */
export const toDateString = (date: Date | null): string => {
    if (!date || Number.isNaN(date.getTime())) return "";
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export const fromDateString = (value: string): Date | null => {
    const match = DATE.exec(value || "") ? value.split("-").map(Number) : null;
    return match ? new Date(match[0], match[1] - 1, match[2]) : null;
};

// ───────────────────────── الحضور ─────────────────────────

export type AttendanceRow = { attendance: string | null; check_in: string; check_out: string; note: string };

export const attendanceDraft = (participants: any[]): Record<string, AttendanceRow> =>
    Object.fromEntries((participants || []).map((p) => [p.id, {
        attendance: p.attendance || null,
        check_in: p.check_in || "",
        check_out: p.check_out || "",
        note: p.attendance_note || "",
    }]));

/**
 * بداية التسجيل: من ردّ «سيحضر» يُحدَّد حاضراً، ويبقى قابلاً للتعديل. وما سُجّل حضوره من قبل
 * يُفتح كما حُفظ: التصحيح لا يزيد حاضراً لم يخترْه أحد.
 */
export const attendanceStart = (participants: any[]): Record<string, AttendanceRow> => {
    const draft = attendanceDraft(participants);
    if ((participants || []).some((p) => p.attendance)) return draft;
    for (const p of participants || []) {
        if (p.response === "accepted") draft[p.id] = { ...draft[p.id], attendance: "present" };
    }
    return draft;
};

/** ما تغيّر وحده يُرسل: MeetingAttendanceInput[]. */
export const attendanceEntries = (draft: Record<string, AttendanceRow>, participants: any[]) => {
    const original = attendanceDraft(participants);
    return Object.entries(draft)
        .filter(([id, row]) => JSON.stringify(row) !== JSON.stringify(original[id]))
        .map(([id, row]) => ({
            idParticipant: id,
            attendance: row.attendance,
            check_in: row.attendance === "present" ? (row.check_in || null) : null,
            check_out: row.attendance === "present" ? (row.check_out || null) : null,
            note: row.note.trim() || null,
        }));
};

/** «الكل حاضر»: من لم يُسجَّل له شيءٌ بعد يصير حاضراً، ومن سُجّل يبقى. */
export const markAllPresent = (draft: Record<string, AttendanceRow>) =>
    Object.fromEntries(Object.entries(draft).map(([id, row]) => [id, row.attendance ? row : { ...row, attendance: "present" }]));

export const attendanceProblemOf = (row: AttendanceRow): string | null => {
    if (row.check_in && !TIME.test(row.check_in)) return "وقت الحضور غير صالح";
    if (row.check_out && !TIME.test(row.check_out)) return "وقت الانصراف غير صالح";
    if (row.check_in && row.check_out && row.check_out < row.check_in) return "وقت الانصراف بعد وقت الحضور";
    return null;
};

// ───────────────────────── السجل ─────────────────────────

export const LOG_LABELS: Record<string, string> = {
    create: "إنشاء", update: "تعديل", delete: "حذف", status: "تغيير الحالة", invite: "إرسال الدعوات",
    reinvite: "تذكير", respond: "رد على الدعوة", attendance: "تسجيل الحضور",
    agenda_add: "إضافة بند", agenda_update: "تعديل بند", agenda_delete: "حذف بند", agenda_reorder: "ترتيب البنود",
    file_add: "إرفاق", file_delete: "حذف مرفق",
    minutes_create: "إعداد المحضر", minutes_save: "حفظ المحضر", minutes_submit: "إرسال للمراجعة", minutes_return: "إعادة للمقرر",
    minutes_forward: "إرسال للاعتماد", minutes_approve: "اعتماد المحضر", minutes_reopen: "إعادة فتح المحضر",
    minutes_delete: "حذف مسودة المحضر", minutes_note: "ملاحظة على المحضر", minutes_sign: "توقيع المحضر",
    minutes_send_club: "إرسال إلى النادي", minutes_club_receive: "استلام النادي", minutes_club_review: "مراجعة النادي",
    minutes_club_approve: "اعتماد النادي", minutes_club_return: "إعادة من النادي",
    decision_add: "تسجيل قرار", decision_update: "تعديل قرار", decision_delete: "حذف قرار", decision_assign: "تكليف",
    decision_progress: "تحديث تنفيذ", decision_close: "إغلاق قرار", decision_return: "إعادة للتنفيذ", decision_cancel: "إلغاء قرار",
    decision_reactivate: "إعادة تفعيل قرار",
};
