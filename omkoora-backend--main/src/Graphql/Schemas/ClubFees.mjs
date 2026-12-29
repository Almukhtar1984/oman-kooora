import {gql} from "apollo-server-express";

// رسوم الطلبات ومدفوعاتها.
// النادي يضبط أسعاره، وكل طلب يكلّف مالاً يحمل دفعته: ما هو، وكم، وإيصاله
// ورقمه المرجعي. والدفع كامل لا مجزّأ.
export const typeDefs = gql`

    extend type Query {
        # قائمة أسعار النادي — كل الأنواع تُعاد ولو لم يسعّرها النادي بعد. و«غرامات» (fine)
        # ليست منها: لا سعر ثابت لها.
        clubFees: [ClubFee!] @auth(requires: user)
        # المدفوعات: السوبر أدمن يراها كلها، والنادي مدفوعات ناديه، والفريق مدفوعاته هو —
        # وغيرهم لا يرى شيئاً.
        requestPayments(status: String, idTeam: ID): [RequestPayment!] @auth(requires: user)
    }

    extend type Mutation {
        # النادي يسعّر خدمة أو يوقفها.
        saveClubFee(fee_type: String!, amount: Float, active: Boolean): ClubFee! @auth(requires: user)
        # النادي يطالب فريقاً بدفع رسوم طلب بعينه.
        createRequestPayment(content: contentRequestPayment!): RequestPayment! @auth(requires: user)
        # النادي يطالب عدّة فرق بالرسوم نفسها دفعةً واحدة — «تحديد الكل». ومن عليه
        # المطالبة نفسها قائمةً (النوع والبيان نفساهما) يُتخطّى ولا يُطالَب مرتين.
        # والغرامة (fine): المبلغ فوق الصفر والسبب (note) مطلوبان، ومن دفع غرامةً يُغرَّم ثانيةً للسبب نفسه.
        createRequestPayments(content: contentRequestPayments!, idTeams: [ID!]!): RequestPaymentsBill! @auth(requires: user)
        # النادي يسحب مطالبةً لم تُدفع بعد (مكررة أو خاطئة) — حذفٌ ناعم، ويُبلَّغ الفريق.
        # ومطالبة طلبٍ على المسار تُسحب بإلغاء طلبها لا من هنا.
        withdrawRequestPayment(id: ID!, reason: String): statusUpdate @auth(requires: user)
        # النادي صاحب المطالبة يعدّل مبلغاً خاطئاً بسببٍ يُكتب: في الانتظار رفعاً أو خفضاً، وبعد
        # رفع الإيصال خفضاً فقط. لا المعتمدة ولا المدفوعة إلكترونياً.
        updateRequestPaymentAmount(id: ID!, amount: Float!, reason: String!): statusUpdate @auth(requires: user)
        # الفريق يرفع الإيصال ورقمه المرجعي بعد الدفع.
        submitPaymentReceipt(id: ID!, reference_number: String!, receipt: Upload, amount: Float): statusUpdate @auth(requires: user)
        # الفريق يسدّد عدّة مطالبات بتحويلٍ واحد — موسم المسابقات: ثلاث إعارات
        # وانتقال بإيصال مئة ريال. كل مطالبة تحمل الإيصال ورقمه، فيعرف النادي ما
        # سدّده كل جزء.
        submitPaymentsReceipt(ids: [ID!]!, reference_number: String!, receipt: Upload, amount: Float): statusUpdate @auth(requires: user)
        # النادي يعتمد الإيصال أو يرفضه مع السبب (فيعود الطلب لانتظار الدفع).
        # واعتماد إيصال «انتساب فريق للنادي» المستقل يُنشئ شهادة انتساب السنة «بانتظار التوقيع»:
        # year لمطالبةٍ قديمة لا سنة لها ولا في بيانها، وpin يوقّعها الآن (والإيصال لا يُعتمد
        # إن رُفض الرمز).
        decidePayment(id: ID!, status: String!, note: String, year: Int, pin: String): statusUpdate @auth(requires: user)
    }

    input contentRequestPayment {
        fee_type:    String!
        id_team:     ID!
        amount:      Float
        entity_type: String
        entity_id:   ID
        note:        String
        # سنة الانتساب لمطالبة «انتساب فريق للنادي».
        year:        Int
    }

    # مطالبة عدّة فرق: المبلغ والنوع والبيان واحد للجميع.
    input contentRequestPayments {
        fee_type: String!
        amount:   Float
        note:     String
        # سنة الانتساب لمطالبة «انتساب فريق للنادي» — وبها تُعرف المكررة، لا بالبيان.
        year:     Int
    }

    # ما أُنشئ، والفرق التي تُخطّيت لأن عليها المطالبة نفسها قائمة، وجملةٌ تقولهما.
    type RequestPaymentsBill {
        created: [RequestPayment!]!
        skipped: [Team!]!
        message: String
    }

    type ClubFee {
        id:       ID
        fee_type: String
        label:    String
        amount:   Float
        active:   Boolean
        # نوعٌ لم يسعّره النادي ويُطالَب فيه الآن بسعر نوعه العام (FEE_FALLBACK): اسم ذلك النوع
        # وسعره المفعّل (أو null إن لم يكن له سعرٌ مفعّل). وللمسعَّر — ولو موقوفاً — null.
        fallbackLabel:  String
        fallbackAmount: Float
    }

    type RequestPayment {
        id:                ID
        fee_type:          String
        label:             String
        amount:            Float
        entity_type:       String
        entity_id:         ID
        # الشخص الذي تسدّد عنه المطالبة (لاعب، جهاز فني، عضو): اسمه الكامل، ورقمه المدني وتاريخ ميلاده
        # وعمره — والثلاثة بنطاق البيانات الشخصية (@pii) على سجلّه.
        subject:           String
        subject_card:      String
        subject_birth:     String
        subject_age:       Int
        status:            String
        reference_number:  String
        receipt:           String @privateFile
        note:              String
        # سنة الانتساب المخزّنة (المطالبات الجديدة)، وسنة الشهادة: المخزّنة أو المكتوبة في البيان.
        year:              Int
        certificate_year:  Int
        decision_note:     String
        paid_at:           Date @date(format: "yyyy-MM-dd")
        decided_at:        Date @date(format: "yyyy-MM-dd")
        createdAt:         Date @date(format: "yyyy-MM-dd")
        team:              Team
        club:              Club
    }
`;
