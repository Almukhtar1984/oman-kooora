import {gql} from "apollo-server-express";

// محاضر الاجتماعات — المرحلة الثانية (وثيقة العميل 2026-12-10، الأقسام 7 و10–13): المحضر
// من بيانات الاجتماع، ودورة اعتماده، ونسخه المعتمدة، وتوقيعاته، والأرشيف والبحث.
// قواعدها في Helpers/meetingMinutes.mjs؛ ونطاقها نطاق الاجتماع نفسه.

export const typeDefs = gql`

    extend type Query {
        "محضر اجتماعٍ يراه المستدعي — null إن لم يُعدّ بعد، أو لم يُعتمد ولا يحقّ له الاطلاع على مسودته."
        meetingMinutes(idMeeting: ID!): MeetingMinutes @auth(requires: user)
        "نسخةٌ معتمدة بعينها كما اعتُمدت."
        meetingMinutesVersion(id: ID!): MinutesDocument! @auth(requires: user)
        "محاضر النادي أو الفريق، وما يشارك فيه المستدعي من غيرهما — بالبحث والتصفية."
        meetingMinutesList(filter: MinutesFilter): MinutesList! @auth(requires: user)
    }

    extend type Mutation {
        "بعد انعقاد الاجتماع وتسجيل حضوره؛ يُملأ من بياناته."
        createMeetingMinutes(idMeeting: ID!): MeetingMinutes! @auth(requires: user)
        "revision: ما فتحه الكاتب — يُرفض الحفظ فوق ما حفظه غيره بعده."
        saveMeetingMinutes(id: ID!, revision: Int!, input: MinutesInput!): MeetingMinutes! @auth(requires: user)
        submitMeetingMinutes(id: ID!, revision: Int!): MeetingMinutes! @auth(requires: user)
        "إعادته للمقرر بملاحظات المراجع."
        returnMeetingMinutes(id: ID!, revision: Int!, note: String!): MeetingMinutes! @auth(requires: user)
        "تمت المراجعة: إلى الاعتماد."
        forwardMeetingMinutes(id: ID!, revision: Int!): MeetingMinutes! @auth(requires: user)
        "يثبّت النسخة كما هي."
        approveMeetingMinutes(id: ID!, revision: Int!): MeetingMinutes! @auth(requires: user)
        "لإصدار نسخةٍ معدّلة؛ والمعتمدة تبقى كما هي."
        reopenMeetingMinutes(id: ID!, revision: Int!, reason: String!): MeetingMinutes! @auth(requires: user)
        "مسودةٌ لم تُعتمد قط."
        deleteMeetingMinutes(id: ID!): Boolean @auth(requires: user)
        addMeetingMinutesNote(id: ID!, body: String!): MeetingMinutes! @auth(requires: user)
        "توقيعٌ داخلي برمز التوقيع على النسخة المعتمدة الأخيرة."
        signMeetingMinutes(id: ID!, idVersion: ID!, pin: String!): MeetingMinutes! @auth(requires: user)
        "من يوقّع محضر هذا النوع في النادي وفرقه: chair | secretary | members."
        saveMinutesSigners(idMeetingType: ID!, signers: [String!]!): MeetingType! @auth(requires: user)
    }

    extend type Meeting {
        minutes: MinutesBrief
    }

    extend type MeetingPermissions {
        "سبب قفل بيانات الاجتماع (محضره قيد الاعتماد أو معتمد)، أو null."
        lockReason:       String
        canCreateMinutes: Boolean!
        "لماذا لا يُعدّ المحضر الآن — لمن يحقّ له إعداده."
        minutesBlocker:   String
    }

    extend type MeetingDashboard {
        minutesDraft:    Int!
        minutesPending:  Int!
        minutesApproved: Int!
        "محاضر تنتظر إجراءً من المستدعي: كتابة أو مراجعة أو اعتماد أو توقيع."
        minutesMine:     Int!
    }

    extend type MeetingType {
        minutesSigners: [String!]!
    }

    type MinutesBrief {
        id:          ID!
        reference:   String!
        status:      String!
        statusLabel: String!
        version:     Int!
    }

    type MeetingMinutes {
        id:            ID!
        idMeeting:     ID!
        reference:     String!
        status:        String!
        statusLabel:   String!
        version:       Int!
        revision:      Int!
        "نسخة العمل: لكاتبها ومن يعتمدها، ولأعضاء الاجتماع وهي في المراجعة."
        canSeeWorking: Boolean!
        bodyHtml:      String
        closingNotes:  String
        endedAt:       String
        authorName:    String
        submittedAt:   String
        submitterName: String
        reviewedAt:    String
        reviewerName:  String
        approvedAt:    String
        approverName:  String
        reopenReason:  String
        updatedAt:     String
        "ما يُعرض ويُطبع: نسخة العمل لمن يراها، وإلا آخر نسخةٍ معتمدة."
        document:      MinutesDocument!
        versions:      [MinutesVersion!]!
        notes:         [MinutesNote!]!
        permissions:   MinutesPermissions!
        "write | review | approve | sign — ما ينتظر المستدعي، أو null."
        pendingAction: String
    }

    type MinutesPermissions {
        canWrite:   Boolean!
        canReturn:  Boolean!
        canForward: Boolean!
        canApprove: Boolean!
        canReopen:  Boolean!
        canDelete:  Boolean!
        canComment: Boolean!
        canSign:    Boolean!
        "توقيع المستدعي يحمل ختم الجهة صاحبة الاجتماع: رئيس الاجتماع المخوَّل الختمَ فيها، ولها ختم."
        signsWithStamp: Boolean!
    }

    type MinutesVersion {
        id:           ID!
        version:      Int!
        approvedAt:   String
        approverName: String
        changeReason: String
        "ما اختلف عن النسخة السابقة."
        changes:      [String!]!
    }

    type MinutesNote {
        id:        ID!
        "comment | return | reopen"
        kind:      String!
        version:   Int!
        body:      String!
        userName:  String
        createdAt: String
    }

    type MinutesPerson {
        id:    ID
        name:  String!
        title: String
    }

    type MinutesAttendee {
        id:              ID!
        name:            String!
        title:           String
        role:            String!
        roleLabel:       String
        attendance:      String
        attendanceLabel: String
        checkIn:         String
        checkOut:        String
        note:            String
    }

    type MinutesFileRef {
        id:    ID!
        label: String
    }

    type MinutesAgendaItem {
        id:          ID!
        number:      Int!
        title:       String!
        description: String
        discussion:  String
        files:       [MinutesFileRef!]!
    }

    "القرار كما كُتب في المحضر؛ وتنفيذه في MeetingDecision."
    type MinutesDecision {
        id:            ID!
        number:        Int!
        reference:     String!
        kind:          String!
        kindLabel:     String
        text:          String!
        agendaNumber:  Int
        agendaTitle:   String
        responsible:   String
        dueDate:       String
        priority:      String
        priorityLabel: String
        files:         [MinutesFileRef!]!
    }

    type MinutesSigner {
        id:             ID!
        role:           String!
        roleLabel:      String
        name:           String!
        title:          String
        hasAccount:     Boolean!
        signed:         Boolean!
        signedAt:       String
        "data URL لتوقيعه على هذه النسخة — لمن يرى المحضر وحده."
        signatureImage: String @pii
        "وُضع بجانب توقيعه ختم الجهة صاحبة الاجتماع (رئيس الاجتماع وحده)."
        stamped:        Boolean!
        "data URL للختم كما كان ساعة التوقيع — لمن يرى المحضر وحده."
        stampImage:     String @pii
        "صورة توقيعه فيها اسمه وصفته: لا يُكتبان تحتها (2026-12-31)."
        signerInImage:  Boolean!
    }

    type MinutesDocument {
        "معرّف النسخة المعتمدة، أو null لنسخة العمل."
        idVersion:        ID
        reference:        String!
        version:          Int!
        status:           String!
        statusLabel:      String!
        "النسخة المعتمدة الأخيرة؛ false لنسخةٍ صدر بعدها تعديل."
        isCurrent:        Boolean!
        meetingReference: String
        title:            String!
        typeName:         String
        clubName:         String
        clubLogo:         String @imgUrl
        teamName:         String
        teamLogo:         String @imgUrl
        date:             String
        weekday:          String
        startTime:        String
        endedAt:          String
        mode:             String
        modeLabel:        String
        place:            String
        chair:            MinutesPerson
        secretary:        MinutesPerson
        attendance:       [MinutesAttendee!]!
        agenda:           [MinutesAgendaItem!]!
        bodyHtml:         String
        decisions:        [MinutesDecision!]!
        closingNotes:     String
        files:            [MinutesFileRef!]!
        signers:          [MinutesSigner!]!
        approverName:     String
        approvedAt:       String
    }

    type MinutesList {
        total: Int!
        items: [MinutesRow!]!
    }

    type MinutesRow {
        id:            ID!
        reference:     String!
        status:        String!
        statusLabel:   String!
        version:       Int!
        pendingAction: String
        approvedAt:    String
        approverName:  String
        updatedAt:     String
        meeting:       Meeting!
    }

    input MinutesFilter {
        "all | mine | draft | review | approval | pending | approved"
        tab:    String
        search: String
        idType: ID
        from:   String
        to:     String
        "لمدير المنصة وحده."
        idClub: ID
        idTeam: ID
    }

    input MinutesInput {
        bodyHtml:     String
        closingNotes: String
        endedAt:      String
    }

`;
