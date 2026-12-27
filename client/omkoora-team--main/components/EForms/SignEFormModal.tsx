// توقيع الاستمارة برمز المفوَّض (العميل، 2026-12-20).
//
// يوقّع مفوَّض الجهة خانتها برمزه، ومعه ختمها إن خُوِّل به — كشهادات الانتساب والمراسلات.
// والخادم يعيد كل فحص: هذا تيسيرٌ لا حماية.
import React, { useEffect, useState } from "react";
import { Alert, Button, Group, Modal, PasswordInput, Stack, Text } from "@mantine/core";
import { AlertCircle, Signature } from "tabler-icons-react";

import { useSignEForm } from "../../graphql";
import { errorMessage, normalizePin, PIN_LENGTH } from "../../lib/helpers/signaturePin";

type Props = {
    form: { id: string; form_label?: string | null; serial?: string | null; subject?: string | null; slotLabel?: string | null } | null;
    opened: boolean;
    onClose: () => void;
    onSigned?: (result: any) => void;
};

export const SignEFormModal = ({ form, opened, onClose, onSigned }: Props) => {
    const [sign, { loading }] = useSignEForm();
    const [pin, setPin] = useState("");
    const [problem, setProblem] = useState<string | null>(null);

    useEffect(() => {
        if (!opened) return;
        setPin("");
        setProblem(null);
    }, [opened]);

    const submit = async () => {
        if (!form) return;
        if (normalizePin(pin).length !== PIN_LENGTH) { setProblem(`أدخل رمز التوقيع (${PIN_LENGTH} أرقام)`); return; }
        setProblem(null);
        try {
            const result = await sign({ variables: { id: form.id, pin } });
            setPin("");
            onSigned?.(result?.data?.signEForm);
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
            title={<Group spacing={8}><Signature size={20} /><Text weight={700}>توقيع الاستمارة</Text></Group>}
            styles={{ header: { direction: "rtl" }, body: { direction: "rtl" } }}
        >
            <Stack spacing="sm">
                <Text size="sm">
                    {`${form?.form_label || "الاستمارة"} ${form?.serial || ""}${form?.subject ? ` — ${form.subject}` : ""}`}
                </Text>
                <Text size="sm" color="dimmed">
                    {`تُوقَّع${form?.slotLabel ? ` في خانة «${form.slotLabel}»` : ""} باسمك وصفتك، ومعها ختم جهتك إن كنت مخوّلاً به. وبعد أول توقيعٍ تُجمَّد بيانات الاستمارة.`}
                </Text>
                <PasswordInput
                    label="رمز التوقيع"
                    inputMode="numeric"
                    maxLength={PIN_LENGTH}
                    autoComplete="off"
                    value={pin}
                    onChange={(event) => setPin(event.currentTarget.value)}
                    onKeyDown={(event) => { if (event.key === "Enter") submit(); }}
                    data-autofocus
                />
                {problem && <Alert color="red" icon={<AlertCircle size={16} />} role="alert">{problem}</Alert>}
                <Group position="right" spacing="xs">
                    <Button variant="outline" onClick={onClose}>إلغاء</Button>
                    <Button leftIcon={<Signature size={16} />} loading={loading} onClick={submit}>توقيع</Button>
                </Group>
            </Stack>
        </Modal>
    );
};

export default SignEFormModal;
