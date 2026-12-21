import {
    Alert, Badge, Box, Button, Center, Divider, Group, Loader, Menu, Modal, Paper, Stack, Stepper, Text, Textarea,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import React, { useState } from "react";
import {
    AlertCircle, ArrowBackUp, Check, DotsVertical, Eye, FileText, LockOpen, MessageCircle, Printer, Send, Signature, Trash,
} from "tabler-icons-react";
import {
    useAddMeetingMinutesNote, useApproveMeetingMinutes, useCreateMeetingMinutes, useDeleteMeetingMinutes, useForwardMeetingMinutes,
    useMeetingMinutes, useMeetingMinutesVersion, useReopenMeetingMinutes, useReturnMeetingMinutes,
} from "../../graphql";
import { MINUTES_COLORS, MINUTES_STEPS, NOTE_LABELS, PENDING_LABELS, signaturesSummary, stepIndex } from "../../lib/helpers/minutes";
import { AttendancePrompt } from "./AttendancePrompt";
import { ClubSubmission } from "./ClubSubmission";
import { MinutesDocument, MinutesVersionModal, printMinutes } from "./MinutesDocument";
import { MinutesEditor } from "./MinutesEditor";
import { MinutesSignModal } from "./MinutesSignModal";
import { errorText, toast } from "./feedback";

// محضر الاجتماع (وثيقة العميل، الأقسام 7 و10 و11): إعداده، ودورة اعتماده، وتوقيعاته،
// ونسخه. الأزرار ما يقوله الخادم (permissions)، لا أكثر. الملف نفسه في اللوحتين.

type Ask = "return" | "reopen" | "approve" | "delete" | null;

const ASKS: Record<string, { title: string; hint: string; label?: string; action: string; color: string }> = {
    return: { title: "إعادة المحضر للمقرر", hint: "يعود المحضر مسودةً ليعدّله المقرر، وتصله ملاحظاتك.", label: "ملاحظاتك", action: "إعادة للمقرر", color: "orange" },
    reopen: { title: "إعادة فتح المحضر", hint: "تصدر نسخةٌ معدّلة تمرّ بالمراجعة والاعتماد والتوقيع من جديد. النسخة المعتمدة الحالية تبقى محفوظة كما هي.", label: "سبب إعادة الفتح", action: "إعادة فتح", color: "grape" },
    approve: { title: "اعتماد المحضر", hint: "تُثبَّت هذه النسخة باسمك وتاريخ الاعتماد، ولا تُعدَّل بعدها إلا بإعادة فتحها. ويصل المشاركين إشعارٌ بالاعتماد.", action: "اعتماد", color: "teal" },
    delete: { title: "حذف مسودة المحضر", hint: "يُحذف ما كُتب في المسودة. بيانات الاجتماع وحضوره وجدول أعماله تبقى.", action: "حذف المسودة", color: "red" },
};

type Props = { meeting: any; onDirtyChange?: (dirty: boolean) => void; onRecordAttendance?: () => void };

export const MinutesPanel = ({ meeting, onDirtyChange, onRecordAttendance }: Props) => {
    const compact = useMediaQuery("(max-width: 600px)");
    const { data, loading, error } = useMeetingMinutes(meeting.id);
    const [create, { loading: creating }] = useCreateMeetingMinutes();
    const [forward, { loading: forwarding }] = useForwardMeetingMinutes();
    const [approve, { loading: approving }] = useApproveMeetingMinutes();
    const [giveBack, { loading: returning }] = useReturnMeetingMinutes();
    const [reopen, { loading: reopening }] = useReopenMeetingMinutes();
    const [remove, { loading: deleting }] = useDeleteMeetingMinutes();
    const [addNote, { loading: noting }] = useAddMeetingMinutesNote();
    const [getVersion] = useMeetingMinutesVersion();
    const [ask, setAsk] = useState<Ask>(null);
    const [reason, setReason] = useState("");
    const [note, setNote] = useState("");
    const [signing, setSigning] = useState(false);
    const [version, setVersion] = useState<any>(null);
    const [preview, setPreview] = useState(false);

    if (loading && !data) return <Center h={160}><Loader size="sm" /></Center>;
    if (error && !data) return <Alert color="red" icon={<AlertCircle size={16} />}>{errorText(error, "تعذّر فتح المحضر")}</Alert>;

    const minutes = data?.meetingMinutes;
    const perms = meeting.permissions || {};

    if (!minutes) {
        const start = async () => {
            try {
                await create({ variables: { idMeeting: meeting.id } });
                toast().success("أُعدّ المحضر من بيانات الاجتماع");
            } catch (failure) {
                toast().error(errorText(failure));
            }
        };
        return (
            <Stack align="center" spacing={8} py="xl">
                <FileText size={44} color="#CED4DA" strokeWidth={1.5} />
                {perms.canCreateMinutes ? (
                    <>
                        <Text size="sm" color="dimmed" align="center">يُملأ المحضر من بيانات الاجتماع: الحضور والغياب، وجدول الأعمال، والمناقشات.</Text>
                        <Button leftIcon={<FileText size={16} />} loading={creating} onClick={start}>إعداد المحضر</Button>
                    </>
                ) : perms.attendanceHint && !meeting.minutes ? (
                    <AttendancePrompt hint={perms.attendanceHint} onRecord={perms.canAttend ? onRecordAttendance : null} />
                ) : (
                    <Text size="sm" color="dimmed" align="center">
                        {perms.minutesBlocker || (meeting.minutes ? `المحضر ${meeting.minutes.reference} ${meeting.minutes.statusLabel} — يظهر هنا بعد اعتماده.` : "لم يُعدّ محضر هذا الاجتماع بعد.")}
                    </Text>
                )}
            </Stack>
        );
    }

    const can = minutes.permissions || {};
    const doc = minutes.document;
    const working = Boolean(minutes.canSeeWorking) && minutes.status !== "approved";
    const vars = { id: minutes.id, revision: minutes.revision };
    const approved = minutes.status === "approved";
    const signers: any[] = approved ? doc.signers || [] : [];

    const run = async (work: () => Promise<unknown>, done: string) => {
        try {
            await work();
            toast().success(done);
            setAsk(null);
            setReason("");
            return true;
        } catch (failure) {
            toast().error(errorText(failure));
            return false;
        }
    };

    const confirm = () => {
        if (ask === "return") return run(() => giveBack({ variables: { ...vars, note: reason.trim() } }), "أُعيد المحضر للمقرر");
        if (ask === "reopen") return run(() => reopen({ variables: { ...vars, reason: reason.trim() } }), "فُتح المحضر لإصدار نسخة معدّلة");
        if (ask === "approve") return run(() => approve({ variables: vars }), "اعتُمد المحضر");
        if (ask === "delete") return run(() => remove({ variables: { id: minutes.id } }), "حُذفت المسودة");
        return undefined;
    };

    const sendNote = async () => {
        if (!note.trim()) return;
        if (await run(() => addNote({ variables: { id: minutes.id, body: note.trim() } }), "أُضيفت الملاحظة")) setNote("");
    };

    const openVersion = async (id: string) => {
        const result = await getVersion({ variables: { id } });
        if (result.data?.meetingMinutesVersion) setVersion(result.data.meetingMinutesVersion);
        else toast().error(errorText(result.error, "تعذّر فتح النسخة"));
    };

    const copy = ask ? ASKS[ask] : null;
    // أعاده النادي: ملاحظاته في بطاقة «المحضر عند النادي»، فلا تُكرَّر في تنبيهين آخرين.
    const [atClub] = minutes.clubSubmissions || [];
    const fromClub = atClub?.status === "returned" && minutes.version === atClub.version + 1;
    const lastNote = minutes.notes?.[0];
    const older = (minutes.versions || []).filter((v: any) => v.id !== doc?.idVersion);

    return (
        <Stack spacing="md">
            <Group position="apart" spacing="sm" align="flex-start">
                <Group spacing={8}>
                    <Badge color="indigo" variant="light" radius="sm" sx={{ direction: "ltr", fontFamily: "monospace", letterSpacing: 0.5 }}>{minutes.reference}</Badge>
                    <Badge color={MINUTES_COLORS[minutes.status] || "gray"} variant="filled" radius="sm">{minutes.statusLabel}</Badge>
                    {minutes.version > 1 ? <Badge color="grape" variant="light" radius="sm">النسخة {minutes.version}</Badge> : null}
                    {minutes.pendingAction ? <Badge color="blue" variant="light" radius="sm">{PENDING_LABELS[minutes.pendingAction]}</Badge> : null}
                </Group>
                <Group spacing="xs">
                    {can.canForward ? <Button size="sm" leftIcon={<Send size={16} />} loading={forwarding} onClick={() => run(() => forward({ variables: vars }), "أُرسل المحضر للاعتماد")}>تمت المراجعة: إرسال للاعتماد</Button> : null}
                    {can.canApprove ? <Button size="sm" color="teal" leftIcon={<Check size={16} />} onClick={() => setAsk("approve")}>اعتماد المحضر</Button> : null}
                    {can.canReturn ? <Button size="sm" variant="light" color="orange" leftIcon={<ArrowBackUp size={16} />} onClick={() => setAsk("return")}>إعادة للمقرر</Button> : null}
                    {can.canSign ? <Button size="sm" leftIcon={<Signature size={16} />} onClick={() => setSigning(true)}>توقيع المحضر</Button> : null}
                    <Button size="sm" variant="default" leftIcon={<Printer size={16} />} onClick={() => printMinutes(doc)}>طباعة / حفظ PDF</Button>
                    {can.canReopen || can.canDelete ? (
                        <Menu withinPortal position="bottom-end">
                            <Menu.Target><Button size="sm" variant="default" px="xs" aria-label="إجراءات المحضر"><DotsVertical size={16} /></Button></Menu.Target>
                            <Menu.Dropdown>
                                {can.canReopen ? <Menu.Item icon={<LockOpen size={16} />} onClick={() => setAsk("reopen")}>إعادة فتح لإصدار نسخة معدّلة</Menu.Item> : null}
                                {can.canDelete ? <Menu.Item icon={<Trash size={16} />} color="red" onClick={() => setAsk("delete")}>حذف المسودة</Menu.Item> : null}
                            </Menu.Dropdown>
                        </Menu>
                    ) : null}
                </Group>
            </Group>

            <Stepper active={stepIndex(minutes.status)} size={compact ? "xs" : "sm"} iconSize={compact ? 22 : 30} color="teal"
                styles={compact ? { stepBody: { display: "none" }, separator: { marginLeft: 4, marginRight: 4 } } : undefined}>
                {MINUTES_STEPS.map((step) => (
                    <Stepper.Step key={step.value} label={step.label}
                        description={step.value === "draft" ? minutes.authorName
                            : step.value === "review" ? minutes.reviewerName
                                : step.value === "approved" ? minutes.approverName : null} />
                ))}
            </Stepper>

            <ClubSubmission minutes={minutes} />

            {minutes.status === "draft" && lastNote?.kind === "return" && !(fromClub && lastNote.body === atClub.returnNote) ? (
                <Alert color="orange" icon={<ArrowBackUp size={16} />} title="أُعيد المحضر للتعديل">
                    <Text size="sm" sx={{ whiteSpace: "pre-wrap" }}>{lastNote.body}</Text>
                    <Text size="xs" color="dimmed">{[lastNote.userName, lastNote.createdAt].filter(Boolean).join(" · ")}</Text>
                </Alert>
            ) : null}
            {minutes.status !== "approved" && minutes.reopenReason && minutes.version > 1 && !fromClub ? (
                <Alert color="grape" icon={<LockOpen size={16} />}>
                    {working ? "نسخةٌ معدّلة قيد الإعداد" : "تُعدّ نسخةٌ معدّلة من هذا المحضر، وما يظهر هنا آخر نسخةٍ معتمدة"} — السبب: {minutes.reopenReason}
                </Alert>
            ) : null}

            {can.canWrite ? (
                <>
                    <MinutesEditor key={minutes.id} minutes={minutes} onDirtyChange={onDirtyChange} />
                    <Divider />
                    <Group position="apart">
                        <Text size="sm" weight={600}>المحضر كما سيُطبع</Text>
                        <Button size="xs" variant="subtle" leftIcon={<Eye size={14} />} onClick={() => setPreview((value) => !value)}>{preview ? "إخفاء" : "معاينة ما حُفظ"}</Button>
                    </Group>
                    {preview ? <MinutesDocument doc={doc} /> : null}
                </>
            ) : <MinutesDocument doc={doc} />}

            {signers.length ? (
                <Paper withBorder radius="md" p="sm">
                    <Group position="apart" mb={6}>
                        <Text size="sm" weight={600}>التوقيعات</Text>
                        <Text size="xs" color="dimmed">{signaturesSummary(signers)}</Text>
                    </Group>
                    <Stack spacing={6}>
                        {signers.map((signer, index) => (
                            <Group key={`${signer.role}-${index}`} position="apart" spacing="xs">
                                <Text size="sm">{signer.name} <Text span size="xs" color="dimmed">({signer.roleLabel})</Text></Text>
                                {signer.signed
                                    ? <Badge color="teal" variant="light" radius="sm">{signer.stamped ? "وقّع وختم" : "وقّع"} {signer.signedAt}</Badge>
                                    : <Badge color="gray" variant="light" radius="sm">{signer.hasAccount ? "لم يوقّع بعد" : "بلا حساب: يوقّع على الورق"}</Badge>}
                            </Group>
                        ))}
                    </Stack>
                </Paper>
            ) : null}

            {older.length ? (
                <Paper withBorder radius="md" p="sm">
                    <Text size="sm" weight={600} mb={6}>النسخ المعتمدة السابقة</Text>
                    <Stack spacing={6}>
                        {older.map((row: any) => (
                            <Group key={row.id} position="apart" spacing="xs">
                                <Text size="sm">النسخة {row.version} <Text span size="xs" color="dimmed">اعتمدها {row.approverName} · {row.approvedAt}</Text></Text>
                                <Button size="xs" variant="subtle" leftIcon={<Eye size={14} />} onClick={() => openVersion(row.id)}>عرض</Button>
                            </Group>
                        ))}
                    </Stack>
                </Paper>
            ) : null}
            {(() => {
                const current = (minutes.versions || []).find((v: any) => v.id === doc?.idVersion);
                return current?.changes?.length ? (
                    <Text size="xs" color="dimmed">تغيّر في هذه النسخة: {current.changes.join("، ")}{current.changeReason ? ` — السبب: ${current.changeReason}` : ""}</Text>
                ) : null;
            })()}

            {minutes.notes?.length || can.canComment ? (
                <Paper withBorder radius="md" p="sm">
                    <Group spacing={6} mb={6}><MessageCircle size={16} /><Text size="sm" weight={600}>الملاحظات على المحضر</Text></Group>
                    {can.canComment ? (
                        <Box mb="sm">
                            <Textarea aria-label="ملاحظة على المحضر" placeholder="اكتب ملاحظتك للمقرر" autosize minRows={2} maxLength={2000} value={note} onChange={(event) => setNote(event.currentTarget.value)} />
                            <Group position="right" mt={6}><Button size="xs" variant="light" loading={noting} disabled={!note.trim()} onClick={sendNote}>إضافة الملاحظة</Button></Group>
                        </Box>
                    ) : null}
                    <Stack spacing={8}>
                        {(minutes.notes || []).map((row: any) => (
                            <Box key={row.id} p="xs" sx={{ background: "#F9FAFB", borderRadius: 8 }}>
                                <Group spacing={6}>
                                    <Badge size="xs" color={NOTE_LABELS[row.kind]?.color || "gray"} variant="light">{NOTE_LABELS[row.kind]?.label || row.kind}</Badge>
                                    <Text size="xs" color="dimmed">{[row.userName, row.createdAt, minutes.version > 1 ? `النسخة ${row.version}` : null].filter(Boolean).join(" · ")}</Text>
                                </Group>
                                <Text size="sm" sx={{ whiteSpace: "pre-wrap" }}>{row.body}</Text>
                            </Box>
                        ))}
                    </Stack>
                </Paper>
            ) : null}

            <Modal opened={Boolean(copy)} onClose={() => { setAsk(null); setReason(""); }} title={copy?.title} centered>
                {copy ? (
                    <Stack>
                        <Text size="sm">{copy.hint}</Text>
                        {copy.label ? (
                            <Textarea label={copy.label} withAsterisk autosize minRows={3} maxLength={ask === "reopen" ? 500 : 2000} value={reason} onChange={(event) => setReason(event.currentTarget.value)} />
                        ) : null}
                        <Group position="right">
                            <Button variant="default" onClick={() => { setAsk(null); setReason(""); }}>رجوع</Button>
                            <Button color={copy.color} loading={returning || reopening || approving || deleting} disabled={Boolean(copy.label) && !reason.trim()} onClick={confirm}>{copy.action}</Button>
                        </Group>
                    </Stack>
                ) : null}
            </Modal>
            {can.canSign ? <MinutesSignModal opened={signing} onClose={() => setSigning(false)} minutes={minutes} /> : null}
            <MinutesVersionModal doc={version} onClose={() => setVersion(null)} />
        </Stack>
    );
};

export default MinutesPanel;
