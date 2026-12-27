import { useLazyQuery, useMutation } from "@apollo/client";
import { EFormQuery, MyEFormsQuery, RequestEFormsQuery, SignEFormMutation } from "../../queries/eForms";

// الاستمارات تُقرأ من الخادم في كل فتح: يوقّعها طرفٌ آخر، أو يصدر إصدارٌ جديد. والتوقيع
// يعيد قراءة ما يعرض حالها.
export const useRequestEForms = () => useLazyQuery(RequestEFormsQuery, { fetchPolicy: "network-only" });
export const useMyEForms = () => useLazyQuery(MyEFormsQuery, { fetchPolicy: "network-only" });
export const useEForm = () => useLazyQuery(EFormQuery, { fetchPolicy: "network-only" });
export const useSignEForm = () => useMutation(SignEFormMutation, { refetchQueries: [RequestEFormsQuery, MyEFormsQuery] });
