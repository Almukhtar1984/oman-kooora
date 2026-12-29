import {gql} from "apollo-server-express";

// أرصدة الأندية من الدفع الإلكتروني (2026-12-25، وضُبطت 2026-12-29): ما تحصّل لكل نادٍ من رسومه في حساب
// المنصة، وما حُوّل إليه، والمتبقي له. للأندية وحدها: تحصيلات الفرق إلى حساب الفريق. الحساب في Helpers/clubLedger.mjs.
export const typeDefs = gql`

    extend type Query {
        # السوبر أدمن: كل نادٍ له دفعٌ إلكتروني أو تحويل. mode: live (الافتراضي) أو test.
        clubBalances(mode: String): ClubBalances! @auth(requires: user)
        # كشف حساب نادٍ: مدفوعاته الإلكترونية وتحويلاته. السوبر أدمن لأي نادٍ، وحساب النادي لناديه وحده.
        clubStatement(id_club: ID, mode: String): ClubStatement! @auth(requires: user)
    }

    extend type Mutation {
        # السوبر أدمن: تحويلٌ تم إلى نادٍ. لا يُسجَّل أكبر من المتبقي له.
        addClubPayout(content: clubPayoutInput!): statusUpdate @auth(requires: user)
        # تحويلٌ سُجّل خطأً: يُلغى بسببه ويبقى في السجلّ، ويعود مبلغه إلى الرصيد.
        cancelClubPayout(id: ID!, reason: String!): statusUpdate @auth(requires: user)
    }

    type ClubBalances {
        mode:   String!
        totals: ClubLedger!
        clubs:  [ClubBalance!]!
    }

    # المبالغ بالريال.
    type ClubLedger {
        # ما دُفع إلى حساب المنصة لمطالبات النادي واحتُسب له (لا ما دُفع إلى حساب النادي نفسه).
        collected:       Float!
        payments:        Int!
        transferred:     Float!
        # ما خُصم مع التحويلات: عمولة البوابة أو رسوم البنك.
        fees:            Float!
        # المتبقي للنادي: المحصّل ناقص المحوَّل والمخصوم.
        balance:         Float!
        # معاملاتٌ مدفوعة عليها علامة تحتاج نظراً.
        review:          Int!
        last_payment_at: Date @date(format: "yyyy-MM-dd HH:mm")
        last_payout_at:  String
    }

    type ClubBalance {
        id_club:   ID!
        club_name: String
        ledger:    ClubLedger!
    }

    type ClubStatement {
        id_club:   ID!
        club_name: String
        mode:      String!
        # هل للنادي معاملاتٌ أو تحويلاتٌ تجريبية؟ به يظهر مفتاح «التجريبي» في كشفه.
        has_test:  Boolean!
        ledger:    ClubLedger!
        payments:  [StatementPayment!]!
        payouts:   [ClubPayout!]!
    }

    type StatementPayment {
        id:              ID!
        paid_at:         Date @date(format: "yyyy-MM-dd HH:mm")
        amount:          Float!
        team_name:       String
        # «غرامة»، «رسوم إعارة لاعب»…
        label:           String
        note:            String
        gateway_txn_id:  String
        # حال المطالبة التي سدّدتها: submitted بانتظار اعتماد النادي، accepted معتمدة.
        claim_status:    String
        # هل دخلت الرصيد؟
        counted:         Boolean!
        attention:       String
        attention_label: String
    }

    type ClubPayout {
        id:             ID!
        amount:         Float!
        fees:           Float!
        transferred_at: String!
        bank_reference: String
        note:           String
        attachment:     String @privateFile
        # recorded | cancelled
        status:         String!
        cancel_reason:  String
        cancelled_at:   Date @date(format: "yyyy-MM-dd HH:mm")
        created_by:     String
        createdAt:      Date @date(format: "yyyy-MM-dd HH:mm")
    }

    input clubPayoutInput {
        id_club:        ID!
        # live (الافتراضي) أو test.
        mode:           String
        amount:         Float!
        fees:           Float
        # yyyy-MM-dd، لا بعد اليوم.
        transferred_at: String!
        bank_reference: String
        note:           String
        # صورة الحوالة أو PDF.
        attachment:     Upload
    }
`;
