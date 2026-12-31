import { gql } from "@apollo/client";

// شهادة انتساب الفريق للنادي (العميل، 2026-12-20). الحقول مكتوبة كاملةً في كل وثيقة —
// لا مقاطع مركّبة — كي يتحقق منها tests/test-client-graphql.mjs في الخادم.

export const TeamCertificatesQuery = gql`
    query TeamCertificates($status: String, $idTeam: ID) {
        teamCertificates(status: $status, idTeam: $idTeam) {
            id
            year
            status
            statusLabel
            serial
            source
            fee_waived
            id_team
            title
            teamName
            signerName
            signerTitle
            issuedOn
            issuedAt
            cancelledAt
            cancelReason
            createdAt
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

export const CertificateSigningQuery = gql`
    query CertificateSigning {
        certificateSigning {
            canSign
            withStamp
            blocker
            dataProblem
        }
    }
`;

export const ClubCertificateInfoQuery = gql`
    query ClubCertificateInfo($idClub: ID) {
        clubCertificateInfo(idClub: $idClub) {
            id_club
            club_name
            decree_number
            decree_year
            name_en
            directorate_ar
            default_directorate
            directorate_en
            governorate
            problem
            canEdit
        }
    }
`;

export const SaveClubCertificateInfoMutation = gql`
    mutation SaveClubCertificateInfo($idClub: ID, $content: contentClubCertificateInfo!) {
        saveClubCertificateInfo(idClub: $idClub, content: $content) {
            id_club
            club_name
            decree_number
            decree_year
            name_en
            directorate_ar
            default_directorate
            directorate_en
            governorate
            problem
            canEdit
        }
    }
`;

export const SignTeamCertificatesMutation = gql`
    mutation SignTeamCertificates($ids: [ID!]!, $pin: String!) {
        signTeamCertificates(ids: $ids, pin: $pin) {
            signed
            skipped
            message
            certificates { id serial status }
        }
    }
`;

export const CancelTeamCertificateMutation = gql`
    mutation CancelTeamCertificate($id: ID!, $reason: String!) {
        cancelTeamCertificate(id: $id, reason: $reason) {
            id
            status
            statusLabel
            cancelReason
        }
    }
`;

// فرقٌ تستحق شهادة انتساب ولا شهادة حيّة لها (اعتُمدت قبل الشهادات، أو أُلغيت شهادتها).
export const CertificateCandidatesQuery = gql`
    query CertificateCandidates($idTeam: ID) {
        certificateCandidates(idTeam: $idTeam) {
            id_team
            teamName
            year
            source
            fee_waived
        }
    }
`;

export const IssueTeamCertificateMutation = gql`
    mutation IssueTeamCertificate($idTeam: ID!, $year: Int!) {
        issueTeamCertificate(idTeam: $idTeam, year: $year) {
            id
            year
            status
            statusLabel
        }
    }
`;
