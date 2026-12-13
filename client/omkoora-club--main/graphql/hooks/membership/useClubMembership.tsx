import { LazyQueryResultTuple, useLazyQuery } from "@apollo/client";
import { ClubMembership, ClubMembershipExport } from "../../";

export interface MembershipFilters {
    kind?: string | null;
    status?: string | null;
    subscription?: string | null;
    search?: string | null;
    sort?: string;
    direction?: string;
}

interface VariableProps extends MembershipFilters {
    page?: number;
    limit?: number;
}

export const useClubMembership = (): LazyQueryResultTuple<any, VariableProps> => {
    return useLazyQuery<any, VariableProps>(ClubMembership);
};

export const useClubMembershipExport = (): LazyQueryResultTuple<any, MembershipFilters> => {
    return useLazyQuery<any, MembershipFilters>(ClubMembershipExport, { fetchPolicy: "no-cache" });
};
