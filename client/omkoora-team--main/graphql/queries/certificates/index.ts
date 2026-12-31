import { gql } from "@apollo/client";

// شهادة انتساب الفريق لناديه (العميل، 2026-12-20): الفريق يرى ما صدر له ويطبعه. الحقول
// مكتوبة كاملةً في كل وثيقة — لا مقاطع مركّبة — كي يتحقق منها tests/test-client-graphql.mjs.

export const TeamCertificatesQuery = gql`
    query TeamCertificates($status: String) {
        teamCertificates(status: $status) {
            id
            year
            status
            statusLabel
            serial
            title
            teamName
            clubName
            signerName
            signerTitle
            issuedOn
            cancelledAt
            cancelReason
        }
    }
`;

// شهادةٌ واحدة للعرض والطباعة — بصورتي التوقيع والختم.
export const TeamCertificateQuery = gql`
    query TeamCertificate($id: ID!) {
        teamCertificate(id: $id) {
            id
            year
            status
            statusLabel
            serial
            title
            body
            clubName
            clubNameEn
            clubLogo
            teamName
            decreeText
            directorateAr
            directorateEn
            signerName
            signerTitle
            issuedOn
            cancelReason
            signatureValid
            withStamp
            signatureImage
            stampImage
            signerInImage
        }
    }
`;
