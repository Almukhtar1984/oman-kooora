import {gql} from "apollo-server-express";

export const typeDefs = gql`

    extend type Query {
        player(id: ID): Player # عامّ: تصفّح تطبيق الجوال — البيانات الشخصية @pii
        playerAccepted(id: ID): Player @auth(requires: user)
        allPlayers(idTeam: ID): [Player!] # عامّ: تصفّح تطبيق الجوال — البيانات الشخصية @pii
        allPlayersAccpted(idTeam: ID): [Player!] @auth(requires: user)
        allPlayersClub(idClub: ID): [Player!] # عامّ: تصفّح تطبيق الجوال — البيانات الشخصية @pii
        # قوائم الطباعة حسب الفئة: تطبيق الطباعة وحده يطلبها، بتوكن الطباعة.
        allPlayersByClass(idTeam: ID, className: String): [Player!] @auth(requires: user)
        allPlayersByClassAccpted(idTeam: ID, className: String): [Player!] @auth(requires: user)
        allPlayersClubByClass(idClub: ID, className: String): [Player!] @auth(requires: user)
        # Public (mobile app): paginated accepted-players list, page size capped server-side.
        allPlayersAcceptedExternal(limit: Int, offset: Int): PlayerPage!
        allPlayersClubTransferred(idClub: ID): [Player!] @auth(requires: user)
        allPlayersClubLoaned(idClub: ID): [Player!] @auth(requires: user)
        # Detailed player stats. "Must be logged in" — but a portal token (the
        # mobile app member) counts too, so it is NOT @auth(requires: user)
        # (which rejects portal tokens). The resolver enforces the login gate.
        statPlayer(id: ID!): StatPlayer
    }

    extend type Mutation {
        createPlayer(content: contentPlayer!): Player! # عامّ: نموذج التسجيل في الموقع (بلا توكن)
        createListPlayer(content: [contentPlayer!]): [Player!] @auth(requires: user)

        updatePlayer (id: ID!, idPerson: ID!, content: contentPlayer!): statusUpdate @auth(requires: user)

        changeStatusPlayer (id: ID!, status: String!, note: String): statusUpdate @auth(requires: user)

        changeStatusPlayersBulk (ids: [ID!]!, status: String!, note: String): bulkStatusResult @auth(requires: user)

        deletePlayer ( id: ID! ): statusDelete @auth(requires: user)

        addAttachmentPlayer (idPlayer: ID!, attachments: [Upload!]): [AttachmentPlayer] @auth(requires: user)
        updateAttachmentPlayer (idPlayer: ID!, attachments: [Upload!]): [AttachmentPlayer] @auth(requires: user)
        deleteAttachmentPlayer ( id: ID! ): statusDelete @auth(requires: user)
        # كانت تُنفَّذ بلا حساب: أيّ متصفّح يحوّل لاعباً إلى جهاز فني (2026-12-08).
        convertPlayerToTechnical(idPlayer: ID!,classification: String!,membership_date: String!,membership_date_end: String!): TechnicalApparatus! @auth(requires: user)

        convertTechnicalToPlayer(idTechnical: ID!,activity: String!, player_center: String!, class: String! ): Player! @auth(requires: user)
        # ضمّ لاعب بلا فريق إلى أحد فرق النادي — للنادي صاحب الفريق فقط.
        associatePlayer(id_player: ID!, id_team: ID!): statusUpdate @auth(requires: user)
    }   

    type Player {
        id:             ID
        activity:       String
        player_center:  String
        number:         String   # رقم القميص
        job:            String
        # صور البطاقة وموافقة ولي الأمر ومرفقات اللاعب: null للمتصفّح المجهول (Directives/Pii.mjs).
        nationalID:     String @privateFile @pii
        nationalIDBack: String @privateFile @pii
        
        parentApproval: String @privateFile @pii

        status:         String
        note:           String
        class:          String
        type:           String
        person:         Person
        team:           Team 
        club:           Club
        transfer:       [Transfer]
        lastTransfer:   Transfer
        lastLoan:       Transfer
        latestLoan:     Transfer
        attachmentsPlayer: [AttachmentPlayer] @pii

        # Computed counts for the mobile app (no extra tables).
        transfers_count:     Int
        loans_count:         Int
        competitions_count:  Int

        createdAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
        deletedAt:  Date  @date(format: "yyyy-MM-dd HH:mm:ss")
    }

    input contentPlayer {
        activity:       String
        player_center:  String
        number:         String
        job:            String
        nationalID:     Upload
        nationalIDBack: Upload
        type:           String  
        parentApproval: Upload

        class:          String
        
        person:         contentPerson
        id_team:            ID
        # The club the public registration form showed; checked against the
        # team's club, never stored (team names repeat across clubs).
        id_club:            ID
    }

    type AttachmentPlayer {
        id:            ID
        content:       String @privateFile
        player:         Player
    }
    
    type PlayerPage {
        players: [Player!]!
        totalCount: Int!
    }
    type StatPlayer {
        team: Team
        Goal: Int
        Person: Person 
        Participation: [ParticipatingPlayers]
        Sanctions: [Sanction]
        participatingPlayerMatchCount: Int
    }
`;
