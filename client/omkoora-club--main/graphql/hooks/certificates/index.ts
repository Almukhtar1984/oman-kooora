import { useLazyQuery, useMutation } from "@apollo/client";
import {
    CancelTeamCertificateMutation,
    CertificateSigningQuery,
    ClubCertificateInfoQuery,
    SaveClubCertificateInfoMutation,
    SignTeamCertificatesMutation,
    TeamCertificateQuery,
    TeamCertificatesQuery,
} from "../../queries/certificates";

// شهادات الانتساب تُقرأ من الخادم في كل فتح: يوقّعها حسابٌ آخر أو يلغيها، والذاكرة
// المؤقتة لا تعرف ذلك.
export const useTeamCertificates = () => useLazyQuery(TeamCertificatesQuery, { fetchPolicy: "network-only" });
export const useTeamCertificate = () => useLazyQuery(TeamCertificateQuery, { fetchPolicy: "network-only" });
export const useCertificateSigning = () => useLazyQuery(CertificateSigningQuery, { fetchPolicy: "network-only" });
export const useClubCertificateInfo = () => useLazyQuery(ClubCertificateInfoQuery, { fetchPolicy: "network-only" });
export const useSaveClubCertificateInfo = () => useMutation(SaveClubCertificateInfoMutation);
export const useSignTeamCertificates = () => useMutation(SignTeamCertificatesMutation);
export const useCancelTeamCertificate = () => useMutation(CancelTeamCertificateMutation);
