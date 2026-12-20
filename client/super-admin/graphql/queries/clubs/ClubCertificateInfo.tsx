import {gql} from "@apollo/client";

// بيانات شهادة انتساب الفريق (العميل، 2026-12-20): رقم قرار الإشهار وسنته، والاسم
// بالإنجليزية، وسطر الإدارة — يحفظها النادي لنفسه، والسوبر أدمن لأي نادٍ.
export const ClubCertificateInfo = gql`
    query ClubCertificateInfo($idClub: ID) {
        clubCertificateInfo(idClub: $idClub) {
            id_club
            decree_number
            decree_year
            name_en
            directorate_ar
            default_directorate
            directorate_en
            problem
        }
    }
`;

export const SaveClubCertificateInfo = gql`
    mutation SaveClubCertificateInfo($idClub: ID, $content: contentClubCertificateInfo!) {
        saveClubCertificateInfo(idClub: $idClub, content: $content) {
            id_club
            decree_number
            decree_year
            name_en
            directorate_ar
            default_directorate
            directorate_en
            problem
        }
    }
`;
