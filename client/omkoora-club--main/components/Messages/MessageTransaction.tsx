import { Accordion, Anchor, Badge, Box, Button, Group, Paper, Select, SimpleGrid, Stack, Text } from "@mantine/core";
import { ArrowBackUp, Gavel } from "tabler-icons-react";
import Link from "next/link";
import React from "react";
import { RichTextBox } from "../RichTextEditor";
import { AttachmentLinks } from "./AttachmentLinks";
import { MessageStatusBadge, ReferenceText } from "./MessageBadges";
import {
    MESSAGE_STATUSES, MessageBox, messageReceiverName, messageSenderName,
} from "../../lib/helpers/messages";

// المعاملة في نافذة الرسالة (العميل، 2026-12-08): رقمها، وحالتها — يغيّرها
// المستقبِل — ومن كتبها، و«رد»، والسلسلة: الأصل ورُدوده بترتيب الإرسال.
// الملف نفسه في لوحتي النادي والفريق.

type Props = {
    message: any;
    box: MessageBox;
    // المستقبِل يغيّر الحالة (صلاحية فتح الوارد).
    canChangeStatus?: boolean;
    onStatusChange?: (status: string) => void;
    statusSaving?: boolean;
    // «رد» على ما وصلك (صلاحية إضافة الصادر).
    canReply?: boolean;
    onReply?: (message: any) => void;
};

const when = (value?: string | null) => (value ? String(value).slice(0, 16) : "—");

export const MessageTransaction = ({
    message, box, canChangeStatus, onStatusChange, statusSaving, canReply, onReply,
}: Props) => {
    if (!message) return null;
    const thread: any[] = (message.thread || []).filter(Boolean);
    const incoming = box === "inbox";
    // التعميم لكل فرق النادي: لكل فريقٍ قراءته وحالته، فلا قراءة واحدة تُعرض.
    const broadcast = !message.team_receiver && !message.club_receiver && Boolean(message.club_sender);
    const readText = message.is_draft ? "—"
        : broadcast ? "تعميم — لكل فريقٍ قراءته"
        : message.read_at ? `قُرئت ${when(message.read_at)}` : "لم تُقرأ بعد";

    return (
        <Stack spacing="md" data-message-transaction>
            <Paper withBorder radius="md" p="md" bg="gray.0">
                <SimpleGrid cols={incoming ? 3 : 4} breakpoints={[{ maxWidth: "sm", cols: 1 }]} spacing="sm">
                    <Box>
                        <Text size="xs" color="dimmed">رقم المعاملة</Text>
                        <ReferenceText reference={message.reference} draft={message.is_draft} />
                    </Box>
                    <Box>
                        <Text size="xs" color="dimmed">حالة المعاملة</Text>
                        {incoming && canChangeStatus && !message.is_draft ? (
                            <Select
                                size="xs"
                                mt={2}
                                withinPortal
                                aria-label="حالة المعاملة"
                                placeholder="اختر الحالة"
                                value={message.status || null}
                                disabled={statusSaving}
                                data={MESSAGE_STATUSES.map(({ value, label }) => ({ value, label }))}
                                onChange={(value) => value && value !== message.status && onStatusChange?.(value)}
                            />
                        ) : (
                            <Box mt={2}><MessageStatusBadge status={message.status} /></Box>
                        )}
                    </Box>
                    <Box>
                        <Text size="xs" color="dimmed">كتبها</Text>
                        <Text size="sm">{message.sender_name || messageSenderName(message) || "—"}</Text>
                    </Box>
                    {!incoming && (
                        <Box>
                            <Text size="xs" color="dimmed">قراءة المستقبِل</Text>
                            <Text size="sm">{readText}</Text>
                        </Box>
                    )}
                </SimpleGrid>
                {message.meetingDecision && (
                    <Group spacing={6} mt="sm" data-meeting-decision>
                        <Gavel size={16} color="#1E3A8A" />
                        <Text size="sm">
                            صادرة عن {message.meetingDecision.kindLabel}{" "}
                            {message.meetingDecision.id
                                ? <Anchor component={Link} href={`/meetings/decisions/${message.meetingDecision.id}`}><bdi>{message.meetingDecision.reference}</bdi></Anchor>
                                : <bdi>{message.meetingDecision.reference}</bdi>}
                            {message.meetingDecision.minutesReference ? <>، المحضر <bdi>{message.meetingDecision.minutesReference}</bdi></> : null}
                        </Text>
                    </Group>
                )}
                {incoming && canReply && !message.is_draft && (
                    <Group position="left" mt="sm">
                        <Button size="xs" leftIcon={<ArrowBackUp size={14} />} onClick={() => onReply?.(message)}>رد</Button>
                    </Group>
                )}
            </Paper>

            {thread.length > 1 && (
                <Box>
                    <Group spacing={6} mb={6}>
                        <Text weight={600} size="sm">المعاملة</Text>
                        <Badge size="sm" variant="light">{thread.length} رسائل</Badge>
                    </Group>
                    <Accordion variant="separated" radius="md" defaultValue={null}>
                        {thread.map((item) => (
                            <Accordion.Item key={item.id} value={item.id} data-thread-item>
                                <Accordion.Control>
                                    <Group position="apart" noWrap>
                                        <Box>
                                            <Text size="sm" weight={item.id === message.id ? 700 : 500}>
                                                {item.subject}
                                                {item.id === message.id ? " (هذه الرسالة)" : ""}
                                            </Text>
                                            <Text size="xs" color="dimmed">
                                                من {messageSenderName(item) || "—"} إلى {messageReceiverName(item) || "—"}
                                                {item.sender_name ? ` — ${item.sender_name}` : ""}
                                            </Text>
                                        </Box>
                                        <Text size="xs" color="dimmed" sx={{ whiteSpace: "nowrap" }}>{when(item.createdAt)}</Text>
                                    </Group>
                                </Accordion.Control>
                                <Accordion.Panel>
                                    {item.content ? <RichTextBox content={item.content} /> : <Text size="sm" color="dimmed">بلا محتوى</Text>}
                                    <Box mt="xs"><AttachmentLinks items={item.attachment} /></Box>
                                </Accordion.Panel>
                            </Accordion.Item>
                        ))}
                    </Accordion>
                </Box>
            )}
        </Stack>
    );
};

export default MessageTransaction;
