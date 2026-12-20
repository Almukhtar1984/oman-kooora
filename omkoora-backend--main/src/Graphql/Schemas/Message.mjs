import {gql} from "apollo-server-express";

export const typeDefs = gql`

    extend type Query {
        message(id: ID): Message @auth(requires: user)
        allMessage(idClub: ID): [Message!] @auth(requires: user)
        
        allMessageClubSender(idClub: ID): [Message!] @auth(requires: user)
        allMessageClubReceiver(idClub: ID): [Message!] @auth(requires: user)

        allMessageTeamSender(idTeam: ID): [Message!] @auth(requires: user)
        allMessageTeamReceiver(idTeam: ID): [Message!] @auth(requires: user)
    }

    extend type Mutation {
        # sign: «الختم والتوقيع» من نافذة الإضافة نفسها (العميل، 2026-12-10) — الرمز
        # يُتحقَّق منه قبل أن يُكتب شيء، ويُوقَّع كل صفٍّ يُرسل.
        createMessage (content: contentMessage!, sign: SignOnSend): Message! @auth(requires: user)

        updateMessage (id: ID!, content: contentMessage!): statusUpdate @auth(requires: user)

        deleteMessage ( id: ID! ): statusDelete @auth(requires: user)

        # نظام المراسلات (العميل، 2026-12-08):
        # المسودة تُرسل — فيُعطى رقم المعاملة وتُكتب صفوف المستقبِلين ويُخبَرون.
        sendMessage ( id: ID!, sign: SignOnSend ): Message! @auth(requires: user)
        # حالة المعاملة يغيّرها المستقبِل: pending | action_required | completed | archived.
        setMessageStatus ( id: ID!, status: String! ): Message! @auth(requires: user)
        # والمُرسِل يؤرشف نسخته من صادره، أو يعيدها.
        archiveMessage ( id: ID!, archived: Boolean! ): Message! @auth(requires: user)
        # فتحها المستقبِل: تُعدّ مقروءة، وتخرج من «غير مقروءة» في «الطلبات».
        markMessageRead ( id: ID! ): statusUpdate @auth(requires: user)
        
        createComment (content: contentComment!): Comment! @auth(requires: user)

        updateComment (id: ID!, content: contentComment!): statusUpdate @auth(requires: user)

        deleteComment ( id: ID! ): statusDelete @auth(requires: user)
    }

    type Message {
        id:               ID
        
        subject:          String
        content:          String
        priority:         String
        logo:             String @privateFile
        attachment:       [Attachment]
        comment:       [Comment]

        club_sender:      Club
        club_receiver:    Club
        team_sender:      Team
        team_receiver:    Team

        # ── نظام المراسلات (العميل، 2026-12-08) ──
        # رقم المعاملة: واحدٌ للإرسال الواحد ولرُدوده. null للمسودة ولما سبق النظام.
        reference:          String
        # حالة المعاملة عند المستقبِل (لهذا المستدعي في رسالة «جميع الفرق»).
        status:             String
        # متى قرأها المستقبِل — null: لم تُقرأ.
        read_at:            Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        is_draft:           Boolean
        # فرق المسودة المختارة (للنادي حين يختار عدة فرق).
        draft_receivers:    [ID]
        # المُرسِل أرشف نسخته.
        sender_archived:    Boolean
        id_parent_message:  ID
        # اسم من كتبها من حساب النادي أو الفريق.
        sender_name:        String
        # المعاملة كلها: الرسالة ورُدودها مما يراه المستدعي، بترتيب الإرسال.
        thread:             [Message!]

        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    # رمز التوقيع والختم يُرسلان مع الرسالة — لا يُخزَّن الرمز ولا يُعاد.
    input SignOnSend {
        pin:        String!
        withStamp:  Boolean
    }

    input contentMessage {
        subject:          String
        content:          String
        priority:         String
        logo:             Upload
        attachment:       [Upload]

        id_club_sender:   ID
        id_team_sender:   ID
        id_team_receiver: ID
        id_club_receiver: ID
        # النادي يرسل الرسالة نفسها لعدة فرق: رسالةٌ لكل فريق.
        id_teams_receiver: [ID]
        # «حفظ كمسودة»: تُحفظ ولا تُرسل، ولا يراها المستقبِل.
        is_draft:          Boolean
        # الرد: يذهب إلى مُرسِل هذه الرسالة ويحمل رقم معاملتها.
        id_parent_message: ID
        # تعديل المسودة: مرفقاتٌ تُزال منها.
        remove_attachments: [ID]
        # معاملةٌ حُوِّل إليها قرار اجتماع (القسم 17 من وثيقة الاجتماعات).
        id_meeting_decision: ID
    }
    
    type Attachment {
        id:               ID
        content:          String @privateFile
        # اسم الملف كما رُفع — تعرضه المسودة والمعاينة.
        label:            String

        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    type Comment {
        id:               ID
        content:          String
        note:               String
        # مستندات التعليق (اجتماع 2026-11-16).
        attachment:       [Attachment]
        team:       Team
        club:      Club

        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    input contentComment {
        content:    String
        note:       String
        attachment: [Upload]
        id_message: ID
        id_team:    ID
        id_club:    ID
    }
`;
