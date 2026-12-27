import { gql } from "@apollo/client";

// الاستمارات الإلكترونية الموقّعة (العميل، 2026-12-20). الحقول مكتوبة كاملةً في كل وثيقة — لا
// مقاطع مركّبة — كي يتحقق منها tests/test-client-graphql.mjs في الخادم.

export const RequestEFormsQuery = gql`
    query RequestEForms($id_flow: ID!) {
        requestEForms(id_flow: $id_flow) {
            id
            form_type
            form_label
            serial
            version
            status
            statusCode
            statusLabel
            subject
            changedSince
            canSign
            signBlocker
            mySlot
            slots {
                key
                label
                party
                open
                opensLabel
                signed
                signerName
                signerTitle
                signedAt
            }
            createdAt
        }
    }
`;

export const MyEFormsQuery = gql`
    query MyEForms($awaiting: Boolean) {
        myEForms(awaiting: $awaiting) {
            id
            id_flow
            form_type
            form_label
            serial
            version
            status
            statusCode
            statusLabel
            request_label
            stage_label
            subject
            canSign
            signBlocker
            mySlot
            slots {
                key
                label
                party
                open
                opensLabel
                signed
                signerName
                signerTitle
            }
            createdAt
        }
    }
`;

export const EFormQuery = gql`
    query EForm($id: ID!) {
        eForm(id: $id) {
            id
            form_type
            form_label
            template
            serial
            version
            status
            statusCode
            statusLabel
            snapshot
            changedSince
            slots {
                key
                label
                party
                signed
                valid
                signerName
                signerTitle
                signedAt
                withStamp
                signatureImage
                stampImage
            }
        }
    }
`;

export const SignEFormMutation = gql`
    mutation SignEForm($id: ID!, $pin: String!) {
        signEForm(id: $id, pin: $pin) {
            id
            statusCode
            statusLabel
        }
    }
`;
