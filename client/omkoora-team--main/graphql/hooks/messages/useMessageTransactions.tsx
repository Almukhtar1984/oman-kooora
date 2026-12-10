import {MutationTuple, useMutation} from "@apollo/client";
import {ArchiveMessage, MarkMessageRead, SendMessage, SetMessageStatus} from "../../"

// نظام المراسلات (العميل، 2026-12-08).

type SendVariables = { id: string; sign?: { pin: string; withStamp: boolean } | null };
export const useSendMessage = (): MutationTuple<any, SendVariables> =>
    useMutation<any, SendVariables>(SendMessage);

export const useSetMessageStatus = (): MutationTuple<any, { id: string; status: string }> =>
    useMutation<any, { id: string; status: string }>(SetMessageStatus);

export const useArchiveMessage = (): MutationTuple<any, { id: string; archived: boolean }> =>
    useMutation<any, { id: string; archived: boolean }>(ArchiveMessage);

export const useMarkMessageRead = (): MutationTuple<any, { id: string }> =>
    useMutation<any, { id: string }>(MarkMessageRead);
