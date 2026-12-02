import {useMutation, useQuery} from "@apollo/client";
import {ClubModulePresets, SetClubModules} from "../../"

export const useClubModulePresets = () => useQuery(ClubModulePresets);

export const useSetClubModules = () =>
    useMutation<any, { idClub: string; disabled: string[] }>(SetClubModules);
