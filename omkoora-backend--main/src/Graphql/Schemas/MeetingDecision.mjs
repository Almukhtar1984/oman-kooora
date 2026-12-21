import {gql} from "apollo-server-express";

// القرارات والتوصيات ومتابعة تنفيذها والتقارير — المرحلة الثالثة (وثيقة العميل 2026-12-10،
// الأقسام 8 و9 و14 و17). قواعدها في Helpers/meetingDecisions.mjs وHelpers/meetingReports.mjs.

export const typeDefs = gql`

    extend type Query {
        "قرارٌ يراه المستدعي: من اجتماعه، أو لأنه المسؤول عن تنفيذه."
        meetingDecision(id: ID!): MeetingDecision! @auth(requires: user)
        "متابعة القرارات: ما أُسند إلى المستدعي، وقرارات الاجتماعات التي يراها — بالبحث والتصفية."
        meetingDecisions(filter: DecisionFilter): DecisionList! @auth(requires: user)
        "اجتماعاتٌ يكتب المستدعي قراراتها أو محضرها، ليختار أحدها من الصفحة العامة: الأحدث أولاً ثم القادمة. purpose: decisions | minutes."
        meetingsToWrite(purpose: String!): [MeetingToWrite!]! @auth(requires: user)
        "من يُكلَّف: المشاركون في الاجتماع أولاً، ثم سجلات النادي أو الفريق."
        meetingDecisionPeople(idMeeting: ID!): [DecisionPerson!]! @auth(requires: user)
        "رابطٌ موقّع صالح دقائق لمرفق قرارٍ أو مستند إنجاز."
        meetingDecisionFileLink(id: ID!): MeetingFileLink! @auth(requires: user)
        "meetings | board | committees | minutes_approved | minutes_pending | decisions_status | decisions_late | responsibles | decisions_issued"
        meetingReport(key: String!, filter: ReportFilter): MeetingReport! @auth(requires: user)
    }

    extend type Mutation {
        "قبل إرسال المحضر للمراجعة؛ ويصير القرار نافذاً باعتماد محضره."
        saveMeetingDecision(idMeeting: ID!, id: ID, input: DecisionInput!, files: [Upload]): MeetingDecision! @auth(requires: user)
        "ما لم يصدر قط؛ والنافذ يُلغى."
        deleteMeetingDecision(id: ID!): Boolean @auth(requires: user)
        deleteMeetingDecisionFile(id: ID!): Boolean @auth(requires: user)
        "تحديث التنفيذ ومستندات الإنجاز — للمسؤول، أو من يدير قرارات الاجتماع."
        updateMeetingDecision(id: ID!, input: DecisionUpdateInput!, files: [Upload]): MeetingDecision! @auth(requires: user)
        "المسؤول والموعد والأولوية لقرارٍ نافذ."
        assignMeetingDecision(id: ID!, input: DecisionAssignInput!): MeetingDecision! @auth(requires: user)
        "اعتماد الإغلاق: مكتمل."
        closeMeetingDecision(id: ID!, note: String): MeetingDecision! @auth(requires: user)
        "لم يُعتمد الإغلاق: يعود قيد التنفيذ بملاحظات المراجع."
        returnMeetingDecision(id: ID!, note: String!): MeetingDecision! @auth(requires: user)
        cancelMeetingDecision(id: ID!, reason: String!): MeetingDecision! @auth(requires: user)
        reactivateMeetingDecision(id: ID!, reason: String!): MeetingDecision! @auth(requires: user)
    }

    extend type Meeting {
        decisions: [MeetingDecision!]!
    }

    extend type MeetingAgendaItem {
        "القرارات والتوصيات الصادرة عن البند."
        decisions: [MeetingDecision!]!
    }

    extend type MeetingPermissions {
        canAddDecision:   Boolean!
        "لماذا لا تُسجَّل القرارات الآن — لمن يحقّ له تسجيلها."
        decisionsBlocker: String
    }

    extend type MeetingDashboard {
        decisions: DecisionCounts!
        "يكتب القرارات والمحاضر: بصلاحية التعديل، أو رئيساً أو مقرراً لاجتماعٍ ما — يُظهر «إضافة قرار» و«إعداد محضر»."
        canWrite:  Boolean!
    }

    type MeetingToWrite {
        "ready | attendance (ينتظر تسجيل الحضور) | upcoming (لم يأتِ يومه)"
        state:   String!
        meeting: Meeting!
    }

    extend type Message {
        "القرار الذي حُوِّل إلى هذه المعاملة."
        meetingDecision: MessageDecision
    }

    "القرارات النافذة؛ وما لم يُعتمد محضره لا يُعدّ."
    type DecisionCounts {
        total:      Int!
        new:        Int!
        inProgress: Int!
        completed:  Int!
        late:       Int!
        cancelled:  Int!
        "سُلّم تنفيذها وتنتظر اعتماد الإغلاق."
        closing:    Int!
        "تنتظر إجراءً من المستدعي: تنفيذٌ أو اعتماد إغلاق."
        mine:       Int!
        assigned:   Int!
    }

    type MessageDecision {
        "null لمن لا يرى القرار نفسه."
        id:               ID
        reference:        String!
        kindLabel:        String
        minutesReference: String
    }

    type MeetingDecision {
        id:                   ID!
        reference:            String!
        "decision | recommendation"
        kind:                 String!
        kindLabel:            String!
        text:                 String!
        "urgent | medium | normal"
        priority:             String!
        priorityLabel:        String!
        "نافذ: اعتُمد محضره."
        issued:               Boolean!
        "new | in_progress | completed | late | cancelled — و«متأخر» يُحسب من الاستحقاق."
        status:               String!
        statusLabel:          String!
        "الحالة بلا حساب التأخير."
        rawStatus:            String!
        daysLate:             Int!
        progress:             Int
        dueDate:              String
        assignedAt:           String
        issuedAt:             String
        awaitingClosure:      Boolean!
        closureRequestedAt:   String
        closureRequesterName: String
        closedAt:             String
        closerName:           String
        lastActivityAt:       String
        responsible:          DecisionResponsible
        responsibleKey:       String
        idAgendaItem:         ID
        agendaTitle:          String
        "null لمن كُلّف بالقرار ولا يرى الاجتماع."
        idMeeting:            ID
        meetingReference:     String
        meetingTitle:         String
        meetingDate:          String
        minutesReference:     String
        minutesStatusLabel:   String
        "النادي أو الفريق صاحب الاجتماع."
        owner:                String
        files:                [MeetingFile!]!
        updates:              [DecisionUpdate!]!
        "execute | close — ما ينتظر المستدعي، أو null."
        pendingAction:        String
        permissions:          DecisionPermissions!
        messages:             [Message!]!
    }

    type DecisionResponsible {
        name:       String!
        title:      String
        hasAccount: Boolean!
        isMe:       Boolean!
    }

    type DecisionPermissions {
        canEdit:       Boolean!
        canDelete:     Boolean!
        canUpdate:     Boolean!
        canAssign:     Boolean!
        canClose:      Boolean!
        canReturn:     Boolean!
        canCancel:     Boolean!
        canReactivate: Boolean!
        canConvert:    Boolean!
    }

    type DecisionUpdate {
        id:          ID!
        "progress | done | assign | close | return | cancel | reactivate"
        kind:        String!
        status:      String!
        statusLabel: String
        progress:    Int
        note:        String
        userName:    String
        createdAt:   String
        files:       [MeetingFile!]!
    }

    type DecisionPerson {
        key:        ID!
        group:      String!
        name:       String!
        title:      String
        hasAccount: Boolean!
    }

    type DecisionList {
        total:        Int!
        items:        [MeetingDecision!]!
        "المسؤولون في كل ما يراه المستدعي — خيارات التصفية."
        responsibles: [DecisionOption!]!
    }

    type DecisionOption {
        key:  ID!
        name: String!
    }

    type MeetingReport {
        key:       String!
        title:     String!
        clubName:  String
        clubLogo:  String @imgUrl
        teamName:  String
        teamLogo:  String @imgUrl
        from:      String
        to:        String
        createdAt: String
        columns:   [String!]!
        rows:      [ReportRow!]!
        summary:   [ReportFigure!]!
    }

    type ReportRow {
        idMeeting:  ID
        idDecision: ID
        cells:      [String!]!
    }

    type ReportFigure {
        label: String!
        value: String!
    }

    input DecisionFilter {
        "all | mine | assigned | new | in_progress | closing | late | completed | cancelled | pending"
        tab:         String
        search:      String
        idType:      ID
        from:        String
        to:          String
        kind:        String
        priority:    String
        responsible: String
        "لمدير المنصة وحده."
        idClub:      ID
        idTeam:      ID
    }

    input ReportFilter {
        from:   String
        to:     String
        idType: ID
        "لمدير المنصة وحده."
        idClub: ID
        idTeam: ID
    }

    input DecisionInput {
        kind:           String!
        text:           String!
        idAgendaItem:   ID
        "من meetingDecisionPeople، أو null."
        responsibleKey: String
        dueDate:        String
        priority:       String!
    }

    input DecisionUpdateInput {
        "new | in_progress | done"
        status:   String!
        progress: Int
        note:     String
    }

    input DecisionAssignInput {
        responsibleKey: String
        dueDate:        String
        priority:       String!
        note:           String
    }

`;
