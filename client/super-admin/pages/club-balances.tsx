import React, { useEffect, useMemo, useState } from "react";
import Head from "next/head";
import {
    Alert, Anchor, Badge, Box, Button, Container, Drawer, FileInput, Group, Loader, Modal, NumberInput, Paper,
    ScrollArea, SegmentedControl, SimpleGrid, Stack, Table, Tabs, Text, Textarea, TextInput, ThemeIcon, Title, Tooltip,
} from "@mantine/core";
import {
    IconAlertTriangle, IconArrowsExchange, IconBuildingBank, IconCash, IconDownload, IconFileText, IconPaperclip,
    IconReceipt, IconReceiptOff, IconSearch, IconWallet, IconX,
} from "@tabler/icons";
import { Notyf } from "notyf";

import {
    GatewayMode, useAddClubPayout, useCancelClubPayout, useClubBalances, useClubStatement,
} from "../graphql";
import { apiUrl } from "../lib/config";
import {
    balanceAfter, BalanceRow, balancesCsv, csvFileName, formatAmount, formatOmr, matchesClub, omanToday, payoutProblem, wholeBalance,
} from "../lib/helpers/clubBalances";

// «أرصدة الأندية» (2026-12-25، وضُبطت 2026-12-29): رسوم الأندية تُدفع مبدئياً إلى حساب المنصة في Paymob
// (قرار صاحب المنصة)، ثم تحوّل إدارة المنصة لكل نادٍ ما تحصّل له. هنا لكل نادٍ: المحصّل، والمحوَّل،
// والمخصوم (عمولة البوابة أو رسوم البنك)، والمتبقي له — وكشف حسابه، وتسجيل التحويل وإلغاؤه.
// للأندية وحدها: تحصيلات الفرق إلى حساب الفريق (شرط العميل 2026-12-24). وما دُفع إلى حساب نادٍ ربطه لا
// يدخل. الحساب في الخادم (Helpers/clubLedger.mjs).

const MODE_LABEL: Record<GatewayMode, string> = { live: "المال الحقيقي", test: "التجريبي" };
const MODE_FILE: Record<GatewayMode, string> = { live: "الحقيقي", test: "التجريبي" };

const CLAIM_STATUS: Record<string, { label: string; color: string }> = {
    accepted: { label: "معتمدة", color: "teal" },
    submitted: { label: "بانتظار اعتماد النادي", color: "blue" },
    waiting: { label: "بانتظار الدفع", color: "yellow" },
    rejected: { label: "مرفوضة", color: "red" },
    deleted: { label: "محذوفة", color: "gray" },
};

const notyf = () => new Notyf({ duration: 5000, ripple: true, position: { x: "left", y: "bottom" } });

const fileUrl = (name: string) => `${apiUrl}/images/${name}`;

type Ledger = BalanceRow["ledger"];

interface PayoutTarget {
    id_club: string;
    club_name: string;
    balance: number;
}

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

const Amount = ({ value, strong, color }: { value: number; strong?: boolean; color?: string }) => (
    <Text size="sm" weight={strong ? 700 : 400} color={color} sx={{ whiteSpace: "nowrap" }}>{formatOmr(value)}</Text>
);

// في جدول الأرصدة «ر.ع» في رأس العمود لا في كل خلية: الجدول يسع شاشةً بعرض 1024.
const Figure = ({ value, strong, color }: { value: number; strong?: boolean; color?: string }) => (
    <Text size="sm" weight={strong ? 700 : 400} color={color} sx={{ whiteSpace: "nowrap" }}>{formatAmount(value)}</Text>
);

// «2026-12-25 10:40»: اليوم سطرٌ والساعة تحته.
const When = ({ value }: { value?: string | null }) => {
    if (!value) return <Text size="xs" color="gray.5">—</Text>;
    const [day, time] = String(value).split(" ");
    return (
        <>
            <Text size="xs" color="gray.7" sx={{ whiteSpace: "nowrap" }}>{day}</Text>
            {time && <Text size="xs" color="gray.5">{time}</Text>}
        </>
    );
};

const balanceColor = (balance: number) => (balance > 0 ? "cyan.8" : balance < 0 ? "red.7" : "gray.6");

const LedgerSummary = ({ ledger }: { ledger: Ledger }) => (
    <SimpleGrid cols={4} spacing="sm" breakpoints={[{ maxWidth: 900, cols: 2 }, { maxWidth: 480, cols: 1 }]}>
        <StatCard label="المحصّل" value={formatOmr(ledger.collected)} hint={`${ledger.payments} دفعة`} color="teal" icon={<IconCash size={20} />} />
        <StatCard label="المحوَّل" value={formatOmr(ledger.transferred)} color="blue" icon={<IconArrowsExchange size={20} />} />
        <StatCard label="المخصوم" value={formatOmr(ledger.fees)} hint="عمولة البوابة ورسوم البنك" color="orange" icon={<IconReceipt size={20} />} />
        <StatCard label="المتبقي" value={formatOmr(ledger.balance)} color={ledger.balance < 0 ? "red" : "cyan"} icon={<IconWallet size={20} />} />
    </SimpleGrid>
);

const ClubBalances = () => {
    const [mode, setMode] = useState<GatewayMode>("live");
    const [search, setSearch] = useState("");
    const { data, loading, error, refetch } = useClubBalances(mode);

    const [statementClub, setStatementClub] = useState<{ id: string; name: string } | null>(null);
    const [tab, setTab] = useState<string | null>("payments");
    const statement = useClubStatement(statementClub?.id || null, mode);

    const [payoutFor, setPayoutFor] = useState<PayoutTarget | null>(null);
    const [amount, setAmount] = useState<number | undefined>(undefined);
    const [fees, setFees] = useState<number | undefined>(undefined);
    const [day, setDay] = useState(omanToday());
    const [reference, setReference] = useState("");
    const [note, setNote] = useState("");
    const [attachment, setAttachment] = useState<File | null>(null);
    const [payoutError, setPayoutError] = useState<string | null>(null);
    const [addPayout, { loading: adding }] = useAddClubPayout();

    const [cancelling, setCancelling] = useState<any>(null);
    const [reason, setReason] = useState("");

    // Escape يغلق الكشف (2026-12-29): درج Mantine 5 لا يسمعه إلا والتركيز داخله، فيبقى مفتوحاً إن لم يكن.
    // ونافذةٌ فوقه (تسجيل تحويل أو إلغاؤه) تُغلق هي وحدها بـ Escape، لا الكشف تحتها. لذلك يُسمع في طور الالتقاط
    // (capture): النافذة تُغلق بالضغطة نفسها فيُسجَّل هذا المستمع أثناءها، ومستمع الفقاعة على window كان يلتقطها
    // بعد ذلك فيغلق الكشف معها (وُجد في تجربة المتصفح). ضغطةٌ بدأت والنافذة مفتوحة لا تصل إليه هكذا.
    useEffect(() => {
        if (!statementClub || payoutFor || cancelling) return undefined;
        const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setStatementClub(null); };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [statementClub, payoutFor, cancelling]);
    const [cancelPayout, { loading: cancellingNow }] = useCancelClubPayout();

    const balances = data?.clubBalances;
    const totals: Ledger | undefined = balances?.totals;
    const clubs: BalanceRow[] = useMemo(() => (balances?.clubs || []), [balances]);
    const rows = clubs.filter((row) => matchesClub(row.club_name, search));
    const today = omanToday();

    const refreshAll = async () => {
        await Promise.all([refetch(), statementClub ? statement.refetch() : null]);
    };

    const openPayout = (target: PayoutTarget) => {
        setPayoutFor(target);
        setAmount(undefined);
        setFees(undefined);
        setDay(omanToday());
        setReference("");
        setNote("");
        setAttachment(null);
        setPayoutError(null);
    };

    const onSavePayout = async () => {
        if (!payoutFor) return;
        const problem = payoutProblem({ amount, fees, transferred_at: day }, payoutFor.balance, today);
        if (problem) { setPayoutError(problem); return; }
        setPayoutError(null);
        try {
            const result = await addPayout({
                variables: {
                    content: {
                        id_club: payoutFor.id_club,
                        mode,
                        amount: Number(amount || 0),
                        fees: Number(fees || 0),
                        transferred_at: day,
                        bank_reference: reference.trim() || undefined,
                        note: note.trim() || undefined,
                        attachment: attachment || undefined,
                    },
                },
            });
            notyf().success(result?.data?.addClubPayout?.message || "سُجّل التحويل");
            setPayoutFor(null);
            await refreshAll();
        } catch (failure: any) {
            setPayoutError(failure?.message || "تعذّر تسجيل التحويل");
        }
    };

    const onCancelPayout = async () => {
        if (!cancelling) return;
        if (reason.trim().length < 3) { notyf().error("اكتب سبب الإلغاء — يبقى في السجلّ"); return; }
        try {
            const result = await cancelPayout({ variables: { id: cancelling.id, reason: reason.trim() } });
            notyf().success(result?.data?.cancelClubPayout?.message || "أُلغي التحويل");
            setCancelling(null);
            await refreshAll();
        } catch (failure: any) {
            notyf().error(failure?.message || "تعذّر إلغاء التحويل");
        }
    };

    const onExport = () => {
        const csv = balancesCsv(rows, search.trim() ? undefined : totals);
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = csvFileName(MODE_FILE[mode], today);
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };

    const sheet = statement.data?.clubStatement;
    const after = payoutFor ? balanceAfter(payoutFor.balance, amount, fees) : 0;

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>أرصدة الأندية</title></Head>
            <Container size="xl" py="xl">
                <Group spacing={12} mb="lg">
                    <ThemeIcon size={42} radius="md" variant="light" color="cyan"><IconBuildingBank size={26} /></ThemeIcon>
                    <Box>
                        <Title order={2} color="gray.8">أرصدة الأندية</Title>
                        <Text color="gray.6" size="sm">
                            رسوم كل نادٍ التي دفعتها الفرق إلكترونياً إلى حساب المنصة، وما حُوّل إليه، والمتبقي له.
                        </Text>
                    </Box>
                </Group>

                <SegmentedControl
                    mb="lg" radius="md" value={mode} onChange={(value) => setMode(value as GatewayMode)}
                    data={(["live", "test"] as GatewayMode[]).map((value) => ({ value, label: MODE_LABEL[value] }))}
                />

                {loading && !balances ? (
                    <Group position="center" py={60}><Loader variant="dots" /></Group>
                ) : !balances ? (
                    <Alert icon={<IconAlertTriangle size={18} />} color="red" radius="md">
                        {error?.message || "تعذّر تحميل الأرصدة"}
                    </Alert>
                ) : (
                    <Stack spacing="lg">
                        {mode === "test" && (
                            <Alert color="yellow" radius="md" icon={<IconAlertTriangle size={18} />}>
                                الوضع التجريبي: دفعاتٌ ببطاقات Paymob التجريبية لا مال فيها. وتحويلاتها تُسجَّل للتجربة وحدها، منفصلةً عن المال الحقيقي.
                            </Alert>
                        )}

                        {totals && (
                            <SimpleGrid cols={4} spacing="md" breakpoints={[{ maxWidth: 1000, cols: 2 }, { maxWidth: 560, cols: 1 }]}>
                                <StatCard label="المحصّل" value={formatOmr(totals.collected)} hint={`${totals.payments} دفعة`} color="teal" icon={<IconCash size={20} />} />
                                <StatCard label="المحوَّل إلى الأندية" value={formatOmr(totals.transferred)} color="blue" icon={<IconArrowsExchange size={20} />} />
                                <StatCard label="المخصوم" value={formatOmr(totals.fees)} hint="عمولة البوابة ورسوم البنك" color="orange" icon={<IconReceipt size={20} />} />
                                <StatCard label="المتبقي للأندية" value={formatOmr(totals.balance)} color="cyan" icon={<IconWallet size={20} />} />
                            </SimpleGrid>
                        )}

                        {totals && totals.review > 0 && (
                            <Alert color="orange" radius="md" icon={<IconAlertTriangle size={18} />} title={`${totals.review} معاملة مدفوعة تحتاج نظراً`}>
                                وصل مالها ولم يُحتسب للنادي (المطالبة لم تعد تنتظر الدفع، أو استُرجع المبلغ)، أو خُصم من الفريق مرةً ثانية.
                                افتح «كشف الحساب» للنادي المعلَّم لترى سببها.
                            </Alert>
                        )}

                        <Paper p="md" radius="md" withBorder>
                            <Group position="apart" mb="md">
                                <TextInput
                                    icon={<IconSearch size={16} />}
                                    placeholder="ابحث باسم النادي"
                                    aria-label="ابحث باسم النادي"
                                    value={search}
                                    onChange={(event) => setSearch(event.currentTarget.value)}
                                    sx={{ flex: 1, maxWidth: 360 }}
                                />
                                <Button variant="light" leftIcon={<IconDownload size={16} />} onClick={onExport} disabled={rows.length === 0}>
                                    تصدير CSV
                                </Button>
                            </Group>

                            {rows.length === 0 ? (
                                <Text color="gray.6" size="sm" align="center" py={40}>
                                    {clubs.length === 0
                                        ? `لا دفعات إلكترونية ولا تحويلات في ${MODE_LABEL[mode]} بعد.`
                                        : "لا نادي بهذا الاسم."}
                                </Text>
                            ) : (
                                <ScrollArea offsetScrollbars>
                                    <Table striped highlightOnHover verticalSpacing="sm" horizontalSpacing="xs" fontSize="sm" sx={{ minWidth: 820 }}>
                                        <thead>
                                            <tr>
                                                <th>النادي</th>
                                                <th>المحصّل (ر.ع)</th>
                                                <th>الدفعات</th>
                                                <th>المحوَّل (ر.ع)</th>
                                                <th>المخصوم (ر.ع)</th>
                                                <th>المتبقي (ر.ع)</th>
                                                <th>آخر دفعة</th>
                                                <th>آخر تحويل</th>
                                                <th />
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {rows.map((row) => {
                                                const name = row.club_name || `نادي ${row.id_club}`;
                                                const { ledger } = row;
                                                return (
                                                    <tr key={row.id_club}>
                                                        <td>
                                                            <Text weight={600} color="gray.8">{name}</Text>
                                                            {ledger.review > 0 && (
                                                                <Tooltip label="معاملاتٌ مدفوعة تحتاج نظراً — في كشف الحساب" withArrow>
                                                                    <Badge color="orange" variant="light" size="sm" mt={4}>{ledger.review} تحتاج نظراً</Badge>
                                                                </Tooltip>
                                                            )}
                                                        </td>
                                                        <td><Figure value={ledger.collected} /></td>
                                                        <td>{ledger.payments}</td>
                                                        <td><Figure value={ledger.transferred} /></td>
                                                        <td><Figure value={ledger.fees} /></td>
                                                        <td><Figure value={ledger.balance} strong color={balanceColor(ledger.balance)} /></td>
                                                        <td><When value={ledger.last_payment_at} /></td>
                                                        <td><When value={ledger.last_payout_at} /></td>
                                                        <td>
                                                            {/* الزرّان فوق بعضهما: جنباً إلى جنب يدفعان الثاني خارج الجدول على شاشةٍ عادية. */}
                                                            <Stack spacing={4} align="stretch">
                                                                <Button
                                                                    size="xs" compact variant="light" leftIcon={<IconFileText size={14} />}
                                                                    onClick={() => { setTab("payments"); setStatementClub({ id: row.id_club, name }); }}
                                                                >
                                                                    كشف الحساب
                                                                </Button>
                                                                <Button
                                                                    size="xs" compact leftIcon={<IconArrowsExchange size={14} />}
                                                                    disabled={ledger.balance <= 0}
                                                                    onClick={() => openPayout({ id_club: row.id_club, club_name: name, balance: ledger.balance })}
                                                                >
                                                                    تسجيل تحويل
                                                                </Button>
                                                            </Stack>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </Table>
                                </ScrollArea>
                            )}
                        </Paper>
                    </Stack>
                )}
            </Container>

            {/* كشف حساب النادي */}
            <Drawer
                opened={Boolean(statementClub)}
                onClose={() => setStatementClub(null)}
                position="left"
                size="min(1040px, 100vw)"
                padding="lg"
                title={
                    <Group spacing={8}>
                        <IconFileText size={20} />
                        <Text weight={700} size="lg" color="gray.8">كشف حساب {statementClub?.name}</Text>
                        {mode === "test" && <Badge color="yellow" variant="light">تجريبي</Badge>}
                    </Group>
                }
            >
                {/* تمريرٌ عمودي عادي لا ScrollArea (2026-12-29): محتوى ScrollArea في Mantine 5 «display: table» فيتّسع لأعرض
                    جدولٍ فيه، فكان الكشف كله يُمرَّر جانباً على الجوال وتخرج أرقام البطاقات من الشاشة. كل جدولٍ يُمرَّر وحده. */}
                <Box sx={{ height: "calc(100vh - 90px)", overflowY: "auto", overflowX: "hidden" }}>
                    {statement.loading && !sheet ? (
                        <Group position="center" py={60}><Loader variant="dots" /></Group>
                    ) : !sheet ? (
                        <Alert icon={<IconAlertTriangle size={18} />} color="red" radius="md">
                            {statement.error?.message || "تعذّر تحميل الكشف"}
                        </Alert>
                    ) : (
                        <Stack spacing="md" pb="xl">
                            <LedgerSummary ledger={sheet.ledger} />
                            <Group position="apart">
                                <Text size="xs" color="gray.6">
                                    آخر دفعة: {sheet.ledger.last_payment_at || "—"} — آخر تحويل: {sheet.ledger.last_payout_at || "—"}
                                </Text>
                                <Button
                                    size="xs" leftIcon={<IconArrowsExchange size={14} />}
                                    disabled={sheet.ledger.balance <= 0}
                                    onClick={() => openPayout({
                                        id_club: sheet.id_club, club_name: sheet.club_name || statementClub?.name || "", balance: sheet.ledger.balance,
                                    })}
                                >
                                    تسجيل تحويل
                                </Button>
                            </Group>

                            <Tabs value={tab} onTabChange={setTab}>
                                <Tabs.List>
                                    <Tabs.Tab value="payments" icon={<IconCash size={14} />}>المدفوعات ({sheet.payments.length})</Tabs.Tab>
                                    <Tabs.Tab value="payouts" icon={<IconArrowsExchange size={14} />}>التحويلات ({sheet.payouts.length})</Tabs.Tab>
                                </Tabs.List>

                                <Tabs.Panel value="payments" pt="md">
                                    {sheet.payments.length === 0 ? (
                                        <Text color="gray.6" size="sm" align="center" py={30}>لا دفعات إلكترونية لهذا النادي.</Text>
                                    ) : (
                                        <ScrollArea offsetScrollbars>
                                            <Table striped verticalSpacing="xs" fontSize="sm" sx={{ minWidth: 860 }}>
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
                                                        const claim = CLAIM_STATUS[payment.claim_status] || { label: payment.claim_status || "—", color: "gray" };
                                                        return (
                                                            <tr key={payment.id}>
                                                                <td><Text size="xs" sx={{ whiteSpace: "nowrap" }}>{payment.paid_at || "—"}</Text></td>
                                                                <td>{payment.team_name || "—"}</td>
                                                                <td>
                                                                    <Text size="sm">{payment.label || "—"}</Text>
                                                                    {payment.note && <Text size="xs" color="gray.6">{payment.note}</Text>}
                                                                </td>
                                                                <td>
                                                                    <Amount value={payment.amount} color={payment.counted ? undefined : "gray.5"} />
                                                                    {!payment.counted && <Text size="xs" color="orange.8">غير محتسبة</Text>}
                                                                </td>
                                                                <td>
                                                                    <Text size="xs" sx={{ direction: "ltr", textAlign: "right", fontFamily: "monospace" }}>
                                                                        {payment.gateway_txn_id || "—"}
                                                                    </Text>
                                                                </td>
                                                                <td>
                                                                    <Badge color={claim.color} variant="light">{claim.label}</Badge>
                                                                    {payment.attention_label && (
                                                                        <Group spacing={4} mt={4} noWrap align="flex-start">
                                                                            <IconAlertTriangle size={14} color="#e8590c" style={{ flexShrink: 0, marginTop: 2 }} />
                                                                            <Text size="xs" color="orange.8" sx={{ maxWidth: 260 }}>{payment.attention_label}</Text>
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
                                        <Text color="gray.6" size="sm" align="center" py={30}>لم يُسجَّل تحويلٌ لهذا النادي بعد.</Text>
                                    ) : (
                                        <ScrollArea offsetScrollbars>
                                            <Table striped verticalSpacing="xs" fontSize="sm" sx={{ minWidth: 960 }}>
                                                <thead>
                                                    <tr>
                                                        <th>التاريخ</th>
                                                        <th>المبلغ</th>
                                                        <th>المخصوم</th>
                                                        <th>رقم الحوالة</th>
                                                        <th>الملاحظة</th>
                                                        <th>المرفق</th>
                                                        <th>سجّله</th>
                                                        <th>الحال</th>
                                                        <th />
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {sheet.payouts.map((payout: any) => {
                                                        const cancelled = payout.status === "cancelled";
                                                        return (
                                                            <tr key={payout.id} style={cancelled ? { opacity: 0.65 } : undefined}>
                                                                <td><Text size="xs" sx={{ whiteSpace: "nowrap" }}>{payout.transferred_at}</Text></td>
                                                                <td><Amount value={payout.amount} strong={!cancelled} /></td>
                                                                <td><Amount value={payout.fees} /></td>
                                                                <td>
                                                                    <Text size="xs" sx={{ direction: "ltr", textAlign: "right", fontFamily: "monospace" }}>
                                                                        {payout.bank_reference || "—"}
                                                                    </Text>
                                                                </td>
                                                                <td><Text size="xs" sx={{ maxWidth: 200 }}>{payout.note || "—"}</Text></td>
                                                                <td>
                                                                    {payout.attachment ? (
                                                                        <Anchor href={fileUrl(payout.attachment)} target="_blank" rel="noreferrer" size="xs">
                                                                            <Group spacing={4} noWrap><IconPaperclip size={14} /> فتح</Group>
                                                                        </Anchor>
                                                                    ) : "—"}
                                                                </td>
                                                                <td>
                                                                    <Text size="xs" color="gray.7" sx={{ direction: "ltr", textAlign: "right" }}>{payout.created_by || "—"}</Text>
                                                                    {payout.createdAt && <Text size="xs" color="gray.5">{payout.createdAt}</Text>}
                                                                </td>
                                                                <td>
                                                                    {cancelled ? (
                                                                        <>
                                                                            <Badge color="red" variant="light">ملغى</Badge>
                                                                            {payout.cancel_reason && <Text size="xs" color="red.7" mt={2} sx={{ maxWidth: 200 }}>{payout.cancel_reason}</Text>}
                                                                            {payout.cancelled_at && <Text size="xs" color="gray.5">{payout.cancelled_at}</Text>}
                                                                        </>
                                                                    ) : (
                                                                        <Badge color="teal" variant="light">مسجّل</Badge>
                                                                    )}
                                                                </td>
                                                                <td>
                                                                    {!cancelled && (
                                                                        <Button
                                                                            size="xs" variant="subtle" color="red" leftIcon={<IconReceiptOff size={14} />}
                                                                            onClick={() => { setCancelling(payout); setReason(""); }}
                                                                        >
                                                                            إلغاء
                                                                        </Button>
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
                        </Stack>
                    )}
                </Box>
            </Drawer>

            {/* تسجيل تحويل */}
            {/* يُركَّب حين يُفتح وحده (2026-12-29): بوابته إن رُكّبت مع الصفحة أخفاها مصيدة تركيز الكشف (aria-hidden)
                حين يُفتح الكشف، فتُفتح النافذة فوقه مخفيةً عن قارئ الشاشة. مركّبةً بعده تُخفي هي ما تحتها. */}
            {Boolean(payoutFor) && (
                <Modal
                    opened={Boolean(payoutFor)}
                    onClose={() => setPayoutFor(null)}
                    title={<Text weight={700} color="gray.8">تسجيل تحويل إلى {payoutFor?.club_name}</Text>}
                    size="lg"
                    centered
                    zIndex={500}
                >
                    {payoutFor && (
                        <Stack spacing="sm">
                            <Paper p="sm" radius="md" bg="cyan.0">
                                <Group position="apart">
                                    <Text size="sm" color="gray.7">المتبقي للنادي الآن{mode === "test" ? " (تجريبي)" : ""}</Text>
                                    <Text weight={700} color="cyan.8">{formatOmr(payoutFor.balance)}</Text>
                                </Group>
                            </Paper>

                            <Group grow align="flex-start">
                                <NumberInput
                                    label="المبلغ المحوَّل"
                                    description="ما وصل حساب النادي"
                                    precision={3} min={0} step={1} hideControls
                                    value={amount}
                                    onChange={(value) => setAmount(value)}
                                    rightSection={<Text size="xs" color="gray.5" pr={8}>ر.ع</Text>}
                                    rightSectionWidth={40}
                                />
                                <NumberInput
                                    label="المخصوم"
                                    description="عمولة البوابة أو رسوم البنك"
                                    precision={3} min={0} step={0.5} hideControls
                                    value={fees}
                                    onChange={(value) => setFees(value)}
                                    rightSection={<Text size="xs" color="gray.5" pr={8}>ر.ع</Text>}
                                    rightSectionWidth={40}
                                />
                            </Group>
                            <Group position="apart">
                                <Button
                                    size="xs" variant="light"
                                    onClick={() => setAmount(wholeBalance(payoutFor.balance, fees))}
                                >
                                    المتبقي كله
                                </Button>
                                <Text size="xs" color={after < 0 ? "red.7" : "gray.6"}>
                                    يبقى للنادي بعد هذا التحويل: {formatOmr(after)}
                                </Text>
                            </Group>

                            <TextInput
                                label="تاريخ التحويل"
                                description="بتوقيت عُمان — لا يكون بعد اليوم"
                                type="date"
                                value={day}
                                max={today}
                                onChange={(event) => setDay(event.currentTarget.value)}
                                styles={{ input: { direction: "ltr", textAlign: "right" } }}
                            />
                            <TextInput
                                label="رقم الحوالة"
                                placeholder="الرقم المرجعي في كشف البنك"
                                maxLength={64}
                                value={reference}
                                onChange={(event) => setReference(event.currentTarget.value)}
                            />
                            <Textarea
                                label="ملاحظة"
                                placeholder="مثال: تحويل مستحقات شهر ديسمبر"
                                maxLength={255}
                                minRows={2}
                                value={note}
                                onChange={(event) => setNote(event.currentTarget.value)}
                            />
                            <FileInput
                                label="صورة الحوالة أو PDF"
                                placeholder="اختر ملفاً (اختياري)"
                                accept="image/png,image/jpeg,application/pdf"
                                icon={<IconPaperclip size={16} />}
                                clearable
                                value={attachment}
                                onChange={setAttachment}
                            />

                            {payoutError && (
                                <Alert color="red" radius="md" icon={<IconAlertTriangle size={18} />}>{payoutError}</Alert>
                            )}

                            <Text size="xs" color="gray.6">
                                يُبلَّغ النادي بالتحويل، ويظهر في «كشف الدفع الإلكتروني» عنده. والتحويل لا يُحذف: إن سُجّل خطأً أُلغي بسببه.
                            </Text>

                            <Group position="left" spacing="sm" mt="xs">
                                <Button leftIcon={<IconArrowsExchange size={16} />} loading={adding} onClick={onSavePayout}>
                                    تسجيل التحويل
                                </Button>
                                <Button variant="default" onClick={() => setPayoutFor(null)}>إلغاء</Button>
                            </Group>
                        </Stack>
                    )}
                </Modal>
            )}

            {/* إلغاء تحويل */}
            {/* يُركَّب حين يُفتح وحده: انظر نافذة التحويل. */}
            {Boolean(cancelling) && (
                <Modal
                    opened={Boolean(cancelling)}
                    onClose={() => setCancelling(null)}
                    title={<Text weight={700} color="gray.8">إلغاء تحويل</Text>}
                    centered
                    zIndex={500}
                >
                    {cancelling && (
                        <Stack spacing="sm">
                            <Group spacing={8} noWrap align="flex-start">
                                <IconAlertTriangle size={18} color="#e03131" style={{ flexShrink: 0 }} />
                                <Text size="sm" color="gray.7">
                                    يُلغى تحويل {formatOmr(cancelling.amount)} بتاريخ {cancelling.transferred_at}
                                    {cancelling.bank_reference ? ` (رقم الحوالة ${cancelling.bank_reference})` : ""}، ويعود مبلغه ومخصومه إلى
                                    رصيد النادي. يبقى في السجلّ بسببه، ويُبلَّغ النادي.
                                </Text>
                            </Group>
                            <Textarea
                                label="سبب الإلغاء"
                                placeholder="مثال: سُجّل مرتين"
                                withAsterisk
                                minRows={2}
                                maxLength={255}
                                value={reason}
                                onChange={(event) => setReason(event.currentTarget.value)}
                            />
                            <Group position="left" spacing="sm" mt="xs">
                                <Button color="red" leftIcon={<IconX size={16} />} loading={cancellingNow} onClick={onCancelPayout}>
                                    تأكيد الإلغاء
                                </Button>
                                <Button variant="default" onClick={() => setCancelling(null)}>رجوع</Button>
                            </Group>
                        </Stack>
                    )}
                </Modal>
            )}
        </Box>
    );
};

export default ClubBalances;
