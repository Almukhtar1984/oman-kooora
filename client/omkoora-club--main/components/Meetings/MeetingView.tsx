import {
    Alert, Anchor, Badge, Box, Button, Center, Container, Group, Loader, Menu, Modal, Paper, SimpleGrid, Stack, Tabs, Text,
    Timeline, Title,
} from "@mantine/core";
import { useRouter } from "next/router";
import React, { useEffect, useRef, useState } from "react";
import {
    AlertCircle, ArrowRight, Ban, CalendarEvent, CalendarTime, Clock, DotsVertical, FileText, Gavel, History, ListNumbers, Lock, MapPin,
    Paperclip,
    Pencil, PlayerPause, Refresh, Send, Trash, User, Users, Video,
} from "tabler-icons-react";
import { useDeleteMeeting, useMeetingDetails, useSendMeetingInvitations } from "../../graphql";
import { formatArabicDate, formatMeetingDay, LOG_LABELS, placeOf, timeRange } from "../../lib/helpers/meetings";
import { getImageUrl } from "../../lib/helpers/image";
import { AttendanceBadge, ReferenceBadge, ResponseBadge, StatusBadge } from "./MeetingBadges";
import { InvitationActions } from "./InvitationActions";
import { MeetingFormModal } from "./MeetingFormModal";
import { MeetingFiles } from "./MeetingFiles";
import { ParticipantsPanel } from "./ParticipantsPanel";
import { AgendaPanel } from "./AgendaPanel";
import { DecisionsPanel } from "./DecisionsPanel";
import { MinutesPanel } from "./MinutesPanel";
import { StatusModal } from "./StatusModal";
import { errorText, toast } from "./feedback";

// صفحة الاجتماع: بياناته، ودعوتك، والمدعوّون والحضور، وجدول الأعمال، والقرارات، والمحضر، والمرفقات، والسجل.
// الملف نفسه في اللوحتين.

const Fact = ({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) => (
    <Group spacing={8} noWrap align="flex-start">
        <Box sx={{ color: "#2563EB", display: "flex", marginTop: 2 }}>{icon}</Box>
        <Box sx={{ minWidth: 0 }}>
            <Text size="xs" color="dimmed">{label}</Text>
            <Text size="sm" weight={500} sx={{ wordBreak: "break-word" }}>{children}</Text>
        </Box>
    </Group>
);

export const MeetingView = ({ id }: { id: string }) => {
    const router = useRouter();
    const { data, loading, error } = useMeetingDetails(id);
    const [sendInvitations, { loading: inviting }] = useSendMeetingInvitations();
    const [deleteMeeting, { loading: deleting }] = useDeleteMeeting();
    const [editing, setEditing] = useState(false);
    const [statusTarget, setStatusTarget] = useState<string | null>(null);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const [picked, setPicked] = useState<string | null>(null);
    const [unsaved, setUnsaved] = useState(false);
    // تسجيل الحضور يُفتح من تبويبه، أو من القرارات أو المحضر حين ينتظرانه: وبعد الحفظ يعود إليهما.
    const [recording, setRecording] = useState(false);
    const [returnTo, setReturnTo] = useState<string | null>(null);
    // ?tab=minutes من قائمة المحاضر ومن التنبيه يفتح المحضر مباشرةً؛ و?tab=decisions القرارات.
    const asked = router.query.tab;
    const tab = picked || (asked === "minutes" || asked === "decisions" ? asked : "participants");
    const meeting = data?.meeting;
    const tabList = useRef<HTMLDivElement>(null);

    // على الهاتف تُمرَّر التبويبات أفقياً: المفتوح منها يظهر، لا يبقى خارج الشاشة.
    useEffect(() => {
        tabList.current?.querySelector<HTMLElement>('[role="tab"][data-active]')?.scrollIntoView?.({ block: "nearest", inline: "center" });
    }, [tab, Boolean(meeting)]); // eslint-disable-line react-hooks/exhaustive-deps

    if (loading && !meeting) return <Center h={300}><Loader /></Center>;
    if (!meeting) {
        return (
            <Container size="md" py="xl">
                <Alert color="red" icon={<AlertCircle size={16} />} title="تعذّر فتح الاجتماع">
                    {errorText(error, "الاجتماع غير موجود أو ليس لديك الاطلاع عليه")}
                </Alert>
                <Button mt="md" variant="subtle" leftIcon={<ArrowRight size={16} />} onClick={() => router.push("/meetings")}>العودة إلى الاجتماعات</Button>
            </Container>
        );
    }

    const legacy = Boolean(meeting.isLegacy);
    const perms = meeting.permissions || {};
    const mine = meeting.myParticipation;
    const me = (meeting.participants || []).find((p: any) => p.isMe);
    const notInvited = (meeting.participants || []).filter((p: any) => !p.invited_at).length;
    const owner = meeting.club?.name || meeting.team?.name;

    const record = (value: boolean, from: string | null = null) => {
        setRecording(value);
        setReturnTo(from);
        if (from) setPicked("participants");
    };
    const recorded = (held: boolean) => {
        if (held && returnTo) setPicked(returnTo);
        record(false);
    };

    const leave = () => {
        if (unsaved && typeof window !== "undefined" && !window.confirm("في المحضر تعديلات لم تُحفظ. الخروج بلا حفظ؟")) return;
        router.push("/meetings");
    };

    const invite = async () => {
        try {
            const result = await sendInvitations({ variables: { id: meeting.id } });
            const sent = result.data?.sendMeetingInvitations;
            toast().success(notInvited
                ? `أُرسلت الدعوة إلى ${sent?.sent || 0}${sent?.withoutAccount ? ` (${sent.withoutAccount} بلا حساب: أبلغهم بغير المنصة)` : ""}`
                : `أُعيد التذكير لـ${sent?.sent || 0} لم يردّوا`);
        } catch (err) {
            toast().error(errorText(err));
        }
    };

    const remove = async () => {
        try {
            await deleteMeeting({ variables: { id: meeting.id } });
            toast().success("حُذف الاجتماع");
            router.push("/meetings");
        } catch (err) {
            toast().error(errorText(err));
        }
    };

    return (
        <Box py="xl" sx={{ backgroundColor: "#F9FAFB", minHeight: "calc(100vh - 64px)" }}>
            <Container size="lg">
                <Anchor component="button" type="button" size="sm" mb="sm" onClick={leave} sx={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <ArrowRight size={16} /> الاجتماعات
                </Anchor>

                <Paper withBorder shadow="sm" radius="md" p="lg" mb="md">
                    <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                        <Box sx={{ minWidth: 0, flex: "1 1 320px" }}>
                            <Group spacing={8} mb={6}>
                                <ReferenceBadge reference={meeting.reference} legacy={legacy} />
                                {meeting.meetingType?.name ? <Badge color="gray" variant="light" radius="sm">{[meeting.meetingType.name, meeting.committee?.name].filter(Boolean).join(" — ")}</Badge> : null}
                                {!legacy ? <StatusBadge status={meeting.status} label={meeting.statusLabel} /> : null}
                            </Group>
                            <Title order={2} color="#1E3A8A" sx={{ wordBreak: "break-word" }}>{meeting.subject}</Title>
                            {owner ? <Text size="sm" color="dimmed">{owner}</Text> : null}
                        </Box>
                        {!legacy && (perms.canEdit || perms.canDelete) ? (
                            <Group spacing="xs">
                                {perms.canInvite ? (
                                    <Button leftIcon={<Send size={16} />} loading={inviting} onClick={invite}>
                                        {notInvited ? `إرسال الدعوات (${notInvited})` : "تذكير من لم يردّ"}
                                    </Button>
                                ) : null}
                                {perms.canEdit && meeting.status !== "cancelled" ? (
                                    <Button variant="light" leftIcon={<Pencil size={16} />} onClick={() => setEditing(true)}>تعديل</Button>
                                ) : null}
                                <Menu withinPortal position="bottom-end">
                                    <Menu.Target><Button variant="default" px="xs" aria-label="إجراءات أخرى"><DotsVertical size={18} /></Button></Menu.Target>
                                    <Menu.Dropdown>
                                        {perms.canEdit && meeting.status === "scheduled" ? <Menu.Item icon={<PlayerPause size={16} />} onClick={() => setStatusTarget("postponed")}>تأجيل</Menu.Item> : null}
                                        {perms.canEdit && ["scheduled", "postponed"].includes(meeting.status) ? <Menu.Item icon={<Ban size={16} />} color="red" onClick={() => setStatusTarget("cancelled")}>إلغاء الاجتماع</Menu.Item> : null}
                                        {perms.canEdit && ["postponed", "cancelled"].includes(meeting.status) ? <Menu.Item icon={<Refresh size={16} />} onClick={() => setStatusTarget("scheduled")}>إعادة الجدولة</Menu.Item> : null}
                                        {perms.canDelete ? <Menu.Item icon={<Trash size={16} />} color="red" onClick={() => setConfirmDelete(true)}>حذف الاجتماع</Menu.Item> : null}
                                    </Menu.Dropdown>
                                </Menu>
                            </Group>
                        ) : legacy && perms.canDelete ? (
                            <Button color="red" variant="light" leftIcon={<Trash size={16} />} onClick={() => setConfirmDelete(true)}>حذف</Button>
                        ) : null}
                    </Box>

                    {meeting.status_reason && ["cancelled", "postponed"].includes(meeting.status) ? (
                        <Alert mt="md" color={meeting.status === "cancelled" ? "red" : "orange"} icon={<AlertCircle size={16} />}>
                            {meeting.status === "cancelled" ? "سبب الإلغاء" : "سبب التأجيل"}: {meeting.status_reason}
                        </Alert>
                    ) : null}

                    {perms.lockReason && !legacy ? (
                        <Alert mt="md" color="gray" icon={<Lock size={16} />}>{perms.lockReason}</Alert>
                    ) : null}

                    <SimpleGrid mt="lg" cols={3} breakpoints={[{ maxWidth: "md", cols: 2 }, { maxWidth: "xs", cols: 1 }]} spacing="md">
                        {legacy ? (
                            <Fact icon={<CalendarEvent size={18} />} label="تاريخ التسجيل">{formatArabicDate(meeting.createdAt)}</Fact>
                        ) : (
                            <>
                                <Fact icon={<CalendarEvent size={18} />} label="التاريخ">{formatMeetingDay(meeting)}</Fact>
                                <Fact icon={<Clock size={18} />} label="الوقت">{timeRange(meeting.start_time, meeting.end_time) || "—"}</Fact>
                                <Fact icon={meeting.mode === "remote" ? <Video size={18} /> : <MapPin size={18} />} label={meeting.modeLabel || "المكان"}>
                                    {placeOf(meeting) || "—"}
                                    {meeting.remote_link ? <><br /><Anchor href={meeting.remote_link} target="_blank" rel="noopener noreferrer" size="sm" sx={{ direction: "ltr" }}>رابط الاجتماع</Anchor></> : null}
                                </Fact>
                                <Fact icon={<User size={18} />} label="رئيس الاجتماع">{meeting.chairName || "—"}</Fact>
                                <Fact icon={<User size={18} />} label="مقرر الاجتماع">{meeting.secretaryName || "—"}</Fact>
                                <Fact icon={<Send size={18} />} label="الدعوات">{meeting.invitations_sent_at ? `أُرسلت ${meeting.invitations_sent_at}` : "لم تُرسل بعد"}</Fact>
                            </>
                        )}
                    </SimpleGrid>

                    {meeting.notes ? (
                        <Box mt="md" p="sm" sx={{ background: "#F9FAFB", borderRadius: 8 }}>
                            <Text size="xs" color="dimmed">ملاحظات</Text>
                            <Text size="sm" sx={{ whiteSpace: "pre-wrap" }}>{meeting.notes}</Text>
                        </Box>
                    ) : null}
                </Paper>

                {/* بعد انعقاد الاجتماع يُقرأ الحضور لا الرد: «سيحضر» لا تبقى على اجتماعٍ مضى، والدعوة التي لم يُردّ عليها لا تُعرض. */}
                {mine?.invited_at && !legacy && (perms.canRespond || me?.attendance || mine.response !== "pending") ? (
                    <Paper withBorder radius="md" p="md" mb="md" sx={{ borderColor: "#93C5FD", background: "#EFF6FF" }}>
                        <Group position="apart" spacing="sm">
                            <Group spacing="xs">
                                <Text weight={600}>دعوتك لهذا الاجتماع</Text>
                                {me?.attendance
                                    ? <AttendanceBadge attendance={me.attendance} label={me.attendanceLabel} />
                                    : <ResponseBadge response={mine.response} label={mine.responseLabel} />}
                                {mine.response_note ? <Text size="xs" color="dimmed">({mine.response_note})</Text> : null}
                            </Group>
                            {perms.canRespond ? <InvitationActions idParticipant={mine.id} response={mine.response} /> : null}
                        </Group>
                    </Paper>
                ) : null}

                <Paper withBorder shadow="sm" radius="md" p="md">
                    {legacy ? (
                        <Stack>
                            <Fact icon={<Users size={18} />} label="الحاضرون">{meeting.names_attending || "—"}</Fact>
                            <Box>
                                <Text size="sm" weight={600} mb={6}>المرفقات</Text>
                                <MeetingFiles files={meeting.files || []} idMeeting={meeting.id} empty={meeting.attachment?.length ? null : "لا مرفقات"} />
                                {(meeting.attachment || []).map((file: any, index: number) => (
                                    <Anchor key={file.id || index} href={getImageUrl(file.content)} target="_blank" rel="noopener noreferrer" size="sm" sx={{ display: "block" }}>
                                        مرفق {index + 1}
                                    </Anchor>
                                ))}
                            </Box>
                        </Stack>
                    ) : (
                        <Tabs value={tab} onTabChange={setPicked}>
                            <Tabs.List ref={tabList} mb="md" sx={{ flexWrap: "nowrap", overflowX: "auto", overflowY: "hidden", scrollbarWidth: "none", "& > button[data-active]": { boxShadow: "inset 0 -3px 0 #2563EB", color: "#1E40AF", fontWeight: 700 }, "& > button": { flex: "1 0 auto" } }}>
                                <Tabs.Tab value="participants" icon={<Users size={16} />}>المدعوّون والحضور</Tabs.Tab>
                                <Tabs.Tab value="agenda" icon={<ListNumbers size={16} />} rightSection={meeting.agendaItems?.length ? <Badge size="xs" variant="filled">{meeting.agendaItems.length}</Badge> : null}>جدول الأعمال</Tabs.Tab>
                                <Tabs.Tab value="decisions" icon={<Gavel size={16} />} rightSection={meeting.decisions?.length ? <Badge size="xs" variant="filled">{meeting.decisions.length}</Badge> : null}>القرارات</Tabs.Tab>
                                <Tabs.Tab value="minutes" icon={<FileText size={16} />} rightSection={unsaved ? <Badge size="xs" color="orange" variant="filled">لم يُحفظ</Badge> : null}>المحضر</Tabs.Tab>
                                <Tabs.Tab value="files" icon={<Paperclip size={16} />}>المرفقات</Tabs.Tab>
                                {meeting.log?.length ? <Tabs.Tab value="log" icon={<History size={16} />}>السجل</Tabs.Tab> : null}
                            </Tabs.List>
                            <Tabs.Panel value="participants">
                                <ParticipantsPanel meeting={meeting} canEdit={Boolean(perms.canEdit)} canAttend={Boolean(perms.canAttend)}
                                    recording={recording && Boolean(perms.canAttend)} onRecording={record} onSaved={recorded} />
                            </Tabs.Panel>
                            <Tabs.Panel value="agenda">
                                <AgendaPanel meeting={meeting} canEdit={Boolean(perms.canEdit) && meeting.status !== "cancelled"} />
                            </Tabs.Panel>
                            <Tabs.Panel value="decisions">
                                <DecisionsPanel meeting={meeting} onRecordAttendance={() => record(true, "decisions")} />
                            </Tabs.Panel>
                            <Tabs.Panel value="minutes">
                                <MinutesPanel meeting={meeting} onDirtyChange={setUnsaved} onRecordAttendance={() => record(true, "minutes")} />
                            </Tabs.Panel>
                            <Tabs.Panel value="files">
                                <MeetingFiles files={meeting.files || []} idMeeting={meeting.id} canEdit={Boolean(perms.canEdit)} />
                                <Text size="xs" color="dimmed" mt="sm">مرفقات البنود تظهر في «جدول الأعمال».</Text>
                            </Tabs.Panel>
                            {meeting.log?.length ? (
                                <Tabs.Panel value="log">
                                    <Timeline bulletSize={18} lineWidth={2}>
                                        {meeting.log.map((entry: any) => (
                                            <Timeline.Item key={entry.id} bullet={<CalendarTime size={10} />} title={LOG_LABELS[entry.action] || entry.action}>
                                                {entry.summary ? <Text size="sm">{entry.summary}</Text> : null}
                                                <Text size="xs" color="dimmed">{[entry.user_name, entry.createdAt].filter(Boolean).join(" · ")}</Text>
                                            </Timeline.Item>
                                        ))}
                                    </Timeline>
                                </Tabs.Panel>
                            ) : null}
                        </Tabs>
                    )}
                </Paper>
            </Container>

            {editing ? <MeetingFormModal opened meeting={meeting} onClose={() => setEditing(false)} /> : null}
            <StatusModal id={meeting.id} status={statusTarget} onClose={() => setStatusTarget(null)} />
            <Modal opened={confirmDelete} onClose={() => setConfirmDelete(false)} title="حذف الاجتماع" centered>
                <Stack>
                    <Text size="sm">سيُحذف «{meeting.subject}» {meeting.reference ? `(${meeting.reference})` : ""}.{meeting.invitations_sent_at && meeting.isUpcoming ? " ويصل المدعوّين إشعارٌ بإلغائه." : ""}</Text>
                    <Text size="xs" color="dimmed">لاجتماعٍ لم ينعقد، الإلغاء بسببٍ أوضح للمدعوّين من الحذف.</Text>
                    <Group position="right">
                        <Button variant="default" onClick={() => setConfirmDelete(false)}>رجوع</Button>
                        <Button color="red" loading={deleting} onClick={remove}>حذف</Button>
                    </Group>
                </Stack>
            </Modal>
        </Box>
    );
};

export default MeetingView;
