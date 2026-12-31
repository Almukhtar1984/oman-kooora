import { gql } from "apollo-server-express";

// التوقيع والختم الرسمي للمراسلات، والخطاب الرسمي وطباعته (العميل، 2026-12-08).
//
// لا شيء هنا يعيد رمز التوقيع، ولا مسار ملف صورة: الصور تخرج data URL داخل
// خطابٍ موقّع لطرفَيه، أو معاينةً مخطّطةً مصغّرة لمدير الإعدادات.
export const typeDefs = gql`

    extend type Query {
        # إعدادات التوقيع والختم لنادي المستدعي أو فريقه.
        signatureSettings: SignatureSettings @auth(requires: user)
        # الخطاب الرسمي لرسالة — لطرفيها وحدهما.
        officialLetter(idMessage: ID!): OfficialLetter @auth(requires: user)
    }

    extend type Mutation {
        # kind: signature | stamp. idUser: توقيع حسابٍ بعينه (الختم للجهة وحدها).
        # nameInImage: صورة التوقيع فيها الاسم والصفة — لا يُكتبان تحتها (للتوقيع وحده).
        uploadSignatureAsset(kind: String!, file: Upload!, idUser: ID, nameInImage: Boolean): SignatureSettings @auth(requires: user)
        # الخيار نفسه على صورة التوقيع الحالية، بعد الرفع — ويسري على ما وُقّع بها من قبل.
        setSignatureNameInImage(nameInImage: Boolean!, idUser: ID): SignatureSettings @auth(requires: user)
        removeSignatureAsset(kind: String!, idUser: ID): SignatureSettings @auth(requires: user)
        # signerTitle: «الصفة في التوقيع» (رئيس النادي، أمين السر…) — تُرسل لتُحفظ، و"" يمحوها.
        setSignatureGrant(idUser: ID!, canSign: Boolean!, canStamp: Boolean!, signerTitle: String): SignatureSettings @auth(requires: user)
        # أول مرة: كلمة مرور الحساب. بعدها: الرمز الحالي أو كلمة المرور.
        setSignaturePin(newPin: String!, currentPin: String, password: String): SignaturePinStatus @auth(requires: user)
        # يتحقق من الرمز، ثم يضع التوقيع (والختم إن طُلب) على الرسالة ويسجّله.
        signMessage(idMessage: ID!, pin: String!, withStamp: Boolean): OfficialLetter @auth(requires: user)
    }

    type SignatureAssetInfo {
        id:         ID
        kind:       String
        # معاينة مصغّرة مخطّطة (JPEG data URL) — لا الصورة نفسها.
        preview:    String @pii
        updatedAt:  Date  @date(format: "yyyy-MM-dd HH:mm")
        # صورة توقيعٍ فيها اسم الموقّع وصفته: لا يُكتبان تحتها في المستندات.
        nameInImage: Boolean
    }

    type SignaturePinStatus {
        hasPin:       Boolean
        locked:       Boolean
        lockedUntil:  Date  @date(format: "yyyy-MM-dd HH:mm")
        remaining:    Int
        changedAt:    Date  @date(format: "yyyy-MM-dd HH:mm")
    }

    type SignatureAccount {
        idUser:             ID
        name:               String
        title:              String
        canSign:            Boolean
        canStamp:           Boolean
        # «الصفة في التوقيع» كما حفظها مدير التوقيع — تُطبع في شهادات الانتساب.
        signerTitle:        String
        hasPin:             Boolean
        isMe:               Boolean
        personalSignature:  SignatureAssetInfo
    }

    type SignatureAuditEntry {
        id:          ID
        action:      String
        label:       String
        actorName:   String
        targetName:  String
        idMessage:   ID
        subject:     String
        withStamp:   Boolean
        detail:      String
        createdAt:   Date  @date(format: "yyyy-MM-dd HH:mm")
    }

    type SignatureSettings {
        # club | team
        scope:       String
        entityName:  String
        canManage:   Boolean
        me:          SignatureAccount
        pin:         SignaturePinStatus
        signature:   SignatureAssetInfo
        stamp:       SignatureAssetInfo
        accounts:    [SignatureAccount!]
        audit:       [SignatureAuditEntry!]
    }

    type OfficialLetter {
        id:              ID
        reference:       String
        date:            String
        subject:         String
        bodyHtml:        String
        clubName:        String
        clubLogo:        String @imgUrl
        teamName:        String
        teamLogo:        String @imgUrl
        senderParty:     String
        recipientName:   String
        recipientLine:   String
        # «الفاضل/ رئيس …» و«المحترم» — تُرسمان بمسافةٍ بينهما (العميل، 2026-12-10).
        recipientTo:        String
        recipientCourtesy:  String
        senderName:      String
        senderTitle:     String
        signed:          Boolean
        # التوقيع على النصّ الحالي نفسه؛ false لرسالةٍ عُدّلت بعد توقيعها.
        signatureValid:  Boolean
        signedAt:        Date  @date(format: "yyyy-MM-dd HH:mm")
        withStamp:       Boolean
        # data URL لطرفَي رسالةٍ موقّعة وحدهما (المحلِّل يقرّر)، و@pii حزامٌ فوقه.
        signatureImage:  String @pii
        stampImage:      String @pii
        # صورة التوقيع الظاهرة فيها الاسم والصفة: لا يُكتبان تحتها (2026-12-31).
        signerInImage:   Boolean
        # sender | receiver
        party:           String
        canSign:         Boolean
        canStamp:        Boolean
        signBlocker:     String
    }
`;
