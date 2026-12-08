// «توقيع وختم» — رمز التوقيع قبل أن يُدرج التوقيع والختم في الخطاب.
//
// العميل (2026-12-08): «لا يُدرج التوقيع والختم إلا بعد إدخال الرمز الصحيح».
// الرمز يُرسل إلى الخادم ويُمحى من الخانات فوراً، صحيحاً كان أو خاطئاً.
// الملف نفسه في لوحتَي النادي والفريق.

import React, { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Group, Modal, PinInput, Stack, Text } from "@mantine/core";
import { AlertCircle, ShieldLock, Signature } from "tabler-icons-react";

import { useSignMessage } from "../../graphql";
import { errorMessage, normalizePin, PIN_CHARS, PIN_LENGTH } from "../../lib/helpers/signaturePin";

type Props = {
    opened: boolean;
    onClose: () => void;
    idMessage: string;
    /** الحساب مخوَّل بالختم والختم مرفوع. */
    canStamp?: boolean | null;
    onSigned?: (letter: any) => void;
};

export const SignMessageModal = ({ opened, onClose, idMessage, canStamp, onSigned }: Props) => {
    const [pin, setPin] = useState("");
    const [withStamp, setWithStamp] = useState(Boolean(canStamp));
    const [error, setError] = useState<string | null>(null);
    const [signMessage, { loading }] = useSignMessage();

    useEffect(() => {
        if (!opened) return;
        setPin("");
        setError(null);
        setWithStamp(Boolean(canStamp));
    }, [opened, canStamp]);

    const stamping = Boolean(canStamp && withStamp);

    const submit = async () => {
        if (normalizePin(pin).length !== PIN_LENGTH) {
            setError(`أدخل رمز التوقيع كاملاً: ${PIN_LENGTH} أرقام`);
            return;
        }
        setError(null);
        try {
            const { data } = await signMessage({ variables: { idMessage, pin, withStamp: stamping } });
            setPin("");
            onSigned?.(data?.signMessage ?? null);
            onClose();
        } catch (failure) {
            setPin("");
            setError(errorMessage(failure, "تعذّر التوقيع، حاول مرة أخرى"));
        }
    };

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            centered
            size="md"
            title={<Group spacing={8}><Signature size={20} /><Text weight={700}>توقيع وختم الرسالة</Text></Group>}
            styles={{ header: { direction: "rtl" }, body: { direction: "rtl" } }}
        >
            <Stack spacing="md">
                <Text size="sm" color="dimmed">
                    أدخل رمز التوقيع ({PIN_LENGTH} أرقام). لا يُدرج التوقيع{canStamp ? " والختم" : ""} في الخطاب
                    إلا بعد التحقق من الرمز، ويُسجَّل التوقيع باسمك وتاريخه.
                </Text>

                <Group position="center" dir="ltr">
                    <PinInput
                        length={PIN_LENGTH}
                        mask
                        type={PIN_CHARS}
                        inputMode="numeric"
                        value={pin}
                        onChange={setPin}
                        error={Boolean(error)}
                        autoFocus
                        aria-label="رمز التوقيع"
                    />
                </Group>

                {canStamp && (
                    <Checkbox
                        label="إضافة الختم الرسمي"
                        checked={withStamp}
                        onChange={(event) => setWithStamp(event.currentTarget.checked)}
                    />
                )}

                {error && <Alert color="red" icon={<AlertCircle size={16} />}>{error}</Alert>}

                <Group position="right" spacing="xs">
                    <Button variant="default" onClick={onClose}>إلغاء</Button>
                    <Button leftIcon={<ShieldLock size={16} />} loading={loading} onClick={submit}>
                        {stamping ? "توقيع وختم" : "توقيع"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
};
