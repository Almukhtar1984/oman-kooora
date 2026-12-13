import { Alert, Badge, Button, Group, Modal, Paper, Stack, Text } from "@mantine/core";
import React, { useState } from "react";
import { ArrowBackUp, BuildingCommunity, Send } from "tabler-icons-react";
import { useSendMinutesToClub } from "../../graphql";
import { SUBMISSION_COLORS, unsignedNames } from "../../lib/helpers/teamMinutes";
import { SubmissionTrack } from "./SubmissionTrack";
import { errorText, toast } from "./feedback";

// محضر الفريق عند ناديه (طلب العميل 2026-12-13): زر الإرسال بعد اعتماده في الفريق، ثم
// متابعة ما فعله النادي به. لا يظهر لمحاضر النادي نفسه. الملف نفسه في اللوحتين.

export const ClubSubmission = ({ minutes }: { minutes: any }) => {
    const [send, { loading: sending }] = useSendMinutesToClub();
    const [asking, setAsking] = useState(false);
    const submissions: any[] = minutes.clubSubmissions || [];
    const [latest, ...earlier] = submissions;
    const canSend = Boolean(minutes.canSendToClub);
    if (!latest && !canSend) return null;

    const unsigned = unsignedNames(minutes.document?.signers);
    const again = Boolean(latest);

    const submit = async () => {
        try {
            await send({ variables: { id: minutes.id, idVersion: minutes.document.idVersion } });
            toast().success("أُرسل المحضر إلى النادي");
        } catch (error) {
            toast().error(errorText(error));
        } finally {
            setAsking(false);
        }
    };

    return (
        <Paper withBorder radius="md" p="md" sx={{ background: "#F8FAFF" }}>
            <Group position="apart" spacing="sm" mb={latest ? "sm" : 0}>
                <Group spacing={8}>
                    <BuildingCommunity size={18} color="#1E40AF" />
                    <Text weight={700} color="#1E3A8A">المحضر عند النادي</Text>
                    {latest ? <Badge color={SUBMISSION_COLORS[latest.status] || "gray"} variant="filled" radius="sm">{latest.statusLabel}</Badge> : null}
                    {submissions.length > 1 || minutes.version > 1 ? (latest ? <Badge color="grape" variant="light" radius="sm">النسخة {latest.version}</Badge> : null) : null}
                </Group>
                {canSend ? (
                    <Button leftIcon={<Send size={16} />} onClick={() => setAsking(true)}>
                        {again ? `إرسال النسخة ${minutes.version} إلى النادي` : "إرسال إلى النادي"}
                    </Button>
                ) : null}
            </Group>

            {!latest ? <Text size="sm" color="dimmed" mt={6}>اعتُمد المحضر في الفريق ولم يُرسل بعد. أرسله ليراجعه النادي ويعتمده.</Text> : (
                <Stack spacing="sm">
                    <SubmissionTrack submission={latest} />
                    {latest.status === "returned" && latest.returnNote ? (
                        <Alert color="orange" icon={<ArrowBackUp size={16} />} title="ملاحظات النادي">
                            <Text size="sm" sx={{ whiteSpace: "pre-wrap" }}>{latest.returnNote}</Text>
                        </Alert>
                    ) : null}
                    {minutes.version > latest.version && !canSend ? (
                        <Text size="sm" color="dimmed">النسخة {minutes.version} قيد الإعداد — تُرسل إلى النادي بعد اعتمادها في الفريق.</Text>
                    ) : null}
                    {earlier.length ? (
                        <Text size="xs" color="dimmed">
                            ما أُرسل قبلها: {earlier.map((row) => `النسخة ${row.version} (${row.statusLabel}، أُرسلت ${row.sentAt})`).join("، ")}
                        </Text>
                    ) : null}
                </Stack>
            )}

            <Modal opened={asking} onClose={() => setAsking(false)} title="إرسال المحضر إلى النادي" centered>
                <Stack>
                    <Text size="sm">
                        تصل النادي النسخة المعتمدة {minutes.version > 1 ? `(النسخة ${minutes.version}) ` : ""}كما هي بحضورها ومرفقاتها، ليعتمدها أو يعيدها بملاحظات. ولا يرى النادي اجتماعات الفريق الأخرى ولا مسوداته.
                    </Text>
                    {latest?.isOpen ? <Text size="sm">وتحلّ محلّ النسخة {latest.version} التي لم يقرّر فيها النادي بعد.</Text> : null}
                    {unsigned.length ? (
                        <Alert color="yellow" p="xs">
                            <Text size="sm">لم يوقّعه بعد: {unsigned.join("، ")}. يمكنك إرساله الآن، ويظهر التوقيع للنادي حين يُضاف.</Text>
                        </Alert>
                    ) : null}
                    <Group position="right">
                        <Button variant="default" onClick={() => setAsking(false)}>رجوع</Button>
                        <Button leftIcon={<Send size={16} />} loading={sending} onClick={submit}>إرسال</Button>
                    </Group>
                </Stack>
            </Modal>
        </Paper>
    );
};

export default ClubSubmission;
