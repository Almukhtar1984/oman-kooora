import { useLazyQuery } from "@apollo/client";
import { TeamCertificateQuery, TeamCertificatesQuery } from "../../queries/certificates";

// تُقرأ من الخادم في كل فتح: النادي يوقّعها أو يلغيها، والذاكرة المؤقتة لا تعرف ذلك.
export const useTeamCertificates = () => useLazyQuery(TeamCertificatesQuery, { fetchPolicy: "network-only" });
export const useTeamCertificate = () => useLazyQuery(TeamCertificateQuery, { fetchPolicy: "network-only" });
