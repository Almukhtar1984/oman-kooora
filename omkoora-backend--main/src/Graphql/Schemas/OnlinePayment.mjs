import {gql} from "apollo-server-express";

// الدفع الإلكتروني عبر Paymob (2026-12-21).
// المفاتيح تُكتب ولا تُقرأ: يعود منها «محفوظ أم لا» وآخر أربعة أحرف.
export const typeDefs = gql`

    extend type Query {
        # هل لنادي هذا الفريق حسابٌ مفعّل؟ (وزرّ كل مطالبة من online_payable: قد يُصدرها نادٍ آخر.)
        onlinePaymentAvailable: Boolean! @auth(requires: user)
        # معاملة دفعٍ لهذا الفريق، برقمها. قراءةٌ لا تغيّر شيئاً.
        onlinePayment(ref: ID!): OnlinePayment @auth(requires: user)
        # إعدادات البوابة — السوبر أدمن وحده.
        paymentGateway: PaymentGateway! @auth(requires: user)
    }

    extend type Mutation {
        # الفريق يدفع مطالبةً واحدة تنتظر الدفع. يعود برابط صفحة الدفع عند Paymob.
        startOnlinePayment(idPayment: ID!): OnlinePaymentStart! @auth(requires: user)
        # معاملةٌ ما زالت معلّقة: يسأل الخادم Paymob عنها مرةً ويسوّيها، ثم يعيد حالها.
        refreshOnlinePayment(ref: ID!): OnlinePayment @auth(requires: user)
        # السوبر أدمن: حفظ مفاتيح أحد الوضعين. ما لا يُرسل يبقى كما هو.
        savePaymentGateway(content: paymentGatewayInput!): statusUpdate @auth(requires: user)
        # تفعيل وضعٍ (ويُوقَف الآخر) أو إيقاف الدفع الإلكتروني.
        setPaymentGatewayActive(mode: String!, active: Boolean!): statusUpdate @auth(requires: user)
        testPaymentGateway(mode: String!): PaymentGatewayTest! @auth(requires: user)
    }

    type OnlinePaymentStart {
        id:           ID!
        checkout_url: String!
    }

    type OnlinePayment {
        id:             ID!
        # pending | paid | failed
        status:         String!
        amount:         Float
        # «رسوم إعارة لاعب»، أو «غرامة».
        label:          String
        gateway_txn_id: String
        paid_at:        Date @date(format: "yyyy-MM-dd HH:mm")
        # من الوضع التجريبي: لم يُخصم مال.
        test:           Boolean!
        # دُفعت، لكن المطالبة كانت قد سُدّدت أو سُحبت: لم تُحتسب عليها.
        unapplied:      Boolean!
    }

    type PaymentGateway {
        # الوضع الحقيقي لحساب المنصة موقوف دائماً (2026-12-27): المال إلى حساب كل جهة.
        platform_live_off: Boolean!
        webhook_url:     String!
        redirection_url: String!
        accounts:        [PaymentGatewayAccount!]!
        # آخر إشعارٍ وصل من Paymob، وهل صحّ توقيعه.
        last_event_at:       Date @date(format: "yyyy-MM-dd HH:mm")
        last_event_verified: Boolean
    }

    type PaymentGatewayAccount {
        # test | live
        mode:                String!
        active:              Boolean!
        # ما ينقصه ليُفعَّل — فارغةٌ حين يكتمل.
        missing:             [String!]!
        secret_key:          StoredKey!
        public_key:          StoredKey!
        hmac_secret:         StoredKey!
        api_key:             StoredKey!
        integration_card:    String
        integration_omannet: String
        # النادي الذي يُحصر به هذا الوضع — فارغٌ: لكل الأندية.
        id_club:             ID
    }

    type StoredKey {
        stored: Boolean!
        last4:  String
    }

    type PaymentGatewayTest {
        ok:      Boolean!
        message: String!
    }

    input paymentGatewayInput {
        mode:                String!
        secret_key:          String
        public_key:          String
        hmac_secret:         String
        api_key:             String
        # رقم التكامل: الفارغ يمحوه، وغير المُرسَل يبقى.
        integration_card:    String
        integration_omannet: String
        # حصر الوضع بفرق نادٍ واحد. الفارغ: لكل الأندية.
        id_club:             ID
    }

    extend type RequestPayment {
        # online: دُفعت عبر البوابة ورقم عمليتها. online_test: دفعةٌ تجريبية بلا مال.
        # وفارغٌ لما سُدّد بإيصال.
        payment_method: String
        gateway_txn_id: String
        # تنتظر الدفع، وللنادي الذي أصدرها حسابٌ مفعّل: يظهر «ادفع إلكترونياً».
        online_payable: Boolean!
        # وحسابه في الوضع التجريبي: «الدفع» ببطاقةٍ تجريبية بلا مال.
        online_test: Boolean!
    }
`;
