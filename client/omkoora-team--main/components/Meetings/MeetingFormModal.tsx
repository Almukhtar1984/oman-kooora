import {
    Alert, Box, Button, Checkbox, Divider, FileInput, Group, Modal, SegmentedControl, Select, SimpleGrid, Stack, Text,
    Textarea, TextInput, Title,
} from "@mantine/core";
import { DateInput, TimeInput } from "@mantine/dates";
import { useMediaQuery } from "@mantine/hooks";
import React, { useEffect, useState } from "react";
import { AlertCircle, Calendar, Clock, Link as LinkIcon, MapPin, Paperclip } from "tabler-icons-react";
import { useEditMeeting, useMeetingCommittees, useMeetingPeople, useMeetingTypes, useScheduleMeeting } from "../../graphql";
import {
    emptyForm, formFromMeeting, formProblems, fromDateString, MeetingForm, MODE_OPTIONS, toDateString, toMeetingInput,
} from "../../lib/helpers/meetings";
import { ParticipantPicker } from "./ParticipantPicker";
import { ACCEPT } from "./MeetingFiles";
import { errorText, toast } from "./feedback";

// إنشاء اجتماع جديد وتعديله (وثيقة العميل، القسم 4): العنوان والنوع، والموعد والمكان
// والطريقة، والرئيس والمقرر والمدعوّون، والملاحظات والمرفقات. رقم الاجتماع يضعه الخادم.
// الملف نفسه في اللوحتين.

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <Box>
        <Title order={5} color="#1E3A8A" mb="xs">{title}</Title>
        {children}
    </Box>
);

type Props = {
    opened: boolean;
    onClose: () => void;
    /** للتعديل: الاجتماع كما جاء من MeetingDetails. */
    meeting?: any;
    onSaved?: (id: string) => void;
};

export const MeetingFormModal = ({ opened, onClose, meeting = null, onSaved }: Props) => {
    const editing = Boolean(meeting?.id);
    const mobile = useMediaQuery("(max-width: 48em)");
    // «اجتماع جديد»: أنواع نطاق اجتماعات الحساب ولجانه وحدها. والتعديل بالقائمة كلها: رئيس
    // الاجتماع من خارج النطاق يعدّله ولا يُسقط لجنته — والخادم يمنع نقله خارج نطاق المقيَّد.
    const { data: typesData } = useMeetingTypes(!opened, !editing);
    const { data: committeesData } = useMeetingCommittees(!opened, !editing);
    const { data: peopleData, loading: peopleLoading } = useMeetingPeople(!opened);
    const [schedule, { loading: scheduling }] = useScheduleMeeting();
    const [edit, { loading: saving }] = useEditMeeting();

    const [form, setForm] = useState<MeetingForm>(emptyForm());
    const [files, setFiles] = useState<File[]>([]);
    const [sendNow, setSendNow] = useState(true);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [serverError, setServerError] = useState<string | null>(null);

    useEffect(() => {
        if (!opened) return;
        setForm(editing ? formFromMeeting(meeting) : emptyForm());
        setFiles([]);
        setErrors({});
        setServerError(null);
        setSendNow(true);
    }, [opened, meeting?.id]);

    const update = (patch: Partial<MeetingForm>) => {
        setForm((current) => ({ ...current, ...patch }));
        setErrors((current) => {
            const next = { ...current };
            Object.keys(patch).forEach((key) => delete next[key]);
            if ("participants" in patch) delete next.chair;
            return next;
        });
    };

    const types = (typesData?.meetingTypes || []).map((type: any) => ({ value: type.id, label: type.name }));
    // نوعٌ أُوقف بعد أن حمله الاجتماع يبقى ظاهراً عند تعديله.
    if (editing && meeting?.meetingType && !types.some((t: any) => t.value === meeting.meetingType.id)) {
        types.push({ value: meeting.meetingType.id, label: meeting.meetingType.name });
    }

    // اللجنة لنوع «اجتماع لجنة»: يُسمّيها تقرير اجتماعات اللجان.
    const ofCommittee = (typesData?.meetingTypes || []).find((type: any) => type.id === form.id_meeting_type)?.code === "committee";
    const committees = (committeesData?.meetingCommittees || []).map((c: any) => ({ value: c.id, label: c.name }));
    if (meeting?.committee && !committees.some((c: any) => c.value === meeting.committee.id)) committees.push({ value: meeting.committee.id, label: meeting.committee.name });

    const submit = async () => {
        const problems = formProblems(form);
        setErrors(problems);
        setServerError(null);
        if (Object.keys(problems).length) return;
        try {
            const input = toMeetingInput(ofCommittee ? form : { ...form, id_committee: null });
            const result = editing
                ? await edit({ variables: { id: meeting.id, input, files } })
                : await schedule({ variables: { input, files, sendInvitations: sendNow } });
            const saved = editing ? result.data?.editMeeting : result.data?.scheduleMeeting;
            toast().success(editing ? "تم حفظ التعديلات" : `تم إنشاء الاجتماع ${saved?.reference || ""}`);
            onClose();
            if (saved?.id) onSaved?.(saved.id);
        } catch (error) {
            setServerError(errorText(error));
        }
    };

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            fullScreen={Boolean(mobile)}
            size="xl"
            title={<Text weight={700} size="lg">{editing ? `تعديل الاجتماع ${meeting?.reference || ""}` : "اجتماع جديد"}</Text>}
            closeOnClickOutside={false}
        >
            <Stack spacing="lg">
                {!editing ? <Text size="sm" color="dimmed">يُعطى الاجتماع رقماً تلقائياً عند الحفظ.</Text> : null}

                <Section title="البيانات الأساسية">
                    <SimpleGrid cols={2} breakpoints={[{ maxWidth: "sm", cols: 1 }]}>
                        <TextInput
                            label="عنوان الاجتماع"
                            withAsterisk
                            placeholder="مثلاً: الاجتماع الدوري لمجلس الإدارة"
                            value={form.title}
                            maxLength={255}
                            onChange={(event) => update({ title: event.currentTarget.value })}
                            error={errors.title}
                        />
                        <Select
                            label="نوع الاجتماع"
                            withAsterisk
                            placeholder="اختر النوع"
                            data={types}
                            value={form.id_meeting_type}
                            onChange={(value) => update({ id_meeting_type: value })}
                            error={errors.id_meeting_type}
                            withinPortal
                        />
                        {ofCommittee && committees.length ? (
                            <Select label="اللجنة" placeholder="اختر اللجنة" clearable withinPortal data={committees} value={form.id_committee} onChange={(value) => update({ id_committee: value })} />
                        ) : null}
                    </SimpleGrid>
                </Section>

                <Section title="الموعد والمكان">
                    <Stack spacing="sm">
                        <SimpleGrid cols={3} breakpoints={[{ maxWidth: "sm", cols: 1 }]}>
                            <DateInput
                                label="التاريخ"
                                withAsterisk
                                valueFormat="YYYY-MM-DD"
                                placeholder="اختر التاريخ"
                                icon={<Calendar size={16} />}
                                value={fromDateString(form.meeting_date)}
                                onChange={(date) => update({ meeting_date: toDateString(date) })}
                                error={errors.meeting_date}
                                popoverProps={{ withinPortal: true }}
                            />
                            <TimeInput
                                label="وقت البداية"
                                withAsterisk
                                icon={<Clock size={16} />}
                                value={form.start_time}
                                onChange={(event) => update({ start_time: event.currentTarget.value })}
                                error={errors.start_time}
                            />
                            <TimeInput
                                label="وقت النهاية"
                                icon={<Clock size={16} />}
                                value={form.end_time}
                                onChange={(event) => update({ end_time: event.currentTarget.value })}
                                error={errors.end_time}
                            />
                        </SimpleGrid>
                        <Box>
                            <Text size="sm" weight={500} mb={4}>طريقة الاجتماع</Text>
                            <SegmentedControl
                                fullWidth={Boolean(mobile)}
                                data={MODE_OPTIONS}
                                value={form.mode}
                                onChange={(mode) => update({ mode })}
                            />
                        </Box>
                        <SimpleGrid cols={form.mode === "hybrid" ? 2 : 1} breakpoints={[{ maxWidth: "sm", cols: 1 }]}>
                            {form.mode !== "remote" ? (
                                <TextInput
                                    label="مكان الاجتماع"
                                    withAsterisk
                                    icon={<MapPin size={16} />}
                                    placeholder="مثلاً: قاعة الاجتماعات بالمقر"
                                    value={form.location}
                                    maxLength={255}
                                    onChange={(event) => update({ location: event.currentTarget.value })}
                                    error={errors.location}
                                />
                            ) : null}
                            {form.mode !== "in_person" ? (
                                <TextInput
                                    label="رابط الاجتماع عن بُعد"
                                    icon={<LinkIcon size={16} />}
                                    placeholder="https://…"
                                    sx={{ direction: "ltr" }}
                                    value={form.remote_link}
                                    maxLength={500}
                                    onChange={(event) => update({ remote_link: event.currentTarget.value })}
                                    error={errors.remote_link}
                                />
                            ) : null}
                        </SimpleGrid>
                    </Stack>
                </Section>

                <Divider />

                <Section title="الرئيس والمقرر والمدعوّون">
                    <ParticipantPicker
                        people={peopleData?.meetingPeople || []}
                        loading={peopleLoading}
                        value={form.participants}
                        onChange={(participants) => update({ participants })}
                        chairError={errors.chair || null}
                    />
                </Section>

                <Divider />

                <Section title="ملاحظات ومرفقات">
                    <Stack spacing="sm">
                        <Textarea
                            label="ملاحظات"
                            autosize
                            minRows={2}
                            maxRows={6}
                            maxLength={5000}
                            value={form.notes}
                            onChange={(event) => update({ notes: event.currentTarget.value })}
                        />
                        <FileInput
                            label={editing ? "إرفاق ملفات جديدة" : "المرفقات"}
                            description="PDF، Word، Excel، PowerPoint، صور — حتى 10 ميغابايت للملف. محميّة: لا يفتحها إلا من يملك الاطلاع."
                            multiple
                            clearable
                            accept={ACCEPT}
                            icon={<Paperclip size={16} />}
                           
                            value={files}
                            onChange={(value) => setFiles(value || [])}
                        />
                    </Stack>
                </Section>

                {!editing ? (
                    <Checkbox
                        label="إرسال الدعوات فور الحفظ (يصل إشعارٌ لكل مدعوٍّ له حساب في المنصة)"
                        checked={sendNow}
                        onChange={(event) => setSendNow(event.currentTarget.checked)}
                    />
                ) : meeting?.invitations_sent_at ? (
                    <Text size="xs" color="dimmed">الدعوات أُرسلت من قبل: من تضيفه الآن تصله دعوته عند الحفظ، ومن دُعي يُبلَّغ إن تغيّر الموعد أو المكان.</Text>
                ) : null}

                {serverError ? <Alert color="red" icon={<AlertCircle size={16} />}>{serverError}</Alert> : null}
                {Object.keys(errors).length ? <Text size="sm" color="red">راجع الحقول المعلَّمة.</Text> : null}

                <Group position="right">
                    <Button variant="default" onClick={onClose}>إلغاء</Button>
                    <Button loading={scheduling || saving} onClick={submit}>{editing ? "حفظ التعديلات" : "حفظ الاجتماع"}</Button>
                </Group>
            </Stack>
        </Modal>
    );
};

export default MeetingFormModal;
