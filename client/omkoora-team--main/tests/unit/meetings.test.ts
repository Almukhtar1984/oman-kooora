// نظام الاجتماعات — قرارات الواجهة المحضة (الملف نفسه في لوحتي النادي والفريق).
import { describe, expect, it } from "vitest";
import {
    addGuest, attendanceDraft, attendanceEntries, attendanceProblemOf, attendanceStart, emptyForm, formatArabicDate, formatMeetingDay,
    formatTime, formFromMeeting, formProblems, holderOf, markAllPresent, matchesMeeting, meetingFileUrl, normalizeArabic, peopleOptions,
    placeOf, removeParticipant, setChair, setMembers, setSecretary, timeRange, toMeetingInput, type PersonOption,
} from "../../lib/helpers/meetings";
import { feedSortKey, mergeFeeds } from "../../lib/helpers/notificationFeed";

const person = (key: string, name: string, source = "club_management", hasAccount = true): PersonOption => ({
    key: `${source}:${key}`, source, sourceLabel: source === "assembly" ? "الجمعية العمومية" : "إدارة النادي",
    source_id: key, name, title: null, hasAccount,
});
const ahmed = person("1", "أحمد");
const salem = person("2", "سالم");
const khalid = person("3", "خالد", "assembly", false);
const people = [ahmed, salem, khalid];

describe("التنسيق", () => {
    it("التاريخ بالشهر العربي، والوقت بصباحٍ ومساء", () => {
        expect(formatArabicDate("2026-12-20")).toBe("20 ديسمبر 2026");
        expect(formatTime("18:30")).toBe("6:30 م");
        expect(formatTime("00:15")).toBe("12:15 ص");
        expect(formatTime("12:00")).toBe("12:00 م");
        expect(timeRange("18:30", "20:00")).toBe("6:30 م – 8:00 م");
        expect(formatMeetingDay({ weekday: "الأحد", meeting_date: "2026-12-20" })).toBe("الأحد، 20 ديسمبر 2026");
    });
    it("المكان حسب الطريقة", () => {
        expect(placeOf({ mode: "remote", location: "المقر" })).toBe("عن بُعد");
        expect(placeOf({ mode: "hybrid", location: "المقر" })).toBe("المقر وعن بُعد");
        expect(placeOf({ mode: "in_person", location: "المقر" })).toBe("المقر");
    });
    it("رابط الملف الموقّع على خادم الـAPI", () => {
        expect(meetingFileUrl("/meeting-files/a/1/s", "https://api.example.com/")).toBe("https://api.example.com/meeting-files/a/1/s");
    });
    it("البحث بلا همزة ولا تشكيل وبأرقام عربية", () => {
        expect(normalizeArabic("أحْمَد ٢٠٢٦")).toBe("احمد 2026");
    });
});

describe("المدعوّون", () => {
    it("رئيسٌ واحد: اختيار رئيسٍ آخر يُخرج الأول، ومن كان عضواً يصير رئيساً", () => {
        let list = setMembers([], [ahmed.key, salem.key], people);
        list = setChair(list, ahmed);
        expect(holderOf(list, "chair")?.name).toBe("أحمد");
        expect(list.filter((p) => p.key === ahmed.key)).toHaveLength(1);
        list = setChair(list, salem);
        expect(holderOf(list, "chair")?.name).toBe("سالم");
        expect(list.some((p) => p.key === ahmed.key)).toBe(false);
    });
    it("الرئيس ثم المقرر ثم الأعضاء ثم الضيوف", () => {
        let list = addGuest([], "ضيف", "مستشار");
        list = setMembers(list, [khalid.key], people);
        list = setSecretary(list, salem);
        list = setChair(list, ahmed);
        expect(list.map((p) => p.role)).toEqual(["chair", "secretary", "member", "guest"]);
    });
    it("الأعضاء لا يشملون الرئيس والمقرر، ولا يتكرّر الضيف", () => {
        let list = setChair([], ahmed);
        list = setMembers(list, [ahmed.key, khalid.key], people);
        expect(list.filter((p) => p.role === "member").map((p) => p.name)).toEqual(["خالد"]);
        list = addGuest(list, "  ضيف ");
        list = addGuest(list, "ضيف");
        expect(list.filter((p) => p.role === "guest")).toHaveLength(1);
        expect(removeParticipant(list, khalid.key).some((p) => p.key === khalid.key)).toBe(false);
    });
    it("قائمة الاختيار مجمّعة بالمصدر وتستثني المختار", () => {
        const options = peopleOptions(people, [ahmed.key]);
        expect(options.map((o) => o.value)).toEqual([salem.key, khalid.key]);
        expect(options[1].group).toBe("الجمعية العمومية");
    });
});

describe("نموذج الاجتماع", () => {
    const ready = () => ({
        ...emptyForm(), title: "مجلس الإدارة", id_meeting_type: "t1", meeting_date: "2026-12-20",
        start_time: "18:30", end_time: "20:00", location: "المقر", participants: setChair([], ahmed),
    });
    it("النموذج الفارغ يُرفض بأسباب الحقول", () => {
        expect(Object.keys(formProblems(emptyForm())).sort()).toEqual(["chair", "id_meeting_type", "location", "meeting_date", "start_time", "title"]);
    });
    it("النهاية قبل البداية، والرابط بلا https", () => {
        expect(formProblems({ ...ready(), end_time: "18:00" }).end_time).toBe("وقت النهاية بعد وقت البداية");
        expect(formProblems({ ...ready(), mode: "remote", location: "", remote_link: "meet" }).remote_link).toBeTruthy();
        expect(formProblems({ ...ready(), mode: "remote", location: "" })).toEqual({});
    });
    it("ما يُرسل: الضيف باسمه، والمسجَّل بمعرّفه وحده", () => {
        const input = toMeetingInput({ ...ready(), participants: addGuest(setChair([], ahmed), "ضيف", "مستشار") });
        expect(input.participants).toEqual([
            { role: "chair", source: "club_management", source_id: "1", name: null, title: null },
            { role: "guest", source: "guest", source_id: null, name: "ضيف", title: "مستشار" },
        ]);
        expect(input.remote_link).toBeNull();
    });
    it("التعديل يبدأ من الاجتماع المحفوظ", () => {
        const form = formFromMeeting({
            subject: "س", meetingType: { id: "t2" }, meeting_date: "2026-12-20", start_time: "10:00", mode: "remote",
            participants: [{ role: "chair", source: "member", source_id: "m1", name: "أحمد" }, { role: "guest", source: "guest", source_id: null, name: "ضيف" }],
        });
        expect(form.participants.map((p) => p.key)).toEqual(["member:m1", "guest:ضيف"]);
        expect(form.id_meeting_type).toBe("t2");
    });
});

describe("الحضور", () => {
    const participants = [
        { id: "a", attendance: null, check_in: null, check_out: null, attendance_note: null },
        { id: "b", attendance: "absent", check_in: null, check_out: null, attendance_note: null },
    ];
    it("«الكل حاضر» لا يغيّر من سُجّل له شيء، ولا يُرسل إلا ما تغيّر", () => {
        const draft = markAllPresent(attendanceDraft(participants));
        expect(draft.a.attendance).toBe("present");
        expect(draft.b.attendance).toBe("absent");
        expect(attendanceEntries(draft, participants)).toEqual([
            { idParticipant: "a", attendance: "present", check_in: null, check_out: null, note: null },
        ]);
    });
    it("بداية التسجيل: من ردّ «سيحضر» حاضرٌ، وغيره بلا تحديد", () => {
        const invited = [{ id: "a", response: "accepted" }, { id: "b", response: "declined" }, { id: "c", response: "pending" }];
        const draft = attendanceStart(invited);
        expect(Object.values(draft).map((row) => row.attendance)).toEqual(["present", null, null]);
        expect(attendanceEntries(draft, invited).map((e) => e.idParticipant)).toEqual(["a"]);
    });
    it("وما سُجّل حضوره من قبل يُفتح كما حُفظ", () => {
        const draft = attendanceStart([{ id: "a", response: "accepted", attendance: null }, { id: "b", response: "accepted", attendance: "absent" }]);
        expect(Object.values(draft).map((row) => row.attendance)).toEqual([null, "absent"]);
    });
    it("وقت الانصراف بعد وقت الحضور", () => {
        expect(attendanceProblemOf({ attendance: "present", check_in: "19:00", check_out: "18:00", note: "" })).toBe("وقت الانصراف بعد وقت الحضور");
        expect(attendanceProblemOf({ attendance: "present", check_in: "18:00", check_out: "19:00", note: "" })).toBeNull();
    });
});

describe("اختيار الاجتماع من الصفحة العامة", () => {
    const meeting = { subject: "اجتماع اللجنة المالية", reference: "MTG-2026-0012", meeting_date: "2026-12-21", weekday: "الإثنين", meetingType: { name: "لجنة" } };
    it("البحث بالعنوان والرقم والتاريخ، بلا همزاتٍ وبأرقامٍ عربية", () => {
        expect(["", "الماليه", "0012", "٠٠١٢", "2026-12-21", "ديسمبر لجنة", "الرياضية"].map((q) => matchesMeeting(meeting, q))).toEqual([true, true, true, true, true, true, false]);
    });
});

describe("مركز الإشعارات", () => {
    it("إشعارات النادي والحساب معاً، الأحدث أولاً بلا تكرار", () => {
        const club = [{ id: "1", createdAt: "05/12/2026 10:00:00" }, { id: "2", createdAt: "11/11/2026 09:00:00" }];
        const mine = [{ id: "3", createdAt: "10/12/2026 08:00:00" }, { id: "1", createdAt: "05/12/2026 10:00:00" }];
        expect(mergeFeeds(club, mine).map((n) => n.id)).toEqual(["3", "1", "2"]);
        expect(feedSortKey("11/12/2026 22:30:00")).toBe("2026-12-11 22:30:00");
    });
});
