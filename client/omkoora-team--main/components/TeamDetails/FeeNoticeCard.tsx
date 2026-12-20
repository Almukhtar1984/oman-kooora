import React from "react";
import Link from "next/link";
import { Box, Button, Group, Paper, Stack, Text, ThemeIcon } from "@mantine/core";
import { Coin } from "tabler-icons-react";

import { claimDetail, claimTitle, FeeClaim, formatAmount, owedClaims, owedTotal, payHref } from "../../lib/helpers/feeNotice";

// «الرجاء سداد الرسوم» أعلى رئيسية الفريق: كل مطالبة لم تُدفع، وزرٌّ يفتح صفحة
// المدفوعات عليها. بطاقةٌ لا نافذة تفرض نفسها، وتختفي حين يُرفع الإيصال.

type Props = { claims?: FeeClaim[] | null };

export const FeeNoticeCard = ({ claims }: Props) => {
    const owed = owedClaims(claims);
    if (!owed.length) return null;
    const several = owed.length > 1;

    return (
        <Paper
            role="region"
            aria-label="رسوم مطلوبة من فريقك"
            radius="md"
            p="md"
            mb="lg"
            withBorder
            sx={(t) => ({
                borderColor: t.colors.orange[3],
                borderInlineStartWidth: 5,
                background: t.colors.orange[0],
                boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
            })}
        >
            <Group spacing="sm" align="flex-start" noWrap>
                <ThemeIcon color="orange" variant="filled" radius="xl" size={36}>
                    <Coin size={20} />
                </ThemeIcon>
                <Box sx={{ flex: 1 }}>
                    <Text weight={700} color="orange.9">
                        {several ? `على فريقك ${owed.length} مطالبات بالرسوم — ${formatAmount(owedTotal(owed))}` : "الرجاء سداد الرسوم"}
                    </Text>
                    <Stack spacing={several ? 6 : 0} mt={6}>
                        {owed.map((claim) => (
                            <Group key={claim.id} position="apart" spacing="xs" noWrap={!several}>
                                <Box sx={{ minWidth: 0, flex: 1 }}>
                                    <Text size="sm" color="gray.8">
                                        <Text component="span" weight={600}>{claimTitle(claim)}</Text>
                                        {claimDetail(claim) ? ` — ${claimDetail(claim)}` : ""}
                                        {" — "}
                                        <Text component="span" weight={700}>{formatAmount(claim.amount)}</Text>
                                    </Text>
                                    {claim.decision_note && (
                                        <Text size="xs" color="red.7">رُفض الإيصال السابق: {claim.decision_note}</Text>
                                    )}
                                </Box>
                                <Link href={payHref(claim)} style={{ textDecoration: "none" }}>
                                    <Button size="xs" color="orange" component="span">ادفع الآن</Button>
                                </Link>
                            </Group>
                        ))}
                    </Stack>
                    {several && (
                        <Text size="xs" color="gray.7" mt={8}>
                            يمكنك سدادها كلها بتحويلٍ واحد من{" "}
                            <Link href="/payments">صفحة المدفوعات</Link>.
                        </Text>
                    )}
                </Box>
            </Group>
        </Paper>
    );
};

export default FeeNoticeCard;
