import { gql } from "apollo-server-express";

// شهادة انتساب الفريق للنادي (العميل، 2026-12-20).
//
// تُنشأ «بانتظار التوقيع» عند اعتماد إيصال «انتساب فريق للنادي» أو عند الاعتماد النهائي
// على المسار، ويوقّعها من النادي حسابٌ مخوَّل برمزه — واحدةً أو كلَّ المنتظرة معاً. والفريق
// لا يراها حتى تصدر. وصورتا التوقيع والختم data URL للفريق وناديه وحدهما.
export const typeDefs = gql`

    extend type Query {
        # النادي: شهادات فرقه كلها (status: pending | issued | cancelled). الفريق: ما صدر له.
        teamCertificates(status: String, idTeam: ID): [TeamCertificate!] @auth(requires: user)
        # شهادةٌ واحدة للعرض والطباعة، بصورتي التوقيع والختم.
        teamCertificate(id: ID!): TeamCertificate @auth(requires: user)
        # فرقٌ تستحق شهادة انتساب (إيصالٌ معتمد أو انتسابٌ معتمد على المسار لتلك السنة) ولا
        # شهادة حيّة لها — للنادي، ومن هذه السنة فصاعداً. idTeam: فريقٌ بعينه.
        certificateCandidates(idTeam: ID): [CertificateCandidate!] @auth(requires: user)
        # هل يوقّع المستدعي الشهادات الآن، ولماذا لا — بلا رمز.
        certificateSigning: CertificateSigning @auth(requires: user)
        # بيانات الشهادة: لنادي المستدعي، أو لنادٍ بعينه للسوبر أدمن.
        clubCertificateInfo(idClub: ID): ClubCertificateInfo @auth(requires: user)
    }

    extend type Mutation {
        # يتحقق من الرمز مرةً واحدة، ثم يوقّع كل المختار المنتظر (والختم إن خُوِّل به).
        signTeamCertificates(ids: [ID!]!, pin: String!): SignTeamCertificatesResult @auth(requires: user)
        # «إصدار شهادة» لفريقٍ وسنة يستحقها ولا شهادة حيّة له فيها (اعتُمد قبل الشهادات، أو
        # أُلغيت شهادته) — تُنشأ بانتظار التوقيع.
        issueTeamCertificate(idTeam: ID!, year: Int!): TeamCertificate @auth(requires: user)
        # النادي يلغي شهادةً بسببٍ مكتوب — تبقى في السجل، ولا يراها الفريق سارية.
        cancelTeamCertificate(id: ID!, reason: String!): TeamCertificate @auth(requires: user)
        # رقم قرار الإشهار وسنته، والاسم بالإنجليزية، وسطر الإدارة — النادي لنفسه، والسوبر أدمن لأي نادٍ.
        saveClubCertificateInfo(idClub: ID, content: contentClubCertificateInfo!): ClubCertificateInfo @auth(requires: user)
    }

    input contentClubCertificateInfo {
        decree_number:   String
        decree_year:     Int
        name_en:         String
        directorate_ar:  String
    }

    type ClubCertificateInfo {
        id_club:             ID
        club_name:           String
        decree_number:       String
        decree_year:         Int
        name_en:             String
        directorate_ar:      String
        # المقترح من المحافظة حين لا يكتب النادي سطر الإدارة.
        default_directorate: String
        # السطر الإنجليزي كما يُطبع (من المحافظة).
        directorate_en:      String
        governorate:         String
        # «أكمل بيانات الإشهار…» أو null حين تكتمل.
        problem:             String
        canEdit:             Boolean
    }

    type CertificateCandidate {
        id_team:     ID
        teamName:    String
        year:        Int
        # payment: إيصال انتسابٍ معتمد | road: انتسابٌ معتمد على المسار
        source:      String
        fee_waived:  Boolean
    }

    type CertificateSigning {
        canSign:    Boolean
        withStamp:  Boolean
        blocker:    String
        # بيانات الإشهار ناقصة: «أكمل بيانات الإشهار».
        dataProblem: String
    }

    type SignTeamCertificatesResult {
        signed:       Int
        skipped:      Int
        message:      String
        certificates: [TeamCertificate!]
    }

    type TeamCertificate {
        id:              ID
        year:            Int
        # pending | issued | cancelled
        status:          String
        statusLabel:     String
        serial:          String
        source:          String
        fee_waived:      Boolean
        id_team:         ID
        id_club:         ID
        # ما يُطبع: اللقطة الثابتة للصادرة، وبيانات اليوم للمنتظرة (معاينة).
        title:           String
        body:            String
        clubName:        String
        clubNameEn:      String
        clubLogo:        String @imgUrl
        teamName:        String
        decreeText:      String
        directorateAr:   String
        directorateEn:   String
        signerName:      String
        signerTitle:     String
        issuedOn:        String
        issuedAt:        Date  @date(format: "yyyy-MM-dd HH:mm")
        cancelledAt:     Date  @date(format: "yyyy-MM-dd HH:mm")
        cancelReason:    String
        createdAt:       Date  @date(format: "yyyy-MM-dd")
        # التوقيع على النص نفسه: false لشهادةٍ عُدّل صفّها بعد توقيعها.
        signatureValid:  Boolean
        withStamp:       Boolean
        # data URL للفريق وناديه وحدهما، و@pii حزامٌ فوقه.
        signatureImage:  String @pii
        stampImage:      String @pii
        # صورة التوقيع فيها الاسم والصفة: لا يُكتبان تحتها (2026-12-31).
        signerInImage:   Boolean
    }
`;
