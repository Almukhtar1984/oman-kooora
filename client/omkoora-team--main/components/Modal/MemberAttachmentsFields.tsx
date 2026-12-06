import {ActionIcon, Button, Col, Divider, FileInput, Grid, Group, Stack, Text} from "@mantine/core";
import {Paperclip, Plus, Trash} from "tabler-icons-react";
import React from "react";
import TextInput from "../Input/TextInput";
import {DOCUMENT_TYPES} from "../../lib/helpers/memberDocuments";
import {OtherAttachment, otherSlots} from "../../lib/helpers/memberRequirements";

// مرفقات العضو بأسمائها — في «تسجيل عضو جديد» وفي «تعديل» الطلب نفسه.
//
// بنود النادي أولاً، لكلٍّ ملفه («بطلب النادي»)، ثم «مرفقات أخرى» يكتب الفريق
// اسم كلٍّ منها (العميل، 2026-12-06: «يرفق ويكتب اسمه»).

const NAME_ERROR = "اكتب اسم المرفق";

type Props = {
    requirements: string[];
    requiredFiles: Record<string, File | null>;
    onRequiredChange: (item: string, file: File | null) => void;
    others: OtherAttachment[];
    onOthersChange: (others: OtherAttachment[]) => void;
    errors?: Record<string, string | null>;
    /** في التسجيل بنود النادي مطلوبة؛ وفي التعديل تُضاف لمن ردّ النادي طلبه ناقصاً. */
    mode?: "register" | "edit";
};

export const MemberAttachmentsFields = ({
    requirements, requiredFiles, onRequiredChange, others, onOthersChange, errors = {}, mode = "register",
}: Props) => {
    const slots = otherSlots(requirements.length);
    const setOther = (index: number, patch: Partial<OtherAttachment>) =>
        onOthersChange(others.map((other, i) => (i === index ? {...other, ...patch} : other)));

    return (
        <>
            {requirements.length ? (
                <Col span={12}>
                    <Divider my={4} label="مرفقات بطلب النادي" labelPosition="center"/>
                    <Grid gutter={16}>
                        {requirements.map((item, index) => (
                            <Col span={12} sm={6} key={item}>
                                <FileInput
                                    label={item}
                                    description={mode === "register" ? "بطلب النادي" : "بطلب النادي — أرفق ملفاً ليُضاف إلى الطلب"}
                                    withAsterisk={mode === "register"}
                                    clearable
                                    icon={<Paperclip size={16}/>}
                                    accept={DOCUMENT_TYPES}
                                    value={requiredFiles[item] || null}
                                    onChange={(file) => onRequiredChange(item, file)}
                                    error={errors[`required_${index}`]}
                                />
                            </Col>
                        ))}
                    </Grid>
                </Col>
            ) : null}
            <Col span={12}>
                <Divider my={4} label="مرفقات أخرى (اختياري)" labelPosition="center"/>
                <Stack spacing="xs">
                    {others.map((other, index) => {
                        const error = errors[`other_${index}`];
                        return (
                            <Group key={index} noWrap spacing="xs" align="flex-start">
                                <TextInput
                                    sx={{flex: 1}}
                                    placeholder={`اسم المرفق ${index + 1} — مثلاً: بطاقة ولي الأمر`}
                                    aria-label={`اسم المرفق ${index + 1}`}
                                    value={other.label}
                                    onChange={(event) => setOther(index, {label: event.currentTarget.value})}
                                    error={error === NAME_ERROR ? error : null}
                                />
                                <FileInput
                                    sx={{flex: 1}}
                                    aria-label={`ملف المرفق ${index + 1}`}
                                    clearable
                                    icon={<Paperclip size={16}/>}
                                    accept={DOCUMENT_TYPES}
                                    value={other.file}
                                    onChange={(file) => setOther(index, {file})}
                                    error={error && error !== NAME_ERROR ? error : null}
                                />
                                <ActionIcon
                                    color="red" variant="light" size={36}
                                    aria-label={`حذف المرفق ${index + 1}`}
                                    onClick={() => onOthersChange(others.filter((_, i) => i !== index))}
                                >
                                    <Trash size={16}/>
                                </ActionIcon>
                            </Group>
                        );
                    })}
                    <Group spacing={8}>
                        <Button
                            variant="light" size="xs" leftIcon={<Plus size={14}/>}
                            disabled={others.length >= slots}
                            onClick={() => onOthersChange(others.concat({label: "", file: null}))}
                        >
                            إضافة مرفق
                        </Button>
                        <Text size="xs" color="dimmed">
                            اكتب اسم كل مرفق وأرفق ملفه — حتى {slots} مرفقات.
                        </Text>
                    </Group>
                </Stack>
            </Col>
        </>
    );
};

export default MemberAttachmentsFields;
