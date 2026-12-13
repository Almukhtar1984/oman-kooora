import {gql} from "apollo-server-express";

// محاضر الفرق الواردة إلى النادي (طلب العميل 2026-12-13): الفريق يرسل نسخته المعتمدة،
// والنادي يستلمها ويراجعها ويعتمدها أو يعيدها بملاحظات. القواعد في Helpers/teamMinutes.mjs.

export const typeDefs = gql`

    extend type Query {
        "ما وصل نادي المستدعي من فرقه: سطرٌ لكل محضر، بآخر نسخةٍ أُرسلت منه."
        teamMinutesList(filter: TeamMinutesFilter): TeamMinutesList! @auth(requires: user)
        "محضرٌ وارد كما أرسله الفريق."
        teamMinutes(id: ID!): TeamMinutes! @auth(requires: user)
        "مرفقٌ في النسخة المُرسلة — ملفٌّ ليس فيها لا يُفتح من هنا."
        teamMinutesFileLink(id: ID!, idFile: ID!): MeetingFileLink! @auth(requires: user)
    }

    extend type Mutation {
        "الفريق يرسل النسخة المعتمدة التي أمامه إلى ناديه."
        sendMinutesToClub(id: ID!, idVersion: ID!): MeetingMinutes! @auth(requires: user)
        "يُسجَّل حين يفتح حسابٌ من النادي المحضر أول مرة."
        receiveTeamMinutes(id: ID!): TeamMinutes! @auth(requires: user)
        reviewTeamMinutes(id: ID!): TeamMinutes! @auth(requires: user)
        approveTeamMinutes(id: ID!): TeamMinutes! @auth(requires: user)
        "يعود المحضر إلى الفريق مسودةً لنسخةٍ تالية، وتبقى هذه محفوظة."
        returnTeamMinutes(id: ID!, note: String!): TeamMinutes! @auth(requires: user)
    }

    extend type MeetingMinutes {
        "ما أُرسل من هذا المحضر إلى النادي، الأحدث أولاً."
        clubSubmissions: [MinutesSubmission!]!
        canSendToClub:   Boolean!
    }

    extend type MinutesRow {
        "آخر ما أُرسل منه إلى النادي، أو null."
        clubSubmission: MinutesSubmission
    }

    extend type MeetingDashboard {
        "حساب نادٍ يرى محاضر فرقه الواردة."
        receivesTeamMinutes: Boolean!
        "محاضر فرقٍ تنتظر قرار المستدعي."
        teamMinutesWaiting:  Int!
    }

    type MinutesSubmission {
        id:           ID!
        reference:    String!
        version:      Int!
        idTeam:       ID!
        teamName:     String
        subject:      String
        typeName:     String
        meetingDate:  String
        weekday:      String
        "sent | received | reviewed | approved | returned | superseded"
        status:       String!
        statusLabel:  String!
        isOpen:       Boolean!
        sentAt:       String
        senderName:   String
        receivedAt:   String
        receiverName: String
        reviewedAt:   String
        reviewerName: String
        "وقت الاعتماد أو الإعادة."
        decidedAt:    String
        deciderName:  String
        "ملاحظات النادي حين أعاده."
        returnNote:   String
    }

    type TeamMinutes {
        "معرّف الإرسال."
        id:           ID!
        submission:   MinutesSubmission!
        document:     MinutesDocument!
        "ما أُرسل قبله وبعده من المحضر نفسه، الأحدث أولاً."
        others:       [MinutesSubmission!]!
        "أعاد الفريق فتح محضره بعد أن أرسل هذه النسخة."
        beingRevised: Boolean!
        permissions:  TeamMinutesPermissions!
    }

    type TeamMinutesPermissions {
        canReview:  Boolean!
        canApprove: Boolean!
        canReturn:  Boolean!
    }

    type TeamMinutesList {
        total:  Int!
        items:  [MinutesSubmission!]!
        "للفريق المختار، أو للفرق كلها."
        counts: TeamMinutesCounts!
        teams:  [TeamMinutesTeam!]!
    }

    type TeamMinutesCounts {
        total:    Int!
        open:     Int!
        unread:   Int!
        approved: Int!
        returned: Int!
    }

    type TeamMinutesTeam {
        id:    ID!
        name:  String!
        total: Int!
        open:  Int!
    }

    input TeamMinutesFilter {
        "open | sent | received | reviewed | approved | returned"
        status: String
        idTeam: ID
        search: String
        "تاريخ الاجتماع."
        from:   String
        to:     String
    }

`;
