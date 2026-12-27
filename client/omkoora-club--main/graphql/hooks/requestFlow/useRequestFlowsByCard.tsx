import { useLazyQuery } from "@apollo/client";
import { RequestFlowsByCard } from "../../queries/requestFlow/RequestFlow";

export const useRequestFlowsByCard = () =>
    useLazyQuery<{ requestFlowsByCard: string[] }, { card: string }>(RequestFlowsByCard, { fetchPolicy: "network-only" });
