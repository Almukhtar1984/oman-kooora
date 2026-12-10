// «الختم والتوقيع» من نافذة إضافة الرسالة (العميل، 2026-12-10).
//
// يُكتب الرمز هنا، ولا يُرسل إلا مع «تأكيد الإرسال» — فالخادم يتحقق منه ثم يكتب
// الرسالة موقّعة، أو يرفضها كلها. وحين لا يجوز التوقيع (غير مخوّل، بلا صورة، بلا
// رمز، أو مقفل) يقول السبب بدل الخانات. الملف نفسه في لوحتَي النادي والفريق.

import React, { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Group, Loader, Modal, PinInput, Stack, Text } from "@mantine/core";
import { AlertCircle, Check, Signature } from "tabler-icons-react";

import { useSignatureSettings } from "../../graphql";
import { normalizePin, PIN_CHARS, PIN_LENGTH } from "../../lib/helpers/signaturePin";
import { canStampOnSend, SignIntent, signOnSendBlocker } from "../../lib/helpers/signOnSend";

type Props = {
    opened: boolean;
    onClose: () => void;
    /** التوقيع المختار من قبل — يُعدَّل أو يُزال. */
    intent?: SignIntent | null;
    onConfirm: (intent: SignIntent) => void;
    onRemove?: () => void;
};

export const SignOnSendModal = ({ opened, onClose, intent = null, onConfirm, onRemove }: Props) => {
    const [pin, setPin] = useState("");
    const [withStamp, setWithStamp] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [getSettings, { data, loading }] = useSignatureSettings();

    useEffect(() => {
        if (!opened) return;
        getSettings();
        setPin("");
        setError(null);
        setWithStamp(intent ? intent.withStamp : true);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [opened]);

    const settings = data?.signatureSettings;
    const blocker = signOnSendBlocker(settings);
    const stampable = canStampOnSend(settings);

    const confirm = () => {
        if (normalizePin(pin).length !== PIN_LENGTH) {
            setError(`أدخل رمز التوقيع كاملاً: ${PIN_LENGTH} أرقام`);
            return;
        }
        onConfirm({ pin: normalizePin(pin), withStamp: stampable && withStamp });
        setPin("");
        onClose();
    };

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            centered
            size="md"
            zIndex={1000}
            title={<Group spacing={8}><Signature size={20} /><Text weight={700}>الختم والتوقيع</Text></Group>}
            styles={{ header: { direction: "rtl" }, body: { direction: "rtl" } }}
        >
            {loading && !settings ? (
                <Group position="center" py="lg"><Loader size="sm" /></Group>
            ) : blocker ? (
                <Stack spacing="md">
                    <Alert color="orange" icon={<AlertCircle size={16} />}>{blocker}</Alert>
                    <Group position="right"><Button variant="default" onClick={onClose}>إغلاق</Button></Group>
                </Stack>
            ) : (
                <Stack spacing="md">
                    <Text size="sm" color="dimmed">
                        تُرسل الرسالة موقّعة باسمك{stampable ? "، ومختومة إن اخترت الختم" : ""}. أدخل رمز التوقيع
                        ({PIN_LENGTH} أرقام): يُتحقَّق منه عند «تأكيد الإرسال»، ولا يُحفظ.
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

                    {stampable && (
                        <Checkbox
                            label="إضافة الختم الرسمي"
                            checked={withStamp}
                            onChange={(event) => setWithStamp(event.currentTarget.checked)}
                        />
                    )}

                    {error && <Alert color="red" icon={<AlertCircle size={16} />}>{error}</Alert>}

                    <Group position="right" spacing="xs">
                        <Button variant="default" onClick={onClose}>إلغاء</Button>
                        {intent && onRemove && (
                            <Button variant="light" color="red" onClick={() => { onRemove(); onClose(); }}>إرسال بلا توقيع</Button>
                        )}
                        <Button leftIcon={<Check size={16} />} onClick={confirm}>
                            {stampable && withStamp ? "اعتماد الختم والتوقيع" : "اعتماد التوقيع"}
                        </Button>
                    </Group>
                </Stack>
            )}
        </Modal>
    );
};
