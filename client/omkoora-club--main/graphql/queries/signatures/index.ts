import { gql } from "@apollo/client";

// التوقيع والختم الرسمي، والخطاب الرسمي (العميل، 2026-12-08).
// الحقول مكتوبة كاملةً في كل وثيقة — لا مقاطع مركّبة — كي يتحقق منها
// tests/test-client-graphql.mjs في الخادم.

export const OfficialLetterQuery = gql`
    query OfficialLetter($idMessage: ID!) {
        officialLetter(idMessage: $idMessage) {
            id
            reference
            date
            subject
            bodyHtml
            clubName
            clubLogo
            teamName
            teamLogo
            senderParty
            recipientName
            recipientLine
            recipientTo
            recipientCourtesy
            senderName
            senderTitle
            signed
            signatureValid
            signedAt
            withStamp
            signatureImage
            stampImage
            party
            canSign
            canStamp
            signBlocker
        }
    }
`;

export const SignMessageMutation = gql`
    mutation SignMessage($idMessage: ID!, $pin: String!, $withStamp: Boolean) {
        signMessage(idMessage: $idMessage, pin: $pin, withStamp: $withStamp) {
            id
            reference
            date
            subject
            bodyHtml
            clubName
            clubLogo
            teamName
            teamLogo
            senderParty
            recipientName
            recipientLine
            recipientTo
            recipientCourtesy
            senderName
            senderTitle
            signed
            signatureValid
            signedAt
            withStamp
            signatureImage
            stampImage
            party
            canSign
            canStamp
            signBlocker
        }
    }
`;

export const SignatureSettingsQuery = gql`
    query SignatureSettings {
        signatureSettings {
            scope
            entityName
            canManage
            me {
                idUser
                name
                title
                canSign
                canStamp
                signerTitle
                hasPin
                isMe
                personalSignature { id kind preview updatedAt }
            }
            pin { hasPin locked lockedUntil remaining changedAt }
            signature { id kind preview updatedAt }
            stamp { id kind preview updatedAt }
            accounts {
                idUser
                name
                title
                canSign
                canStamp
                signerTitle
                hasPin
                isMe
                personalSignature { id kind preview updatedAt }
            }
            audit { id action label actorName targetName idMessage subject withStamp detail createdAt }
        }
    }
`;

export const UploadSignatureAssetMutation = gql`
    mutation UploadSignatureAsset($kind: String!, $file: Upload!, $idUser: ID) {
        uploadSignatureAsset(kind: $kind, file: $file, idUser: $idUser) {
            scope
            entityName
            canManage
            me {
                idUser
                name
                title
                canSign
                canStamp
                signerTitle
                hasPin
                isMe
                personalSignature { id kind preview updatedAt }
            }
            pin { hasPin locked lockedUntil remaining changedAt }
            signature { id kind preview updatedAt }
            stamp { id kind preview updatedAt }
            accounts {
                idUser
                name
                title
                canSign
                canStamp
                signerTitle
                hasPin
                isMe
                personalSignature { id kind preview updatedAt }
            }
            audit { id action label actorName targetName idMessage subject withStamp detail createdAt }
        }
    }
`;

export const RemoveSignatureAssetMutation = gql`
    mutation RemoveSignatureAsset($kind: String!, $idUser: ID) {
        removeSignatureAsset(kind: $kind, idUser: $idUser) {
            scope
            entityName
            canManage
            me {
                idUser
                name
                title
                canSign
                canStamp
                signerTitle
                hasPin
                isMe
                personalSignature { id kind preview updatedAt }
            }
            pin { hasPin locked lockedUntil remaining changedAt }
            signature { id kind preview updatedAt }
            stamp { id kind preview updatedAt }
            accounts {
                idUser
                name
                title
                canSign
                canStamp
                signerTitle
                hasPin
                isMe
                personalSignature { id kind preview updatedAt }
            }
            audit { id action label actorName targetName idMessage subject withStamp detail createdAt }
        }
    }
`;

export const SetSignatureGrantMutation = gql`
    mutation SetSignatureGrant($idUser: ID!, $canSign: Boolean!, $canStamp: Boolean!, $signerTitle: String) {
        setSignatureGrant(idUser: $idUser, canSign: $canSign, canStamp: $canStamp, signerTitle: $signerTitle) {
            scope
            entityName
            canManage
            me {
                idUser
                name
                title
                canSign
                canStamp
                signerTitle
                hasPin
                isMe
                personalSignature { id kind preview updatedAt }
            }
            pin { hasPin locked lockedUntil remaining changedAt }
            signature { id kind preview updatedAt }
            stamp { id kind preview updatedAt }
            accounts {
                idUser
                name
                title
                canSign
                canStamp
                signerTitle
                hasPin
                isMe
                personalSignature { id kind preview updatedAt }
            }
            audit { id action label actorName targetName idMessage subject withStamp detail createdAt }
        }
    }
`;

export const SetSignaturePinMutation = gql`
    mutation SetSignaturePin($newPin: String!, $currentPin: String, $password: String) {
        setSignaturePin(newPin: $newPin, currentPin: $currentPin, password: $password) {
            hasPin
            locked
            lockedUntil
            remaining
            changedAt
        }
    }
`;
