import { gql } from "@apollo/client";

// «المدفوعات والمطالبات المالية» (2026-12-27): مطالبات الفريق ودافعوها، والمال إلى حساب الفريق.
const COLLECTION_FIELDS = `
    id
    title
    reason
    reason_label
    note
    amount
    open_amount
    due_date
    status
    public_url
    public_whatsapp_url
    createdAt
    payer_count
    paid_count
    unpaid_count
    test_count
    paid_total
    expected_total
    remaining_total
    payers {
        id
        kind
        name
        phone
        amount
        status
        paid_amount
        paid_at
        receipt_no
        gateway_txn_id
        test
        link
        whatsapp_url
    }
`;

export const TeamCollections = gql`
    query TeamCollections {
        teamCollections {
            account_ready
            linking_enabled
            account_mode
            can_link
            collections { ${COLLECTION_FIELDS} }
            attention {
                id
                reason
                reason_label
                amount
                gateway_txn_id
                payer_name
                collection_title
                at
                test
            }
        }
    }
`;

export const CollectionCandidates = gql`
    query CollectionCandidates {
        collectionCandidates { id_person name role }
    }
`;

export const CreateTeamCollection = gql`
    mutation CreateTeamCollection($content: teamCollectionInput!) {
        createTeamCollection(content: $content) { ${COLLECTION_FIELDS} }
    }
`;

export const AddCollectionPayers = gql`
    mutation AddCollectionPayers($id: ID!, $payers: [collectionPayerInput!]!) {
        addCollectionPayers(id: $id, payers: $payers) { ${COLLECTION_FIELDS} }
    }
`;

export const CancelTeamCollection = gql`
    mutation CancelTeamCollection($id: ID!) {
        cancelTeamCollection(id: $id) { status message }
    }
`;
