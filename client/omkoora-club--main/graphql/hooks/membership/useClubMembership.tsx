import { LazyQueryResultTuple, useLazyQuery, useMutation } from "@apollo/client";
import { ClubFormerMembers, ClubMembership, ClubMembershipExport, OpenTransferMembership } from "../../";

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

export const useOpenTransferMembership = () =>
    useMutation<{ openTransferMembership: { status: boolean; message?: string | null } }, { id_transfer: string }>(OpenTransferMembership);

export const useClubFormerMembers = () =>
    useLazyQuery<{ allAssemblyClub: any[] }, { idClub?: string | null }>(ClubFormerMembers, { fetchPolicy: "cache-and-network" });
