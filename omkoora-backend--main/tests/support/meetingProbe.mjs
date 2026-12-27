// عالم اجتماعاتٍ فوق accessWorld، وما يراه كل سائلٍ منه — لاختبار نطاق الاجتماعات (القسم 16).
//
// meetingExtra(scopes): جداول العالم، وscopes نطاق رموز كل حساب ({ "u-helper-a": "committee:c-fin" }).
// probeAll(world): ما يراه السائلون الثمانية عشر من الاجتماعات والمحاضر والقرارات ومحاضر الفرق،
// ومن يعدّل ويحذف ويعتمد — قراءةٌ وحدها، بترتيبٍ ثابت، تُقارن بلقطةٍ سابقة.

export const MEETINGS = ["mt-board", "mt-fin", "mt-sport", "mt-gen", "mt-legacy", "mt-b", "mt-team"];

export const meetingExtra = (scopes = {}) => (rows) => {
    const permission = (id, id_user, meeting) => ({
        id, id_user, meeting, ...(Object.prototype.hasOwnProperty.call(scopes, id_user) ? { meeting_scope: scopes[id_user] } : {}),
    });
    const meeting = (id, over) => ({
        id, status: "scheduled", meeting_date: "2099-01-10", start_time: "18:00", mode: "in_person", subject: id,
        id_user_created: "u-manager-a", ...over,
    });
    const club = (id, over) => meeting(id, { scope_key: "club:club-a", id_club: "club-a", ...over });
    return {
        // رؤساء الفرق بصفتهم، ورموز الاجتماعات لحسابات النادي والفرق.
        Members: rows.Members.map((row) => (["m-coach-a1", "m-coach-a2", "m-coach-b1"].includes(row.id) ? { ...row, classification: "رئيس" } : row)),
        Permission: [
            permission("perm-helper-a", "u-helper-a", "1,2,3,4,5"),
            permission("perm-helper-a1", "u-helper-a1", "1,5"),
            permission("perm-manager-b", "u-manager-b", "1"),
            permission("perm-lost-club", "u-lost-club", "1,2,3"),
        ],
        MeetingType: [
            { id: "t-board", id_club: null, code: "board", name: "مجلس الإدارة", is_active: true, sort_order: 1 },
            { id: "t-general", id_club: null, code: "general_assembly", name: "الجمعية العمومية", is_active: true, sort_order: 2 },
            { id: "t-committee", id_club: null, code: "committee", name: "اجتماع لجنة", is_active: true, sort_order: 3 },
            { id: "t-admin", id_club: null, code: "admin", name: "اجتماع إداري", is_active: true, sort_order: 4 },
        ],
        Committee: [
            { id: "c-fin", id_club: "club-a", name: "اللجنة المالية" },
            { id: "c-sport", id_club: "club-a", name: "اللجنة الرياضية" },
            { id: "c-b", id_club: "club-b", name: "لجنة نادي ب" },
        ],
        Meeting: [
            club("mt-board", { id_meeting_type: "t-board", reference: "MTG-2099-0001", serial: 1 }),
            club("mt-fin", { id_meeting_type: "t-committee", id_committee: "c-fin", reference: "MTG-2099-0002", serial: 2 }),
            club("mt-sport", { id_meeting_type: "t-committee", id_committee: "c-sport", reference: "MTG-2099-0003", serial: 3 }),
            club("mt-gen", { id_meeting_type: "t-general", status: "held", meeting_date: "2026-01-05", reference: "MTG-2026-0001", serial: 1 }),
            { id: "mt-legacy", id_club: "club-a", id_team: null, subject: "محضر قديم", names_attending: "—", createdAt: "2025-05-01" },
            meeting("mt-b", { scope_key: "club:club-b", id_club: "club-b", id_meeting_type: "t-board", reference: "MTG-2099-0001", serial: 1, id_user_created: "u-manager-b" }),
            meeting("mt-team", { scope_key: "team:a1", id_team: "a1", id_meeting_type: "t-admin", status: "held", meeting_date: "2026-02-01", reference: "MTG-2026-0001", serial: 1, id_user_created: "u-coach-a1" }),
        ],
        MeetingParticipant: [
            { id: "pp-chair", id_meeting: "mt-board", role: "chair", source: "management", id_person: "manager-a", id_user: "u-manager-a", name: "manager-a", invited_at: "2026-12-01", response: "accepted", sort_order: 1 },
            { id: "pp-fin", id_meeting: "mt-fin", role: "member", source: "member", id_person: "helper-a1", id_user: "u-helper-a1", name: "helper-a1", invited_at: "2026-12-01", response: "pending", sort_order: 1 },
            { id: "pp-sec", id_meeting: "mt-sport", role: "secretary", source: "member", id_person: "coach-a2", id_user: "u-coach-a2", name: "coach-a2", invited_at: "2026-12-01", response: "accepted", sort_order: 1 },
        ],
        MeetingMinutes: [
            { id: "mm-board", id_meeting: "mt-board", scope_key: "club:club-a", reference: "MIN-2099-0001", serial: 1, status: "review", version: 0, revision: 1, body_html: "<p>x</p>" },
            { id: "mm-gen", id_meeting: "mt-gen", scope_key: "club:club-a", reference: "MIN-2026-0001", serial: 1, status: "approved", version: 1, revision: 1, body_html: "<p>x</p>", approved_at: "2026-01-06" },
            { id: "mm-team", id_meeting: "mt-team", scope_key: "team:a1", reference: "MIN-2026-0001", serial: 1, status: "approved", version: 1, revision: 1, body_html: "<p>x</p>", approved_at: "2026-02-02" },
        ],
        MeetingMinutesVersion: [
            { id: "mv-gen", id_minutes: "mm-gen", id_meeting: "mt-gen", version: 1, snapshot: "{}" },
            { id: "mv-team", id_minutes: "mm-team", id_meeting: "mt-team", version: 1, snapshot: "{}" },
        ],
        MeetingDecision: [
            { id: "md-gen", id_meeting: "mt-gen", scope_key: "club:club-a", reference: "DEC-2026-0001", serial: 1, sort_order: 1, kind: "decision", text: "قرار", issued_text: "قرار", status: "new", issued_at: "2026-01-06", id_person_responsible: "member-a1", responsible_name: "member-a1" },
        ],
        MeetingMinutesSubmission: [
            { id: "sub-team", id_minutes: "mm-team", id_version: "mv-team", id_meeting: "mt-team", id_team: "a1", id_club: "club-a", version: 1, reference: "MIN-2026-0001", team_name: "الأول", subject: "mt-team", status: "sent", sent_at: "2026-02-03" },
        ],
        MeetingAgendaItem: [], MeetingFile: [], MeetingAuditLog: [], MeetingMinutesNote: [], MeetingMinutesSignature: [],
        MeetingDecisionUpdate: [], MeetingTypeSetting: [], Notification: [],
    };
};

const MEETING = `query($id: ID){ meeting(id: $id){ id permissions { canEdit canDelete canInvite } } }`;
const QUERIES = {
    list: [`{ meetings(filter: {}) { total items { id } } }`, (d) => ({ total: d.meetings.total, ids: d.meetings.items.map((m) => m.id).sort() })],
    dashboard: [`{ meetingDashboard { total upcoming held thisMonth pendingInvitations canView canCreate canManageTypes } }`, (d) => d.meetingDashboard],
    access: [`{ meetingAccess }`, (d) => d.meetingAccess],
    invitations: [`{ myMeetingInvitations { id } }`, (d) => d.myMeetingInvitations.map((m) => m.id).sort()],
    clubList: [`{ allMeetingsClub(idClub: "club-a") { id } }`, (d) => (d.allMeetingsClub || []).map((m) => m.id).sort()],
    minutes: [`{ meetingMinutesList(filter: {}) { total items { id } } }`, (d) => ({ total: d.meetingMinutesList.total, ids: d.meetingMinutesList.items.map((m) => m.id).sort() })],
    decisions: [`{ meetingDecisions(filter: {}) { total items { id } } }`, (d) => ({ total: d.meetingDecisions.total, ids: d.meetingDecisions.items.map((m) => m.id).sort() })],
    teamMinutes: [`{ teamMinutesList(filter: {}) { total items { id } } }`, (d) => ({ total: d.teamMinutesList.total, ids: d.teamMinutesList.items.map((m) => m.id).sort() })],
    boardMinutes: [`{ meetingMinutes(idMeeting: "mt-board") { id permissions { canWrite canApprove canDelete canComment } } }`, (d) => d.meetingMinutes],
    types: [`{ meetingTypes { id } }`, (d) => d.meetingTypes.map((t) => t.id).sort()],
};

/** ما يراه كل سائل: نتيجة كل استعلام، أو رمز رفضه. */
export const probeAll = async (world) => {
    const out = {};
    for (const who of Object.keys(world.WHO)) {
        const row = {};
        for (const [name, [source, pick]] of Object.entries(QUERIES)) {
            const { data, error } = await world.as(who, source);
            row[name] = error ? `✗ ${error.code || error.message}` : pick(data);
        }
        for (const id of MEETINGS) {
            const { data, error } = await world.as(who, MEETING, { id });
            row[`meeting:${id}`] = error ? `✗ ${error.code || "error"}` : data.meeting?.permissions || null;
        }
        out[who] = row;
    }
    return out;
};
