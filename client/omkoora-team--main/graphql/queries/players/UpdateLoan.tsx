import { gql } from "@apollo/client";

// تاريخا إعارةٍ قائمة — «تجديد العقد» (2026-12-29). updateTransfer بلا قرارٍ لا يحفظ شيئاً.
export const UpdateLoan = gql`
    mutation UpdateLoan($id: ID!, $date_start: String, $date_end: String) {
        updateLoan(id: $id, date_start: $date_start, date_end: $date_end) {
            status
        }
    }
`;
