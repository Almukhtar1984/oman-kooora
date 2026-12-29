import {
    Alert, Badge, Box, Button, Chip, Container, Group, Pagination, Paper, ScrollArea,
    Select, Stack, Table, Text, TextInput, Title, Tooltip, UnstyledButton,
} from "@mantine/core";
import { ArrowDown, ArrowUp, ArrowsSort, Check, Download, FileSpreadsheet, InfoCircle, Search, X } from "tabler-icons-react";
import Head from "next/head";
import { Notyf } from "notyf";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import dayjs from "dayjs";

import { useAddClubPeopleToAssembly, useClubMembership, useClubMembershipExport, useOpenTransferMembership } from "../graphql";
import useStore from "../store/useStore";
import DataState from "../components/Loading/DataState";
import Modal from "../components/Modal/Modal";
import { UploadAssemblyBySheetModal } from "../components/Modal/UploadAssemblyBySheetModal";
import { TransferGap } from "../components/Membership/TransferGap";
import { FormerMembers } from "../components/Membership/FormerMembers";
import { NextNumber } from "../components/Membership/NextNumber";
import { unifiedRow, writeExcel } from "../lib/helpers/export";
import {
    defaultDirection, DIRECTION_LABELS, MEMBER_SORTS, MemberSort, SortDirection, SUBSCRIPTION_LABELS, SubscriptionState,
} from "../lib/helpers/memberList";

// العضوية: كل أعضاء النادي في قائمة واحدة.
//
// صفحة الأعضاء كانت تقرأ سجل الجمعية وحده، فنادٍ فيه مئات اللاعبين يقرأ
// «لا يوجد بيانات» ويظن أن المنصة فقدتهم. وهنا تُقرأ السجلات الأربعة معاً،
// والشخص الواحد صفّ واحد يحمل تصنيفاته — «بس ما يكون متكرر».
//
// والترتيب برقم العضوية والاسم وتاريخ الانتساب، والتصفية بالحالة، واستيراد Excel
// وتصديره: وثيقة العميل 2026-12-13، وقال في تسجيله إنها لهذه الصفحة.

const PAGE_SIZE = 25;

const STATUS_LABEL: Record<string, string> = {
    accepted: "معتمد",
    waiting: "قيد الانتظار",
    rejected: "مرفوض",
    suspended: "موقوف",
};

const STATUS_COLOR: Record<string, string> = {
    accepted: "teal",
    waiting: "yellow",
    rejected: "red",
    suspended: "gray",
};

const SUBSCRIPTION_COLOR: Record<string, string> = { active: "teal", expired: "orange", none: "gray" };

type HeaderProps = {
    label: string;
    column: MemberSort;
    sort: MemberSort;
    direction: SortDirection;
    onSort: (column: MemberSort) => void;
};

/** عنوان عمودٍ يُرتَّب بالضغط عليه، ويُعكس بالضغط ثانية. */
const SortableHeader = ({ label, column, sort, direction, onSort }: HeaderProps) => {
    const active = sort === column;
    const Icon = !active ? ArrowsSort : direction === "asc" ? ArrowUp : ArrowDown;
    return (
        <th style={{ textAlign: "right" }} aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}>
            <UnstyledButton onClick={() => onSort(column)} sx={{ display: "inline-flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>
                <Text size="sm" weight={700} color={active ? "blue.7" : "gray.7"}>{label}</Text>
                <Icon size={14} color={active ? "#1971c2" : "#adb5bd"} aria-hidden />
            </UnstyledButton>
        </th>
    );
};

export default function Membership() {
    const userData = useStore((state: any) => state.userData);
    const management = userData?.person?.clubManagement;
    const idClub = management?.club?.id;
    const canAdd = management?.role === "1" || (userData?.permission?.assembly || "").split(",").includes("2");

    const [kind, setKind] = useState<string | null>(null);
    const [status, setStatus] = useState("all");
    const [subscription, setSubscription] = useState("all");
    const [search, setSearch] = useState("");
    const [sort, setSort] = useState<MemberSort>("number");
    const [direction, setDirection] = useState<SortDirection>("asc");
    const [page, setPage] = useState(1);
    const [openImport, setOpenImport] = useState(false);
    const [openAddPeople, setOpenAddPeople] = useState(false);
    const [exporting, setExporting] = useState(false);
    // «السابقون»: من انتقل من النادي انتقالاً دائماً (2026-12-27) — قائمةٌ مستقلة لا تُعدّ.
    const [former, setFormer] = useState(false);
    const [openingId, setOpeningId] = useState<string | null>(null);
    const [openMembership] = useOpenTransferMembership();

    const [getMembership, { data, previousData, loading, error }] = useClubMembership();
    const [getExport] = useClubMembershipExport();
    const [addClubPeople, { loading: adding }] = useAddClubPeopleToAssembly();

    const filters = useMemo(() => ({
        kind,
        status: status === "all" ? null : status,
        subscription: subscription === "all" ? null : subscription,
        search: search.trim() || null,
        sort,
        direction,
    }), [kind, status, subscription, search, sort, direction]);

    const load = useCallback(() => getMembership({
        variables: { ...filters, page, limit: PAGE_SIZE },
        fetchPolicy: "cache-and-network",
    }), [filters, page, getMembership]);

    useEffect(() => {
        const timer = setTimeout(load, search ? 350 : 0);        // الكتابة في البحث لا ترسل طلباً لكل حرف
        return () => clearTimeout(timer);
    }, [load, search]);

    // أي تغيير في المرشّحات أو الترتيب يعيدنا للصفحة الأولى، وإلا بقينا في صفحة لم تعد موجودة.
    useEffect(() => { setPage(1); }, [filters]);

    const membership = (data || previousData)?.clubMembership;
    const rows = membership?.rows || [];
    const counts = membership?.counts || [];
    const total = membership?.total || 0;
    const unregistered = membership?.unregistered || 0;
    const withoutCard = membership?.unregisteredWithoutCard || 0;
    const pages = Math.max(Math.ceil(total / PAGE_SIZE), 1);

    const onSort = (column: MemberSort) => {
        if (column === sort) {
            setDirection(direction === "asc" ? "desc" : "asc");
        } else {
            setSort(column);
            setDirection(defaultDirection(column));
        }
    };

    const notify = (type: "success" | "error", message: string) =>
        new Notyf({ position: { x: "right", y: "bottom" }, duration: 6000 })[type](message);

    const onExport = async () => {
        setExporting(true);
        try {
            const result = await getExport({ variables: filters });
            if (result.error) throw result.error;
            const people = result.data?.clubMembershipExport || [];
            if (!people.length) return notify("error", "لا أعضاء في هذه القائمة لتصديرهم");
            writeExcel(people.map(unifiedRow), `أعضاء_النادي_${dayjs().format("YYYY-MM-DD")}`);
        } catch {
            notify("error", "تعذّر تصدير القائمة — حاول مرة أخرى");
        } finally {
            setExporting(false);
        }
    };

    // «فتح طلب عضوية» لمن انتقل إلى النادي انتقالاً دائماً ولم تُفتح عضويته.
    const onOpenMembership = async (idTransfer?: string | null) => {
        if (!idTransfer) return;
        setOpeningId(idTransfer);
        try {
            const { data: result } = await openMembership({ variables: { id_transfer: idTransfer } });
            notify("success", result?.openTransferMembership?.message || "فُتح طلب العضوية");
            load();
        } catch (failure: any) {
            notify("error", failure?.message || "تعذّر فتح طلب العضوية — حاول مرة أخرى");
        } finally {
            setOpeningId(null);
        }
    };

    const onAddPeople = async () => {
        try {
            const { data: result } = await addClubPeople({ variables: { idClub } });
            notify("success", `أُضيف ${result?.addClubPeopleToAssembly?.added ?? 0} إلى سجلّ العضوية بأرقامهم`);
            setOpenAddPeople(false);
            load();
        } catch {
            notify("error", "تعذّرت إضافتهم — لم يتغيّر شيء، حاول مرة أخرى");
        }
    };

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>العضوية</title></Head>
            <Container size="xl" py="lg">
                <Group position="apart" align="flex-end" mb="md">
                    <Box>
                        <Group spacing={10}>
                            <Title order={3} color="gray.8">العضوية</Title>
                            <Badge color="blue" variant="light" size="lg">{total.toLocaleString("en-US")}</Badge>
                        </Group>
                        <Text size="sm" color="gray.6">
                            أعضاء النادي جميعاً — لاعبون وجهاز فني ومجلس إدارة وأعضاء أساسيون.
                            الشخص الواحد يظهر مرة واحدة بتصنيفاته، فلا يُحسب مرتين.
                        </Text>
                        <NextNumber canRaise={canAdd} />
                    </Box>
                    <Group spacing="sm">
                        <Button variant="outline" leftIcon={<Download size={18} />} onClick={onExport} loading={exporting} disabled={!total}>
                            تصدير إكسل
                        </Button>
                        {canAdd && (
                            <Button leftIcon={<FileSpreadsheet size={18} />} onClick={() => setOpenImport(true)}>
                                استيراد من إكسل
                            </Button>
                        )}
                    </Group>
                </Group>

                {(unregistered > 0 || withoutCard > 0) && (
                    <Alert mb="md" color="blue" variant="light" icon={<InfoCircle />} title="أعضاء في الفرق بلا رقم عضوية">
                        <Group position="apart" spacing="sm">
                            <Box sx={{ flex: 1, minWidth: 240 }}>
                                {unregistered > 0 && (
                                    <Text size="sm">
                                        {unregistered.toLocaleString("en-US")} معتمدون في فرقهم وليسوا في سجلّ عضوية النادي. أضفهم ليأخذ كلٌّ منهم رقمه.
                                    </Text>
                                )}
                                {withoutCard > 0 && (
                                    <Text size="sm">
                                        {withoutCard.toLocaleString("en-US")} بلا رقم مدني — يُكتب رقمهم المدني في بطاقاتهم أولاً، ثم يُضافون.
                                    </Text>
                                )}
                            </Box>
                            {canAdd && unregistered > 0 && (
                                <Button size="xs" onClick={() => setOpenAddPeople(true)}>أضفهم وأعطهم أرقاماً</Button>
                            )}
                        </Group>
                    </Alert>
                )}

                <Group spacing="sm" mb="sm" align="flex-end">
                    <TextInput
                        label="بحث"
                        placeholder="الاسم أو الرقم المدني أو رقم العضوية"
                        icon={<Search size={16} />}
                        value={search}
                        onChange={(e) => setSearch(e.currentTarget.value)}
                        sx={{ flex: 1, minWidth: 240 }}
                    />
                    <Select
                        label="حالة العضوية"
                        value={status}
                        onChange={(value) => setStatus(value || "all")}
                        data={[{ label: "كل الحالات", value: "all" }, ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))]}
                        sx={{ flex: "1 1 130px", maxWidth: 180 }}
                    />
                    <Select
                        label="الاشتراك"
                        value={subscription}
                        onChange={(value) => setSubscription(value || "all")}
                        data={[{ label: "الكل", value: "all" }, ...Object.entries(SUBSCRIPTION_LABELS).map(([value, label]) => ({ value, label }))]}
                        sx={{ flex: "1 1 130px", maxWidth: 180 }}
                    />
                    <Select
                        label="الترتيب حسب"
                        value={sort}
                        onChange={(value) => value && value !== sort && onSort(value as MemberSort)}
                        data={MEMBER_SORTS}
                        sx={{ flex: "1 1 130px", maxWidth: 180 }}
                    />
                    <Tooltip label="اعكس الترتيب">
                        <Button
                            variant="default"
                            onClick={() => setDirection(direction === "asc" ? "desc" : "asc")}
                            leftIcon={direction === "asc" ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
                            aria-label={`اتجاه الترتيب: ${DIRECTION_LABELS[sort][direction]}`}
                        >
                            {DIRECTION_LABELS[sort][direction]}
                        </Button>
                    </Tooltip>
                </Group>

                <Group position="apart" mb="md" spacing="xs">
                <Button.Group>
                    <Button size="xs" variant={former ? "default" : "filled"} onClick={() => setFormer(false)} aria-pressed={!former}>
                        الحاليون
                    </Button>
                    <Button size="xs" variant={former ? "filled" : "default"} onClick={() => setFormer(true)} aria-pressed={former}>
                        السابقون
                    </Button>
                </Button.Group>
                {!former && (
                <Chip.Group
                    value={kind || "all"}
                    onChange={(value: any) => setKind(value === "all" ? null : value)}
                >
                    <Chip value="all" variant="filled">الكل</Chip>
                    {counts.map((count: any) => (
                        <Chip key={count.kind} value={count.kind} variant="filled">
                            {count.label} ({count.count})
                        </Chip>
                    ))}
                </Chip.Group>
                )}
                </Group>

                {former ? <FormerMembers idClub={idClub} search={search} /> : (<>

                {error && !loading && (
                    <Alert mb="md" color="red" variant="light" icon={<X />}>
                        <Group position="apart">
                            <Text size="sm">تعذّر تحميل الأعضاء.</Text>
                            <Button size="xs" color="red" variant="outline" onClick={() => load()}>أعد المحاولة</Button>
                        </Group>
                    </Alert>
                )}

                <Paper radius="md" withBorder p={0} sx={{ overflow: "hidden", opacity: loading && rows.length ? 0.6 : 1 }}>
                    <DataState
                        loading={(loading || !membership) && !rows.length && !error}
                        empty={rows.length === 0}
                        variant="rows"
                        loadingLabel="جارٍ تحميل العضوية"
                        emptyLabel="لا يوجد أعضاء مطابقون"
                    >
                        <ScrollArea type="auto">
                        <Table striped highlightOnHover verticalSpacing="sm" miw={860}>
                            <thead>
                                <tr>
                                    <SortableHeader label="رقم العضوية" column="number" {...{ sort, direction, onSort }} />
                                    <SortableHeader label="الاسم" column="name" {...{ sort, direction, onSort }} />
                                    <th style={{ textAlign: "right" }}>التصنيف</th>
                                    <th style={{ textAlign: "right" }}>الرقم المدني</th>
                                    <th style={{ textAlign: "right" }}>الفريق</th>
                                    <SortableHeader label="تاريخ الانتساب" column="joined" {...{ sort, direction, onSort }} />
                                    <th style={{ textAlign: "right" }}>الاشتراك</th>
                                    <th style={{ textAlign: "right" }}>الحالة</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map((row: any) => (
                                    <tr key={row.id}>
                                        <td>
                                            {row.membership_number
                                                ? <Text size="sm" weight={700} color="gray.8">{row.membership_number}</Text>
                                                : <Text size="xs" color="gray.5">
                                                    {!row.registered ? "ليس في السجلّ" : row.status === "waiting" ? "عند الاعتماد" : "—"}
                                                </Text>}
                                        </td>
                                        <td>
                                            <Text size="sm" weight={600} color="gray.8">{row.full_name || "—"}</Text>
                                            <TransferGap
                                                gap={row.transfer_gap}
                                                canOpen={canAdd}
                                                opening={openingId === row.transfer_in}
                                                onOpen={() => onOpenMembership(row.transfer_in)}
                                            />
                                        </td>
                                        <td><Text size="sm" color="gray.7">{row.label || "—"}</Text></td>
                                        <td><Text size="sm" color="gray.6">{row.card_number || "—"}</Text></td>
                                        <td><Text size="sm" color="gray.6">{row.team_name || "—"}</Text></td>
                                        <td><Text size="sm" color="gray.6" sx={{ whiteSpace: "nowrap" }}>{row.membership_date || "—"}</Text></td>
                                        <td>
                                            {row.subscription
                                                ? <Badge color={SUBSCRIPTION_COLOR[row.subscription]} variant="dot">
                                                    {SUBSCRIPTION_LABELS[row.subscription as SubscriptionState]}
                                                </Badge>
                                                : <Text size="sm" color="gray.5">—</Text>}
                                        </td>
                                        <td>
                                            <Badge color={STATUS_COLOR[row.status] || "gray"} variant="light">
                                                {STATUS_LABEL[row.status] || row.status || "—"}
                                            </Badge>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                        </ScrollArea>
                    </DataState>
                </Paper>

                {pages > 1 && (
                    <Group position="center" mt="md">
                        <Pagination total={pages} value={page} onChange={setPage} />
                    </Group>
                )}
                </>)}

                <Stack spacing={2} mt="sm">
                    <Text size="xs" color="gray.5">
                        مجموع التصنيفات أكبر من عدد الأعضاء عندما يحمل الشخص أكثر من تصنيف — وهو شخص واحد في الحالتين.
                    </Text>
                </Stack>
            </Container>

            <UploadAssemblyBySheetModal title="" opened={openImport} onClose={() => setOpenImport(false)} onImported={load} />

            <Modal
                opened={openAddPeople}
                onClose={() => setOpenAddPeople(false)}
                title="إضافتهم إلى سجلّ العضوية"
                size="md"
                footer={
                    <Box py={16} px={20} bg="slate.0">
                        <Group position="right" spacing="xs">
                            <Button variant="outline" bg="white" rightIcon={<X size={15} />} onClick={() => setOpenAddPeople(false)} disabled={adding}>إلغاء</Button>
                            <Button rightIcon={<Check size={15} />} onClick={onAddPeople} loading={adding}>إضافة {unregistered}</Button>
                        </Group>
                    </Box>
                }
            >
                <Text size="sm" p={20}>
                    يُضاف {unregistered} من المعتمدين في فرق النادي إلى سجلّ العضوية، ويأخذ كلٌّ منهم الرقم التالي.
                    رقم العضوية دائم: لا يتغيّر بعد ذلك ولا يُعطى لغيره.
                </Text>
            </Modal>
        </Box>
    );
}
