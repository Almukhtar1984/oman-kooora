import {gql} from "apollo-server-express";

// «المدفوعات والمطالبات المالية» في لوحة الفريق (2026-12-27): الفريق يطالب أعضاءه وداعميه،
// ولكل دافعٍ رابطٌ عام فريد، والمال إلى حساب الفريق في Paymob مباشرة (شرط العميل 2026-12-24) — حين يُفعَّل
// «ربط حسابات الفرق» (2026-12-29).
export const typeDefs = gql`

    extend type Query {
        # حساب الفريق (دور ٣، فريقه هو): مطالباته ودافعوها وتقدّمها.
        teamCollections: TeamCollections! @auth(requires: user)
        # من يُختار دافعاً: أعضاء الفريق ولاعبوه وجهازه الفني — الاسم وحده.
        collectionCandidates: [CollectionCandidate!]! @auth(requires: user)

        # الصفحة العامة (omkooora.com/pay/<الرابط>) — بلا تسجيل دخول: الرابط هو الإذن.
        publicCollection(token: String!): PublicCollection
    }

    extend type Mutation {
        createTeamCollection(content: teamCollectionInput!): TeamCollection! @auth(requires: user)
        addCollectionPayers(id: ID!, payers: [collectionPayerInput!]!): TeamCollection! @auth(requires: user)
        # الإلغاء يعطّل روابطها كلها. وما دُفع يبقى في السجلّ.
        cancelTeamCollection(id: ID!): statusUpdate @auth(requires: user)

        # الصفحة العامة: يفتح صفحة Paymob بحساب الفريق. المبلغ من المطالبة، والمفتوح يختاره الداعم.
        startCollectionPayment(token: String!, amount: Float, name: String): CollectionPaymentStart!
        # صفحة النتيجة: دفعةٌ معلّقة يُسأل عنها Paymob مرةً، ثم يُعاد الحال.
        refreshCollectionPayment(token: String!): PublicCollection
    }

    type TeamCollections {
        # للفريق حسابٌ مفعّل في Paymob، و«ربط حسابات الفرق» مفعّل؟ وإلا لا مطالبة جديدة.
        account_ready: Boolean!
        # test | live — للمفعّل.
        account_mode:  String
        # «ربط حسابات الفرق» مفعّلٌ (2026-12-29)؟ مطفأً: الخدمة لم تُفعَّل بعد.
        linking_enabled: Boolean!
        # رأس الفريق يربط الحساب حين يكون الربط مفعّلاً؛ غيره يُطلب منه.
        can_link:      Boolean!
        collections:   [TeamCollection!]!
        # مالٌ يحتاج نظر الفريق: دفعة ثانية، أو بعد الإلغاء، أو مسترجعة… (الأحدث أولاً)
        attention:     [CollectionAttention!]!
    }

    type CollectionAttention {
        id:               ID!
        reason:           String!
        reason_label:     String!
        amount:           Float!
        gateway_txn_id:   String
        payer_name:       String
        collection_title: String
        at:               Date @date(format: "yyyy-MM-dd HH:mm")
        test:             Boolean!
    }

    type TeamCollection {
        id:            ID!
        title:         String!
        # subscriptions | contributions | support | other
        reason:        String!
        reason_label:  String!
        note:          String
        amount:        Float
        open_amount:   Boolean!
        due_date:      String
        # open | cancelled
        status:        String!
        # الرابط العام المفتوح لأي داعم، إن فُتح.
        public_url:    String
        public_whatsapp_url: String
        createdAt:     Date @date(format: "yyyy-MM-dd HH:mm")
        payer_count:   Int!
        paid_count:    Int!
        unpaid_count:  Int!
        # دفعاتٌ تجريبية بلا مال — لا تدخل المجموع.
        test_count:    Int!
        paid_total:    Float!
        expected_total: Float
        remaining_total: Float
        payers:        [CollectionPayer!]!
    }

    type CollectionPayer {
        id:             ID!
        # member | guest | public
        kind:           String!
        name:           String!
        # لغير المسجّل وحده، كما كتبه الفريق — لا يظهر في الصفحة العامة.
        phone:          String
        amount:         Float
        # unpaid | paid | reversed. وpaid مع test: تجريبية بلا مال، لا تُحسب.
        status:         String!
        paid_amount:    Float
        paid_at:        Date @date(format: "yyyy-MM-dd HH:mm")
        receipt_no:     String
        gateway_txn_id: String
        test:           Boolean!
        link:           String!
        whatsapp_url:   String!
    }

    type CollectionCandidate {
        id_person: ID!
        name:      String!
        # عضو | لاعب | جهاز فني
        role:      String!
    }

    type PublicCollection {
        # personal: رابط دافعٍ باسمه. open: الرابط المفتوح لأي داعم.
        kind:         String!
        team_name:    String
        title:        String!
        reason:       String!
        note:         String
        amount:       Float
        open_amount:  Boolean!
        due_date:     String
        # open | cancelled
        status:       String!
        # اسم صاحب الرابط نفسه — ولا أحد غيره.
        payer_name:   String
        paid:         Boolean!
        # دفعةٌ بدأت ولم يصل إشعارها بعد.
        pending:      Boolean!
        payable:      Boolean!
        test:         Boolean!
        # دفعته السابقة كانت تجريبية بلا مال: يدفع الآن حقاً.
        previous_test: Boolean!
        # دفعته السابقة استُرجعت.
        reversed:     Boolean!
        receipt:      CollectionReceipt
    }

    type CollectionReceipt {
        receipt_no:     String
        payer_name:     String
        amount:         Float
        paid_at:        Date @date(format: "yyyy-MM-dd HH:mm")
        team_name:      String
        title:          String
        gateway_txn_id: String
        test:           Boolean!
    }

    type CollectionPaymentStart {
        id:           ID!
        # رابط الدافع — إليه تعود صفحة Paymob.
        token:        String!
        checkout_url: String!
    }

    input collectionPayerInput {
        # عضوٌ مسجّل في الفريق — اسمه من سجلّه.
        id_person: ID
        # أو شخصٌ غير مسجّل.
        name:      String
        phone:     String
    }

    input teamCollectionInput {
        title:       String!
        reason:      String!
        note:        String
        amount:      Float
        # مبلغٌ يختاره الداعم — للدعم وحده.
        open_amount: Boolean
        due_date:    String
        # رابطٌ عام مفتوح لأي داعم.
        public_link: Boolean
        payers:      [collectionPayerInput!]
    }
`;
