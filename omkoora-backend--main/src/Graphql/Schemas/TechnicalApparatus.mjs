import {gql} from "apollo-server-express";

export const typeDefs = gql`

    extend type Query {
        technicalApparatus(id: ID): TechnicalApparatus @auth(requires: user)
        allTechnicalApparatus(idTeam: ID): [TechnicalApparatus!] # عامّ: تصفّح تطبيق الجوال — البيانات الشخصية @pii
        allTechnicalApparatusClub(idClub: ID): [TechnicalApparatus!] @auth(requires: user)
    }

    extend type Mutation {
        createTechnicalApparatus(content: contentTechnicalApparatus!): TechnicalApparatus! # عامّ: نموذج التسجيل في الموقع (بلا توكن)

        updateTechnicalApparatus (id: ID!, idPerson: ID!, content: contentTechnicalApparatus!): statusUpdate @auth(requires: user)
        
        changeStatusTechnicalApparatus (id: ID!, status: String!, note: String): statusUpdate @auth(requires: user)

        changeStatusTechnicalApparatusBulk (ids: [ID!]!, status: String!, note: String): bulkStatusResult @auth(requires: user)

        # Assign one classification (الصفة/الدور) to many technical-staff rows at once.
        changeClassificationTechnicalApparatusBulk (ids: [ID!]!, classification: String!): bulkStatusResult @auth(requires: user)

        deleteTechnicalApparatus ( id: ID! ): statusDelete @auth(requires: user)

        addAttachmentTechnical (idTechnical: ID!, attachments: [Upload!]): [AttachmentTechnical] @auth(requires: user)
        deleteAttachmentTechnical ( id: ID! ): statusDelete @auth(requires: user)
    }

    type TechnicalApparatus {
        id:                     ID
        occupation:             String
        classification:         String
        membership_date:        Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        membership_date_end:    Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        paid:               Boolean
        # شهادة الخبرة والمرفقات ملفات شخصية: null للمتصفّح المجهول (Directives/Pii.mjs).
        testimony_experience:   String @privateFile @pii
        status:         String
        note:         String
        person:              Person
        team:               Team
        attachmentsTechnical: [AttachmentTechnical] @pii

        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    type AttachmentTechnical {
        id:            ID
        content:       String @privateFile
    }

    input contentTechnicalApparatus {
        id:                     ID
        occupation:             String
        classification:         String
        membership_date:        String
        membership_date_end:    String
        paid:               Boolean
        testimony_experience:   Upload
        person:             contentPerson
        id_team:            ID
    }
`;
