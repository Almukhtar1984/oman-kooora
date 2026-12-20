import { Alert, Button, Group, Modal, PinInput, Stack, Text } from "@mantine/core";
import React, { useEffect, useState } from "react";
import { AlertCircle, RubberStamp, Signature } from "tabler-icons-react";
import { useSignMeetingMinutes, useSignatureSettings } from "../../graphql";
import { normalizePin, PIN_CHARS, PIN_LENGTH } from "../../lib/helpers/signaturePin";
import { SignatureSettingsModal } from "../Messages/SignatureSettingsModal";
import { errorText, toast } from "./feedback";

// توقيع المحضر المعتمد برمز التوقيع نفسه المستعمل في المراسلات (وثيقة العميل، القسم
// 11). من لم يعيّن رمزاً يعيّنه من هنا. والرمز يُرسل مرةً ويُمحى. ورئيس الاجتماع المخوَّل
// الختمَ يُقال له قبل الرمز إن توقيعه يحمل ختم الجهة (2026-12-20). الملف نفسه في اللوحتين.

type Props = { opened: boolean; onClose: () => void; minutes: any };

export const MinutesSignModal = ({ opened, onClose, minutes }: Props) => {
    const [pin, setPin] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [getSettings, { data }] = useSignatureSettings();
    const [sign, { loading }] = useSignMeetingMinutes();

    useEffect(() => {
        if (!opened) return;
        setPin("");
        setError(null);
        getSettings();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [opened]);

    const settings = data?.signatureSettings;
    const needsPin = Boolean(settings) && !settings.pin?.hasPin;

    const submit = async () => {
        if (normalizePin(pin).length !== PIN_LENGTH) { setError(`أدخل رمز التوقيع كاملاً: ${PIN_LENGTH} أرقام`); return; }
        setError(null);
        try {
            await sign({ variables: { id: minutes.id, idVersion: minutes.document.idVersion, pin: normalizePin(pin) } });
            toast().success("تم توقيع المحضر");
            onClose();
        } catch (failure) {
            setError(errorText(failure));
        } finally {
            setPin("");
        }
    };

    return (
        <>
            <Modal opened={opened && !settingsOpen} onClose={onClose} centered title={<Group spacing={8}><Signature size={20} /><Text weight={700}>توقيع المحضر</Text></Group>}>
                {needsPin ? (
                    <Stack>
                        <Alert color="orange" icon={<AlertCircle size={16} />}>لم تعيّن رمز التوقيع بعد. عيّنه أولاً، وارفع صورة توقيعك إن أردت ظهورها على المحضر.</Alert>
                        <Group position="right">
                            <Button variant="default" onClick={onClose}>رجوع</Button>
                            <Button onClick={() => setSettingsOpen(true)}>إعدادات التوقيع</Button>
                        </Group>
                    </Stack>
                ) : (
                    <Stack>
                        <Text size="sm" color="dimmed">توقّع على {minutes?.reference} — النسخة {minutes?.document?.version} كما اعتُمدت. أدخل رمز التوقيع ({PIN_LENGTH} أرقام).</Text>
                        {minutes?.permissions?.signsWithStamp ? (
                            <Alert color="blue" icon={<RubberStamp size={16} />}>بصفتك رئيس الاجتماع، يُوضع الختم الرسمي بجانب توقيعك.</Alert>
                        ) : null}
                        <Group position="center" dir="ltr">
                            <PinInput length={PIN_LENGTH} mask type={PIN_CHARS} inputMode="numeric" value={pin} onChange={setPin} error={Boolean(error)} autoFocus aria-label="رمز التوقيع" />
                        </Group>
                        {error ? <Alert color="red" icon={<AlertCircle size={16} />}>{error}</Alert> : null}
                        <Group position="right">
                            <Button variant="default" onClick={onClose}>رجوع</Button>
                            <Button leftIcon={<Signature size={16} />} loading={loading} onClick={submit}>توقيع</Button>
                        </Group>
                    </Stack>
                )}
            </Modal>
            {settingsOpen ? <SignatureSettingsModal opened onClose={() => { setSettingsOpen(false); getSettings(); }} /> : null}
        </>
    );
};

export default MinutesSignModal;
