import {
    Alert, Anchor, Badge, Box, Button, Container, Group, Paper, ScrollArea, SegmentedControl, SimpleGrid, Stack, Table,
    Tabs, Text, ThemeIcon, Title,
} from "@mantine/core";
import {
    AlertTriangle, ArrowRight, ArrowsExchange, BuildingBank, Cash, InfoCircle, Paperclip, Receipt, Wallet,
} from "tabler-icons-react";
import Head from "next/head";
import Link from "next/link";
import React, { useEffect, useState } from "react";

import { StatementMode, usePaymentStatement } from "../graphql";
import { getImageUrl } from "../lib/helpers/image";
import { claimStatusOf, formatOmr, isCancelledPayout, showsTestSwitch } from "../lib/helpers/paymentStatement";
import DataState from "../components/Loading/DataState";

// «كشف الدفع الإلكتروني» (2026-12-25، وضُبط 2026-12-29).
//
// رسوم النادي التي تدفعها فرقه إلكترونياً تصل مبدئياً إلى حساب المنصة في Paymob (قرار صاحب المنصة)، ثم تحوّل
// إدارة المنصة إلى النادي ما تحصّل له. هنا يرى النادي الحساب كله: ما دُفع لمطالباته إلى حساب المنصة، وما حُوّل
// إليه، وما خُصم (عمولة البوابة أو رسوم البنك)، والمتبقي له. وما دُفع إلى حساب ناديه المربوط (حين يُفعَّل «ربط
// حسابات الأندية») وصله مباشرة فلا يظهر هنا. للقراءة فقط: التحويل تسجّله إدارة المنصة.

const StatCard = ({ label, value, hint, color, icon }: {
    label: string; value: string; hint?: string; color: string; icon: React.ReactNode;
}) => (
    <Paper p="md" radius="md" withBorder>
        <Group position="apart" noWrap align="flex-start">
            <Box>
                <Text size="xs" color="gray.6" weight={500}>{label}</Text>
                <Text size="xl" weight={700} color="gray.8" mt={4} sx={{ whiteSpace: "nowrap" }}>{value}</Text>
                {hint && <Text size="xs" color="gray.6" mt={2}>{hint}</Text>}
            </Box>
            <ThemeIcon size={36} radius="md" variant="light" color={color}>{icon}</ThemeIcon>
        </Group>
    </Paper>
);

const Amount = ({ value, strong, dim }: { value: number; strong?: boolean; dim?: boolean }) => (
    <Text size="sm" weight={strong ? 700 : 400} color={dim ? "gray.5" : undefined} sx={{ whiteSpace: "nowrap" }}>
        {formatOmr(value)}
    </Text>
);

const Mono = ({ children }: { children: React.ReactNode }) => (
    <Text size="xs" sx={{ direction: "ltr", textAlign: "right", fontFamily: "monospace" }}>{children}</Text>
);

export default function PaymentStatementPage() {
    const [mode, setMode] = useState<StatementMode>("live");
    const [tab, setTab] = useState<string | null>("payments");
    const [getStatement, { data, loading, error }] = usePaymentStatement();

    useEffect(() => {
        getStatement({ variables: { mode }, fetchPolicy: "network-only" });
    }, [mode, getStatement]);

    const statement = data?.clubStatement;
    // كشف الوضع الآخر لا يُعرض لحظة التبديل: الأرقام لوضعها وحده.
    const sheet = statement?.mode === mode ? statement : null;
    const ledger = sheet?.ledger;

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>كشف الدفع الإلكتروني</title></Head>
            <Container size="xl" py="lg">
                <Group position="apart" align="flex-end" mb="md">
                    <Box>
                        <Group spacing={10}>
                            <BuildingBank size={22} />
                            <Title order={3} color="gray.8">كشف الدفع الإلكتروني</Title>
                        </Group>
                        <Text size="sm" color="gray.6">
                            رسومك التي تدفعها فرقك إلكترونياً تصل إلى حساب المنصة، ثم تحوّلها إدارة المنصة إلى ناديك.
                        </Text>
                    </Box>
                    <Group spacing="xs">
                        {showsTestSwitch(statement, mode) && (
                            <SegmentedControl
                                value={mode}
                                onChange={(value) => setMode(value as StatementMode)}
                                data={[
                                    { label: "المال الحقيقي", value: "live" },
                                    { label: "التجريبي", value: "test" },
                                ]}
                            />
                        )}
                        <Link href="/payments" style={{ textDecoration: "none" }}>
                            <Button variant="subtle" rightIcon={<ArrowRight size={16} />}>المدفوعات</Button>
                        </Link>
                    </Group>
                </Group>

                {error && !sheet ? (
                    <Alert icon={<AlertTriangle size={16} />} color="red" variant="light">
                        {error.message || "تعذّر تحميل الكشف"}
                    </Alert>
                ) : (
                    <DataState
                        loading={(loading || !data) && !sheet}
                        empty={false}
                        variant="rows"
                        loadingLabel="جارٍ تحميل الكشف"
                    >
                        {sheet && ledger && (
                            <Stack spacing="md">
                                {mode === "test" && (
                                    <Alert color="yellow" variant="light" icon={<AlertTriangle size={16} />}>
                                        الوضع التجريبي: دفعاتٌ ببطاقات تجريبية لا مال فيها، ولا تُحوَّل منها مستحقات.
                                    </Alert>
                                )}

                                <SimpleGrid
                                    cols={4}
                                    spacing="md"
                                    breakpoints={[{ maxWidth: "md", cols: 2 }, { maxWidth: "xs", cols: 1 }]}
                                >
                                    <StatCard label="المحصّل لناديك" value={formatOmr(ledger.collected)} hint={`${ledger.payments} دفعة`} color="teal" icon={<Cash size={20} />} />
                                    <StatCard label="حوّلته المنصة إليك" value={formatOmr(ledger.transferred)} hint={ledger.last_payout_at ? `آخر تحويل ${ledger.last_payout_at}` : undefined} color="blue" icon={<ArrowsExchange size={20} />} />
                                    <StatCard label="المخصوم" value={formatOmr(ledger.fees)} hint="عمولة البوابة ورسوم البنك" color="orange" icon={<Receipt size={20} />} />
                                    <StatCard label="المتبقي لك" value={formatOmr(ledger.balance)} hint="تحوّله إدارة المنصة" color="cyan" icon={<Wallet size={20} />} />
                                </SimpleGrid>

                                {ledger.review > 0 && (
                                    <Alert color="orange" variant="light" icon={<AlertTriangle size={16} />}>
                                        {ledger.review} دفعة عليها ملاحظة من إدارة المنصة — سببها بجانبها في «المدفوعات».
                                    </Alert>
                                )}

                                <Paper p="md" radius="md" withBorder>
                                    <Tabs value={tab} onTabChange={setTab}>
                                        <Tabs.List>
                                            <Tabs.Tab value="payments" icon={<Cash size={14} />}>المدفوعات ({sheet.payments.length})</Tabs.Tab>
                                            <Tabs.Tab value="payouts" icon={<ArrowsExchange size={14} />}>تحويلات المنصة ({sheet.payouts.length})</Tabs.Tab>
                                        </Tabs.List>

                                        <Tabs.Panel value="payments" pt="md">
                                            {sheet.payments.length === 0 ? (
                                                <Text color="gray.6" size="sm" align="center" py={30}>لم تدفع فرقك إلكترونياً بعد.</Text>
                                            ) : (
                                                <ScrollArea offsetScrollbars>
                                                    <Table striped verticalSpacing="xs" fontSize="sm" miw={820}>
                                                        <thead>
                                                            <tr>
                                                                <th>التاريخ</th>
                                                                <th>الفريق</th>
                                                                <th>البند</th>
                                                                <th>المبلغ</th>
                                                                <th>رقم العملية</th>
                                                                <th>حال المطالبة</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {sheet.payments.map((payment: any) => {
                                                                const claim = claimStatusOf(payment.claim_status);
                                                                return (
                                                                    <tr key={payment.id}>
                                                                        <td><Text size="xs" sx={{ whiteSpace: "nowrap" }}>{payment.paid_at || "—"}</Text></td>
                                                                        <td>{payment.team_name || "—"}</td>
                                                                        <td>
                                                                            <Text size="sm">{payment.label || "—"}</Text>
                                                                            {payment.note && <Text size="xs" color="gray.6">{payment.note}</Text>}
                                                                        </td>
                                                                        <td>
                                                                            <Amount value={payment.amount} dim={!payment.counted} />
                                                                            {!payment.counted && <Text size="xs" color="orange.8">لم تُحتسب لناديك</Text>}
                                                                        </td>
                                                                        <td><Mono>{payment.gateway_txn_id || "—"}</Mono></td>
                                                                        <td>
                                                                            <Badge color={claim.color} variant="light">{claim.label}</Badge>
                                                                            {payment.attention_label && (
                                                                                <Group spacing={4} mt={4} noWrap align="flex-start">
                                                                                    <AlertTriangle size={14} color="#e8590c" style={{ flexShrink: 0, marginTop: 2 }} />
                                                                                    <Text size="xs" color="orange.8" maw={260}>{payment.attention_label}</Text>
                                                                                </Group>
                                                                            )}
                                                                        </td>
                                                                    </tr>
                                                                );
                                                            })}
                                                        </tbody>
                                                    </Table>
                                                </ScrollArea>
                                            )}
                                        </Tabs.Panel>

                                        <Tabs.Panel value="payouts" pt="md">
                                            {sheet.payouts.length === 0 ? (
                                                <Text color="gray.6" size="sm" align="center" py={30}>لم تحوّل المنصة إلى ناديك شيئاً بعد.</Text>
                                            ) : (
                                                <ScrollArea offsetScrollbars>
                                                    <Table striped verticalSpacing="xs" fontSize="sm" miw={760}>
                                                        <thead>
                                                            <tr>
                                                                <th>التاريخ</th>
                                                                <th>المبلغ</th>
                                                                <th>المخصوم</th>
                                                                <th>رقم الحوالة</th>
                                                                <th>الملاحظة</th>
                                                                <th>المرفق</th>
                                                                <th>الحال</th>
                                                            </tr>
                                                        </thead>
                                                        <tbody>
                                                            {sheet.payouts.map((payout: any) => {
                                                                const cancelled = isCancelledPayout(payout);
                                                                return (
                                                                    <tr key={payout.id} style={cancelled ? { opacity: 0.65 } : undefined}>
                                                                        <td><Text size="xs" sx={{ whiteSpace: "nowrap" }}>{payout.transferred_at}</Text></td>
                                                                        <td><Amount value={payout.amount} strong={!cancelled} /></td>
                                                                        <td><Amount value={payout.fees} /></td>
                                                                        <td><Mono>{payout.bank_reference || "—"}</Mono></td>
                                                                        <td><Text size="xs" maw={220}>{payout.note || "—"}</Text></td>
                                                                        <td>
                                                                            {payout.attachment ? (
                                                                                <Anchor href={getImageUrl(payout.attachment)} target="_blank" rel="noreferrer" size="xs">
                                                                                    <Group spacing={4} noWrap><Paperclip size={14} /> فتح</Group>
                                                                                </Anchor>
                                                                            ) : "—"}
                                                                        </td>
                                                                        <td>
                                                                            {cancelled ? (
                                                                                <>
                                                                                    <Badge color="red" variant="light">أُلغي</Badge>
                                                                                    {payout.cancel_reason && <Text size="xs" color="red.7" mt={2} maw={220}>{payout.cancel_reason}</Text>}
                                                                                </>
                                                                            ) : (
                                                                                <Badge color="teal" variant="light">حُوّل</Badge>
                                                                            )}
                                                                        </td>
                                                                    </tr>
                                                                );
                                                            })}
                                                        </tbody>
                                                    </Table>
                                                </ScrollArea>
                                            )}
                                        </Tabs.Panel>
                                    </Tabs>
                                </Paper>

                                <Alert icon={<InfoCircle size={16} />} color="blue" variant="light">
                                    التحويل تسجّله إدارة المنصة بعد أن يتم، ويصلك إشعارٌ به. وما خُصم معه عمولة البوابة أو رسوم البنك.
                                    والتحويل المُلغى سُجّل خطأً فعاد مبلغه إلى المتبقي لك.
                                </Alert>
                            </Stack>
                        )}
                    </DataState>
                )}
            </Container>
        </Box>
    );
}
