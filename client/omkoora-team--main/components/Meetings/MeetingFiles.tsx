import { ActionIcon, Anchor, Button, FileInput, Group, Stack, Text, Tooltip } from "@mantine/core";
import React, { useState } from "react";
import { FileText, Paperclip, Photo, Trash, Upload } from "tabler-icons-react";
import { useAddMeetingFiles, useDeleteMeetingFile, useMeetingFileLink } from "../../graphql";
import { formatBytes, meetingFileUrl } from "../../lib/helpers/meetings";
import { errorText, toast } from "./feedback";

// مرفقات الاجتماع المحمية (وثيقة العميل، القسم 18): لا رابط ثابتاً لها. عند الضغط يُطلب
// من الخادم رابطٌ موقّع صالح دقائق، لمن يملك الاطلاع وحده. الملف نفسه في اللوحتين.

export const ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.jpg,.jpeg,.png,.zip";

type File = { id: string; label?: string | null; size_bytes?: number | null; isImage?: boolean };

type Props = {
    files: File[];
    idMeeting: string;
    idAgendaItem?: string | null;
    canEdit?: boolean;
    empty?: string | null;
};

export const MeetingFiles = ({ files, idMeeting, idAgendaItem = null, canEdit = false, empty = "لا مرفقات" }: Props) => {
    const [getLink] = useMeetingFileLink();
    const [addFiles, { loading: adding }] = useAddMeetingFiles();
    const [removeFile] = useDeleteMeetingFile();
    const [picked, setPicked] = useState<globalThis.File[]>([]);

    const open = async (file: File) => {
        // تُفتح النافذة فوراً (قبل انتظار الخادم) كي لا يحجبها المتصفح، ثم يُوضع فيها الرابط.
        const win = typeof window !== "undefined" ? window.open("about:blank", "_blank") : null;
        try {
            const { data, error } = await getLink({ variables: { id: file.id } });
            if (error || !data?.meetingFileLink?.url) throw error || new Error("no link");
            const url = meetingFileUrl(data.meetingFileLink.url);
            if (win) win.location.href = url;
            else window.location.assign(url);
        } catch (error) {
            win?.close();
            toast().error(errorText(error, "تعذّر فتح الملف"));
        }
    };

    const upload = async () => {
        if (!picked.length) return;
        try {
            await addFiles({ variables: { idMeeting, idAgendaItem, files: picked } });
            toast().success("تم إرفاق الملفات");
            setPicked([]);
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    const remove = async (file: File) => {
        if (typeof window !== "undefined" && !window.confirm(`حذف المرفق «${file.label || ""}»؟`)) return;
        try {
            await removeFile({ variables: { id: file.id } });
            toast().success("حُذف المرفق");
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    return (
        <Stack spacing={6}>
            {files?.length ? files.map((file) => (
                <Group key={file.id} spacing="xs" noWrap position="apart">
                    <Anchor component="button" type="button" size="sm" onClick={() => open(file)} sx={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        {file.isImage ? <Photo size={16} /> : <FileText size={16} />}
                        <Text component="span" lineClamp={1}>{file.label || "ملف"}</Text>
                        <Text component="span" size="xs" color="dimmed">({formatBytes(file.size_bytes)})</Text>
                    </Anchor>
                    {canEdit ? (
                        <Tooltip label="حذف المرفق">
                            <ActionIcon color="red" variant="subtle" aria-label={`حذف ${file.label || "المرفق"}`} onClick={() => remove(file)}>
                                <Trash size={16} />
                            </ActionIcon>
                        </Tooltip>
                    ) : null}
                </Group>
            )) : (empty ? <Text size="sm" color="dimmed">{empty}</Text> : null)}

            {canEdit ? (
                <Group spacing="xs" align="flex-end" noWrap>
                    <FileInput
                        sx={{ flex: 1 }}
                        size="xs"
                        multiple
                        clearable
                        accept={ACCEPT}
                        icon={<Paperclip size={14} />}
                        label="إرفاق ملفات (PDF، Word، Excel، صور…)"
                        aria-label="اختيار ملفات للإرفاق"
                        value={picked}
                        onChange={(value) => setPicked(value || [])}
                    />
                    <Button size="xs" leftIcon={<Upload size={14} />} disabled={!picked.length} loading={adding} onClick={upload}>رفع</Button>
                </Group>
            ) : null}
        </Stack>
    );
};

export default MeetingFiles;
