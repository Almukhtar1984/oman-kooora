import {gql} from "apollo-server-express";

// العضوية الموحّدة: كل أعضاء النادي في قائمة واحدة، لكل عضو تصنيفه وحالته،
// مع بحث بالاسم أو الرقم المدني أو رقم العضوية.
export const typeDefs = gql`

    extend type Query {
        # sort: number | name | joined | registered — وdirection: asc | desc.
        # status: accepted | waiting | rejected | suspended.
        # subscription (حالة الاشتراك في سجلّ العضوية): active | expired | none.
        clubMembership(
            kind:         String
            status:       String
            subscription: String
            search:       String
            sort:         String
            direction:    String
            page:         Int
            limit:        Int
        ): MembershipPage @auth(requires: user)

        # القائمة نفسها كاملةً، لتصديرها إلى Excel.
        clubMembershipExport(
            kind:         String
            status:       String
            subscription: String
            search:       String
            sort:         String
            direction:    String
        ): [MembershipRow!]! @auth(requires: user)

        # رقم العضوية التالي في النادي: آخر رقمٍ أُعطي، والذي يأخذه العضو التالي.
        membershipCounter: MembershipCounter @auth(requires: user)
    }

    extend type Mutation {
        # يرفع «الرقم التالي» ليتبع دفتر النادي الورقي — يُرفع ولا يُنزَل.
        raiseMembershipCounter(next: Int!): MembershipCounter @auth(requires: user)
    }

    type MembershipCounter {
        last: Int
        next: Int
    }

    type MembershipPage {
        total:  Int
        # معتمدون في الفرق وليسوا في سجلّ عضوية النادي، فلا رقم عضوية لهم: من له رقم
        # مدني يُضاف بضغطة، ومن لا رقم مدني له يُكمَّل رقمه أولاً.
        unregistered: Int
        unregisteredWithoutCard: Int
        page:   Int
        limit:  Int
        counts: [MembershipCount!]!
        rows:   [MembershipRow!]!
    }

    type MembershipCount {
        kind:  String
        label: String
        count: Int
    }

    type MembershipRow {
        id:                 ID
        kind:               String
        label:              String
        status:             String
        full_name:          String
        card_number:        String
        phone:              String
        personal_picture:   String @imgUrl
        membership_number:  String
        membership_date:    String
        subscription_date:  String
        # active | expired | none — وفارغ لمن ليس في سجلّ العضوية.
        subscription:       String
        registered:         Boolean
        type:               String
        date_birth:         String
        team_id:            ID
        team_name:          String
        # «عضويته غير مكتملة» لمن انتقل إلى النادي انتقالاً دائماً (2026-12-27):
        # no_card | missing | pending | rejected — وفارغ لمن عضويته مكتملة أو لم ينتقل.
        transfer_gap:       String
        # الانتقال الذي جاء به — لزرّ «فتح طلب عضوية» (openTransferMembership).
        transfer_in:        ID
        createdAt:          String
    }
`;
