import {useLazyQuery, useMutation} from "@apollo/client";
import {AttachMemberToTeam, SearchClubMembers} from "../../";

export const useSearchClubMembers = () => useLazyQuery(SearchClubMembers, { fetchPolicy: "network-only" });

export const useAttachMemberToTeam = () =>
    useMutation<any, { idAssembly: string; idTeam: string }>(AttachMemberToTeam);
