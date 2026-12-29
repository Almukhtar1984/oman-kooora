import {gql} from "apollo-server-express";

// مسار الطلب وخطّ تتبّعه.
// تسجيل لاعب، انتقاله، إعارته، واستقالته: طريق واحد يراه الفريق خطاً، لا
// شارةً واحدة تقول حالته الآن وتمحو ما قبلها.
export const typeDefs = gql`

    extend type Query {
        # مسار طلب بعينه مع خطّه كاملاً — يفتحه الفريق من سجلّ الطلب.
        requestFlow(entity_type: String!, entity_id: ID!): RequestFlow @auth(requires: user)
        # طلبات الفريق، أو طلبات النادي، مرشّحةً بالمرحلة.
        myRequestFlows(stage: String, request_type: String): [RequestFlow!] @auth(requires: user)
        # المراحل التسع ومسمّياتها — كي ترسم الواجهة الخط كاملاً لا المقطوع منه.
        requestFlowStages: [RequestFlowStage!] @auth(requires: user)
        # «مسار الطلبات» (2026-12-27): معرّفات طلبات ناديك التي صاحبها بهذا الرقم المدني. البحث
        # على الخادم داخل نطاق النادي، والرقم لا يُضاف إلى القائمة.
        requestFlowsByCard(card: String!): [ID!]! @auth(requires: user)
    }

    extend type Mutation {
        # نقل الطلب إلى مرحلته التالية. الرفض والإعفاء لا يمرّان بلا سبب،
        # والمطالبة بالرسوم تسمّي مبلغها (يُقترح من قائمة أسعار النادي).
        advanceRequestFlow(id: ID!, to: String!, reason: String, amount: Float): RequestFlowResult @auth(requires: user)
        # «فتح طلب عضوية» لمن انتقل إلى ناديك انتقالاً دائماً ولم تُفتح عضويته (2026-12-27).
        openTransferMembership(id_transfer: ID!): statusUpdate @auth(requires: user)
    }

    type RequestFlowStage {
        stage:  String
        label:  String
        # المسمّى الآخر الذي سمّاه به المالك للحظة نفسها.
        also:   String
        actor:  String
        done:   Boolean
    }

    type RequestFlowEvent {
        id:        ID
        stage:     String
        label:     String
        note:      String
        actor:     String
        createdAt: Date @date(format: "yyyy-MM-dd HH:mm")
    }

    type RequestFlow {
        id:            ID
        request_type:  String
        request_label: String
        # اسم اللاعب الذي عن الطلب — بغيره تتشابه ثلاثون سطراً.
        subject:       String
        entity_type:   String
        entity_id:     ID
        stage:         String
        label:         String
        also:          String
        # دور مَن الآن: الفريق أم النادي — به تفرز كل جهة ما يخصّها.
        actor:         String
        done:          Boolean
        reason:        String
        # أعفاه النادي من الرسوم بقرار مكتوب — فخطّه يقول «أُعفي» لا «تم السداد».
        fee_waived:    Boolean
        # موقع المستدعي من الطلب: team | club | chain (دوره في سلسلة الناديين) | observer.
        side:          String
        # سعر النادي المعلن لهذا النوع، يملأ حقل المطالبة حين يحين دورها.
        suggestedAmount: Float
        # نوع رسوم الطلب باسمه في «أسعار الرسوم» (رسوم العضوية السنوية — تحت 18 سنة…).
        suggestedFeeLabel: String
        # لم يُسعَّر نوعه فأُخذ سعر نوعه العام (FEE_FALLBACK): اسم ذلك النوع، وإلا null.
        suggestedFallback: String
        createdAt:     Date @date(format: "yyyy-MM-dd")
        team:          Team
        club:          Club
        payment:       RequestPayment
        # رسوم الطرف الآخر على الطلب نفسه — النادي المُرسِل في الانتقال بين ناديين.
        otherPayments: [RequestPayment!]
        # الخط نفسه، من الأقدم إلى الأحدث.
        events:        [RequestFlowEvent!]
        # ما يجوز لهذا المستدعي فعله الآن — فلا ترسم الواجهة زراً يُرفض ضغطه.
        actions:       [RequestFlowAction!]
        # ملف الطلب: بياناته ومستنداته وما لم يُرفق، يراه النادي قبل القبول المبدئي.
        # يُجلب للطلب الذي يُفتح وحده، لا للقائمة.
        file:          RequestFile
    }

    type RequestFile {
        # الصورة الشخصية، أو شعار الفريق.
        photo:     String
        fields:    [RequestFileField!]
        documents: [RequestFileDocument!]
        # ما يُنتظر في هذا النوع من الطلبات ولم يُرفق.
        missing:   [String!]
    }

    type RequestFileField {
        label: String
        value: String
    }

    type RequestFileDocument {
        label: String
        # ما بعد /images/ : مسارٌ موقّع، والصورة الشخصية اسمها كما هو.
        file:  String @privateFile
        # image | file
        kind:  String
        # معرّف المرفق لما يُحذف من «المرفقات الأخرى» لعضوٍ (deleteMemberAttachment) — وإلا فارغ.
        id:    ID
        # nationalID | nationalIDBack: صورة البطاقة المدنية القديمة تُحذف (removeMemberDocument).
        field: String
    }

    type RequestFlowAction {
        # المرحلة التي ينقل إليها — فارغة لقرارَي سلسلة الناديين.
        to:          String
        label:       String
        # bill | waive | return_receipt | return_to_team | reopen | transfer_accept | transfer_reject — أو فارغ.
        kind:        String
        # ما يفعله الإجراء، يُقرأ قبل ضغطه: الفرق بين الإرجاع والإلغاء والرفض النهائي (2026-12-27).
        hint:        String
        needsReason: Boolean
        # المطالبة بالرسوم: مبلغها.
        needsAmount: Boolean
        # موافقة النادي المستقبِل: الفريق الذي سينضم إليه اللاعب.
        needsTeam:   Boolean
        # موافقة النادي المُرسِل على انتقالٍ إلى نادٍ آخر: رسومه اختيارية.
        feeOptional: Boolean
        # سعر ناديك لهذا النوع، يقترح المبلغ.
        suggestedAmount: Float
    }

    type RequestFlowResult {
        ok:      Boolean
        code:    String
        message: String
        flow:    RequestFlow
    }
`;
