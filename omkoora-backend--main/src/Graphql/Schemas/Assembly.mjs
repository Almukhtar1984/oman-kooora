import {gql} from "apollo-server-express";

export const typeDefs = gql`

    extend type Query {
        # عضوية الجمعية العمومية بأرقامها المدنية وهواتفها وملفات بطاقاتها: بحساب فقط
        # (كانت عامّة — 2026-12-08)، والمحلِّل يحصرها في نادي المستدعي أو فريقه.
        # تطبيق الطباعة يصلها بتوكن الطباعة (openPrint).
        assembly(id: ID): Assembly @auth(requires: user)
        # الأعضاء الحاليون؛ وformer: true للسابقين وحدهم — من انتقل منه انتقالاً دائماً (2026-12-27).
        allAssemblyClub(idClub: ID, former: Boolean): [Assembly!] @auth(requires: user)
        # withClubMembers: also include the club's membership records for the
        # team's players / staff / members (matched by civil ID).
        allAssemblyTeam(idTeam: ID, withClubMembers: Boolean): [Assembly!] @auth(requires: user)
        # «إضافة عضو موجود»: البحث في جمعية نادي المستدعي بالاسم أو الرقم المدني أو رقم العضوية.
        searchClubMembers(query: String!): [Assembly!] @auth(requires: user)
        # ما يطلبه النادي من مرفقات عند «تسجيل عضو جديد» (نادي المستدعي؛ والسوبر أدمن يسمّي النادي).
        memberAttachmentRequirements(idClub: ID): [String!]! @auth(requires: user)
    }

    extend type Mutation {
        createAssembly(content: contentAssembly!): Assembly! @auth(requires: user)

        # «تسجيل عضو جديد» من حساب الفريق: يدخل العضوية بانتظار اعتماد النادي
        # ورسوم العضوية السنوية، ثم يختار الفريق تصنيفه من بطاقته.
        registerMember(content: contentAssembly!): Assembly! @auth(requires: user)

        updateAssembly (id: ID!, content: contentAssembly!): statusUpdate @auth(requires: user)

        # حذف مرفقٍ من «المرفقات الأخرى» لعضو — المكرّر أو الخاطئ — ما لم يُعتمد طلبه نهائياً.
        deleteMemberAttachment(id: ID!): statusDelete @auth(requires: user)
        # صورة البطاقة المدنية القديمة (nationalID | nationalIDBack) تُحذف من سجلّ العضو —
        # لم تعد تُطلب (العميل، 2026-12-06)، وبقيت في طلباتٍ قديمة بلا زرّ حذف (2026-12-10).
        removeMemberDocument(idAssembly: ID!, field: String!): statusDelete @auth(requires: user)

        deleteAssembly ( id: ID! ): statusDelete @auth(requires: user)

        # Bulk-add the club's existing players, technical staff and board members
        # to the general assembly (same as adding each via "إضافة عضو موجود",
        # done in one shot). Skips anyone already in the assembly by card number.
        addClubPeopleToAssembly(idClub: ID!): AddAssemblyBulkResult @auth(requires: user)

        # عضو الجمعية العمومية بلا فريق يُضمّ إلى فريق من فرق ناديه (النادي أو السوبر أدمن).
        attachMemberToTeam(idAssembly: ID!, idTeam: ID!): statusUpdate @auth(requires: user)

        # النادي يكتب ما يطلبه من مرفقات عند «تسجيل عضو جديد» — خمسة بنود على الأكثر.
        setMemberAttachmentRequirements(items: [String!]!, idClub: ID): [String!] @auth(requires: user)
    }

    type AssemblyAffiliation {
        role:       String   # player | technical | member
        status:     String
        position:   String   # player_center for players, occupation otherwise
        team:       Team
    }

    type AddAssemblyBulkResult {
        added:   Int
        skipped: Int
        total:   Int
        # بلا رقمٍ مدني: لا يُضافون حتى يُكتب رقمهم.
        withoutCard: Int
    }

    type Assembly {
        id:                 ID
        personal_picture:   String
        first_name:         String
        second_name:        String
        third_name:         String
        tribe:              String
        # البيانات الشخصية: null للمتصفّح المجهول (Directives/Pii.mjs).
        date_birth:         Date @date(format: "yyyy-MM-dd") @pii
        card_number:        String @pii
        membership_number:  String
        phone:              String @pii
        type:               String
        # اعتماد النادي: waiting_club | accepted | rejected — وفارغ لعضوٍ قديم معتمد.
        status:             String

        club:               Club
        team:               Team
        # Teams this person is registered in (matched by card_number).
        affiliations:       [AssemblyAffiliation!]

        nationalID:         String @privateFile @pii
        nationalIDBack:     String @privateFile @pii
        # «استمارة طلب العضوية، وإذا كان أقل من 18 تعهد ولي الأمر» (العميل، 2026-11-19).
        membership_form:    String @privateFile @pii
        guardian_form:      String @privateFile @pii

        membership_date:    Date @date(format: "yyyy-MM-dd")
        gender:             Gander
        subscription_date:  Date @date(format: "yyyy-MM-dd")
        # العضو السابق: يوم اعتماد انتقاله الدائم، والنادي الذي انتقل إليه (2026-12-27).
        left_at:            Date @date(format: "yyyy-MM-dd")
        leftToClubName:     String

        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    input contentAssembly {
        personal_picture:   Upload
        oldPersonalPicture: String
        first_name:         String
        second_name:        String
        third_name:         String
        tribe:              String
        date_birth:         String
        card_number:        String
        membership_number:  String
        phone:              String
        type:               String

        nationalID:         Upload
        nationalIDBack:     Upload
        oldNationalID:      String
        oldNationalIDBack:  String
        # استمارة طلب العضوية (لكل عضو)، وتعهد ولي الأمر (لمن هو دون 18)، ومرفقات أخرى.
        membership_form:    Upload
        guardian_form:      Upload
        attachments:        [Upload]
        # اسم كل مرفق بترتيبه: بند النادي الذي أُرفق له، أو ما كتبه الفريق.
        attachment_labels:  [String]

        membership_date:    String
        gender:             Gander
        subscription_date:  String

        id_club:            ID
        id_team:            ID
    }
`;
