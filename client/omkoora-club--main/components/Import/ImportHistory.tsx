import { Anchor, Box, Group, Stack, Text } from "@mantine/core";
import { FileSpreadsheet } from "tabler-icons-react";
import React from "react";
import { useSheetImports } from "../../graphql";

// آخر ملفات الاستيراد وملفّها الأصلي (2026-12-30): يفتحه النادي الذي رفعه والسوبر أدمن وحدهما،
// برابطٍ موقّع، ويُحذف بعد 12 شهراً ويبقى السجلّ.
const fileHref = (file: string) => `${(process.env.NEXT_PUBLIC_API_URL || "").replace(/\/+$/, "")}/images/${file}`;

export const ImportHistory = ({ idTeam, kind, limit = 5 }: { idTeam?: string | null; kind: "players" | "members"; limit?: number }) => {
    const { data } = useSheetImports({ idTeam: idTeam || null, kind, limit });
    const rows: any[] = data?.sheetImports || [];
    if (!rows.length) return null;
    return (
        <Box data-testid="import-history">
            <Text size="sm" weight={600} mb={6}>آخر الملفات المستوردة</Text>
            <Stack spacing={4}>
                {rows.map((row) => (
                    <Group key={row.id} spacing={6} noWrap>
                        <FileSpreadsheet size={14} />
                        <Text size="xs" style={{ flex: 1 }}>
                            {row.createdAt} — {row.uploaded_by || "—"}
                            {kind === "players" && row.team_name ? ` — ${row.team_name}` : ""}
                            {` — أُضيف ${row.created}${row.updated ? ` وحُدّث ${row.updated}` : ""} من ${row.rows_total}`}
                        </Text>
                        {row.file ? (
                            <Anchor size="xs" href={fileHref(row.file)} target="_blank" rel="noreferrer">{row.file_name || "الملف"}</Anchor>
                        ) : (
                            <Text size="xs" color="gray.6">{row.file_removed_at ? "حُذف الملف بعد 12 شهراً" : row.file_name}</Text>
                        )}
                    </Group>
                ))}
            </Stack>
        </Box>
    );
};
