import { Paper, Text, UnstyledButton } from "@mantine/core";
import React from "react";

// مؤشرٌ يُضغط فيعرض سجلاته (وثيقة العميل، القسم 3). الملف نفسه في اللوحتين.

type Props = { label: string; value: number; color: string; active: boolean; onClick: () => void };

export const KpiCard = ({ label, value, color, active, onClick }: Props) => (
    <UnstyledButton onClick={onClick} aria-label={`${label}: ${value}`}>
        <Paper
            withBorder
            radius="md"
            p="sm"
            sx={(theme) => ({
                height: "100%",
                borderColor: active ? theme.colors[color][4] : undefined,
                background: active ? theme.colors[color][0] : "white",
                transition: "all 120ms ease",
                "&:hover": { boxShadow: theme.shadows.sm },
            })}
        >
            <Text size={26} weight={800} color={`${color}.7`} sx={{ lineHeight: 1.1 }}>{value}</Text>
            <Text size="sm" color="dimmed" sx={{ lineHeight: 1.3 }}>{label}</Text>
        </Paper>
    </UnstyledButton>
);

export default KpiCard;
