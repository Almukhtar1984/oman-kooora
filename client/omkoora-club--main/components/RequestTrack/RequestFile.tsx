import { ActionIcon, Alert, Anchor, Avatar, Box, Group, Image, Paper, SimpleGrid, Text, Tooltip } from "@mantine/core";
import { AlertTriangle, FileText, Trash } from "tabler-icons-react";
import React from "react";

import { getImageUrl } from "../../lib/helpers/image";

// «ملف الطلب»: ما أرسله الفريق، يراه النادي قبل أن يقرّر.
//
// قال العميل: «أنا لما أفتح المسار هو طوالي يعمل لي قبول مبدئي من دون ما أشوف
// الملف بتاعه». فصار الدرج يعرض الملف فوق الخط والأزرار: البيانات، والمستندات
// تُفتح بحجمها، وما لم يُرفق مسمّى باسمه. الخادم هو من يبني الملف لكل نوع
// (requestFile.mjs)، وهذا الملف نفسه في لوحتَي النادي والفريق.

export type RequestFileData = {
    photo?: string | null;
    fields?: { label: string; value: string }[];
    documents?: RequestFileDocument[];
    missing?: string[];
};

// id: مرفقٌ من «المرفقات الأخرى» يجوز حذفه — المكرّر أو الخاطئ (العميل، 2026-12-09).
// field: صورة البطاقة المدنية القديمة في سجلّ العضو — تُحذف كذلك (2026-12-10).
export type RequestFileDocument = { label: string; file: string; kind: string; id?: string | null; field?: string | null };

/** مفتاح الحذف: معرّف المرفق أو حقله — وإلا لا يُحذف من هنا. */
export const removableKey = (doc: RequestFileDocument) => doc.id || doc.field || null;

// المصغّر يُطلب مصغّراً من الخادم (?w=) — صور البطاقات تُرفع بالميغابايت من الهاتف.
const RESIZABLE = ["JPG", "JPEG", "PNG"];
const thumbOf = (file: string, width: number) => {
    const url = getImageUrl(file);
    const ext = file.split(".").pop()?.toUpperCase() || "";
    return RESIZABLE.includes(ext) ? `${url}?w=${width}` : url;
};

const linkStyle = { "&:hover": { textDecoration: "none" } };

interface Props {
    file?: RequestFileData | null;
    /** يُمرَّر لمقدّم الطلب ما دام يعدّله: زرّ حذفٍ على كل مرفقٍ له معرّف. */
    onRemove?: (doc: RequestFileDocument) => void;
    removingId?: string | null;
}

export function RequestFile({ file, onRemove, removingId = null }: Props) {
    if (!file) return null;
    const fields = file.fields || [];
    const documents = file.documents || [];
    const missing = file.missing || [];
    if (!fields.length && !documents.length && !missing.length) return null;

    return (
        <Paper withBorder radius="md" p="md">
            <Text size="sm" weight={700} color="gray.8" mb="sm">ملف الطلب</Text>

            <Group align="flex-start" noWrap spacing="md">
                {file.photo && (
                    <Anchor href={getImageUrl(file.photo)} target="_blank" rel="noopener noreferrer" sx={linkStyle}>
                        <Avatar src={thumbOf(file.photo, 160)} size={72} radius="md" alt="الصورة الشخصية" />
                    </Anchor>
                )}
                <SimpleGrid cols={2} spacing="xs" verticalSpacing={8} sx={{ flex: 1 }}
                    breakpoints={[{ maxWidth: "xs", cols: 1 }]}>
                    {fields.map((field) => (
                        <Box key={field.label}>
                            <Text size="xs" color="gray.6">{field.label}</Text>
                            {/* الرقم المدني والهاتف والتواريخ تُقرأ من اليسار، والأسماء من اليمين. */}
                            <Text size="sm" weight={500} color="gray.8">
                                <span dir="auto">{field.value}</span>
                            </Text>
                        </Box>
                    ))}
                </SimpleGrid>
            </Group>

            {documents.length > 0 && (
                <>
                    <Text size="xs" color="gray.6" mt="md" mb={6}>المستندات المرفقة — اضغط لفتحها بحجمها</Text>
                    <SimpleGrid cols={3} spacing="xs" breakpoints={[{ maxWidth: "xs", cols: 2 }]}>
                        {documents.map((doc) => (
                            <Box key={`${doc.label}-${doc.file}`} pos="relative">
                            <Anchor
                                href={getImageUrl(doc.file)}
                                target="_blank"
                                rel="noopener noreferrer"
                                sx={linkStyle}
                            >
                                <Paper withBorder radius="sm" p={4}>
                                    {doc.kind === "image" ? (
                                        <Image
                                            src={thumbOf(doc.file, 360)}
                                            height={90}
                                            fit="cover"
                                            radius="sm"
                                            alt={doc.label}
                                            withPlaceholder
                                        />
                                    ) : (
                                        <Group position="center" h={90} bg="gray.0" sx={{ borderRadius: 4 }}>
                                            <FileText size={32} />
                                        </Group>
                                    )}
                                    <Text size="xs" align="center" color="gray.8" mt={4} lineClamp={2}>
                                        {doc.label}
                                    </Text>
                                </Paper>
                            </Anchor>
                            {onRemove && removableKey(doc) && (
                                <Tooltip label="حذف هذا المرفق" withArrow>
                                    <ActionIcon
                                        aria-label={`حذف ${doc.label}`}
                                        color="red"
                                        variant="filled"
                                        radius="xl"
                                        size="sm"
                                        loading={removingId === removableKey(doc)}
                                        onClick={() => onRemove(doc)}
                                        sx={{ position: "absolute", top: 8, left: 8 }}
                                    >
                                        <Trash size={14} />
                                    </ActionIcon>
                                </Tooltip>
                            )}
                            </Box>
                        ))}
                    </SimpleGrid>
                </>
            )}

            {missing.length > 0 && (
                <Alert mt="md" color="orange" variant="light" icon={<AlertTriangle size={16} />} title="لم يُرفق مع الطلب">
                    {missing.join("، ")}
                </Alert>
            )}
        </Paper>
    );
}
