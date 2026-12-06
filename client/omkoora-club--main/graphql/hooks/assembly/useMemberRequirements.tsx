import {useMutation, useQuery} from "@apollo/client";
import {MemberAttachmentRequirements, SetMemberAttachmentRequirements} from "../../";

export const useMemberAttachmentRequirements = (options: { skip?: boolean } = {}) =>
    useQuery<{ memberAttachmentRequirements: string[] }>(MemberAttachmentRequirements, {
        fetchPolicy: "cache-and-network",
        skip: options.skip,
    });

export const useSetMemberAttachmentRequirements = () =>
    useMutation<{ setMemberAttachmentRequirements: string[] }, { items: string[]; idClub?: string }>(
        SetMemberAttachmentRequirements,
        {refetchQueries: [{query: MemberAttachmentRequirements}]},
    );
