import {
    Alert, Badge, Box, Button, Group, Menu, Paper, SegmentedControl, SimpleGrid, Stack, Text, TextInput, ActionIcon,
} from "@mantine/core";
import { TimeInput } from "@mantine/dates";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, Check, Checks, Clock, DotsVertical, X } from "tabler-icons-react";
import { useRecordMeetingAttendance, useRespondMeetingInvitation } from "../../graphql";
import {
    ATTENDANCE_OPTIONS, attendanceDraft, attendanceEntries, attendanceProblemOf, AttendanceRow, attendanceStart, formatTime, markAllPresent,
} from "../../lib/helpers/meetings";
import { AttendanceBadge, ResponseBadge } from "./MeetingBadges";
import { errorText, toast } from "./feedback";

// المدعوّون والحضور (وثيقة العميل، القسم 5): من دُعي، ومن سيحضر ومن اعتذر، ثم يوم
// الاجتماع: الحضور الفعلي والغياب والاعتذار ووقت الحضور والانصراف والملاحظات — وهي
// القائمة التي يقرؤها المحضر لاحقاً. الملف نفسه في اللوحتين.
//
// الرد على الدعوة «سيحضر»، والحضور الفعلي «حضر» و«حاضر»: لا يُقرأ أحدهما مكان الآخر.

const ROLE_COLORS: Record<string, string> = { chair: "indigo", secretary: "cyan", member: "gray", guest: "grape" };

const Stat = ({ label, value, color }: { label: string; value: number; color: string }) => (
    <Paper withBorder radius="md" p="xs" sx={{ textAlign: "center" }}>
        <Text size="xl" weight={700} color={color}>{value}</Text>
        <Text size="xs" color="dimmed">{label}</Text>
    </Paper>
);

type Props = {
    meeting: any;
    canEdit: boolean;
    canAttend: boolean;
    /** وضع التسجيل عند صفحة الاجتماع: يفتحه أيضاً تبويبا القرارات والمحضر. */
    recording: boolean;
    onRecording: (recording: boolean) => void;
    /** بعد الحفظ: هل في الاجتماع حاضرٌ واحد على الأقل؟ */
    onSaved: (held: boolean) => void;
};

export const ParticipantsPanel = ({ meeting, canEdit, canAttend, recording, onRecording, onSaved }: Props) => {
    const participants: any[] = useMemo(() => meeting?.participants || [], [meeting?.participants]);
    const summary = meeting?.attendance || {};
    const [draft, setDraft] = useState<Record<string, AttendanceRow>>({});
    const [record, { loading: saving }] = useRecordMeetingAttendance();
    const [respond] = useRespondMeetingInvitation();

    // ما بدأ تسجيله في يد المستخدم: تحديث البيانات من تحته لا يمحوه.
    const started = useRef(false);
    useEffect(() => {
        if (recording && started.current) return;
        started.current = recording;
        setDraft(recording ? attendanceStart(participants) : attendanceDraft(participants));
    }, [participants, recording]);

    const changed = useMemo(() => attendanceEntries(draft, participants), [draft, participants]);
    const rowProblem = Object.values(draft).map(attendanceProblemOf).find(Boolean) || null;
    const marked = participants.some((p) => p.attendance);
    const preselected = !marked && participants.some((p) => p.response === "accepted");
    const held = Object.values(draft).some((row) => row.attendance === "present");

    const setRow = (id: string, patch: Partial<AttendanceRow>) =>
        setDraft((current) => ({ ...current, [id]: { ...current[id], ...patch } }));

    const save = async () => {
        if (rowProblem || !changed.length) return;
        try {
            await record({ variables: { id: meeting.id, entries: changed } });
            toast().success("تم حفظ الحضور");
            onSaved(held);
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    const onBehalf = async (p: any, response: "accepted" | "declined") => {
        try {
            await respond({ variables: { idParticipant: p.id, response, note: null } });
            toast().success(`سُجّل ردّ ${p.name}`);
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    return (
        <Stack>
            <SimpleGrid cols={marked ? 6 : 4} breakpoints={[{ maxWidth: "md", cols: 3 }, { maxWidth: "xs", cols: 2 }]}>
                <Stat label="مدعوّ" value={summary.invited || 0} color="#1E3A8A" />
                <Stat label="سيحضر" value={summary.accepted || 0} color="teal" />
                <Stat label="اعتذر" value={summary.declined || 0} color="orange" />
                <Stat label="بانتظار الرد" value={summary.pending || 0} color="gray" />
                {marked ? <Stat label="حضر" value={summary.present || 0} color="teal" /> : null}
                {marked ? <Stat label="غاب" value={summary.absent || 0} color="red" /> : null}
            </SimpleGrid>

            {canAttend ? (
                <Group position="apart">
                    <Text size="sm" color="dimmed" sx={{ flex: "1 1 260px" }}>
                        {!recording ? (meeting?.permissions?.attendanceHint || "لتصحيح ما سُجّل من الحضور والغياب.")
                            : preselected ? "من ردّ «سيحضر» محدَّدٌ حاضراً: صحّح من لم يحضر منهم، وحدّد من حضر من غيرهم، ثم احفظ."
                                : "حدّد لكل مشارك: حاضر أو غائب أو معتذر، ووقت حضوره وانصرافه عند الحاجة."}
                    </Text>
                    {recording ? (
                        <Group spacing="xs">
                            <Button size="xs" variant="light" leftIcon={<Checks size={14} />} onClick={() => setDraft((d) => markAllPresent(d))}>الكل حاضر</Button>
                            <Button size="xs" variant="default" onClick={() => onRecording(false)}>إلغاء</Button>
                            <Button size="xs" loading={saving} disabled={!changed.length || Boolean(rowProblem)} onClick={save}>حفظ الحضور ({changed.length})</Button>
                        </Group>
                    ) : (
                        <Button size="xs" leftIcon={<Clock size={14} />} onClick={() => onRecording(true)}>{marked ? "تعديل الحضور" : "تسجيل الحضور"}</Button>
                    )}
                </Group>
            ) : null}
            {recording && rowProblem ? <Alert color="red" icon={<AlertCircle size={16} />}>{rowProblem}</Alert> : null}

            <Stack spacing="xs">
                {participants.map((p) => {
                    const row = draft[p.id] || { attendance: null, check_in: "", check_out: "", note: "" };
                    return (
                        <Paper key={p.id} withBorder radius="md" p="sm" sx={p.isMe ? { borderColor: "#93C5FD", background: "#EFF6FF" } : undefined}>
                            {/* Group يُلغي تمدّد أبنائه (flex-grow: 0)، فيُعصر الاسم: صفٌّ مرنٌ صريح. */}
                            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                                <Box sx={{ minWidth: 180, flex: "1 1 220px" }}>
                                    <Group spacing={6}>
                                        <Badge size="sm" radius="sm" color={ROLE_COLORS[p.role] || "gray"} variant={p.role === "member" ? "outline" : "filled"}>{p.roleLabel}</Badge>
                                        <Text weight={600} size="sm">{p.name}</Text>
                                        {p.isMe ? <Badge size="xs" color="blue" variant="light">أنت</Badge> : null}
                                    </Group>
                                    <Text size="xs" color="dimmed" mt={2}>
                                        {[p.title, p.sourceLabel, p.hasAccount ? null : "بلا حساب في المنصة"].filter(Boolean).join(" · ")}
                                    </Text>
                                    {p.response_note ? <Text size="xs" color="orange" mt={2}>عذره: {p.response_note}</Text> : null}
                                    {/* بعد تسجيل الحضور يُقرأ الحضور في الشارة، والرد سطرٌ تحته: «سيحضر» بجانب «غائب» يُربك. */}
                                    {p.attendance && p.invited_at && p.response !== "pending" ? <Text size="xs" color="dimmed" mt={2}>ردّه على الدعوة: {p.responseLabel}</Text> : null}
                                    {!recording && (p.check_in || p.check_out) ? (
                                        <Text size="xs" color="dimmed" mt={2}>
                                            {p.check_in ? `حضر ${formatTime(p.check_in)}` : ""}{p.check_in && p.check_out ? " · " : ""}{p.check_out ? `انصرف ${formatTime(p.check_out)}` : ""}
                                        </Text>
                                    ) : null}
                                    {!recording && p.attendance_note ? <Text size="xs" color="dimmed" mt={2}>ملاحظة: {p.attendance_note}</Text> : null}
                                </Box>
                                <Group spacing={6} noWrap>
                                    {!p.invited_at
                                        ? <Badge size="sm" color="gray" variant="outline">لم تُرسل الدعوة</Badge>
                                        : p.attendance ? null : <ResponseBadge response={p.response} label={p.responseLabel} />}
                                    {!recording ? <AttendanceBadge attendance={p.attendance} label={p.attendanceLabel} /> : null}
                                    {canEdit && p.invited_at && !recording && meeting?.permissions?.canInvite ? (
                                        <Menu withinPortal position="bottom-end">
                                            <Menu.Target>
                                                <ActionIcon size="sm" aria-label={`خيارات ${p.name}`}><DotsVertical size={16} /></ActionIcon>
                                            </Menu.Target>
                                            <Menu.Dropdown>
                                                <Menu.Label>تسجيل ردّه نيابةً عنه</Menu.Label>
                                                <Menu.Item icon={<Check size={14} />} onClick={() => onBehalf(p, "accepted")}>سيحضر</Menu.Item>
                                                <Menu.Item icon={<X size={14} />} onClick={() => onBehalf(p, "declined")}>اعتذر</Menu.Item>
                                            </Menu.Dropdown>
                                        </Menu>
                                    ) : null}
                                </Group>
                            </Box>

                            {recording ? (
                                <Stack spacing={6} mt="xs">
                                    <SegmentedControl
                                        size="xs"
                                        fullWidth
                                        data={ATTENDANCE_OPTIONS}
                                        value={row.attendance || ""}
                                        onChange={(value) => setRow(p.id, { attendance: value })}
                                        aria-label={`حضور ${p.name}`}
                                    />
                                    <SimpleGrid cols={3} breakpoints={[{ maxWidth: "xs", cols: 1 }]}>
                                        <TimeInput size="xs" label="وقت الحضور" disabled={row.attendance !== "present"} value={row.check_in} onChange={(event) => setRow(p.id, { check_in: event.currentTarget.value })} />
                                        <TimeInput size="xs" label="وقت الانصراف" disabled={row.attendance !== "present"} value={row.check_out} onChange={(event) => setRow(p.id, { check_out: event.currentTarget.value })} />
                                        <TextInput size="xs" label="ملاحظة" maxLength={255} value={row.note} onChange={(event) => setRow(p.id, { note: event.currentTarget.value })} />
                                    </SimpleGrid>
                                </Stack>
                            ) : null}
                        </Paper>
                    );
                })}
                {!participants.length ? <Text size="sm" color="dimmed">لا مدعوّين بعد.</Text> : null}
            </Stack>
        </Stack>
    );
};

export default ParticipantsPanel;
