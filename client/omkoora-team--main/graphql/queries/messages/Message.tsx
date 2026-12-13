import {gql} from "@apollo/client";

export const Message = gql`
    query Message($id: ID!) {
        message(id: $id) {
            id
            subject
            content
            priority
            logo
            attachment {
                id
                content
                label
            }

            comment {
                id
                content
                note
                createdAt
                attachment {
                    id
                    content
                }
                team {
                    id
                    logo
                    name
                }
                club {
                    id
                    logo
                    name
                }
            }

            club_sender {
                id
                logo
                name
            }
            team_sender {
                id
                logo
                name
            }
            team_receiver {
                id
                logo
                name
            }
            club_receiver {
                id
                name
            }

            # نظام المراسلات (العميل، 2026-12-08).
            reference
            status
            read_at
            is_draft
            draft_receivers
            sender_archived
            sender_name
            id_parent_message
            # القرار الذي حُوِّل إلى هذه المعاملة (نظام الاجتماعات).
            meetingDecision {
                id
                reference
                kindLabel
                minutesReference
            }
            # المعاملة كلها: الأصل ورُدوده.
            thread {
                id
                subject
                content
                createdAt
                sender_name
                club_sender {
                    id
                    name
                }
                team_sender {
                    id
                    name
                }
                team_receiver {
                    id
                    name
                }
                club_receiver {
                    id
                    name
                }
                attachment {
                    id
                    content
                    label
                }
            }

            createdAt
            updatedAt
        }
    }
`;
