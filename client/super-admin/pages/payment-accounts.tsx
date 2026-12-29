import React, { useState } from "react";
import Head from "next/head";
import {
    Alert, Badge, Box, Button, Container, Group, Loader, Modal, Paper, ScrollArea, SegmentedControl, Stack, Table, Text,
    Textarea, TextInput, ThemeIcon, Title,
} from "@mantine/core";
import { IconAlertTriangle, IconBan, IconBell, IconBuildingBank, IconLockOpen, IconSearch } from "@tabler/icons";
import { Notyf } from "notyf";

import {
    useEntityPaymentAccounts, useMarkMyNotificationsRead, useMyNotifications, useSetPaymentAccountSuspended,
} from "../graphql";

// «حسابات الجهات»: كل نادٍ وفريق ربط حسابه في Paymob (2026-12-27).
//
// حساب النادي وراء «ربط حسابات الأندية» (مطفأً: رسومه إلى حساب المنصة)، وحساب الفريق وراء «ربط حسابات الفرق»
// (مطفأً: لا تحصيلات) — 2026-12-29. ومفاتيح الجهة لا تُعرض هنا — حتى للسوبر أدمن.
// ما يُرى: الجهة ووضعها وحالها وآخر اختبار وآخر دفعة. وزرّ «إيقاف» مفتاح طوارئ: لا دفع
// جديد بالحساب، ولا تعيد الجهة تفعيله حتى يُرفع الإيقاف. وما دُفع قبله يُحتسب.

type Row = {
    id: string; owner_type: "club" | "team"; owner_name: string | null; club_name: string | null; mode: "test" | "live";
    active: boolean; suspended: boolean; suspended_reason: string | null; complete: boolean;
    keys_updated_at: string | null; last_tested_at: string | null; last_test_ok: boolean | null; last_paid_at: string | null;
};

const MODE_LABEL = { test: "تجريبي", live: "حقيقي" };
const OWNER_LABEL = { club: "نادٍ", team: "فريق" };

const notyf = () => new Notyf({ duration: 4000, ripple: true, position: { x: "left", y: "bottom" } });

const stateOf = (row: Row) => row.suspended
    ? <Badge color="red" variant="filled">موقوف</Badge>
    : row.active
        ? <Badge color={row.mode === "live" ? "teal" : "orange"} variant="filled">مفعّل</Badge>
        : <Badge color="gray" variant="light">غير مفعّل</Badge>;

const PaymentAccounts = () => {
    const { data, loading, error, refetch } = useEntityPaymentAccounts();
    const { data: notes, refetch: refetchNotes } = useMyNotifications();
    const [markRead] = useMarkMyNotificationsRead();
    const [setSuspended, { loading: switching }] = useSetPaymentAccountSuspended();

    const [filter, setFilter] = useState("all");
    const [search, setSearch] = useState("");
    const [target, setTarget] = useState<Row | null>(null);
    const [reason, setReason] = useState("");

    const rows: Row[] = data?.entityPaymentAccounts || [];
    const query = search.trim();
    const shown = rows.filter((row) => (
        filter === "all" || (filter === "live" && row.active && row.mode === "live")
        || (filter === "suspended" && row.suspended) || (filter === row.owner_type)
    ) && (!query || `${row.owner_name || ""} ${row.club_name || ""}`.includes(query)));
    const liveCount = rows.filter((row) => row.active && row.mode === "live").length;

    // التنبيهات الجديدة عن حسابات الجهات وحدها — تفعيل الوضع الحقيقي، وتبديل مفاتيحه. كلاهما
    // يُختم بـ«راجع «حسابات الجهات»» (Resolvers/PaymentAccount.mjs).
    const fresh = (notes?.allNotificationUser || []).filter((note: any) => !note.isRead && /حسابات الجهات/.test(note.body || ""));

    const onSuspend = async (row: Row, suspended: boolean, why: string | null) => {
        try {
            const result = await setSuspended({ variables: { id: row.id, suspended, reason: why } });
            notyf().success(result?.data?.setPaymentAccountSuspended?.message || "تمّ");
            setTarget(null);
            setReason("");
            await refetch();
        } catch (failure: any) {
            notyf().error(failure?.message || "تعذّر التغيير");
        }
    };

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>حسابات الجهات</title></Head>
            <Container size="xl" py="xl">
                <Group spacing={12} mb="lg" noWrap>
                    <ThemeIcon size={42} radius="md" variant="light" color="cyan"><IconBuildingBank size={26} /></ThemeIcon>
                    <Box>
                        <Title order={2} color="gray.8">حسابات الجهات في Paymob</Title>
                        <Text color="gray.6" size="sm">
                            كل نادٍ وفريق يربط حسابه التاجر بنفسه، والمال يذهب إليه مباشرة: النادي حين يُفعَّل «ربط حسابات الأندية»
                            (وإلا فرسومه إلى حساب المنصة)، والفريق حين يُفعَّل «ربط حسابات الفرق». المفاتيح لا تُعرض هنا.
                        </Text>
                    </Box>
                </Group>

                {fresh.length > 0 && (
                    <Paper p="md" radius="md" withBorder mb="lg">
                        <Group position="apart" mb="xs">
                            <Group spacing={8}><IconBell size={18} color="#1098ad" /><Text weight={600}>تنبيهات جديدة</Text></Group>
                            <Button size="xs" variant="subtle" onClick={async () => { await markRead(); await refetchNotes(); }}>
                                تعليمها مقروءة
                            </Button>
                        </Group>
                        <Stack spacing={4}>
                            {fresh.map((note: any) => (
                                <Text key={note.id} size="sm" color="gray.7">• {note.body} <Text span size="xs" color="gray.5">({note.createdAt})</Text></Text>
                            ))}
                        </Stack>
                    </Paper>
                )}

                <Group position="apart" mb="md" spacing="sm">
                    <SegmentedControl
                        value={filter} onChange={setFilter} radius="md"
                        data={[
                            { value: "all", label: `الكل (${rows.length})` },
                            { value: "live", label: `حقيقي مفعّل (${liveCount})` },
                            { value: "club", label: "الأندية" },
                            { value: "team", label: "الفرق" },
                            { value: "suspended", label: "الموقوفة" },
                        ]}
                    />
                    <TextInput
                        placeholder="اسم النادي أو الفريق" icon={<IconSearch size={16} />} w={260}
                        value={search} onChange={(event) => setSearch(event.currentTarget.value)}
                    />
                </Group>

                {loading && !data ? (
                    <Group position="center" py={60}><Loader variant="dots" /></Group>
                ) : error ? (
                    <Alert icon={<IconAlertTriangle size={18} />} color="red" radius="md">{error.message}</Alert>
                ) : shown.length === 0 ? (
                    <Paper p="xl" radius="md" withBorder>
                        <Text align="center" color="gray.6">
                            {rows.length === 0 ? "لم تربط أي جهةٍ حسابها بعد." : "لا حساب يطابق التصفية."}
                        </Text>
                    </Paper>
                ) : (
                    <Paper radius="md" withBorder>
                        <ScrollArea>
                            <Table verticalSpacing="sm" highlightOnHover miw={900}>
                                <thead>
                                    <tr>
                                        <th>الجهة</th>
                                        <th>الوضع</th>
                                        <th>الحال</th>
                                        <th>المفاتيح</th>
                                        <th>آخر اختبار</th>
                                        <th>آخر دفعة</th>
                                        <th />
                                    </tr>
                                </thead>
                                <tbody>
                                    {shown.map((row) => (
                                        <tr key={row.id}>
                                            <td>
                                                <Text weight={600} size="sm">{row.owner_name || "—"}</Text>
                                                <Text size="xs" color="gray.6">
                                                    {OWNER_LABEL[row.owner_type]}{row.club_name ? ` — ${row.club_name}` : ""}
                                                </Text>
                                            </td>
                                            <td><Badge variant="light" color={row.mode === "live" ? "teal" : "orange"}>{MODE_LABEL[row.mode]}</Badge></td>
                                            <td>
                                                {stateOf(row)}
                                                {row.suspended && row.suspended_reason && (
                                                    <Text size="xs" color="red.7" mt={2}>{row.suspended_reason}</Text>
                                                )}
                                            </td>
                                            <td>
                                                <Text size="xs" color={row.complete ? "teal.7" : "orange.7"}>{row.complete ? "مكتملة" : "ناقصة"}</Text>
                                                {row.keys_updated_at && <Text size="xs" color="gray.5">عُدّلت {row.keys_updated_at}</Text>}
                                            </td>
                                            <td>
                                                <Text size="xs" color={row.last_tested_at ? (row.last_test_ok ? "teal.7" : "red.7") : "gray.5"}>
                                                    {row.last_tested_at ? `${row.last_tested_at} — ${row.last_test_ok ? "ناجح" : "فشل"}` : "لم يُختبر"}
                                                </Text>
                                            </td>
                                            <td><Text size="xs" color="gray.7">{row.last_paid_at || "—"}</Text></td>
                                            <td>
                                                {row.suspended ? (
                                                    <Button
                                                        size="xs" variant="light" color="teal" leftIcon={<IconLockOpen size={14} />}
                                                        loading={switching} onClick={() => onSuspend(row, false, null)}
                                                    >
                                                        رفع الإيقاف
                                                    </Button>
                                                ) : (
                                                    <Button
                                                        size="xs" variant="light" color="red" leftIcon={<IconBan size={14} />}
                                                        onClick={() => { setTarget(row); setReason(""); }}
                                                    >
                                                        إيقاف
                                                    </Button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </ScrollArea>
                    </Paper>
                )}
            </Container>

            <Modal
                opened={Boolean(target)} onClose={() => setTarget(null)} centered
                title={<Text weight={600}>إيقاف حساب «{target?.owner_name || "الجهة"}» ({target ? MODE_LABEL[target.mode] : ""})</Text>}
            >
                <Stack spacing="sm">
                    <Text size="sm" color="gray.7">
                        لا يُفتح بالحساب دفعٌ جديد، ويبقى رفع الإيصال. وما بدأ قبل الإيقاف يُحتسب حين يصل إشعاره.
                        والجهة لا تعيد التفعيل حتى ترفع أنت الإيقاف، وتُبلَّغ بالسبب.
                    </Text>
                    <Textarea
                        label="السبب (يصل إلى الجهة)" autosize minRows={2} maxLength={255}
                        value={reason} onChange={(event) => setReason(event.currentTarget.value)}
                    />
                    <Group position="right" spacing="xs">
                        <Button variant="default" onClick={() => setTarget(null)}>إلغاء</Button>
                        <Button color="red" loading={switching} onClick={() => target && onSuspend(target, true, reason.trim() || null)}>
                            إيقاف الحساب
                        </Button>
                    </Group>
                </Stack>
            </Modal>
        </Box>
    );
};

export default PaymentAccounts;
