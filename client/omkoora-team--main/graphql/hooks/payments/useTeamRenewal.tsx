import { useQuery } from "@apollo/client";
import { TeamRenewal } from "../../";

// يُسأل مع كل صفحة: المهلة تمضي والنادي يمدّد أو يعتمد من لوحته.
export const useTeamRenewal = (skip = false) =>
    useQuery<any>(TeamRenewal, { fetchPolicy: "cache-and-network", skip });
