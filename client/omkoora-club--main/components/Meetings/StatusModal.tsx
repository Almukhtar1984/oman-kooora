import { Button, Group, Modal, Stack, Text, Textarea } from "@mantine/core";
import React, { useEffect, useState } from "react";
import { useSetMeetingStatus } from "../../graphql";
import { errorText, toast } from "./feedback";

// تأجيل الاجتماع أو إلغاؤه (بسببٍ يصل المدعوّين) أو إعادته مجدولاً. الملف نفسه في اللوحتين.

const COPY: Record<string, { title: string; action: string; color: string; needsReason: boolean; hint: string }> = {
    postponed: { title: "تأجيل الاجتماع", action: "تأجيل", color: "orange", needsReason: true, hint: "يصل المدعوّين إشعارٌ بالتأجيل وسببه. عدّل الموعد بعدها ثم أعده مجدولاً." },
    cancelled: { title: "إلغاء الاجتماع", action: "إلغاء الاجتماع", color: "red", needsReason: true, hint: "يصل المدعوّين إشعارٌ بالإلغاء وسببه." },
    scheduled: { title: "إعادة الاجتماع مجدولاً", action: "إعادة الجدولة", color: "blue", needsReason: false, hint: "يصل المدعوّين إشعارٌ بأن الاجتماع قائم." },
    held: { title: "تعليم الاجتماع منعقداً", action: "منعقد", color: "teal", needsReason: false, hint: "يُعلَّم تلقائياً حين يُسجَّل حضور أحد." },
};

type Props = { id: string; status: string | null; onClose: () => void };

export const StatusModal = ({ id, status, onClose }: Props) => {
    const [setStatus, { loading }] = useSetMeetingStatus();
    const [reason, setReason] = useState("");
    useEffect(() => setReason(""), [status]);
    const copy = status ? COPY[status] : null;

    const submit = async () => {
        if (!status || !copy) return;
        if (copy.needsReason && !reason.trim()) return;
        try {
            await setStatus({ variables: { id, status, reason: reason.trim() || null } });
            toast().success("تم تحديث حالة الاجتماع");
            onClose();
        } catch (error) {
            toast().error(errorText(error));
        }
    };

    return (
        <Modal opened={Boolean(copy)} onClose={onClose} title={copy?.title} centered>
            {copy ? (
                <Stack>
                    <Text size="sm" color="dimmed">{copy.hint}</Text>
                    {copy.needsReason ? (
                        <Textarea
                            label="السبب"
                            withAsterisk
                            autosize
                            minRows={2}
                            maxLength={255}
                            value={reason}
                            onChange={(event) => setReason(event.currentTarget.value)}
                        />
                    ) : null}
                    <Group position="right">
                        <Button variant="default" onClick={onClose}>رجوع</Button>
                        <Button color={copy.color} loading={loading} disabled={copy.needsReason && !reason.trim()} onClick={submit}>{copy.action}</Button>
                    </Group>
                </Stack>
            ) : null}
        </Modal>
    );
};

export default StatusModal;
