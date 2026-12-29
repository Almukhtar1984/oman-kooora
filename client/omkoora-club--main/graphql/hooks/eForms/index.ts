import { useLazyQuery, useMutation, useQuery } from "@apollo/client";
import {
    EFormQuery, MemberEFormAcceptedQuery, MyEFormsQuery, RequestEFormsQuery, SetMemberEFormAcceptedMutation, SignEFormMutation,
} from "../../queries/eForms";

// الاستمارات تُقرأ من الخادم في كل فتح: يوقّعها طرفٌ آخر، أو يصدر إصدارٌ جديد. والتوقيع
// يعيد قراءة ما يعرض حالها.
export const useRequestEForms = () => useLazyQuery(RequestEFormsQuery, { fetchPolicy: "network-only" });
export const useMyEForms = () => useLazyQuery(MyEFormsQuery, { fetchPolicy: "network-only" });
export const useEForm = () => useLazyQuery(EFormQuery, { fetchPolicy: "network-only" });
export const useSignEForm = () => useMutation(SignEFormMutation, { refetchQueries: [RequestEFormsQuery, MyEFormsQuery] });

// خيار النادي: يقرؤه النادي وفرقه (نافذة «تسجيل عضو جديد»)، ويكتبه النادي.
export const useMemberEFormAccepted = (options: { skip?: boolean } = {}) =>
    useQuery(MemberEFormAcceptedQuery, { fetchPolicy: "cache-and-network", skip: options.skip });
export const useSetMemberEFormAccepted = () => useMutation(SetMemberEFormAcceptedMutation, { refetchQueries: [MemberEFormAcceptedQuery] });
