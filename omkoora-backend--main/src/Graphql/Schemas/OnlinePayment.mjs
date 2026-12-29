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
        # ربط حساب جهتك مفعّلٌ؟ (2026-12-29) — لحساب النادي «ربط حسابات الأندية»، ولحساب الفريق «ربط حسابات
        # الفرق»، ولغيرهما false. به تُظهر اللوحة صفحة «الدفع الإلكتروني». والقرار على الخادم: الحفظ والاختبار
        # والتفعيل يُرفض وهو مطفأ.
        entityPaymentAccountsEnabled: Boolean! @auth(requires: user)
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
        # السوبر أدمن (2026-12-29): kind = club — «ربط حسابات الأندية» (مطفأ: كل الرسوم إلى حساب المنصة)؛
        # أو team — «ربط حسابات الفرق» (مطفأ: لا تحصيلات إلكترونية). مستقلّان.
        setEntityAccountsEnabled(kind: String!, enabled: Boolean!): statusUpdate @auth(requires: user)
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
        # كان الوضع الحقيقي لحساب المنصة موقوفاً دائماً (2026-12-27). ومنذ 2026-12-29 يُفعَّل بيد السوبر
        # أدمن، فهو false دائماً — باقٍ لواجهةٍ قديمة لم تُحدَّث بعد.
        platform_live_off: Boolean!
        # «ربط حسابات الأندية» و«ربط حسابات الفرق»: حالاهما، ومن غيّر أحدهما آخر مرة ومتى.
        club_accounts_enabled: Boolean!
        team_accounts_enabled: Boolean!
        linking_updated_at:    Date @date(format: "yyyy-MM-dd HH:mm")
        linking_updated_by:    String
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
        # النادي الذي يُحصر به هذا الوضع — فارغٌ: لكل الأندية. (للتجريبي وحده.)
        id_club:             ID
        keys_updated_at:     Date @date(format: "yyyy-MM-dd HH:mm")
        # آخر «اختبار الاتصال» ونتيجته — والحقيقي لا يُفعَّل بلا نجاحٍ منذ آخر حفظ.
        last_tested_at:      Date @date(format: "yyyy-MM-dd HH:mm")
        last_test_ok:        Boolean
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
        # تنتظر الدفع، ولها حسابٌ مفعّل تُدفع إليه (المنصة، أو النادي حين يُفعَّل ربط حسابات الأندية): «ادفع إلكترونياً».
        online_payable: Boolean!
        # وحسابه في الوضع التجريبي: «الدفع» ببطاقةٍ تجريبية بلا مال.
        online_test: Boolean!
    }
`;
