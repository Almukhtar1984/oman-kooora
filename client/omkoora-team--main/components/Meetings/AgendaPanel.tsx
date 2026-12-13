import { ActionIcon, Badge, Box, Button, FileInput, Group, Paper, Stack, Text, Textarea, TextInput, ThemeIcon, Tooltip } from "@mantine/core";
import React, { useState } from "react";
import { ArrowDown, ArrowUp, Paperclip, Pencil, Plus, Trash } from "tabler-icons-react";
import { useDeleteMeetingAgendaItem, useReorderMeetingAgenda, useSaveMeetingAgendaItem } from "../../graphql";
import { MeetingFiles, ACCEPT } from "./MeetingFiles";
import { errorText, toast } from "./feedback";

// جدول أعمال الاجتماع (وثيقة العميل، القسم 6): بنودٌ مرتّبة، لكلٍّ شرحه ومرفقاته،
// ومناقشاته وملاحظاته تُسجَّل في الاجتماع أو بعده. الملف نفسه في اللوحتين.

type Draft = { title: string; description: string; discussion: string; files: File[] };
const emptyDraft = (): Draft => ({ title: "", description: "", discussion: "", files: [] });

const ItemForm = ({ initial, onCancel, onSave, saving, withFiles }: {
    initial: Draft; onCancel: () => void; onSave: (draft: Draft) => void; saving: boolean; withFiles: boolean;
}) => {
    const [draft, setDraft] = useState<Draft>(initial);
    const [error, setError] = useState<string | null>(null);
    const submit = () => {
        if (!draft.title.trim()) { setError("اكتب عنوان البند"); return; }
        onSave(draft);
    };
    return (
        <Paper withBorder radius="md" p="sm" sx={{ background: "#F9FAFB" }}>
            <Stack spacing="xs">
                <TextInput
                    label="عنوان البند"
                    withAsterisk
                    maxLength={255}
                    value={draft.title}
                    error={error}
                    onChange={(event) => { setDraft({ ...draft, title: event.currentTarget.value }); setError(null); }}
                />
                <Textarea label="شرح البند" autosize minRows={2} maxLength={10000} value={draft.description}
                    onChange={(event) => setDraft({ ...draft, description: event.currentTarget.value })} />
                <Textarea label="المناقشات والملاحظات" description="ما دار حول البند في الاجتماع" autosize minRows={2} maxLength={10000} value={draft.discussion}
                    onChange={(event) => setDraft({ ...draft, discussion: event.currentTarget.value })} />
                {withFiles ? (
                    <FileInput label="مرفقات البند" multiple clearable accept={ACCEPT} icon={<Paperclip size={16} />}
                        value={draft.files} onChange={(files) => setDraft({ ...draft, files: files || [] })} />
                ) : null}
                <Group position="right" spacing="xs">
                    <Button size="xs" variant="default" onClick={onCancel}>إلغاء</Button>
                    <Button size="xs" loading={saving} onClick={submit}>حفظ البند</Button>
                </Group>
            </Stack>
        </Paper>
    );
};

type Props = { meeting: any; canEdit: boolean };

export const AgendaPanel = ({ meeting, canEdit }: Props) => {
    const items: any[] = meeting?.agendaItems || [];
    const [adding, setAdding] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [save, { loading: saving }] = useSaveMeetingAgendaItem();
    const [remove] = useDeleteMeetingAgendaItem();
    const [reorder, { loading: moving }] = useReorderMeetingAgenda();

    const persist = async (id: string | null, draft: Draft) => {
        try {
            await save({
                variables: {
                    idMeeting: meeting.id, id,
                    input: { title: draft.title.trim(), description: draft.description.trim() || null, discussion: draft.discussion.trim() || null },
                    files: draft.files,
                },
            });
            toast().success(id ? "تم حفظ البند" : "أُضيف البند");
            setAdding(false);
            setEditingId(null);
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    const drop = async (item: any) => {
        if (typeof window !== "undefined" && !window.confirm(`حذف البند «${item.title}» ومرفقاته؟`)) return;
        try {
            await remove({ variables: { id: item.id } });
            toast().success("حُذف البند");
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    const move = async (index: number, delta: number) => {
        const ids = items.map((item) => item.id);
        const target = index + delta;
        if (target < 0 || target >= ids.length) return;
        [ids[index], ids[target]] = [ids[target], ids[index]];
        try {
            await reorder({ variables: { idMeeting: meeting.id, ids } });
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    return (
        <Stack>
            {items.map((item, index) => (
                editingId === item.id ? (
                    <ItemForm key={item.id} withFiles saving={saving}
                        initial={{ title: item.title || "", description: item.description || "", discussion: item.discussion || "", files: [] }}
                        onCancel={() => setEditingId(null)} onSave={(draft) => persist(item.id, draft)} />
                ) : (
                    <Paper key={item.id} withBorder radius="md" p="md">
                        <Box sx={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                            <ThemeIcon radius="xl" size="lg" color="indigo" variant="light" sx={{ flexShrink: 0 }}><Text weight={700}>{index + 1}</Text></ThemeIcon>
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                                <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                                    <Text weight={700} color="#1E3A8A">{item.title}</Text>
                                    {canEdit ? (
                                        <Group spacing={2} noWrap>
                                            <Tooltip label="تقديم"><ActionIcon size="sm" aria-label={`تقديم البند ${index + 1}`} disabled={index === 0 || moving} onClick={() => move(index, -1)}><ArrowUp size={16} /></ActionIcon></Tooltip>
                                            <Tooltip label="تأخير"><ActionIcon size="sm" aria-label={`تأخير البند ${index + 1}`} disabled={index === items.length - 1 || moving} onClick={() => move(index, 1)}><ArrowDown size={16} /></ActionIcon></Tooltip>
                                            <Tooltip label="تعديل"><ActionIcon size="sm" aria-label={`تعديل البند ${index + 1}`} onClick={() => setEditingId(item.id)}><Pencil size={16} /></ActionIcon></Tooltip>
                                            <Tooltip label="حذف"><ActionIcon size="sm" color="red" aria-label={`حذف البند ${index + 1}`} onClick={() => drop(item)}><Trash size={16} /></ActionIcon></Tooltip>
                                        </Group>
                                    ) : null}
                                </Box>
                                {item.description ? <Text size="sm" mt={4} sx={{ whiteSpace: "pre-wrap" }}>{item.description}</Text> : null}
                                {item.discussion ? (
                                    <Box mt="xs" p="xs" sx={{ background: "#F9FAFB", borderRadius: 8, borderInlineStart: "3px solid #93C5FD" }}>
                                        <Text size="xs" weight={600} color="dimmed">المناقشات والملاحظات</Text>
                                        <Text size="sm" sx={{ whiteSpace: "pre-wrap" }}>{item.discussion}</Text>
                                    </Box>
                                ) : null}
                                {(meeting.decisions || []).some((d: any) => d.idAgendaItem === item.id) ? (
                                    <Box mt="xs" p="xs" sx={{ background: "#F9FAFB", borderRadius: 8, borderInlineStart: "3px solid #C4B5FD" }}>
                                        <Text size="xs" weight={600} color="dimmed">القرارات والتوصيات</Text>
                                        {(meeting.decisions || []).filter((d: any) => d.idAgendaItem === item.id).map((d: any) => (
                                            <Text key={d.id} size="sm"><Badge size="xs" color="indigo" variant="light" radius="sm" mr={6} sx={{ direction: "ltr" }}>{d.reference}</Badge>{d.text}</Text>
                                        ))}
                                    </Box>
                                ) : null}
                                {item.files?.length || canEdit ? (
                                    <Box mt="xs">
                                        <MeetingFiles files={item.files || []} idMeeting={meeting.id} idAgendaItem={item.id} canEdit={canEdit} empty={null} />
                                    </Box>
                                ) : null}
                            </Box>
                        </Box>
                    </Paper>
                )
            ))}

            {!items.length && !adding ? <Text size="sm" color="dimmed">لم يُضف جدول أعمال بعد.</Text> : null}

            {canEdit ? (
                adding
                    ? <ItemForm initial={emptyDraft()} withFiles saving={saving} onCancel={() => setAdding(false)} onSave={(draft) => persist(null, draft)} />
                    : <Button variant="light" leftIcon={<Plus size={16} />} onClick={() => setAdding(true)} sx={{ alignSelf: "flex-start" }}>إضافة بند</Button>
            ) : null}
        </Stack>
    );
};

export default AgendaPanel;
