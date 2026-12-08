import { Alert, Box, Divider, Group, Paper, SimpleGrid, Stack, Text } from "@mantine/core";
import { InfoCircle, Paperclip } from "tabler-icons-react";
import React from "react";
import dayjs from "dayjs";
import { RichTextBox } from "../RichTextEditor";
import { PriorityBadge } from "./MessageBadges";

// «معاينة» قبل الإرسال (العميل، 2026-12-08): الرسالة كما سيقرؤها المستقبِل —
// الموضوع، والجهتان، والتاريخ، والأولوية، والنص، والمرفقات — قبل أن تخرج.
// الملف نفسه في لوحتي النادي والفريق.

type Props = {
    subject: string;
    content?: string | null;
    priority?: string | null;
    senderName?: string | null;
    receiverName?: string | null;
    // رقم المعاملة للرد: يحمل رقم الأصل. والجديدة تأخذ رقمها عند الإرسال.
    reference?: string | null;
    attachments?: string[];
};

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <Box>
        <Text size="xs" color="dimmed">{label}</Text>
        <Box mt={2}>{typeof children === "string" ? <Text size="sm" weight={500}>{children}</Text> : children}</Box>
    </Box>
);

export const MessagePreview = ({ subject, content, priority, senderName, receiverName, reference, attachments = [] }: Props) => (
    <Stack spacing="md" data-message-preview>
        <Alert icon={<InfoCircle size={18} />} color="blue" variant="light">
            هكذا تصل الرسالة. راجعها ثم أرسلها، أو ارجع للتعديل.
        </Alert>
        <Paper withBorder radius="md" p="lg">
            <Text size="lg" weight={700} mb="md">{subject}</Text>
            <SimpleGrid cols={2} breakpoints={[{ maxWidth: "sm", cols: 1 }]} spacing="sm">
                <Field label="رقم المعاملة">
                    {reference
                        ? <Text size="sm" dir="ltr" ff="monospace" ta="right">{reference}</Text>
                        : <Text size="sm" color="dimmed">يُعطى عند الإرسال</Text>}
                </Field>
                <Field label="التاريخ">{dayjs().format("YYYY-MM-DD")}</Field>
                <Field label="الجهة المرسلة">{senderName || "—"}</Field>
                <Field label="الجهة المستقبلة">{receiverName || "—"}</Field>
                <Field label="الأولوية"><PriorityBadge priority={priority} /></Field>
            </SimpleGrid>
            <Divider my="md" />
            {content
                ? <RichTextBox content={content} />
                : <Text size="sm" color="dimmed">بلا محتوى</Text>}
            {attachments.length > 0 && (
                <Stack spacing={4} mt="md">
                    <Text size="sm" weight={500}>المرفقات ({attachments.length})</Text>
                    {attachments.map((name, index) => (
                        <Group key={`${name}-${index}`} spacing={6} noWrap>
                            <Paperclip size={14} />
                            <Text size="sm">{name}</Text>
                        </Group>
                    ))}
                </Stack>
            )}
        </Paper>
    </Stack>
);

export default MessagePreview;
