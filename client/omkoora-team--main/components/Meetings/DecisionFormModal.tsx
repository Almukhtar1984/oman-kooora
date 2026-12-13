import { Alert, Button, FileInput, Group, Modal, SegmentedControl, Select, SimpleGrid, Stack, Text, Textarea } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useMediaQuery } from "@mantine/hooks";
import React, { useEffect, useState } from "react";
import { AlertCircle, Calendar, Paperclip } from "tabler-icons-react";
import { useMeetingDecisionPeople, useSaveMeetingDecision } from "../../graphql";
import { filterPerson, fromDateString, toDateString } from "../../lib/helpers/meetings";
import {
    DecisionForm, decisionFrom, decisionProblems, emptyDecision, KIND_OPTIONS, PRIORITY_OPTIONS, toDecisionInput,
} from "../../lib/helpers/decisions";
import { ACCEPT } from "./MeetingFiles";
import { DecisionFiles } from "./DecisionBits";
import { errorText, toast } from "./feedback";

// تسجيل قرارٍ أو توصيةٍ وتعديلهما (وثيقة العميل، القسم 8): النص والنوع والبند، والمسؤول
// والاستحقاق والأولوية. الرقم وتاريخ التكليف يضعهما الخادم. الملف نفسه في اللوحتين.

/** خيارات المسؤول مجمّعةً: المشاركون أولاً، ثم سجلات النادي أو الفريق. */
export const responsibleOptions = (people: any[], current?: { key?: string | null; name?: string | null } | null) => {
    const options = (people || []).map((p) => ({
        value: p.key, label: [p.name, p.title].filter(Boolean).join(" — ") + (p.hasAccount ? "" : " (بلا حساب)"), group: p.group,
    }));
    // من غاب عن القائمة (سجلٌّ تغيّر) يبقى ظاهراً باسمه.
    if (current?.key && !options.some((o) => o.value === current.key)) options.unshift({ value: current.key, label: current.name || "", group: "المسؤول الحالي" });
    return options;
};

type Props = { opened: boolean; onClose: () => void; meeting: any; decision?: any; idAgendaItem?: string | null };

export const DecisionFormModal = ({ opened, onClose, meeting, decision = null, idAgendaItem = null }: Props) => {
    const mobile = useMediaQuery("(max-width: 48em)");
    const editing = Boolean(decision?.id);
    // النافذ (محضرٌ أُعيد فتحه): يُعدَّل نصّه وبنده هنا، وتكليفه من صفحة القرار.
    const issued = Boolean(decision?.issued);
    const { data, loading } = useMeetingDecisionPeople(meeting?.id, !opened || issued);
    const [save, { loading: saving }] = useSaveMeetingDecision();
    const [form, setForm] = useState<DecisionForm>(emptyDecision());
    const [files, setFiles] = useState<File[]>([]);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [failure, setFailure] = useState<string | null>(null);

    useEffect(() => {
        if (!opened) return;
        setForm(editing ? decisionFrom(decision) : { ...emptyDecision(), idAgendaItem });
        setFiles([]);
        setErrors({});
        setFailure(null);
    }, [opened, decision?.id, idAgendaItem]); // eslint-disable-line react-hooks/exhaustive-deps

    const update = (patch: Partial<DecisionForm>) => {
        setForm((current) => ({ ...current, ...patch }));
        setErrors({});
    };

    const submit = async () => {
        const problems = decisionProblems(form, meeting?.meeting_date);
        setErrors(problems);
        setFailure(null);
        if (Object.keys(problems).length) return;
        try {
            const result = await save({ variables: { idMeeting: meeting.id, id: decision?.id || null, input: toDecisionInput(form), files } });
            toast().success(editing ? "تم حفظ التعديل" : `سُجّل برقم ${result.data?.saveMeetingDecision?.reference || ""}`);
            onClose();
        } catch (error) {
            setFailure(errorText(error));
        }
    };

    const noun = form.kind === "recommendation" ? "التوصية" : "القرار";
    const agenda = (meeting?.agendaItems || []).map((item: any, index: number) => ({ value: item.id, label: `${index + 1}. ${item.title}` }));

    return (
        <Modal opened={opened} onClose={onClose} fullScreen={Boolean(mobile)} size="lg" closeOnClickOutside={false}
            title={<Text weight={700} size="lg">{editing ? `تعديل ${decision.kindLabel} ${decision.reference}` : "قرار أو توصية جديدة"}</Text>}>
            <Stack spacing="sm">
                <SegmentedControl data={KIND_OPTIONS} value={form.kind} onChange={(kind) => update({ kind })} aria-label="النوع" />
                <Textarea label={`نص ${noun}`} withAsterisk autosize minRows={3} maxRows={10} maxLength={5000} value={form.text} error={errors.text}
                    onChange={(event) => update({ text: event.currentTarget.value })} />
                {agenda.length ? (
                    <Select label="بند جدول الأعمال" placeholder="بلا بند" clearable withinPortal data={agenda} value={form.idAgendaItem} onChange={(value) => update({ idAgendaItem: value })} />
                ) : null}
                {issued ? (
                    <Text size="sm" color="dimmed">المسؤول والموعد والأولوية تُعدَّل من صفحة القرار، ويُبلَّغ المسؤول بتغييرها.</Text>
                ) : (
                    <>
                        <Select label="المسؤول عن التنفيذ" searchable clearable withinPortal nothingFound="لا نتائج" maxDropdownHeight={280}
                            placeholder={loading ? "جارٍ التحميل…" : "اختر من السجلات"}
                            data={responsibleOptions(data?.meetingDecisionPeople, { key: decision?.responsibleKey, name: decision?.responsible?.name })}
                            filter={(search, item) => filterPerson(search, item)}
                            value={form.responsibleKey} onChange={(value) => update({ responsibleKey: value })} />
                        <SimpleGrid cols={2} breakpoints={[{ maxWidth: "sm", cols: 1 }]}>
                            <DateInput label="تاريخ الاستحقاق" valueFormat="YYYY-MM-DD" placeholder="اختر التاريخ" clearable icon={<Calendar size={16} />}
                                value={fromDateString(form.dueDate)} onChange={(date) => update({ dueDate: toDateString(date) })} error={errors.dueDate} popoverProps={{ withinPortal: true }} />
                            <Select label="الأولوية" data={PRIORITY_OPTIONS} value={form.priority} onChange={(value) => update({ priority: value || "normal" })} withinPortal />
                        </SimpleGrid>
                        <Text size="xs" color="dimmed">يصل التكليف إلى المسؤول بعد اعتماد المحضر.</Text>
                    </>
                )}
                {editing && decision.files?.length ? <DecisionFiles files={decision.files} canDelete /> : null}
                <FileInput label={editing ? "إرفاق ملفات جديدة" : "المرفقات"} multiple clearable accept={ACCEPT} icon={<Paperclip size={16} />} value={files} onChange={(value) => setFiles(value || [])} />
                {failure ? <Alert color="red" icon={<AlertCircle size={16} />}>{failure}</Alert> : null}
                <Group position="right">
                    <Button variant="default" onClick={onClose}>إلغاء</Button>
                    <Button loading={saving} onClick={submit}>حفظ {noun}</Button>
                </Group>
            </Stack>
        </Modal>
    );
};

export default DecisionFormModal;
