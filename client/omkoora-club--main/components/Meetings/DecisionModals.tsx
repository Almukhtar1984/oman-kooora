import { Alert, Button, FileInput, Group, Modal, SegmentedControl, Select, SimpleGrid, Slider, Stack, Switch, Text, Textarea } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useMediaQuery } from "@mantine/hooks";
import React, { useEffect, useState } from "react";
import { AlertCircle, Calendar, Paperclip } from "tabler-icons-react";
import { useAssignMeetingDecision, useMeetingDecisionPeople, useUpdateMeetingDecision } from "../../graphql";
import { filterPerson, fromDateString, toDateString } from "../../lib/helpers/meetings";
import {
    PRIORITY_OPTIONS, PROGRESS_OPTIONS, ProgressForm, progressFrom, progressProblem, toProgressInput,
} from "../../lib/helpers/decisions";
import { ACCEPT } from "./MeetingFiles";
import { responsibleOptions } from "./DecisionFormModal";
import { errorText, toast } from "./feedback";

// تحديث تنفيذ القرار، وتعديل تكليفه (وثيقة العميل، القسم 9). الملف نفسه في اللوحتين.

type Props = { opened: boolean; onClose: () => void; decision: any };

export const ProgressModal = ({ opened, onClose, decision }: Props) => {
    const mobile = useMediaQuery("(max-width: 48em)");
    const [send, { loading }] = useUpdateMeetingDecision();
    const [form, setForm] = useState<ProgressForm>(progressFrom(decision));
    const [files, setFiles] = useState<File[]>([]);
    const [failure, setFailure] = useState<string | null>(null);

    useEffect(() => {
        if (!opened) return;
        setForm(progressFrom(decision));
        setFiles([]);
        setFailure(null);
    }, [opened, decision?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const update = (patch: Partial<ProgressForm>) => { setForm((current) => ({ ...current, ...patch })); setFailure(null); };
    const done = form.status === "done";

    const submit = async () => {
        const problem = progressProblem(form, files.length);
        if (problem) { setFailure(problem); return; }
        try {
            await send({ variables: { id: decision.id, input: toProgressInput(form), files } });
            toast().success(done ? "أُرسل القرار لاعتماد إغلاقه" : "تم تحديث القرار");
            onClose();
        } catch (error) {
            setFailure(errorText(error));
        }
    };

    return (
        <Modal opened={opened} onClose={onClose} fullScreen={Boolean(mobile)} size="lg" title={<Text weight={700}>تحديث تنفيذ {decision?.reference}</Text>} closeOnClickOutside={false}>
            <Stack spacing="md">
                <SegmentedControl fullWidth data={PROGRESS_OPTIONS} value={form.status} onChange={(status) => update({ status })} aria-label="حالة التنفيذ" />
                {done ? (
                    <Text size="sm" color="dimmed">يصل رئيسَ الاجتماع ليراجع ما أُنجز ويعتمد إغلاق القرار.</Text>
                ) : (
                    <Stack spacing={6}>
                        <Switch label="كتابة نسبة الإنجاز" checked={form.progress !== null} onChange={(event) => update({ progress: event.currentTarget.checked ? decision?.progress ?? 0 : null })} />
                        {form.progress !== null ? (
                            <Slider value={form.progress} onChange={(progress) => update({ progress })} step={5} label={(value) => `${value}%`} thumbLabel="نسبة الإنجاز"
                                marks={[{ value: 0, label: "0" }, { value: 50, label: "50" }, { value: 100, label: "100" }]} mb="lg" mx="md" />
                        ) : null}
                    </Stack>
                )}
                <Textarea label={done ? "ما أُنجز" : "ملاحظات التنفيذ"} autosize minRows={3} maxLength={2000} value={form.note} onChange={(event) => update({ note: event.currentTarget.value })} />
                <FileInput label="مستندات الإنجاز" description="تبقى في سجل القرار ولا تُحذف منه" multiple clearable accept={ACCEPT} icon={<Paperclip size={16} />} value={files} onChange={(value) => { setFiles(value || []); setFailure(null); }} />
                {failure ? <Alert color="red" icon={<AlertCircle size={16} />}>{failure}</Alert> : null}
                <Group position="right">
                    <Button variant="default" onClick={onClose}>إلغاء</Button>
                    <Button loading={loading} color={done ? "teal" : undefined} onClick={submit}>{done ? "إرسال لاعتماد الإغلاق" : "حفظ التحديث"}</Button>
                </Group>
            </Stack>
        </Modal>
    );
};

export const AssignModal = ({ opened, onClose, decision }: Props) => {
    const { data, loading: searching } = useMeetingDecisionPeople(decision?.idMeeting, !opened);
    const [assign, { loading }] = useAssignMeetingDecision();
    const start = () => ({ responsibleKey: decision?.responsibleKey || null, dueDate: decision?.dueDate || "", priority: decision?.priority || "normal", note: "" });
    const [form, setForm] = useState(start());
    const [failure, setFailure] = useState<string | null>(null);

    useEffect(() => {
        if (!opened) return;
        setForm(start());
        setFailure(null);
    }, [opened, decision?.id]); // eslint-disable-line react-hooks/exhaustive-deps

    const update = (patch: Partial<typeof form>) => { setForm((current) => ({ ...current, ...patch })); setFailure(null); };

    const submit = async () => {
        try {
            await assign({ variables: { id: decision.id, input: { ...form, dueDate: form.dueDate || null, note: form.note.trim() || null } } });
            toast().success("تم حفظ التكليف");
            onClose();
        } catch (error) {
            setFailure(errorText(error));
        }
    };

    return (
        <Modal opened={opened} onClose={onClose} size="lg" title={<Text weight={700}>تكليف {decision?.reference}</Text>} closeOnClickOutside={false}>
            <Stack spacing="sm">
                <Select label="المسؤول عن التنفيذ" searchable clearable withinPortal nothingFound="لا نتائج" maxDropdownHeight={280} placeholder={searching ? "جارٍ التحميل…" : "اختر من السجلات"}
                    data={responsibleOptions(data?.meetingDecisionPeople, { key: decision?.responsibleKey, name: decision?.responsible?.name })}
                    filter={(search, item) => filterPerson(search, item)} value={form.responsibleKey} onChange={(value) => update({ responsibleKey: value })} />
                <SimpleGrid cols={2} breakpoints={[{ maxWidth: "sm", cols: 1 }]}>
                    <DateInput label="تاريخ الاستحقاق" valueFormat="YYYY-MM-DD" placeholder="اختر التاريخ" clearable icon={<Calendar size={16} />} value={fromDateString(form.dueDate)}
                        onChange={(date) => update({ dueDate: toDateString(date) })} popoverProps={{ withinPortal: true }} />
                    <Select label="الأولوية" data={PRIORITY_OPTIONS} value={form.priority} onChange={(value) => update({ priority: value || "normal" })} withinPortal />
                </SimpleGrid>
                <Textarea label="ملاحظة للمسؤول" autosize minRows={2} maxLength={2000} value={form.note} onChange={(event) => update({ note: event.currentTarget.value })} />
                <Text size="xs" color="dimmed">يُبلَّغ المسؤول بالتكليف أو بما تغيّر فيه. والمحضر المعتمد يبقى كما هو.</Text>
                {failure ? <Alert color="red" icon={<AlertCircle size={16} />}>{failure}</Alert> : null}
                <Group position="right">
                    <Button variant="default" onClick={onClose}>إلغاء</Button>
                    <Button loading={loading} onClick={submit}>حفظ التكليف</Button>
                </Group>
            </Stack>
        </Modal>
    );
};
