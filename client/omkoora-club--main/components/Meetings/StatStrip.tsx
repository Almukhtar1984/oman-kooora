import { Box, Paper, Text, UnstyledButton } from "@mantine/core";
import { useRouter } from "next/router";
import React from "react";

// مؤشرات المحاضر أو القرارات في سطرٍ واحد، كلٌّ منها يفتح سجلاته (وثيقة العميل، القسم 3).
// الملف نفسه في اللوحتين.

type Stat = { label: string; value: number; path: string; color?: string };

export const StatStrip = ({ title, stats }: { title: string; stats: Stat[] }) => {
    const router = useRouter();
    return (
        <Paper withBorder radius="md" p="sm">
            <Text size="sm" weight={700} color="#1E3A8A" mb={4}>{title}</Text>
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {stats.map((stat) => (
                    <UnstyledButton key={stat.label} onClick={() => router.push(stat.path)} aria-label={`${stat.label}: ${stat.value}`}
                        sx={(theme) => ({ flex: "1 1 56px", padding: "6px 8px", borderRadius: theme.radius.sm, "&:hover": { background: theme.colors.gray[0] } })}>
                        <Text size="xl" weight={700} color={stat.value && stat.color ? `${stat.color}.7` : undefined} sx={{ lineHeight: 1.2 }}>{stat.value}</Text>
                        <Text size="xs" color="dimmed">{stat.label}</Text>
                    </UnstyledButton>
                ))}
            </Box>
        </Paper>
    );
};

export default StatStrip;
