import { MutationTuple, useMutation, useQuery } from "@apollo/client";
import {
    AddCollectionPayers, CancelTeamCollection, CollectionCandidates, CreateTeamCollection, TeamCollections,
} from "../../queries/collections";

export type CollectionPayerInput = { id_person?: string; name?: string; phone?: string };

export const useTeamCollections = () => useQuery<any>(TeamCollections, { fetchPolicy: "cache-and-network" });

export const useCollectionCandidates = (skip = false) =>
    useQuery<any>(CollectionCandidates, { fetchPolicy: "cache-and-network", skip });

export const useCreateTeamCollection = (): MutationTuple<any, { content: Record<string, unknown> }> =>
    useMutation(CreateTeamCollection);

export const useAddCollectionPayers = (): MutationTuple<any, { id: string; payers: CollectionPayerInput[] }> =>
    useMutation(AddCollectionPayers);

export const useCancelTeamCollection = (): MutationTuple<any, { id: string }> => useMutation(CancelTeamCollection);
