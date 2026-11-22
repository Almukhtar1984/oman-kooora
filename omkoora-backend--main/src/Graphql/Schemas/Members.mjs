import {gql} from "apollo-server-express";

export const typeDefs = gql`

    extend type Query {
        # عضو واحد بمعرّفه: للوحات وتطبيق الطباعة (بتوكن الطباعة) — لا متصفّح مجهول.
        member(id: ID): Member @auth(requires: user)
        # قائمة فريقٍ عامّة لتصفّح تطبيق الجوال؛ البيانات الشخصية فيها @pii.
        allMembers(idTeam: ID): [Member!] # عامّ: تصفّح تطبيق الجوال — البيانات الشخصية @pii
        allMembersHasAccount(idTeam: ID): [Member!] @auth(requires: user)
        allMembersClub(idClub: ID): [Member!] @auth(requires: user)
    }

    extend type Mutation {
        createMember(content: contentMember!): Member! # عامّ: نموذج التسجيل في الموقع (بلا توكن)
        
        createAdminMember(content: contentAdminMember!): Member! @auth(requires: user)

        updateAdminMember(id: ID!, idPerson: ID!, content: contentAdminMember!): statusUpdate @auth(requires: user)

        updateMember (id: ID!, idPerson: ID!, content: contentMember!): statusUpdate @auth(requires: user)

        changeStatusMember (id: ID!, status: String!, note: String): statusUpdate @auth(requires: user)

        changeStatusMembersBulk (ids: [ID!]!, status: String!, note: String): bulkStatusResult @auth(requires: user)

        deleteMember ( id: ID! ): statusDelete @auth(requires: user)

        changeMemberClassification(
            id: ID!,
            fromType: String!,
            toType: String!,
            classification: String,
            occupation: String,
            job: String,
            activity: String,
            player_center: String,
            class: String,
            membership_date: String,
            membership_date_end: String
        ): Member @auth(requires: user)

        # المنصب (مجلس الإدارة) أو الصفة (الجهاز الفني) لمن صُنّف قبل أن تُطلب
        # التفاصيل. الفريق يحدّده ما دام غير محدد، والنادي متى شاء.
        setMemberRole(id: ID!, type: String!, classification: String!): statusUpdate @auth(requires: user)
    }

    type Member {
        id:                 ID
        occupation:         String
        classification:     String
        status:             String
        note:               String
        membership_date:    Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        membership_date_end:    Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        paid:               Boolean
        person:             Person
        team:               Team
        
        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    input contentMember {
        occupation:         String
        classification:     String
        membership_date:    String
        membership_date_end:    String
        paid:               Boolean
        
        person:             contentPerson
        id_team:            ID
    }

    input contentAdminMember {
        occupation:         String
        classification:     String
        membership_date:    String
        membership_date_end:    String
        
        user:               contentUserAdminMember
        id_team:            ID
    }


    input contentUserAdminMember {
        person:         contentPerson
        email:          String
        password:       String
        role:           String
        activation:     String
        email_verify:   String
    }
    
`;
