import {
    ActionIcon, Alert, Anchor, Badge, Box, Button, Checkbox, Collapse, Container, CopyButton, Group, MultiSelect,
    NumberInput, Paper, Progress, ScrollArea, SegmentedControl, Select, Stack, Table, Tabs, Text, Textarea, TextInput,
    Title, Tooltip,
} from "@mantine/core";
import {
    AlertCircle, BrandWhatsapp, BuildingBank, Check, ChevronDown, ChevronUp, Copy, FileSpreadsheet, Link as LinkIcon,
    Plus, ReceiptRefund, Search, Trash, X,
} from "tabler-icons-react";
import Head from "next/head";
import Link from "next/link";
import React, { useMemo, useState } from "react";
import { Notyf } from "notyf";

import {
    useCancelTeamCollection, useCollectionCandidates, useCreateTeamCollection, useTeamCollections,
} from "../graphql";
import DataState from "../components/Loading/DataState";
import Modal from "../components/Modal/Modal";
import useStore from "../store/useStore";
import {
    downloadCollectionsExcel, ENTRY_COLOR, ENTRY_LABEL, entryStatus, filterLedger, formProblem, ledgerOf, ledgerTotals, money,
    PAYER_KIND, progressPercent, REASONS,
} from "../lib/helpers/collections";

// «المدفوعات والمطالبات المالية» (2026-12-27).
//
// الفريق يطالب أعضاءه وداعميه: اشتراكات، مساهمات، دعم… ولكل دافعٍ رابطٌ عام فريد يُرسل
// عبر واتساب، يدفع منه بالبطاقة إلى حساب الفريق في Paymob مباشرة، ويأخذ إيصالاً. والسجلّ
// هنا: من دفع وكم ومتى، وما بقي. ولا مطالبة بلا حسابٍ مربوط — المال لا يمرّ بالمنصة (شرط العميل
// 2026-12-24). ووراء «ربط حسابات الفرق» (2026-12-29): مطفأً تقول الصفحة إن الخدمة لم تُفعَّل بعد.

const notyf = () => new Notyf({ position: { x: "right", y: "bottom" } });

const EMPTY_FORM = {
    title: "", reason: "subscriptions", note: "", amount: "" as number | "", openAmount: false, dueDate: "",
    members: [] as string[], guests: [] as { name: string; phone: string }[], publicLink: false,
};

const CopyLink = ({ value, label = "نسخ الرابط" }: { value: string; label?: string }) => (
    <CopyButton value={value}>
        {({ copied, copy }) => (
            <Tooltip label={copied ? "نُسخ" : label} withArrow>
                <ActionIcon onClick={copy} color={copied ? "teal" : "gray"} aria-label={label}>
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                </ActionIcon>
            </Tooltip>
        )}
    </CopyButton>
);

const WhatsApp = ({ href }: { href: string }) => (
    <Tooltip label="مشاركة عبر واتساب" withArrow>
        <ActionIcon component="a" href={href} target="_blank" rel="noreferrer" color="green" aria-label="مشاركة عبر واتساب">
            <BrandWhatsapp size={17} />
        </ActionIcon>
    </Tooltip>
);

function CollectionCard({ collection, onCancel }: { collection: any; onCancel: (c: any) => void }) {
    const [open, setOpen] = useState(false);
    const cancelled = collection.status === "cancelled";
    const named = (collection.payers || []).filter((p: any) => p.kind !== "public");
    // من دفع حقاً من الرابط المفتوح — لا يدخل «دفع س من ص» المسمَّين.
    const supporters = (collection.payers || []).filter((p: any) => p.kind === "public" && entryStatus(p) === "paid");
    return (
        <Paper p="md" radius="md" withBorder sx={cancelled ? { opacity: 0.75 } : undefined}>
            <Group position="apart" align="flex-start" noWrap>
                <Box sx={{ minWidth: 0 }}>
                    <Group spacing={8}>
                        <Text weight={700} color="gray.8">{collection.title}</Text>
                        <Badge variant="light">{collection.reason_label}</Badge>
                        {cancelled && <Badge color="red" variant="light">ملغاة</Badge>}
                    </Group>
                    <Text size="sm" color="gray.6">
                        {money(collection.amount)}
                        {collection.due_date ? ` — الاستحقاق ${collection.due_date}` : ""}
                        {collection.note ? ` — ${collection.note}` : ""}
                    </Text>
                </Box>
                {!cancelled && (
                    <Button size="xs" variant="subtle" color="red" leftIcon={<X size={14} />} onClick={() => onCancel(collection)}>
                        إلغاء المطالبة
                    </Button>
                )}
            </Group>

            {collection.payer_count > 0 && (
                <Box mt="sm">
                    <Group position="apart" mb={4}>
                        <Text size="xs" color="gray.7">دفع {collection.paid_count - supporters.length} من {collection.payer_count}</Text>
                        <Text size="xs" color="gray.7">
                            محصّل {money(collection.paid_total)}
                            {collection.remaining_total !== null && collection.remaining_total !== undefined ? ` — متبقٍّ ${money(collection.remaining_total)}` : ""}
                        </Text>
                    </Group>
                    <Progress value={progressPercent({ ...collection, paid_count: collection.paid_count - supporters.length })} color="teal" size="sm" radius="xl" />
                </Box>
            )}
            {collection.test_count > 0 && (
                <Text size="xs" color="yellow.8" mt={4}>
                    {collection.test_count} دفعة تجريبية بلا مال — لا تدخل المحصّل، وأصحابها يدفعون حقاً حين يصير الحساب حقيقياً.
                </Text>
            )}

            {collection.public_url && (
                <Paper mt="sm" p="xs" radius="sm" bg="gray.0">
                    <Group position="apart" noWrap spacing="xs">
                        <Group spacing={6} noWrap sx={{ minWidth: 0 }}>
                            <LinkIcon size={16} />
                            <Text size="xs" color="gray.7" sx={{ direction: "ltr", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {collection.public_url}
                            </Text>
                        </Group>
                        <Group spacing={4} noWrap>
                            <CopyLink value={collection.public_url} label="نسخ الرابط العام" />
                            <WhatsApp href={collection.public_whatsapp_url} />
                        </Group>
                    </Group>
                    <Text size="xs" color="gray.6" mt={2}>
                        رابطٌ مفتوح لأي داعم{supporters.length ? ` — دفع منه ${supporters.length}` : ""}
                    </Text>
                </Paper>
            )}

            {named.length > 0 && (
                <>
                    <Button
                        mt="sm" size="xs" variant="subtle" onClick={() => setOpen((v) => !v)}
                        rightIcon={open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    >
                        الدافعون ({named.length})
                    </Button>
                    <Collapse in={open}>
                        <ScrollArea>
                            <Table fontSize="sm" verticalSpacing={6} miw={560}>
                                <tbody>
                                    {named.map((payer: any) => (
                                        <tr key={payer.id}>
                                            <td>
                                                <Text size="sm" weight={500}>{payer.name}</Text>
                                                <Text size="xs" color="gray.6">{PAYER_KIND[payer.kind]}{payer.phone ? ` — ${payer.phone}` : ""}</Text>
                                            </td>
                                            <td>
                                                <Badge color={ENTRY_COLOR[entryStatus(payer)]} variant="light">{ENTRY_LABEL[entryStatus(payer)]}</Badge>
                                            </td>
                                            <td>
                                                <Text size="xs" color="gray.7">
                                                    {payer.status !== "unpaid" ? `${money(payer.paid_amount)} — ${payer.paid_at || ""}` : money(payer.amount)}
                                                </Text>
                                                {payer.receipt_no && <Text size="xs" color="gray.5">إيصال {payer.receipt_no}</Text>}
                                            </td>
                                            <td>
                                                {entryStatus(payer) !== "paid" && !cancelled && (
                                                    <Group spacing={4} noWrap position="right">
                                                        <CopyLink value={payer.link} />
                                                        <WhatsApp href={payer.whatsapp_url} />
                                                    </Group>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </ScrollArea>
                    </Collapse>
                </>
            )}
        </Paper>
    );
}

export default function Collections() {
    const userData = useStore((state: any) => state.userData);
    const { data, loading, refetch } = useTeamCollections();
    const ready = Boolean(data?.teamCollections?.account_ready);
    const [creating, setCreating] = useState(false);
    const { data: candidatesData } = useCollectionCandidates(!creating);
    const [create, { loading: saving }] = useCreateTeamCollection();
    const [cancel] = useCancelTeamCollection();

    const [form, setForm] = useState(EMPTY_FORM);
    const [statusFilter, setStatusFilter] = useState<"all" | "paid" | "unpaid">("all");
    const [collectionFilter, setCollectionFilter] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [confirm, setConfirm] = useState<any>(null);

    const collections = useMemo(() => data?.teamCollections?.collections || [], [data]);
    const attention = data?.teamCollections?.attention || [];
    const ledger = useMemo(() => ledgerOf(collections), [collections]);
    const shown = filterLedger(ledger, { collectionId: collectionFilter, status: statusFilter, search });
    const totals = ledgerTotals(ledger);
    const teamName = userData?.person?.member?.team?.name || "";

    const candidates = (candidatesData?.collectionCandidates || []).map((c: any) => ({ value: c.id_person, label: `${c.name} — ${c.role}` }));

    const onCreate = async () => {
        const problem = formProblem(form);
        if (problem) { notyf().error(problem); return; }
        try {
            await create({
                variables: {
                    content: {
                        title: form.title.trim(), reason: form.reason, note: form.note.trim() || null,
                        amount: form.openAmount ? null : Number(form.amount), open_amount: form.openAmount,
                        due_date: form.dueDate || null, public_link: form.publicLink,
                        payers: [
                            ...form.members.map((id_person) => ({ id_person })),
                            ...form.guests.map((g) => ({ name: g.name.trim(), phone: g.phone.trim() || null })),
                        ],
                    },
                },
            });
            notyf().success("أُنشئت المطالبة — انسخ روابطها أو شاركها عبر واتساب");
            setCreating(false);
            setForm(EMPTY_FORM);
            await refetch();
        } catch (error: any) {
            notyf().error(error?.message || "تعذّر إنشاء المطالبة");
        }
    };

    const onCancel = async () => {
        try {
            const result = await cancel({ variables: { id: confirm.id } });
            notyf().success(result?.data?.cancelTeamCollection?.message || "أُلغيت المطالبة");
            setConfirm(null);
            await refetch();
        } catch (error: any) {
            notyf().error(error?.message || "تعذّر الإلغاء");
        }
    };

    const setGuest = (index: number, patch: Partial<{ name: string; phone: string }>) =>
        setForm((f) => ({ ...f, guests: f.guests.map((g, i) => (i === index ? { ...g, ...patch } : g)) }));

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>المدفوعات والمطالبات المالية</title></Head>
            <Container size="lg" py="lg">
                <Group position="apart" align="flex-end" mb="md">
                    <Box>
                        <Title order={3} color="gray.8">المدفوعات والمطالبات المالية</Title>
                        <Text size="sm" color="gray.6">
                            اشتراكات الأعضاء ومساهماتهم ودعم الفريق — كلٌّ برابط دفعٍ خاص، والمال إلى حساب الفريق مباشرة.
                        </Text>
                    </Box>
                    <Group spacing="xs">
                        <Button
                            variant="default" leftIcon={<FileSpreadsheet size={16} />} disabled={!ledger.length}
                            onClick={() => downloadCollectionsExcel(collections, shown, teamName)}
                        >
                            تصدير Excel
                        </Button>
                        <Button leftIcon={<Plus size={16} />} disabled={!ready} onClick={() => setCreating(true)}>مطالبة جديدة</Button>
                    </Group>
                </Group>

                {data && !data.teamCollections.linking_enabled ? (
                    // «ربط حسابات الفرق» مطفأ (2026-12-29): لا ربط ولا روابط جديدة، والمفتوح منها متوقف مؤقتاً.
                    <Alert icon={<BuildingBank size={18} />} color="blue" radius="md" mb="md" title="خدمة التحصيلات الإلكترونية لم تُفعَّل بعد">
                        <Text size="sm">
                            تفعّلها إدارة المنصة، وحين تُفعَّل يربط رئيس الفريق حسابه في Paymob وتنزل فيه المدفوعات مباشرة.
                            {collections.length ? " وروابط المطالبات المفتوحة متوقفة عن الدفع حتى ذلك الحين — لم يُحذف شيء." : ""}
                        </Text>
                    </Alert>
                ) : data && !ready ? (
                    <Alert icon={<BuildingBank size={18} />} color="orange" radius="md" mb="md" title="اربط حساب الفريق في Paymob أولاً">
                        <Text size="sm">
                            المدفوعات تذهب إلى حساب الفريق البنكي مباشرة عبر Paymob، ولا تمرّ بحساب المنصة. افتح حساب تاجر في
                            Paymob عُمان باسم الفريق وحسابه البنكي، ثم انسخ المفاتيح إلى «الدفع الإلكتروني» وفعّله.
                        </Text>
                        {data.teamCollections.can_link
                            ? <Button component={Link} href="/online-payment" size="xs" mt="sm" variant="light" color="orange">الدفع الإلكتروني</Button>
                            : <Text size="sm" mt="xs" weight={500}>ربط الحساب لرئيس الفريق — اطلبه منه.</Text>}
                    </Alert>
                ) : null}
                {data?.teamCollections?.account_mode === "test" && (
                    <Alert icon={<AlertCircle size={16} />} color="yellow" radius="md" mb="md">
                        حساب الفريق في الوضع التجريبي: الدفعات ببطاقات Paymob التجريبية ولا مال فيها.
                    </Alert>
                )}

                {attention.length > 0 && (
                    <Paper p="md" radius="md" withBorder mb="md" sx={(theme) => ({ borderColor: theme.colors.orange[4] })}>
                        <Group spacing={8} mb={6}>
                            <AlertCircle size={18} color="#e8590c" />
                            <Text weight={700} color="gray.8">تحتاج نظراً ({attention.length})</Text>
                        </Group>
                        <Text size="xs" color="gray.6" mb="sm">
                            مالٌ وصل حساب الفريق ولم يُحتسب كما يُتوقّع، أو استُرجع. راجعه في لوحة Paymob برقم العملية.
                        </Text>
                        <ScrollArea>
                            <Table fontSize="sm" verticalSpacing={6} miw={640}>
                                <thead><tr><th>السبب</th><th>الدافع</th><th>المطالبة</th><th>المبلغ</th><th>رقم العملية</th><th>التاريخ</th></tr></thead>
                                <tbody>
                                    {attention.map((item: any) => (
                                        <tr key={item.id}>
                                            <td><Text size="sm" weight={500}>{item.reason_label}{item.test ? " (تجريبي)" : ""}</Text></td>
                                            <td>{item.payer_name || "—"}</td>
                                            <td>{item.collection_title || "—"}</td>
                                            <td>{money(item.amount)}</td>
                                            <td><Text size="xs" dir="ltr">{item.gateway_txn_id || "—"}</Text></td>
                                            <td><Text size="xs" color="gray.7">{item.at || "—"}</Text></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </ScrollArea>
                    </Paper>
                )}

                <Group grow mb="md" spacing="sm">
                    <Paper p="sm" radius="md" withBorder><Text size="xs" color="gray.6">المحصّل</Text><Text weight={700} size="lg">{money(totals.paid)}</Text></Paper>
                    <Paper p="sm" radius="md" withBorder><Text size="xs" color="gray.6">دفعات</Text><Text weight={700} size="lg">{totals.paidCount}</Text></Paper>
                    <Paper p="sm" radius="md" withBorder><Text size="xs" color="gray.6">لم يدفعوا بعد</Text><Text weight={700} size="lg">{totals.unpaidCount}</Text></Paper>
                </Group>

                <Tabs defaultValue="claims" keepMounted={false}>
                    <Tabs.List mb="md">
                        <Tabs.Tab value="claims">المطالبات ({collections.length})</Tabs.Tab>
                        <Tabs.Tab value="ledger" icon={<ReceiptRefund size={14} />}>سجلّ الدفعات</Tabs.Tab>
                    </Tabs.List>

                    <Tabs.Panel value="claims">
                        <DataState loading={loading && !data} empty={collections.length === 0} variant="rows"
                            loadingLabel="جارٍ التحميل" emptyLabel={ready ? "لا مطالبات بعد — أنشئ أولاها" : "لا مطالبات"}>
                            <Stack spacing="sm">
                                {collections.map((collection: any) => (
                                    <CollectionCard key={collection.id} collection={collection} onCancel={setConfirm} />
                                ))}
                            </Stack>
                        </DataState>
                    </Tabs.Panel>

                    <Tabs.Panel value="ledger">
                        <Group mb="sm" spacing="sm">
                            <SegmentedControl
                                value={statusFilter} onChange={(v) => setStatusFilter(v as any)}
                                data={[{ value: "all", label: "الكل" }, { value: "paid", label: "مدفوع" }, { value: "unpaid", label: "غير مدفوع" }]}
                            />
                            <Select
                                placeholder="كل المطالبات" clearable value={collectionFilter} onChange={setCollectionFilter} w={220}
                                data={collections.map((c: any) => ({ value: c.id, label: c.title }))}
                            />
                            <TextInput placeholder="اسم الدافع أو رقم الإيصال" icon={<Search size={16} />} value={search}
                                onChange={(e) => setSearch(e.currentTarget.value)} w={240} />
                        </Group>
                        <DataState loading={loading && !data} empty={shown.length === 0} variant="rows" loadingLabel="جارٍ التحميل" emptyLabel="لا دفعات">
                            <Paper radius="md" withBorder>
                                <ScrollArea>
                                    <Table verticalSpacing="sm" highlightOnHover miw={760}>
                                        <thead>
                                            <tr><th>الدافع</th><th>المطالبة</th><th>المبلغ</th><th>الحالة</th><th>التاريخ</th><th>رقم الإيصال</th></tr>
                                        </thead>
                                        <tbody>
                                            {shown.map((entry) => (
                                                <tr key={entry.id}>
                                                    <td><Text size="sm" weight={500}>{entry.name}</Text><Text size="xs" color="gray.6">{PAYER_KIND[entry.kind]}</Text></td>
                                                    <td><Text size="sm">{entry.collection}</Text></td>
                                                    <td><Text size="sm">{money(entry.amount)}</Text></td>
                                                    <td>
                                                        {entry.status === "unpaid" && entry.cancelled
                                                            ? <Badge color="gray" variant="light">أُلغيت</Badge>
                                                            : <Badge color={ENTRY_COLOR[entry.status]} variant="light">{ENTRY_LABEL[entry.status]}</Badge>}
                                                    </td>
                                                    <td><Text size="xs" color="gray.7">{entry.paidAt || "—"}</Text></td>
                                                    <td><Text size="xs" color="gray.7">{entry.receiptNo || "—"}</Text></td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                </ScrollArea>
                            </Paper>
                        </DataState>
                    </Tabs.Panel>
                </Tabs>
            </Container>

            <Modal
                title="مطالبة جديدة" size="lg" opened={creating} onClose={() => setCreating(false)}
                footer={
                    <Box py={16} px={20} bg="slate.0">
                        <Group position="right" spacing="xs">
                            <Button variant="outline" bg="white" onClick={() => setCreating(false)}>إلغاء</Button>
                            <Button loading={saving} onClick={onCreate}>إنشاء المطالبة</Button>
                        </Group>
                    </Box>
                }
            >
                <Stack spacing="sm" p={20}>
                    <TextInput label="العنوان" placeholder="مثلاً: اشتراك شهر يناير" withAsterisk maxLength={150}
                        value={form.title} onChange={(e) => { const { value } = e.currentTarget; setForm((f) => ({ ...f, title: value })); }} />
                    <Select label="السبب" data={REASONS} value={form.reason} withAsterisk
                        onChange={(value) => setForm((f) => ({ ...f, reason: value || "subscriptions", openAmount: value === "support" ? f.openAmount : false }))} />
                    <Group grow align="flex-start">
                        <NumberInput label="المبلغ (ر.ع)" min={0.1} max={5000} precision={3} step={1} hideControls
                            disabled={form.openAmount} value={form.amount} onChange={(value) => setForm((f) => ({ ...f, amount: value === "" ? "" : Number(value) }))} />
                        <TextInput label="تاريخ الاستحقاق (اختياري)" type="date" value={form.dueDate}
                            onChange={(e) => { const { value } = e.currentTarget; setForm((f) => ({ ...f, dueDate: value })); }} />
                    </Group>
                    {form.reason === "support" && (
                        <Checkbox label="مبلغ مفتوح — يختاره الداعم" checked={form.openAmount}
                            onChange={(e) => { const { checked } = e.currentTarget; setForm((f) => ({ ...f, openAmount: checked })); }} />
                    )}
                    <Textarea label="ملاحظة (اختيارية)" autosize minRows={1} maxLength={255} value={form.note}
                        onChange={(e) => { const { value } = e.currentTarget; setForm((f) => ({ ...f, note: value })); }} />

                    <MultiSelect
                        label="أعضاء الفريق المسجّلون" placeholder="ابحث بالاسم…" searchable clearable data={candidates}
                        value={form.members} onChange={(members) => setForm((f) => ({ ...f, members }))} nothingFound="لا أحد بهذا الاسم"
                        maxDropdownHeight={260}
                    />
                    <Box>
                        <Text size="sm" weight={500} mb={4}>أشخاص غير مسجّلين</Text>
                        <Stack spacing={6}>
                            {form.guests.map((guest, index) => (
                                <Group key={index} spacing="xs" noWrap>
                                    <TextInput placeholder="الاسم" value={guest.name} sx={{ flex: 2 }}
                                        onChange={(e) => setGuest(index, { name: e.currentTarget.value })} />
                                    <TextInput placeholder="الهاتف (اختياري)" value={guest.phone} sx={{ flex: 1 }} inputMode="tel"
                                        onChange={(e) => setGuest(index, { phone: e.currentTarget.value })} />
                                    <ActionIcon color="red" aria-label="حذف" onClick={() => setForm((f) => ({ ...f, guests: f.guests.filter((_, i) => i !== index) }))}>
                                        <Trash size={16} />
                                    </ActionIcon>
                                </Group>
                            ))}
                        </Stack>
                        <Anchor component="button" type="button" size="sm" mt={6}
                            onClick={() => setForm((f) => ({ ...f, guests: [...f.guests, { name: "", phone: "" }] }))}>
                            + إضافة شخص
                        </Anchor>
                        <Text size="xs" color="gray.6">الهاتف لكم وحدكم — لمشاركة الرابط عبر واتساب. لا يظهر في صفحة الدفع.</Text>
                    </Box>
                    <Checkbox label="رابطٌ عام مفتوح لأي داعم" description="يُشارك في المجموعات: كل من يفتحه يدفع باسمه"
                        checked={form.publicLink} onChange={(e) => { const { checked } = e.currentTarget; setForm((f) => ({ ...f, publicLink: checked })); }} />
                </Stack>
            </Modal>

            <Modal
                title="إلغاء المطالبة" size="md" opened={Boolean(confirm)} onClose={() => setConfirm(null)}
                footer={
                    <Box py={16} px={20} bg="slate.0">
                        <Group position="right" spacing="xs">
                            <Button variant="outline" bg="white" onClick={() => setConfirm(null)}>تراجع</Button>
                            <Button color="red" onClick={onCancel}>إلغاء المطالبة</Button>
                        </Group>
                    </Box>
                }
            >
                <Text p={20} size="sm">
                    تُعطَّل روابط «{confirm?.title}» كلها فلا يُدفع بها، وما دُفع منها يبقى في السجلّ. لا تراجع عن الإلغاء.
                </Text>
            </Modal>
        </Box>
    );
}
