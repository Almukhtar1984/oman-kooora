import {gql} from "@apollo/client";

export const AllMessagesSender = gql`
    query AllMessageSender($idTeam: ID) {
        allMessageTeamSender(idTeam: $idTeam) {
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

            # نظام المراسلات (العميل، 2026-12-08): رقم المعاملة، وحالتها عند المستقبِل،
            # والمسودات، وأرشفة نسختك.
            reference
            status
            read_at
            is_draft
            sender_archived
            sender_name

            club_sender {
                id
            }
            team_sender {
                id
                name
            }
            team_receiver {
                id
                name
            }
            # رسالة الفريق بلا فريقٍ مستقبِل تصل ناديه.
            club_receiver {
                id
                name
            }

            createdAt
            updatedAt
        }
    }
`;
