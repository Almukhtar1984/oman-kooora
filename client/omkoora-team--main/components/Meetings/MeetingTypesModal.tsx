import { ActionIcon, Badge, Box, Button, Chip, Group, Loader, Modal, Stack, Text, TextInput, Tooltip } from "@mantine/core";
import React, { useState } from "react";
import { Check, Pencil, Plus, Trash, X } from "tabler-icons-react";
import { useDeleteMeetingType, useMeetingTypes, useSaveMeetingType, useSaveMinutesSigners } from "../../graphql";
import { SIGNER_OPTIONS } from "../../lib/helpers/minutes";
import { errorText, toast } from "./feedback";

// أنواع الاجتماعات (وثيقة العميل، القسم 4): الخمسة الافتراضية ثابتة، وللنادي أن يضيف
// أنواعه ويعدّلها ويوقفها. ومن يوقّع محضر كل نوع (القسم 11). الملف نفسه في اللوحتين (يفتحه النادي وحده).

type Props = { opened: boolean; onClose: () => void };

export const MeetingTypesModal = ({ opened, onClose }: Props) => {
    const { data, loading } = useMeetingTypes(!opened);
    const [save, { loading: saving }] = useSaveMeetingType();
    const [remove] = useDeleteMeetingType();
    const [saveSigners, { loading: savingSigners }] = useSaveMinutesSigners();
    const [name, setName] = useState("");
    const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
    const types: any[] = data?.meetingTypes || [];

    const submit = async (id: string | null, value: string) => {
        if (!value.trim()) return;
        try {
            await save({ variables: { id, name: value.trim() } });
            toast().success(id ? "تم تعديل النوع" : "أُضيف النوع");
            if (id) setEditing(null); else setName("");
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    const stop = async (type: any) => {
        if (typeof window !== "undefined" && !window.confirm(`إيقاف النوع «${type.name}»؟ الاجتماعات التي حملته تبقى كما هي.`)) return;
        try {
            await remove({ variables: { id: type.id } });
            toast().success("أُوقف النوع");
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    const setSigners = async (type: any, signers: string[]) => {
        if (!signers.length) { toast().error("اختر من يوقّع المحضر"); return; }
        try {
            await saveSigners({ variables: { idMeetingType: type.id, signers } });
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    return (
        <Modal opened={opened} onClose={onClose} title="أنواع الاجتماعات" centered size="md">
            <Stack>
                {loading && !types.length ? <Loader size="sm" /> : types.map((type) => (
                    <Box key={type.id} pb="sm" sx={{ borderBottom: "1px solid #F1F3F5" }}>
                    <Group position="apart" noWrap>
                        {editing?.id === type.id ? (
                            <TextInput
                                sx={{ flex: 1 }}
                                size="xs"
                                value={editing?.name ?? ""}
                                maxLength={100}
                                aria-label="اسم النوع"
                                onChange={(event) => setEditing({ id: type.id, name: event.currentTarget.value })}
                            />
                        ) : (
                            <Group spacing="xs">
                                <Text size="sm">{type.name}</Text>
                                {type.isDefault ? <Badge size="xs" color="gray" variant="light">افتراضي</Badge> : null}
                            </Group>
                        )}
                        {!type.isDefault ? (
                            editing?.id === type.id ? (
                                <Group spacing={4} noWrap>
                                    <ActionIcon color="teal" aria-label="حفظ" loading={saving} onClick={() => submit(type.id, editing?.name || "")}><Check size={16} /></ActionIcon>
                                    <ActionIcon aria-label="إلغاء التعديل" onClick={() => setEditing(null)}><X size={16} /></ActionIcon>
                                </Group>
                            ) : (
                                <Group spacing={4} noWrap>
                                    <Tooltip label="تعديل"><ActionIcon aria-label={`تعديل ${type.name}`} onClick={() => setEditing({ id: type.id, name: type.name })}><Pencil size={16} /></ActionIcon></Tooltip>
                                    <Tooltip label="إيقاف"><ActionIcon color="red" aria-label={`إيقاف ${type.name}`} onClick={() => stop(type)}><Trash size={16} /></ActionIcon></Tooltip>
                                </Group>
                            )
                        ) : null}
                    </Group>
                    <Group spacing={6} mt={6}>
                        <Text size="xs" color="dimmed">يوقّع المحضر:</Text>
                        <Chip.Group multiple value={type.minutesSigners || []} onChange={(value) => setSigners(type, value as string[])}>
                            {SIGNER_OPTIONS.map((option) => (
                                <Chip key={option.value} value={option.value} size="xs" disabled={savingSigners}>{option.label}</Chip>
                            ))}
                        </Chip.Group>
                    </Group>
                    </Box>
                ))}
                <Group spacing="xs" align="flex-end" noWrap>
                    <TextInput
                        sx={{ flex: 1 }}
                        label="نوع جديد"
                        placeholder="مثلاً: اجتماع اللجنة الفنية"
                        value={name}
                        maxLength={100}
                        onChange={(event) => setName(event.currentTarget.value)}
                        onKeyDown={(event) => { if (event.key === "Enter") submit(null, name); }}
                    />
                    <Button leftIcon={<Plus size={16} />} loading={saving} disabled={!name.trim()} onClick={() => submit(null, name)}>إضافة</Button>
                </Group>
            </Stack>
        </Modal>
    );
};

export default MeetingTypesModal;
