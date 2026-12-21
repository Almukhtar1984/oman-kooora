import { Badge, Box, Group, Paper, Stack, Text, UnstyledButton } from "@mantine/core";
import React from "react";
import { CalendarEvent, Clock, MapPin, User, Users, Video } from "tabler-icons-react";
import { formatArabicDate, formatMeetingDay, placeOf, STATUS_COLORS, timeRange } from "../../lib/helpers/meetings";
import { MINUTES_COLORS } from "../../lib/helpers/minutes";
import { ReferenceBadge, ResponseBadge, StatusBadge } from "./MeetingBadges";
import { InvitationActions } from "./InvitationActions";

// بطاقة اجتماعٍ في القائمة — تُقرأ على الهاتف كما على الحاسوب. الملف نفسه في اللوحتين.

const Meta = ({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) => (
    <Group spacing={6} noWrap sx={{ minWidth: 0 }}>
        <Box sx={{ color: "#6B7280", display: "flex", flexShrink: 0 }}>{icon}</Box>
        <Text size="sm" color="dimmed" lineClamp={1}>{children}</Text>
    </Group>
);

type Props = {
    meeting: any;
    onOpen: (id: string) => void;
    /** في «دعواتي»: الجهة الداعية، وأزرار الرد. */
    invitation?: boolean;
};

export const MeetingCard = ({ meeting, onOpen, invitation = false }: Props) => {
    const legacy = Boolean(meeting?.isLegacy);
    const color = STATUS_COLORS[meeting?.status] || "gray";
    const mine = meeting?.myParticipation;
    const owner = meeting?.club?.name || meeting?.team?.name;
    const day = legacy ? formatArabicDate(meeting?.createdAt) : formatMeetingDay(meeting);
    const attendance = meeting?.attendance;

    return (
        <Paper
            withBorder
            radius="md"
            p="md"
            sx={(theme) => ({
                borderInlineStart: `4px solid ${theme.colors[color]?.[6] || theme.colors.gray[5]}`,
                transition: "box-shadow 150ms ease",
                "&:hover": { boxShadow: theme.shadows.sm },
            })}
        >
            <Stack spacing={10}>
                <UnstyledButton onClick={() => onOpen(meeting.id)} aria-label={`فتح الاجتماع ${meeting?.subject || ""}`}>
                    <Group spacing={8} mb={6}>
                        <ReferenceBadge reference={meeting?.reference} legacy={legacy} />
                        {meeting?.meetingType?.name ? <Badge color="gray" variant="light" radius="sm">{meeting.meetingType.name}</Badge> : null}
                        {!legacy ? <StatusBadge status={meeting?.status} label={meeting?.statusLabel} /> : null}
                        {meeting?.minutes ? <Badge color={MINUTES_COLORS[meeting.minutes.status] || "gray"} variant="outline" radius="sm">المحضر: {meeting.minutes.statusLabel}</Badge> : null}
                        {mine?.response === "pending" && meeting?.isUpcoming ? <Badge color="grape" variant="filled" radius="sm">بانتظار ردّك</Badge> : null}
                    </Group>
                    <Text weight={700} size="lg" color="#1E3A8A" lineClamp={2}>{meeting?.subject}</Text>
                    {invitation && owner ? <Text size="xs" color="dimmed">من {owner}</Text> : null}
                </UnstyledButton>

                <Box sx={{ display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
                    {day ? <Meta icon={<CalendarEvent size={16} />}>{day}</Meta> : null}
                    {!legacy && meeting?.start_time ? <Meta icon={<Clock size={16} />}>{timeRange(meeting.start_time, meeting.end_time)}</Meta> : null}
                    {!legacy && placeOf(meeting)
                        ? <Meta icon={meeting?.mode === "remote" ? <Video size={16} /> : <MapPin size={16} />}>{placeOf(meeting)}</Meta>
                        : null}
                    {meeting?.chairName ? <Meta icon={<User size={16} />}>الرئيس: {meeting.chairName}</Meta> : null}
                    {legacy && meeting?.names_attending ? <Meta icon={<Users size={16} />}>{meeting.names_attending}</Meta> : null}
                </Box>

                {!legacy && attendance?.invited ? (
                    <Group spacing="xs">
                        <Text size="xs" color="dimmed">مدعوّ {attendance.invited}</Text>
                        {!attendance.present ? <Text size="xs" color="teal">· سيحضر {attendance.accepted}</Text> : null}
                        {attendance.declined ? <Text size="xs" color="orange">· اعتذر {attendance.declined}</Text> : null}
                        {attendance.present ? <Text size="xs" color="teal">· حضر {attendance.present}</Text> : null}
                    </Group>
                ) : null}

                {meeting?.status_reason && (meeting.status === "cancelled" || meeting.status === "postponed") ? (
                    <Text size="xs" color={meeting.status === "cancelled" ? "red" : "orange"}>السبب: {meeting.status_reason}</Text>
                ) : null}

                {invitation && mine ? (
                    <Group position="apart" spacing="xs">
                        <ResponseBadge response={mine.response} label={mine.responseLabel} />
                        {meeting?.permissions?.canRespond ? <InvitationActions idParticipant={mine.id} response={mine.response} compact /> : null}
                    </Group>
                ) : null}
            </Stack>
        </Paper>
    );
};

export default MeetingCard;
