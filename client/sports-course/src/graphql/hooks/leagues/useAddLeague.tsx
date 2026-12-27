import { MutationTuple,useMutation } from "@apollo/client";
import { AddLeague } from "../../";


interface VariableProps {
    content: {
        name: string;
        numberTeams: number;
        numberGroups: number;
        description: string;

        startDate?: string;
        expiryDate?: string;

        inscriptionStartDate?: string;
        inscriptionExpiryDate?: string;

        internalplayer?: number;
        externalplayer?: number;

        id_club?: string;

        adminEmail?: string;
        adminPassword?: string;

        // دورة النادي: تُدعى فرقه كلها «بانتظار ردّها».
        inviteClubTeams?: boolean;
    };
}

export const useAddLeague = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(AddLeague);
};