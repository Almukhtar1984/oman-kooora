import {gql} from "apollo-server-express";

export const typeDefs = gql`

    extend type Query {
        user(id: ID): User @auth(requires: user)
        allUser: [User!] @auth(requires: user)
        
        person(cardNumber: String): Person @auth(requires: user)
        # Search persons by name (any part) or civil id — for adding an existing
        # player / staff / board member to the general assembly.
        searchPersons(query: String!): [Person!] @auth(requires: user)
        personExternal(cardNumber: String, phone: String): Person
        currentUser: User! @auth(requires: user)
        refreshToken: AuthUser
        # Short-lived access token for the token-less print app. The caller must
        # already be authenticated; the print tab carries this token in its URL.
        printToken: String! @auth(requires: user)
    }

    extend type Mutation {
        authenticateUser(content: loginInfo): AuthUser!

        createUser(content: contentUser!): User! @auth(requires: user)

        addPersonImage (id: ID, image: Upload): Image @auth(requires: user)
        deletePerson(id: ID!): statusDelete @auth(requires: user)

        updateUser (id: ID!, content: contentUser!): statusUpdate @auth(requires: user)

        updateAnyUser (id: ID!, content: contentAnyUser!): statusUpdate @auth(requires: user)

        deleteUser ( id: ID! ): statusDelete @auth(requires: user)

        emailVerification(token: String): statusUpdate!
        resendVerificationEmail(email: String): statusUpdate!

        forgetPassword(email: String): statusUpdate!
        changePassword(content: contentChangePassword): statusUpdate!
        # Change the logged-in account's own password (verifies the current one).
        updatePassword(oldPassword: String!, newPassword: String!): statusUpdate! @auth(requires: user)

        activeUser (id: ID!, activation: Boolean): statusUpdate! @auth(requires: user)
        logOut: statusDelete

        # Store the logged-in user's FCM device token for push notifications.
        saveFcmToken(token: String!, platform: String!): statusUpdate @auth(requires: user)

        resetTeamPassword(idTeam: ID!): ResetTeamPasswordPayload!
    }

    type AuthUser {
        token: String!
        user:  User
    }

    type ResetTeamPasswordPayload {
        email:    String!
        password: String!
    }

    input loginInfo {
        email:      String!
        password:   String!
    }

    type Image {
        url: String @imgUrl
    }
    
    type Person {
        id:                 ID
        personal_picture:   String #@imgUrl
        # البيانات الشخصية: null للمتصفّح المجهول (Directives/Pii.mjs).
        card_image:         String @privateFile @pii   # portal: member-uploaded card photo (filename; app builds the URL)
        first_name:         String
        second_name:        String
        third_name:         String
        tribe:              String
        phone:              String @pii
        card_number:        String @pii
        date_birth:         String @pii

        clubManagement:     ClubManagement
        team:           Team
        user:           User

        member:     Member
        player:     Player
        technicalApparatus:    TechnicalApparatus

        createdAt:  Date  @date(format: "dd/MM/yyyy HH:mm:ss")
        updatedAt:  Date  @date(format: "dd/MM/yyyy HH:mm:ss")
        deletedAt:  Date  @date(format: "dd/MM/yyyy HH:mm:ss")
    }

    type User {
        id:       ID
        person:   Person
        permission: Permission

        email:          String @pii
        # تجزئة كلمة المرور لا تخرج من الخادم لأحد.
        password:       String @pii(never: true)
        role:           String
        activation:     String
        email_verify:   String
        
        createdAt:  Date  @date(format: "dd/MM/yyyy HH:mm:ss")
        updatedAt:  Date  @date(format: "dd/MM/yyyy HH:mm:ss")
        deletedAt:  Date  @date(format: "dd/MM/yyyy HH:mm:ss")
    }

    input contentPerson {
        first_name:         String
        second_name:        String
        third_name:         String
        tribe:              String
        phone:              String
        card_number:        String
        date_birth:         String
    }

    input contentUser {
#        person:         contentPerson
        id_person:      String

        email:          String
        password:       String
        role:           String
        activation:     String
        email_verify:   String
    }
    
    input contentAnyUser {
        name:           String
        phone:          String
        email:          String
        newPassword:    String

        id_street:      [ID]
        id_service:     ID
    }

    input contentUpdateMyProfile {
        name:               String
        phone:              String
        email:              String

        password:           String
        newPassword:        String
    }

    input contentChangePassword {
        token:              String!
        password:           String!
        confirmPassword:    String!
    }
`;
