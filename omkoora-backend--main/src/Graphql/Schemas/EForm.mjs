import { gql } from "apollo-server-express";

// الاستمارات الإلكترونية الموقّعة (العميل، 2026-12-20، الطلب 6).
//
// تُولَّد من طلب المسار نفسه (انتقال، إعارة، استقالة، وموافقة ولي الأمر لعضوٍ دون 18)،
// ويوقّعها مفوَّض كل جهةٍ برمزه حين يحين دورها: الفريق ثم النادي. لا يراها إلا أطراف
// الطلب. القرارات في Helpers/eForms.mjs.
export const typeDefs = gql`

    extend type Query {
        # استمارات طلبٍ بعينه: الحيّة والملغاة، الأحدث أولاً — لأطرافه وحدهم.
        requestEForms(id_flow: ID!): [EForm!] @auth(requires: user)
        # استمارات جهتي الحيّة. awaiting: ما ينتظر توقيع جهتي الآن.
        myEForms(awaiting: Boolean): [EForm!] @auth(requires: user)
        # استمارةٌ واحدة للعرض والطباعة، بصورتي التوقيع والختم.
        eForm(id: ID!): EForm @auth(requires: user)
        # هل يقبل النادي «استمارة طلب العضوية» الإلكترونية بدل الورقة؟ للنادي وفرقه (2026-12-29).
        memberEFormAccepted(idClub: ID): Boolean! @auth(requires: user)
    }

    extend type Mutation {
        # يوقّعها مفوَّض جهة المستدعي برمزه، في خانة جهته — ومعه ختمها إن خُوِّله.
        signEForm(id: ID!, pin: String!): EForm @auth(requires: user)
        # خيار النادي في «مرفقات تسجيل العضو»: يقبل الإلكترونية الموقّعة بدل الورقة المرفوعة.
        setMemberEFormAccepted(accepted: Boolean!, idClub: ID): Boolean @auth(requires: user)
    }

    type EForm {
        id:            ID
        id_flow:       ID
        # transfer | loan | resignation | guardian
        form_type:     String
        form_label:    String
        # قالب النص (v1): الواجهة تبني الاستمارة من اللقطة بقالبها.
        template:      String
        serial:        String
        version:       Int
        # active | cancelled
        status:        String
        # complete | awaiting | partial | pending | returned | closed | cancelled
        statusCode:    String
        statusLabel:   String
        request_type:  String
        request_label: String
        stage:         String
        stage_label:   String
        # اسم صاحب الطلب — لاعبٌ أو عضو.
        subject:       String
        # بيانات الاستمارة (JSON) كما تُطبع — تتبع الطلب حتى أول توقيع. وبعده يصدر إصدارٌ جديد إن
        # تغيّر ما يظهر فيها، فالموقَّع لا يخالف ما يُعتمد.
        snapshot:      String
        slots:         [EFormSlot!]
        # هل يوقّع المستدعي الآن، ولماذا لا.
        canSign:       Boolean
        signBlocker:   String
        # خانة جهة المستدعي، أو null.
        mySlot:        String
        createdAt:     Date @date(format: "yyyy-MM-dd HH:mm")
        frozen_at:     Date @date(format: "yyyy-MM-dd HH:mm")
    }

    type EFormSlot {
        # team_from | team_to | club_from | club
        key:            String
        label:          String
        # team | club
        kind:           String
        # اسم الجهة صاحبة الخانة.
        party:          String
        open:           Boolean
        opensLabel:     String
        signed:         Boolean
        signerName:     String
        signerTitle:    String
        signedAt:       Date @date(format: "yyyy-MM-dd HH:mm")
        withStamp:      Boolean
        # التوقيع على النص نفسه الذي في الاستمارة.
        valid:          Boolean
        # data URL — لأطراف الاستمارة وحدهم، كشهادة الانتساب.
        signatureImage: String
        stampImage:     String
        # صورة التوقيع فيها الاسم والصفة: لا يُكتبان تحتها (2026-12-31).
        signerInImage:  Boolean
    }
`;
