// توقيع شهادات الانتساب برمزٍ واحد (العميل، 2026-12-20).
//
// المفوَّض بالتوقيع يختار ما ينتظر — واحدةً أو كلها — ويكتب رمزه مرةً واحدة، فتصدر كلها
// موقّعة، ومختومة إن خُوِّل بالختم. والخادم يعيد كل فحص: هذا تيسيرٌ لا حماية.

import React, { useEffect, useState } from "react";
import { Alert, Button, Group, Modal, PasswordInput, Stack, Text } from "@mantine/core";
import { AlertCircle, Signature } from "tabler-icons-react";

import { useCertificateSigning, useSignTeamCertificates } from "../../graphql";
import { errorMessage, normalizePin, PIN_LENGTH } from "../../lib/helpers/signaturePin";

type Props = {
    ids: string[];
    opened: boolean;
    onClose: () => void;
    onSigned: (result: any) => void;
    /** يفتح «بيانات الشهادة» حين تنقص بيانات الإشهار. */
    onOpenInfo?: () => void;
};

export const certificatesLabel = (n: number) =>
    n === 1 ? "شهادة واحدة" : n === 2 ? "شهادتان" : n % 100 >= 3 && n % 100 <= 10 ? `${n} شهادات` : `${n} شهادة`;

export const SignCertificatesModal = ({ ids, opened, onClose, onSigned, onOpenInfo }: Props) => {
    const [loadState, { data }] = useCertificateSigning();
    const [sign, { loading }] = useSignTeamCertificates();
    const [pin, setPin] = useState("");
    const [problem, setProblem] = useState<string | null>(null);

    useEffect(() => {
        if (!opened) return;
        setPin("");
        setProblem(null);
        loadState();
    }, [opened]);

    const state = data?.certificateSigning;
    const blocked = state?.dataProblem || (!state?.canSign && state?.blocker);

    const submit = async () => {
        if (normalizePin(pin).length !== PIN_LENGTH) { setProblem(`أدخل رمز التوقيع (${PIN_LENGTH} أرقام)`); return; }
        setProblem(null);
        try {
            const result = await sign({ variables: { ids, pin } });
            setPin("");
            onSigned(result?.data?.signTeamCertificates);
        } catch (failure) {
            setPin("");
            setProblem(errorMessage(failure, "تعذّر التوقيع"));
        }
    };

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            centered
            title={<Group spacing={8}><Signature size={20} /><Text weight={700}>توقيع شهادات الانتساب</Text></Group>}
            styles={{ header: { direction: "rtl" }, body: { direction: "rtl" } }}
        >
            <Stack spacing="sm">
                <Text size="sm">
                    {`تصدر ${certificatesLabel(ids.length)} ${state?.withStamp ? "موقّعةً ومختومةً بختم النادي" : "موقّعةً"} برمزك، ويُبلَّغ كل فريقٍ بشهادته.`}
                </Text>
                {state?.dataProblem && (
                    <Alert color="orange" icon={<AlertCircle size={16} />}>
                        {state.dataProblem}
                        {onOpenInfo && (
                            <Button size="xs" variant="subtle" ml="xs" onClick={onOpenInfo}>بيانات الشهادة</Button>
                        )}
                    </Alert>
                )}
                {!state?.dataProblem && state && !state.canSign && state.blocker && (
                    <Alert color="orange" icon={<AlertCircle size={16} />}>{state.blocker}</Alert>
                )}
                <PasswordInput
                    label="رمز التوقيع"
                    inputMode="numeric"
                    maxLength={PIN_LENGTH}
                    autoComplete="off"
                    value={pin}
                    onChange={(event) => setPin(event.currentTarget.value)}
                    onKeyDown={(event) => { if (event.key === "Enter") submit(); }}
                    disabled={Boolean(blocked)}
                    data-autofocus
                />
                {problem && <Alert color="red" icon={<AlertCircle size={16} />}>{problem}</Alert>}
                <Group position="right" spacing="xs">
                    <Button variant="outline" onClick={onClose}>إلغاء</Button>
                    <Button leftIcon={<Signature size={16} />} loading={loading} disabled={Boolean(blocked) || ids.length === 0} onClick={submit}>
                        {ids.length > 1 ? `توقيع ${certificatesLabel(ids.length)}` : "توقيع الشهادة"}
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
};

export default SignCertificatesModal;
