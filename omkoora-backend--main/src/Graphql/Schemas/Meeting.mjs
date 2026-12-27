import {gql} from "apollo-server-express";

// الاجتماعات والمحاضر — المرحلة الأولى (وثيقة العميل 2026-12-10): الاجتماع، وجدول
// أعماله، والدعوات، والحضور. كل استعلام وكل عملية محصورة في نادي المستدعي أو فريقه
// على الخادم؛ ولا يرى اجتماعاً من غيرهما إلا من دُعي إليه.
//
// meeting / allMeetingsClub / allMeetingsTeam / createMeeting / updateMeeting /
// deleteMeeting باقيةٌ بأسمائها لمن يستعملها، محصورةً الآن مثل الجديد.

export const typeDefs = gql`

    extend type Query {
        meeting(id: ID): Meeting @auth(requires: user)
        allMeetingsTeam(idTeam: ID): [Meeting!] @auth(requires: user)
        allMeetingsClub(idClub: ID): [Meeting!] @auth(requires: user)

        "اجتماعات نادي المستدعي أو فريقه، مصفّاةً (البحث يشمل الرقم والعنوان والتاريخ والنوع والرئيس والمقرر والمدعوّين)."
        meetings(filter: MeetingFilter): MeetingList! @auth(requires: user)
        "مؤشرات لوحة الاجتماعات، ودعوات المستدعي التي تنتظر ردّه."
        meetingDashboard: MeetingDashboard! @auth(requires: user)
        "للمستدعي شيءٌ في قسم الاجتماعات: صلاحية، أو دعوة، أو قرارٌ أُسند إليه — يُظهر بنده في القائمة."
        meetingAccess: Boolean! @auth(requires: user)
        "الاجتماعات التي دُعي إليها المستدعي بشخصه — من ناديه أو فريقه أو غيرهما."
        myMeetingInvitations(pendingOnly: Boolean): [Meeting!]! @auth(requires: user)
        "الأنواع الافتراضية وأنواع النادي."
        # forCreate: ما يُختار في «اجتماع جديد» — في نطاق المستدعي وحده (القسم 16).
        meetingTypes(forCreate: Boolean): [MeetingType!]! @auth(requires: user)
        "لجان النادي — لاختيار لجنة «اجتماع لجنة»."
        meetingCommittees(forCreate: Boolean): [MeetingCommittee!]! @auth(requires: user)
        "من يُدعى: سجلات النادي أو الفريق نفسها (الإدارة، الأعضاء، الجهاز الفني، اللجان، الجمعية العمومية)."
        meetingPeople: [MeetingPerson!]! @auth(requires: user)
        "رابطٌ موقّع صالح دقائق لتنزيل مرفقٍ محميّ."
        meetingFileLink(id: ID!): MeetingFileLink! @auth(requires: user)
    }

    extend type Mutation {
        createMeeting(content: contentMeeting!): Meeting! @auth(requires: user)
        updateMeeting (id: ID!, content: contentMeeting!): statusUpdate @auth(requires: user)
        deleteMeeting ( id: ID! ): statusDelete @auth(requires: user)

        scheduleMeeting(input: MeetingInput!, files: [Upload], sendInvitations: Boolean): Meeting! @auth(requires: user)
        editMeeting(id: ID!, input: MeetingInput!, files: [Upload]): Meeting! @auth(requires: user)
        "scheduled | held | postponed | cancelled — السبب مطلوب للإلغاء والتأجيل."
        setMeetingStatus(id: ID!, status: String!, reason: String): Meeting! @auth(requires: user)
        "يرسل الدعوة لمن لم تصله بعد، ويُبلغ أصحاب الحسابات في مركز الإشعارات."
        sendMeetingInvitations(id: ID!): MeetingInvitationResult! @auth(requires: user)
        "accepted | declined — المدعوّ نفسه، أو من يدير الاجتماع نيابةً عنه."
        respondMeetingInvitation(idParticipant: ID!, response: String!, note: String): MeetingParticipant! @auth(requires: user)
        recordMeetingAttendance(id: ID!, entries: [MeetingAttendanceInput!]!): Meeting! @auth(requires: user)

        saveMeetingAgendaItem(idMeeting: ID!, id: ID, input: MeetingAgendaItemInput!, files: [Upload]): MeetingAgendaItem! @auth(requires: user)
        deleteMeetingAgendaItem(id: ID!): Boolean @auth(requires: user)
        reorderMeetingAgenda(idMeeting: ID!, ids: [ID!]!): [MeetingAgendaItem!]! @auth(requires: user)

        addMeetingFiles(idMeeting: ID!, idAgendaItem: ID, files: [Upload!]!): [MeetingFile!]! @auth(requires: user)
        deleteMeetingFile(id: ID!): Boolean @auth(requires: user)

        saveMeetingType(id: ID, name: String!): MeetingType! @auth(requires: user)
        deleteMeetingType(id: ID!): Boolean @auth(requires: user)
    }

    type Meeting {
        id:                 ID
        subject:            String
        names_attending:    String
        description:        String
        attachment:       [Attachment]

        club:               Club
        team:               Team

        "رقم الاجتماع التلقائي MTG-2026-0001 — null للسجل السابق."
        reference:          String
        "سجلٌّ من قبل نظام الاجتماعات: موضوع وأسماء ووصف فقط."
        isLegacy:           Boolean
        "club | team"
        ownerType:          String
        meetingType:        MeetingType
        "لجنة «اجتماع لجنة»، إن اختيرت."
        committee:          MeetingCommittee
        meeting_date:       String
        weekday:            String
        start_time:         String
        end_time:           String
        location:           String
        mode:               String
        modeLabel:          String
        remote_link:        String
        notes:              String
        status:             String
        statusLabel:        String
        status_reason:      String
        isUpcoming:         Boolean
        invitations_sent_at: String

        chairName:          String
        secretaryName:      String
        participants:       [MeetingParticipant!]!
        attendance:         MeetingAttendanceSummary
        "دعوة المستدعي نفسه إن كان مدعوّاً."
        myParticipation:    MeetingParticipant
        agendaItems:        [MeetingAgendaItem!]!
        "مرفقات الاجتماع كله (مرفقات البنود في بنودها)."
        files:              [MeetingFile!]!
        permissions:        MeetingPermissions
        log:                [MeetingLogEntry!]!

        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    type MeetingType {
        id:         ID!
        name:       String!
        code:       String
        "نوعٌ افتراضي للمنصة لا يُعدَّل."
        isDefault:  Boolean!
    }

    type MeetingCommittee {
        id:         ID!
        name:       String
    }

    type MeetingParticipant {
        id:             ID!
        role:           String!
        roleLabel:      String
        source:         String!
        sourceLabel:    String
        source_id:      ID
        name:           String!
        title:          String
        "له حسابٌ في المنصة: يصله الإشعار ويردّ بنفسه."
        hasAccount:     Boolean!
        isMe:           Boolean!
        invited_at:     String
        response:       String!
        responseLabel:  String
        response_note:  String
        responded_at:   String
        attendance:     String
        attendanceLabel: String
        check_in:       String
        check_out:      String
        attendance_note: String
    }

    type MeetingAttendanceSummary {
        invited:  Int!
        accepted: Int!
        declined: Int!
        pending:  Int!
        present:  Int!
        absent:   Int!
        excused:  Int!
        unmarked: Int!
    }

    type MeetingAgendaItem {
        id:          ID!
        sort_order:  Int!
        title:       String!
        description: String
        discussion:  String
        files:       [MeetingFile!]!
        updatedAt:   String
    }

    type MeetingFile {
        id:          ID!
        label:       String
        mime:        String
        size_bytes:  Int
        isImage:     Boolean!
        createdAt:   String
    }

    type MeetingFileLink {
        "مسارٌ نسبي على خادم الـAPI، صالح expiresIn ثانية."
        url:        String!
        expiresIn:  Int!
    }

    type MeetingPermissions {
        canEdit:     Boolean!
        canDelete:   Boolean!
        canInvite:   Boolean!
        canAttend:   Boolean!
        "القرارات والمحضر ينتظران الحضور الفعلي: متى يُسجَّل ومن يسجّله — أو null."
        attendanceHint: String
        canRespond:  Boolean!
    }

    type MeetingLogEntry {
        id:         ID!
        action:     String!
        summary:    String
        user_name:  String
        createdAt:  String
    }

    type MeetingPerson {
        "source:source_id — مفتاح الاختيار في القائمة."
        key:          ID!
        source:       String!
        sourceLabel:  String!
        source_id:    ID!
        name:         String!
        title:        String
        hasAccount:   Boolean!
    }

    type MeetingList {
        total:  Int!
        items:  [Meeting!]!
    }

    type MeetingDashboard {
        total:              Int!
        upcoming:           Int!
        held:               Int!
        postponed:          Int!
        cancelled:          Int!
        thisMonth:          Int!
        pendingInvitations: Int!
        canView:            Boolean!
        canCreate:          Boolean!
        "يدير أنواع اجتماعات النادي (مدير النادي، أو صلاحية التعديل)."
        canManageTypes:     Boolean!
        nextMeeting:        Meeting
    }

    type MeetingInvitationResult {
        "من أُرسلت إليه الدعوة الآن."
        sent:           Int!
        "منهم بلا حساب في المنصة: يُبلَّغون بغيرها (هاتف، رسالة)."
        withoutAccount: Int!
        meeting:        Meeting!
    }

    input MeetingFilter {
        "all | upcoming | scheduled | held | postponed | cancelled"
        tab:     String
        search:  String
        idType:  ID
        from:    String
        to:      String
        "لمدير المنصة وحده: نادٍ أو فريقٌ بعينه."
        idClub:  ID
        idTeam:  ID
    }

    input MeetingInput {
        title:            String!
        id_meeting_type:  ID!
        id_committee:     ID
        meeting_date:     String!
        start_time:       String!
        end_time:         String
        location:         String
        mode:             String!
        remote_link:      String
        notes:            String
        participants:     [MeetingParticipantInput!]!
    }

    input MeetingParticipantInput {
        "chair | secretary | member | guest"
        role:       String!
        "club_management | member | technical | committee_member | assembly | guest"
        source:     String!
        source_id:  ID
        "للضيف وحده — وغيره يُقرأ اسمه من سجله."
        name:       String
        title:      String
    }

    input MeetingAttendanceInput {
        idParticipant: ID!
        "present | absent | excused — أو null لمحوها."
        attendance:    String
        check_in:      String
        check_out:     String
        note:          String
    }

    input MeetingAgendaItemInput {
        title:        String!
        description:  String
        discussion:   String
    }

    input contentMeeting {
        subject:            String
        names_attending:    String
        description:        String
        attachment:       [Upload]

        id_team:            ID
        id_club:            ID
    }

`;
