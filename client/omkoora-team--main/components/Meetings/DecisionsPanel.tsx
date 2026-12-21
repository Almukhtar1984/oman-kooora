import { ActionIcon, Anchor, Box, Button, Group, Modal, Paper, Stack, Text, Tooltip } from "@mantine/core";
import Link from "next/link";
import React, { useState } from "react";
import { Gavel, Pencil, Plus, Trash } from "tabler-icons-react";
import { useDeleteMeetingDecision, useMeetingDecision } from "../../graphql";
import { AttendancePrompt } from "./AttendancePrompt";
import { DecisionBadges, DecisionProgress, DueDate } from "./DecisionBits";
import { DecisionFormModal } from "./DecisionFormModal";
import { errorText, toast } from "./feedback";

// قرارات الاجتماع وتوصياته (وثيقة العميل، القسم 8): تُسجَّل بعد انعقاده، وتدخل محضره
// تلقائياً، وتصير نافذةً باعتماده. الملف نفسه في اللوحتين.

type Props = { meeting: any; onRecordAttendance?: () => void };

export const DecisionsPanel = ({ meeting, onRecordAttendance }: Props) => {
    const perms = meeting.permissions || {};
    // ينقصه تسجيل الحضور: يُقال من يسجّله ومتى، ولمن يسجّله زرّه.
    const waiting = !perms.canAddDecision && meeting.status !== "held" ? perms.attendanceHint : null;
    const decisions: any[] = meeting.decisions || [];
    const [form, setForm] = useState<{ id: string | null } | null>(null);
    const [dropping, setDropping] = useState<any>(null);
    // القرار كاملاً (بمرفقاته) عند تعديله فقط.
    const { data } = useMeetingDecision(form?.id);
    const [remove, { loading: deleting }] = useDeleteMeetingDecision();
    const listed = decisions.find((d) => d.id === form?.id);
    const editing = form?.id ? { ...listed, ...(data?.meetingDecision?.id === form.id ? data.meetingDecision : {}) } : null;

    const drop = async () => {
        try {
            await remove({ variables: { id: dropping.id } });
            toast().success("حُذف القرار");
            setDropping(null);
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    return (
        <Stack>
            {perms.canAddDecision ? (
                <Group position="apart" spacing="sm">
                    <Text size="sm" color="dimmed">تدخل القرارات المحضر تلقائياً، وتصل المسؤولين عنها بعد اعتماده.</Text>
                    <Button size="sm" leftIcon={<Plus size={16} />} onClick={() => setForm({ id: null })}>إضافة قرار أو توصية</Button>
                </Group>
            ) : null}

            {decisions.map((decision, index) => (
                <Paper key={decision.id} withBorder radius="md" p="md">
                    <Group position="apart" align="flex-start" noWrap mb={6}>
                        <Group spacing={6}><Text weight={700} color="dimmed" size="sm">{index + 1}</Text><DecisionBadges decision={decision} /></Group>
                        {decision.permissions?.canEdit ? (
                            <Group spacing={2} noWrap>
                                <Tooltip label="تعديل"><ActionIcon size="sm" aria-label={`تعديل ${decision.reference}`} onClick={() => setForm({ id: decision.id })}><Pencil size={16} /></ActionIcon></Tooltip>
                                {decision.permissions.canDelete ? <Tooltip label="حذف"><ActionIcon size="sm" color="red" aria-label={`حذف ${decision.reference}`} onClick={() => setDropping(decision)}><Trash size={16} /></ActionIcon></Tooltip> : null}
                            </Group>
                        ) : null}
                    </Group>
                    <Text sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{decision.text}</Text>
                    <Group spacing="lg" mt={8}>
                        <Text size="sm" color="dimmed">المسؤول: <Text span color="dark">{decision.responsible?.name || "لم يُسند"}</Text></Text>
                        <Text size="sm" color="dimmed" component="div">الاستحقاق: <DueDate decision={decision} /></Text>
                        {decision.agendaTitle ? <Text size="sm" color="dimmed">البند: <Text span color="dark">{decision.agendaTitle}</Text></Text> : null}
                        {decision.progress !== null && decision.progress !== undefined ? <Box sx={{ width: 140 }}><DecisionProgress value={decision.progress} /></Box> : null}
                    </Group>
                    {decision.issued ? (
                        <Anchor component={Link} href={`/meetings/decisions/${decision.id}`} size="sm" mt={8} sx={{ display: "inline-block" }}>متابعة التنفيذ</Anchor>
                    ) : null}
                </Paper>
            ))}

            {!decisions.length ? (
                <Stack align="center" spacing={6} py="lg">
                    <Gavel size={44} color="#CED4DA" strokeWidth={1.5} />
                    {waiting ? <AttendancePrompt hint={waiting} onRecord={perms.canAttend ? onRecordAttendance : null} />
                        : <Text size="sm" color="dimmed" align="center">{perms.decisionsBlocker || "لم تُسجَّل قرارات لهذا الاجتماع بعد."}</Text>}
                </Stack>
            ) : perms.decisionsBlocker ? <Text size="xs" color="dimmed">{perms.decisionsBlocker}</Text> : null}

            <DecisionFormModal opened={Boolean(form)} onClose={() => setForm(null)} meeting={meeting} decision={editing} />
            <Modal opened={Boolean(dropping)} onClose={() => setDropping(null)} title={`حذف ${dropping?.kindLabel || ""} ${dropping?.reference || ""}`} centered>
                <Stack>
                    <Text size="sm">يُحذف من الاجتماع ومن مسودة المحضر، ولا يُعاد رقمه لغيره.</Text>
                    <Group position="right">
                        <Button variant="default" onClick={() => setDropping(null)}>رجوع</Button>
                        <Button color="red" loading={deleting} onClick={drop}>حذف</Button>
                    </Group>
                </Stack>
            </Modal>
        </Stack>
    );
};

export default DecisionsPanel;
