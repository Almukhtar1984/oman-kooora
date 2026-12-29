import {MutationTuple, useMutation} from "@apollo/client";
import {RegisterMember} from "../../"

interface VariableProps {
    content: {
        first_name:       string;
        second_name:      string;
        third_name?:      string;
        tribe:            string;
        date_birth:       string | null;
        card_number:      string;
        phone:            string;
        gender?:          string | null;
        type?:            string | null;
        personal_picture?: any;
        nationalID?:      any;
        nationalIDBack?:  any;
        // استمارة طلب العضوية، وتعهد ولي الأمر لمن هو دون 18، ومرفقات أخرى.
        membership_form?: File | null;
        guardian_form?:   File | null;
        attachments?:     File[];
        attachment_labels?: string[];
    };
}

export const useRegisterMember = (): MutationTuple<any, VariableProps> => {
    return useMutation<any, VariableProps>(RegisterMember);
};
