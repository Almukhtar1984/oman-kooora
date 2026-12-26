import { useQuery } from "@apollo/client";
import { ClubRegulationsQuery } from "../../queries/regulations";

// تُقرأ من الخادم في كل فتح: ينشر النادي ويستبدل الملفات، والذاكرة المؤقتة لا تعرف.
export const useClubRegulations = () => useQuery(ClubRegulationsQuery, { fetchPolicy: "network-only" });
