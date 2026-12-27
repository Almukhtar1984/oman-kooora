import { Badge, Paper, ScrollArea, Table, Text } from "@mantine/core";
import React, { useEffect, useMemo } from "react";

import { useClubFormerMembers } from "../../graphql";
import DataState from "../Loading/DataState";
import { normalizeSearch } from "../../lib/helpers/requestFlow";

// «السابقون» (طلبات النادي، 2026-12-27): من انتقل من النادي انتقالاً دائماً. سجلّه باقٍ برقمه —
// ويعود به إن عاد بانتقالٍ دائم — ولا يُعدّ في الأعضاء ولا في رسوم الاشتراك.

const nameOf = (row: any) => [row.first_name, row.second_name, row.third_name, row.tribe].filter(Boolean).join(" ");

type Props = { idClub?: string | null; search?: string };

export const FormerMembers = ({ idClub, search = "" }: Props) => {
    const [load, { data, loading, error }] = useClubFormerMembers();
    useEffect(() => { if (idClub) void load({ variables: { idClub } }); }, [idClub, load]);

    const rows = useMemo(() => {
        const words = normalizeSearch(search).split(" ").filter(Boolean);
        return (data?.allAssemblyClub || []).filter((row: any) => {
            if (!words.length) return true;
            const text = normalizeSearch([nameOf(row), row.card_number, row.membership_number].filter(Boolean).join(" "));
            return words.every((word) => text.includes(word));
        });
    }, [data, search]);

    return (
        <Paper radius="md" withBorder p={0} sx={{ overflow: "hidden" }}>
            <DataState
                loading={loading && !rows.length && !error}
                empty={rows.length === 0}
                variant="rows"
                loadingLabel="جارٍ تحميل السابقين"
                emptyLabel={search.trim() ? "لا سابق يطابق البحث" : "لا أعضاء سابقين — لم ينتقل أحدٌ من ناديك انتقالاً دائماً"}
            >
                <ScrollArea type="auto">
                    <Table striped highlightOnHover verticalSpacing="sm" miw={640}>
                        <thead>
                            <tr>
                                <th style={{ textAlign: "right" }}>رقم العضوية</th>
                                <th style={{ textAlign: "right" }}>الاسم</th>
                                <th style={{ textAlign: "right" }}>الرقم المدني</th>
                                <th style={{ textAlign: "right" }}>الحالة</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row: any) => (
                                <tr key={row.id}>
                                    <td><Text size="sm" weight={700} color="gray.7">{row.membership_number || "—"}</Text></td>
                                    <td><Text size="sm" weight={600} color="gray.8">{nameOf(row) || "—"}</Text></td>
                                    <td><Text size="sm" color="gray.6">{row.card_number || "—"}</Text></td>
                                    <td>
                                        <Badge color="gray" variant="light">
                                            سابق — انتقل إلى {row.leftToClubName || "نادٍ آخر"}
                                        </Badge>
                                        {row.left_at && <Text size="xs" color="gray.5" mt={2}>في {row.left_at}</Text>}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </Table>
                </ScrollArea>
            </DataState>
        </Paper>
    );
};

export default FormerMembers;
