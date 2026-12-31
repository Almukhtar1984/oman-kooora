import { gql,  } from "@apollo/client";

export const CURRENT_USER = gql`
  query CurrentUser {
    currentUser {
      id
      email
      role
      activation
      # لوحة الفريق مقفلة حتى يجدّد انتسابه (2026-12-31): لا تُعرض إلا صفحة التجديد.
      renewal_locked
      createdAt
      updatedAt

      permission {
        members
        technicals
        players
        assembly
        inbox
        outbox
        meeting
        meeting_scope
        forms
        permissions
        complaints
        expenses
        blogs
      }
      
      person {
        id
        personal_picture
        first_name
        second_name
        third_name
        tribe
        phone
        card_number
        date_birth
        
        createdAt
        updatedAt

        member {
          id
          classification
          team {
            id
            name
            logo
            enableAddPlayer
            club {
              id
              name
              logo
              disabled_modules
            }
          }
        }
      }
    }
  }
`;