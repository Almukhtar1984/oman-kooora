import {gql} from "apollo-server-express";

export const typeDefs = gql`

    extend type Query {
        team(id: ID): Team   # public: team detail page (mobile app browsing)
        allTeam(idClub: ID): [Team!] # عامّ: الموقع (بلا توكن) والجوال
        allTeams: [Team!] # عامّ: الجوال وتطبيق المسابقات
        statisticsTeam(idTeam: ID): StatisticsTeam @auth(requires: user)
        statisticsClub(idClub: ID): StatisticsClub @auth(requires: user)
    }

    extend type Mutation {
        createTeam(content: contentTeam!): Team! @auth(requires: user)

        # Atomic team+manager creation. Use this from the club "add team" form
        # so a failure on the manager side rolls the team back too, avoiding
        # the duplicate-team-per-retry problem of the two-mutation flow.
        createTeamWithAdmin(team: contentTeam!, manager: contentTeamManager!): Team!

        updateTeam (id: ID!, content: contentTeam!): statusUpdate @auth(requires: user)

        deleteTeam ( id: ID! ): statusDelete @auth(requires: user)
    }

    input contentTeamManager {
        email:               String!
        password:            String!
        occupation:          String
        classification:      String
        membership_date:     String
        membership_date_end: String
        person:              contentPerson!
    }

    type Team {
        id:             ID
        name:           String
        category:       Int
        enableAddPlayer: Boolean

        logo:           String @imgUrl
        phone:          String
        manager_name:   String
        # اسم رئيس الفريق للعرض: أوّل اسم إنسان — صاحب حساب «رئيس»، ثم عضو «رئيس» بلا حساب، ثم
        # الحساب الأساسي، ثم manager_name (Helpers/teamPresident.mjs).
        president_name: String
        # مصدر الاسم: admin (صاحب حساب الرأس نفسه) | account (حسابٌ آخر في الفريق) | member (عضو بلا
        # حساب) | manager_name — كي لا تنسب اللوحة بريد الحساب إلى غير صاحبه.
        president_source: String
        activities:     String
        account_status: Boolean
        code:           String
        # مدة التسجيل (YYYY-MM-DD). بعد آخر يوم يتوقف الحساب حتى يجدّده النادي.
        registration_start: String
        registration_end:   String

        club:           Club
        admin:          User
        descreption:    String
        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    input contentTeam {
        name:           String
        category:       Int
        enableAddPlayer: Boolean
        
        logo:           Upload
        phone:          String
        manager_name:   String
        activities:     String
        account_status: Boolean
        code:           String
        id_club:        ID
        registration_start: String
        registration_end:   String
    }

    type StatisticsTeam {
        numberPlayers:      Int
        numberPlayersWaiting:      Int
        numberPlayersRejected:      Int
        numberPlayersAccepted:      Int
        numberTechnicales:  Int
        numberMembers:      Int
        numberStadiums:     Int
    }

    type StatisticsClub {
        numberTeams:      Int
        numberPlayers:      Int
        numberPlayersWaiting:      Int
        numberPlayersRejected:      Int
        numberPlayersAccepted:      Int
        numberTechnicales:  Int
        numberMembers:      Int
        numberStadiums:     Int
    }
`;
