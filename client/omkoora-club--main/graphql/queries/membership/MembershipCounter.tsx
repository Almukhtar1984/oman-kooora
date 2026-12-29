import { gql } from "@apollo/client";

// «الرقم التالي» في العضوية: آخر رقمٍ أُعطي، والذي يأخذه العضو التالي.
export const MembershipCounter = gql`
    query MembershipCounter {
        membershipCounter { last next }
    }
`;

// يرفعه النادي ليتبع دفتره الورقي — يُرفع ولا يُنزَل (الخادم يرفض الإنزال).
export const RaiseMembershipCounter = gql`
    mutation RaiseMembershipCounter($next: Int!) {
        raiseMembershipCounter(next: $next) { last next }
    }
`;
