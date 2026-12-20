import {useLazyQuery, useMutation} from "@apollo/client";
import {ClubCertificateInfo, SaveClubCertificateInfo} from "../../"

// تُقرأ عند فتح نافذة النادي: النادي نفسه قد عدّلها من لوحته.
export const useClubCertificateInfo = () => useLazyQuery(ClubCertificateInfo, { fetchPolicy: "network-only" });

export const useSaveClubCertificateInfo = () => useMutation(SaveClubCertificateInfo);
