import { gql } from "@apollo/client";

// قائمة أسعار النادي — كل الأنواع تُعاد، المسعّرة وغير المسعّرة.
export const ClubFees = gql`
    query ClubFees {
        clubFees {
            id
            fee_type
            label
            amount
            active
            fallbackLabel
            fallbackAmount
        }
    }
`;

// النادي يسعّر خدمة أو يوقفها.
export const SaveClubFee = gql`
    mutation SaveClubFee($fee_type: String!, $amount: Float, $active: Boolean) {
        saveClubFee(fee_type: $fee_type, amount: $amount, active: $active) {
            id
            fee_type
            label
            amount
            active
        }
    }
`;

// المدفوعات: النادي يرى مدفوعات ناديه، والفريق يرى مدفوعاته هو.
export const RequestPayments = gql`
    query RequestPayments($status: String, $idTeam: ID) {
        requestPayments(status: $status, idTeam: $idTeam) {
            id
            fee_type
            label
            amount
            status
            reference_number
            payment_method
            gateway_txn_id
            receipt
            note
            year
            certificate_year
            decision_note
            entity_type
            subject
            subject_card
            subject_birth
            subject_age
            paid_at
            decided_at
            createdAt
            team { id name }
        }
    }
`;

// النادي يطالب فريقاً برسوم طلب بعينه.
export const CreateRequestPayment = gql`
    mutation CreateRequestPayment($content: contentRequestPayment!) {
        createRequestPayment(content: $content) {
            id
            status
            amount
            label
        }
    }
`;

// النادي يعتمد الإيصال أو يرفضه مع السبب. واعتماد إيصال «انتساب فريق للنادي» يُنشئ شهادة
// السنة: year لمطالبةٍ لا سنة لها، وpin يوقّعها الآن (العميل، 2026-12-20).
export const DecidePayment = gql`
    mutation DecidePayment($id: ID!, $status: String!, $note: String, $year: Int, $pin: String) {
        decidePayment(id: $id, status: $status, note: $note, year: $year, pin: $pin) {
            status
            message
        }
    }
`;

// النادي يطالب عدّة فرق بالرسوم نفسها دفعةً واحدة («تحديد الكل»). ويعود بما أُنشئ،
// والفرق التي تُخطّيت لأن عليها المطالبة نفسها قائمة، وجملةٍ تقولهما.
export const CreateRequestPayments = gql`
    mutation CreateRequestPayments($content: contentRequestPayments!, $idTeams: [ID!]!) {
        createRequestPayments(content: $content, idTeams: $idTeams) {
            created { id status amount label team { id name } }
            skipped { id name }
            message
        }
    }
`;

// النادي يسحب مطالبةً لم تُدفع بعد (مكررة أو خاطئة).
export const WithdrawRequestPayment = gql`
    mutation WithdrawRequestPayment($id: ID!, $reason: String) {
        withdrawRequestPayment(id: $id, reason: $reason) {
            status
            message
        }
    }
`;

// النادي صاحب المطالبة يعدّل مبلغاً خاطئاً بسببٍ يراه الفريق (2026-12-27).
export const UpdateRequestPaymentAmount = gql`
    mutation UpdateRequestPaymentAmount($id: ID!, $amount: Float!, $reason: String!) {
        updateRequestPaymentAmount(id: $id, amount: $amount, reason: $reason) {
            status
            message
        }
    }
`;
