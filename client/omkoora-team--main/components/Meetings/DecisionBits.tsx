import { ActionIcon, Anchor, Badge, Box, Group, Progress, Stack, Text, Tooltip } from "@mantine/core";
import React from "react";
import { FileText, Photo, Trash } from "tabler-icons-react";
import { useDeleteMeetingDecisionFile, useMeetingDecisionFileLink } from "../../graphql";
import { formatBytes } from "../../lib/helpers/meetings";
import { lateText, PRIORITY_COLORS, statusColor, statusText } from "../../lib/helpers/decisions";
import { errorText, toast } from "./feedback";
import { openProtectedFile } from "./protectedFile";

// أجزاء القرار المشتركة بين صفحته وقائمته وتبويبه في الاجتماع. الملف نفسه في اللوحتين.

export const DecisionReference = ({ reference }: { reference?: string | null }) => (
    <Badge color="indigo" variant="light" radius="sm" sx={{ direction: "ltr", fontFamily: "monospace", letterSpacing: 0.5 }}>{reference}</Badge>
);

export const DecisionStatus = ({ decision }: { decision: any }) => (
    <Badge color={statusColor(decision)} variant="filled" radius="sm">{statusText(decision)}</Badge>
);

export const DecisionBadges = ({ decision }: { decision: any }) => (
    <Group spacing={6}>
        <DecisionReference reference={decision.reference} />
        <DecisionStatus decision={decision} />
        {decision.kind === "recommendation" ? <Badge color="grape" variant="light" radius="sm">{decision.kindLabel}</Badge> : null}
        {decision.priority !== "normal" ? <Badge color={PRIORITY_COLORS[decision.priority]} variant="outline" radius="sm">{decision.priorityLabel}</Badge> : null}
    </Group>
);

/** تاريخ الاستحقاق، وكم تأخّر. */
export const DueDate = ({ decision }: { decision: any }) => (
    decision.dueDate
        ? <Text span size="sm" color={decision.daysLate ? "red" : undefined}><bdi style={{ whiteSpace: "nowrap" }}>{decision.dueDate}</bdi>{decision.daysLate ? ` (${lateText(decision.daysLate)})` : ""}</Text>
        : <Text span size="sm" color="dimmed">بلا موعد</Text>
);

export const DecisionProgress = ({ value }: { value?: number | null }) => (
    value === null || value === undefined
        ? <Text span size="sm" color="dimmed">—</Text>
        : (
            <Group spacing={6} noWrap sx={{ minWidth: 90 }}>
                <Progress value={value} color={value >= 100 ? "teal" : "blue"} sx={{ flex: 1 }} aria-label={`نسبة الإنجاز ${value}%`} />
                <Text size="xs" sx={{ direction: "ltr" }}>{value}%</Text>
            </Group>
        )
);

export const DecisionFiles = ({ files, canDelete = false }: { files: any[]; canDelete?: boolean }) => {
    const [getLink] = useMeetingDecisionFileLink();
    const [remove] = useDeleteMeetingDecisionFile();
    if (!files?.length) return null;
    const drop = async (file: any) => {
        if (typeof window !== "undefined" && !window.confirm(`حذف المرفق «${file.label || ""}»؟`)) return;
        try {
            await remove({ variables: { id: file.id } });
            toast().success("حُذف المرفق");
        } catch (error) {
            toast().error(errorText(error));
        }
    };
    return (
        <Stack spacing={4}>
            {files.map((file) => (
                <Group key={file.id} spacing="xs" noWrap>
                    <Anchor component="button" type="button" size="sm" onClick={() => openProtectedFile(getLink, "meetingDecisionFileLink", file.id)}
                        sx={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        {file.isImage ? <Photo size={16} /> : <FileText size={16} />}
                        <Text component="span" lineClamp={1}>{file.label || "ملف"}</Text>
                        <Text component="span" size="xs" color="dimmed">({formatBytes(file.size_bytes)})</Text>
                    </Anchor>
                    {canDelete ? (
                        <Tooltip label="حذف المرفق">
                            <ActionIcon color="red" variant="subtle" size="sm" aria-label={`حذف ${file.label || "المرفق"}`} onClick={() => drop(file)}><Trash size={14} /></ActionIcon>
                        </Tooltip>
                    ) : null}
                </Group>
            ))}
        </Stack>
    );
};

export const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
    <Box sx={{ minWidth: 0 }}>
        <Text size="xs" color="dimmed">{label}</Text>
        <Box sx={{ wordBreak: "break-word" }}>{typeof children === "string" ? <Text size="sm" weight={500}>{children}</Text> : children}</Box>
    </Box>
);
