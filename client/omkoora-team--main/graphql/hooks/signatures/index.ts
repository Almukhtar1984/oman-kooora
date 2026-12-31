import { useLazyQuery, useMutation } from "@apollo/client";
import {
    OfficialLetterQuery,
    RemoveSignatureAssetMutation,
    SetSignatureGrantMutation,
    SetSignatureNameInImageMutation,
    SetSignaturePinMutation,
    SignatureSettingsQuery,
    SignMessageMutation,
    UploadSignatureAssetMutation,
} from "../../queries/signatures";

// الخطاب والإعدادات يُقرآن من الخادم في كل فتح: التوقيع وتخويله يتغيّران من
// حسابٍ آخر، والذاكرة المؤقتة لا تعرف ذلك.
export const useOfficialLetter = () => useLazyQuery(OfficialLetterQuery, { fetchPolicy: "network-only" });
export const useSignMessage = () => useMutation(SignMessageMutation);
export const useSignatureSettings = () => useLazyQuery(SignatureSettingsQuery, { fetchPolicy: "network-only" });
export const useUploadSignatureAsset = () => useMutation(UploadSignatureAssetMutation);
export const useRemoveSignatureAsset = () => useMutation(RemoveSignatureAssetMutation);
export const useSetSignatureGrant = () => useMutation(SetSignatureGrantMutation);
export const useSetSignatureNameInImage = () => useMutation(SetSignatureNameInImageMutation);
export const useSetSignaturePin = () => useMutation(SetSignaturePinMutation);
