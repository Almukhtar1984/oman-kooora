import {gql} from "apollo-server-express";

// حساب Paymob لكل جهة (2026-12-27): النادي والفريق يربط كلٌّ حسابه التاجر بنفسه، والمال
// يذهب إليه مباشرة. والمفاتيح تُكتب ولا تُقرأ — لا للجهة ولا للسوبر أدمن: يعود «محفوظ»
// وتاريخ آخر تعديل فقط.
export const typeDefs = gql`

    extend type Query {
        # مدير النادي (الحساب الرئيسي) أو رئيس الفريق: حساب جهته في الوضعين.
        myPaymentAccount: EntityPayment! @auth(requires: user)
        # السوبر أدمن: كل حسابات الجهات المربوطة.
        entityPaymentAccounts: [EntityPaymentAccountRow!]! @auth(requires: user)
    }

    extend type Mutation {
        # حفظ مفاتيح أحد الوضعين. ما لا يُرسل يبقى كما هو.
        saveMyPaymentAccount(content: myPaymentAccountInput!): statusUpdate @auth(requires: user)
        # تفعيل وضعٍ (ويُوقَف الآخر) أو إيقافه. الحقيقي بعد اختبار اتصالٍ ناجح.
        setMyPaymentAccountActive(mode: String!, active: Boolean!): statusUpdate @auth(requires: user)
        testMyPaymentAccount(mode: String!): PaymentGatewayTest! @auth(requires: user)
        # السوبر أدمن: مفتاح الطوارئ — إيقاف حساب جهة أو رفع إيقافه.
        setPaymentAccountSuspended(id: ID!, suspended: Boolean!, reason: String): statusUpdate @auth(requires: user)
    }

    type EntityPayment {
        # ربط حساب هذا النوع مفعّلٌ (2026-12-29)؟ «ربط حسابات الأندية» للنادي، و«ربط حسابات الفرق» للفريق.
        enabled:         Boolean!
        # club | team
        owner_type:      String!
        owner_name:      String
        # صفحة العودة بعد الدفع — تُرسل مع كل طلب دفع، وتُنسخ إلى لوحة Paymob إن طُلبت.
        redirection_url: String!
        accounts:        [EntityGatewayAccount!]!
    }

    type EntityGatewayAccount {
        id:                  ID!
        # test | live
        mode:                String!
        active:              Boolean!
        suspended:           Boolean!
        suspended_reason:    String
        missing:             [String!]!
        # محفوظٌ أم لا — والمفتاح نفسه لا يعود.
        secret_key:          Boolean!
        public_key:          Boolean!
        hmac_secret:         Boolean!
        api_key:             Boolean!
        integration_card:    String
        integration_omannet: String
        keys_updated_at:     Date @date(format: "yyyy-MM-dd HH:mm")
        last_tested_at:      Date @date(format: "yyyy-MM-dd HH:mm")
        last_test_ok:        Boolean
        # رابط إشعار Paymob لهذا الحساب وحده.
        webhook_url:         String!
    }

    type EntityPaymentAccountRow {
        id:               ID!
        owner_type:       String!
        owner_name:       String
        # نادي الفريق، لحساب فريق.
        club_name:        String
        mode:             String!
        active:           Boolean!
        suspended:        Boolean!
        suspended_reason: String
        complete:         Boolean!
        keys_updated_at:  Date @date(format: "yyyy-MM-dd HH:mm")
        last_tested_at:   Date @date(format: "yyyy-MM-dd HH:mm")
        last_test_ok:     Boolean
        last_paid_at:     Date @date(format: "yyyy-MM-dd HH:mm")
    }

    input myPaymentAccountInput {
        mode:                String!
        secret_key:          String
        public_key:          String
        hmac_secret:         String
        api_key:             String
        # رقم التكامل: الفارغ يمحوه، وغير المُرسَل يبقى.
        integration_card:    String
        integration_omannet: String
    }
`;
