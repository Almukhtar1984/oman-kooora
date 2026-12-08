import {MutationTuple, useMutation} from "@apollo/client";
import {UpdateMessage} from "../../"


interface VariableProps {
    id?:          string;
    content: {
        subject:               string;
        content:               string;
        priority:              string | null;
        logo?:                 any
        attachment?:           any
        // تعديل المسودة (العميل، 2026-12-08): مستقبِلوها، ومرفقاتٌ تُزال.
        id_team_receiver?:     string | null;
        id_teams_receiver?:    string[];
        remove_attachments?:   string[];
    }
}

export const useUpdateMessage = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(UpdateMessage);
};