import { Badge, Button, Center, Group, Loader, Modal, Paper, Stack, Text, TextInput, UnstyledButton } from "@mantine/core";
import { useRouter } from "next/router";
import React, { useState } from "react";
import { CalendarEvent, Search } from "tabler-icons-react";
import { useMeetingsToWrite } from "../../graphql";
import { formatMeetingDay, matchesMeeting, WRITE_NOTES, WritePurpose } from "../../lib/helpers/meetings";

// «إضافة قرار» و«إعداد محضر» من الصفحتين العامتين: يختار المستخدم اجتماعه فيُفتح على تبويبه.
// والاجتماع الذي ينتظر تسجيل الحضور يظهر هنا أيضاً، وفي تبويبه زر تسجيله. الملف نفسه في اللوحتين.

const COPY: Record<WritePurpose, { title: string; hint: string; empty: string; missing: string }> = {
    decisions: {
        title: "إضافة قرار أو توصية",
        hint: "اختر الاجتماع الذي صدر عنه القرار.",
        empty: "لا اجتماع تضيف إليه قراراً الآن. أنشئ الاجتماع أولاً من صفحة الاجتماعات.",
        missing: "اجتماعٌ أُرسل محضره أو اعتُمد لا يظهر هنا: يُعاد المحضر إلى مقرره أو يُعاد فتحه أولاً.",
    },
    minutes: {
        title: "إعداد محضر",
        hint: "اختر الاجتماع الذي تُعدّ محضره.",
        empty: "لا اجتماع ينتظر إعداد محضره الآن. أنشئ الاجتماع أولاً من صفحة الاجتماعات.",
        missing: "اجتماعٌ أُعدّ محضره لا يظهر هنا: تجد محضره في القائمة.",
    },
};

/** يُطلب عند الفتح وحده، فيقرأ حال الاجتماعات الآن. */
const Meetings = ({ purpose }: { purpose: WritePurpose }) => {
    const router = useRouter();
    const [search, setSearch] = useState("");
    const { data, loading, error } = useMeetingsToWrite(purpose);
    const rows: any[] = data?.meetingsToWrite || [];
    const shown = rows.filter((row) => matchesMeeting(row.meeting, search));
    const copy = COPY[purpose];

    if (loading && !data) return <Center h={120}><Loader size="sm" /></Center>;
    if (error && !data) return <Text size="sm" color="red">تعذّر جلب الاجتماعات، حاول مرة أخرى.</Text>;
    if (!rows.length) {
        return (
            <Stack align="center" spacing="sm" py="md">
                <CalendarEvent size={44} color="#CED4DA" strokeWidth={1.5} />
                <Text size="sm" color="dimmed" align="center">{copy.empty}</Text>
                <Button variant="light" onClick={() => router.push("/meetings")}>صفحة الاجتماعات</Button>
                <Text size="xs" color="dimmed" align="center">{copy.missing}</Text>
            </Stack>
        );
    }
    return (
        <Stack spacing="sm">
            <Text size="sm">{copy.hint}</Text>
            {rows.length > 5 ? (
                <TextInput icon={<Search size={16} color="#ADB5BD" />} aria-label="بحث عن الاجتماع" placeholder="بحث: العنوان أو الرقم أو التاريخ"
                    value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
            ) : null}
            {shown.map(({ state, meeting }) => (
                <UnstyledButton key={meeting.id} aria-label={`اختيار ${meeting.subject}`} onClick={() => router.push(`/meetings/${meeting.id}?tab=${purpose}`)}>
                    <Paper withBorder radius="md" p="sm" sx={(theme) => ({ "&:hover": { background: theme.colors.gray[0], borderColor: theme.colors.blue[3] } })}>
                        <Group position="apart" spacing={6}>
                            <Text weight={600} size="sm" sx={{ flex: "1 1 180px", wordBreak: "break-word" }}>{meeting.subject}</Text>
                            {WRITE_NOTES[state] ? <Badge color={WRITE_NOTES[state].color} variant="light" radius="sm">{WRITE_NOTES[state].label}</Badge> : null}
                        </Group>
                        <Text size="xs" color="dimmed" mt={4}>
                            {[formatMeetingDay(meeting), meeting.meetingType?.name].filter(Boolean).join(" · ")}
                            {meeting.reference ? <> · <bdi style={{ whiteSpace: "nowrap" }}>{meeting.reference}</bdi></> : null}
                        </Text>
                    </Paper>
                </UnstyledButton>
            ))}
            {!shown.length ? <Text size="sm" color="dimmed" align="center">لا اجتماع يطابق البحث</Text> : null}
            <Text size="xs" color="dimmed">{copy.missing}</Text>
        </Stack>
    );
};

export const PickMeetingModal = ({ purpose, opened, onClose }: { purpose: WritePurpose; opened: boolean; onClose: () => void }) => (
    <Modal opened={opened} onClose={onClose} title={COPY[purpose].title} centered size="lg">
        {opened ? <Meetings purpose={purpose} /> : null}
    </Modal>
);

export default PickMeetingModal;
