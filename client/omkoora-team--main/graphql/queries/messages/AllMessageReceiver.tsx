import {gql} from "@apollo/client";

export const AllMessageReceiver = gql`
    query AllMessageReceiver($idTeam: ID) {
        allMessageTeamReceiver(idTeam: $idTeam) {
            id
            subject
            content
            priority
            logo
            attachment {
                id
                content
            }
            # عدد التعليقات يظهر في القائمة، كي لا يبقى التعليق مخفياً خلف الخيارات.
            comment {
                id
            }

            # نظام المراسلات (العميل، 2026-12-08): رقم المعاملة وحالتها وقراءتها.
            reference
            status
            read_at
            is_draft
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

            createdAt
            updatedAt
        }
    }
`;
