import { Badge, Box, Button, Center, Container, Group, Loader, Paper, ScrollArea, Select, SimpleGrid, Stack, Table, Tabs, Text, TextInput, Title, UnstyledButton } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useDebouncedValue, useMediaQuery } from "@mantine/hooks";
import { useRouter } from "next/router";
import React, { useMemo, useState } from "react";
import { Adjustments, Calendar, ChevronLeft, Gavel, Plus, Search } from "tabler-icons-react";
import { useMeetingDashboard, useMeetingDecisions, useMeetingTypes } from "../../graphql";
import { fromDateString, normalizeArabic, toDateString } from "../../lib/helpers/meetings";
import { ACTION_LABELS, DECISION_TABS, DecisionTab, isDecisionTab, KIND_OPTIONS, PRIORITY_OPTIONS, statusColor } from "../../lib/helpers/decisions";
import { DecisionBadges, DecisionProgress, DecisionReference, DecisionStatus, DueDate } from "./DecisionBits";
import { KpiCard } from "./KpiCard";
import { PickMeetingModal } from "./PickMeetingModal";
import { SectionNav } from "./SectionNav";

// متابعة القرارات (وثيقة العميل، الأقسام 3 و9 و12): ما أُسند إلى المستخدم، وقرارات الاجتماعات
// التي يراها — بالبحث والتصفية. جدولٌ على الحاسوب وبطاقاتٌ على الهاتف. الملف نفسه في اللوحتين.

const DecisionRow = ({ decision, onOpen }: { decision: any; onOpen: () => void }) => (
    <tr onClick={onOpen} style={{ cursor: "pointer" }}>
        <td>
            <UnstyledButton aria-label={`فتح ${decision.reference}`} onClick={(event) => { event.stopPropagation(); onOpen(); }}><DecisionReference reference={decision.reference} /></UnstyledButton>
            {decision.kind === "recommendation" ? <Text size="xs" color="dimmed">{decision.kindLabel}</Text> : null}
        </td>
        <td style={{ minWidth: 220, maxWidth: 340 }}>
            <Text size="sm" lineClamp={2}>{decision.text}</Text>
            {decision.pendingAction ? <Text size="xs" color="blue" weight={600}>{ACTION_LABELS[decision.pendingAction]}</Text> : null}
        </td>
        <td style={{ minWidth: 150 }}><Text size="sm" lineClamp={2}>{decision.meetingTitle}</Text><Text size="xs" color="dimmed">{decision.meetingDate}</Text></td>
        <td style={{ minWidth: 120 }}><Text size="sm">{decision.responsible?.name || "لم يُسند"}</Text></td>
        <td><Text size="sm" sx={{ whiteSpace: "nowrap" }}>{decision.assignedAt?.slice(0, 10) || "—"}</Text></td>
        <td style={{ minWidth: 110 }}><DueDate decision={decision} /></td>
        <td><DecisionStatus decision={decision} /></td>
        <td><DecisionProgress value={decision.progress} /></td>
        <td><Text size="sm" sx={{ whiteSpace: "nowrap" }}>{decision.lastActivityAt?.slice(0, 10) || "—"}</Text></td>
        <td><ChevronLeft size={16} color="#ADB5BD" /></td>
    </tr>
);

const DecisionCard = ({ decision, onOpen }: { decision: any; onOpen: () => void }) => (
    <UnstyledButton onClick={onOpen} aria-label={`فتح ${decision.reference}`}>
        <Paper withBorder radius="md" p="md" sx={(theme) => ({ borderInlineStart: `4px solid ${theme.colors[statusColor(decision)]?.[6] || theme.colors.gray[5]}` })}>
            <DecisionBadges decision={decision} />
            <Text weight={600} mt={6} lineClamp={3}>{decision.text}</Text>
            {decision.pendingAction ? <Text size="xs" color="blue" weight={600} mt={4}>{ACTION_LABELS[decision.pendingAction]}</Text> : null}
            <Stack spacing={2} mt={6}>
                <Text size="sm" color="dimmed">{decision.meetingTitle} · <bdi>{decision.meetingDate}</bdi></Text>
                <Text size="sm" color="dimmed">المسؤول: {decision.responsible?.name || "لم يُسند"}</Text>
                <Text size="sm" color="dimmed" component="div">الاستحقاق: <DueDate decision={decision} /></Text>
            </Stack>
            {decision.progress !== null && decision.progress !== undefined ? <Box mt={8}><DecisionProgress value={decision.progress} /></Box> : null}
        </Paper>
    </UnstyledButton>
);

export const DecisionsHome = () => {
    const router = useRouter();
    const compact = useMediaQuery("(max-width: 62em)");
    const [search, setSearch] = useState<string | null>(null);
    const typed = search ?? (typeof router.query.search === "string" ? router.query.search : "");
    const [debounced] = useDebouncedValue(typed, 300);
    const [idType, setIdType] = useState<string | null>(null);
    const [kind, setKind] = useState<string | null>(null);
    const [priority, setPriority] = useState<string | null>(null);
    const [responsible, setResponsible] = useState<string | null>(null);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [showFilters, setShowFilters] = useState(false);
    const [picking, setPicking] = useState(false);
    const { data: dashData, loading: dashLoading } = useMeetingDashboard();
    const dash = dashData?.meetingDashboard;
    const counts = dash?.decisions || {};
    const { data: typesData } = useMeetingTypes(false);

    // بلا اختيار: ما ينتظره إن وُجد، وإلا كل القرارات. والبحث الآتي من غير صفحة في الكل.
    const tab: DecisionTab = isDecisionTab(router.query.tab) ? router.query.tab : counts.mine && !typed ? "mine" : "all";
    const filter = useMemo(() => ({
        tab, search: debounced.trim() || null, idType, kind, priority, responsible, from: from || null, to: to || null,
    }), [tab, debounced, idType, kind, priority, responsible, from, to]);
    const { data, loading } = useMeetingDecisions(filter);
    const list = data?.meetingDecisions;
    const items: any[] = list?.items || [];
    const chosen = [idType, kind, priority, responsible, from, to].filter(Boolean).length;
    const filtered = Boolean(debounced.trim() || chosen);

    const setTab = (value: string | null) => router.push({ query: value ? { tab: value } : {} }, undefined, { shallow: true });
    const open = (id: string) => router.push(`/meetings/decisions/${id}`);

    if (dashLoading && !dash) return <Center h={300}><Loader /></Center>;

    const kpis: { label: string; value: number; color: string; tab: DecisionTab }[] = [
        { label: "تنتظر إجراءك", value: counts.mine || 0, color: "blue", tab: "mine" },
        { label: "إجمالي القرارات", value: counts.total || 0, color: "indigo", tab: "all" },
        { label: "قيد التنفيذ", value: counts.inProgress || 0, color: "yellow", tab: "in_progress" },
        { label: "مكتملة", value: counts.completed || 0, color: "teal", tab: "completed" },
        { label: "متأخرة", value: counts.late || 0, color: "red", tab: "late" },
    ];
    // «لم يُعتمد محضرها» لمن يرى اجتماعات صاحبه؛ ومن كُلّف فقط لا مسودات له.
    const tabs = DECISION_TABS.filter((t) => t.value !== "pending" || dash?.canView);

    return (
        <Box py="xl" sx={{ backgroundColor: "#F9FAFB", minHeight: "calc(100vh - 64px)" }}>
            <Container size="xl">
                <Group position="apart" mb="md" align="flex-end">
                    <Box>
                        <Title order={2} color="#1E3A8A" weight={700}>القرارات والتوصيات</Title>
                        <Text color="gray.6">متابعة تنفيذ ما صدر عن الاجتماعات</Text>
                    </Box>
                    {dash?.canWrite ? <Button leftIcon={<Plus size={18} />} onClick={() => setPicking(true)}>إضافة قرار</Button> : null}
                </Group>
                <SectionNav active="decisions" dash={dash} />

                <SimpleGrid cols={5} mb="lg" spacing="sm" breakpoints={[{ maxWidth: "md", cols: 3, spacing: "xs" }, { maxWidth: "xs", cols: 2, spacing: "xs" }]}>
                    {kpis.map((kpi) => <KpiCard key={kpi.tab} label={kpi.label} value={kpi.value} color={kpi.color} active={tab === kpi.tab} onClick={() => setTab(kpi.tab)} />)}
                </SimpleGrid>

                <Paper shadow="sm" radius="md" p="md" withBorder>
                    <Tabs value={tab} onTabChange={setTab}>
                        <Tabs.List mb="md" sx={{ flexWrap: "nowrap", overflowX: "auto", overflowY: "hidden", scrollbarWidth: "none", "& > button[data-active]": { boxShadow: "inset 0 -3px 0 #2563EB", color: "#1E40AF", fontWeight: 700 } }}>
                            {tabs.map((t) => <Tabs.Tab key={t.value} value={t.value}>{t.label}</Tabs.Tab>)}
                        </Tabs.List>
                    </Tabs>
                    <Group spacing="sm" mb="md" align="flex-end">
                        <TextInput sx={{ flex: "2 1 240px" }} icon={<Search size={16} color="#ADB5BD" />} aria-label="بحث في القرارات"
                            placeholder="بحث: رقم القرار أو المحضر أو الاجتماع، النص، الأسماء" value={typed} onChange={(event) => setSearch(event.currentTarget.value)} />
                        {compact ? (
                            <Button variant="default" leftIcon={<Adjustments size={16} />} rightIcon={chosen ? <Badge size="sm" variant="filled">{chosen}</Badge> : undefined}
                                aria-expanded={showFilters} onClick={() => setShowFilters((value) => !value)}>تصفية</Button>
                        ) : null}
                        {!compact || showFilters ? (
                        <>
                        <Select sx={{ flex: "1 1 170px" }} placeholder="كل المسؤولين" aria-label="المسؤول" searchable clearable withinPortal nothingFound="لا نتائج"
                            data={(list?.responsibles || []).map((r: any) => ({ value: r.key, label: r.name }))} filter={(value, item) => normalizeArabic(item.label).includes(normalizeArabic(value))}
                            value={responsible} onChange={setResponsible} />
                        <Select sx={{ flex: "1 1 150px" }} placeholder="كل الأنواع" aria-label="نوع الاجتماع" clearable withinPortal data={(typesData?.meetingTypes || []).map((t: any) => ({ value: t.id, label: t.name }))} value={idType} onChange={setIdType} />
                        <Select sx={{ flex: "1 1 120px" }} placeholder="قرار أو توصية" aria-label="قرار أو توصية" clearable withinPortal data={KIND_OPTIONS} value={kind} onChange={setKind} />
                        <Select sx={{ flex: "1 1 120px" }} placeholder="كل الأولويات" aria-label="الأولوية" clearable withinPortal data={PRIORITY_OPTIONS} value={priority} onChange={setPriority} />
                        <DateInput sx={{ flex: "1 1 130px" }} placeholder="اجتماعات من" aria-label="اجتماعات من تاريخ" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />} value={fromDateString(from)} onChange={(date) => setFrom(toDateString(date))} popoverProps={{ withinPortal: true }} />
                        <DateInput sx={{ flex: "1 1 130px" }} placeholder="إلى" aria-label="اجتماعات إلى تاريخ" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />} value={fromDateString(to)} onChange={(date) => setTo(toDateString(date))} popoverProps={{ withinPortal: true }} />
                        </>
                        ) : null}
                    </Group>

                    {loading && !data ? <Center h={160}><Loader size="sm" /></Center> : items.length ? (
                        compact ? (
                            <Stack spacing="sm">{items.map((decision) => <DecisionCard key={decision.id} decision={decision} onOpen={() => open(decision.id)} />)}</Stack>
                        ) : (
                            <ScrollArea>
                                <Table highlightOnHover verticalSpacing="sm" sx={{ "& th, & td": { textAlign: "right !important" as any, verticalAlign: "top" } }}>
                                    <thead><tr>{["رقم القرار", "نص القرار", "الاجتماع", "المسؤول", "التكليف", "الاستحقاق", "الحالة", "الإنجاز", "آخر تحديث", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                                    <tbody>{items.map((decision) => <DecisionRow key={decision.id} decision={decision} onOpen={() => open(decision.id)} />)}</tbody>
                                </Table>
                            </ScrollArea>
                        )
                    ) : (
                        <Stack align="center" spacing={6} py="xl">
                            <Gavel size={48} color="#CED4DA" strokeWidth={1.5} />
                            <Text color="dimmed" align="center">
                                {filtered ? "لا قرارات تطابق البحث" : tab === "mine" ? "لا قرارات تنتظر إجراءً منك" : tab === "all" ? "لا قرارات بعد. تُسجَّل للاجتماع بعد تسجيل حضوره، وتُتابَع هنا." : "لا قرارات هنا"}
                            </Text>
                        </Stack>
                    )}
                    {(list?.total || 0) > items.length ? <Text size="xs" color="dimmed" mt="sm">تظهر أول {items.length} من {list.total} — ضيّق البحث لترى البقية.</Text> : null}
                </Paper>
            </Container>
            <PickMeetingModal purpose="decisions" opened={picking} onClose={() => setPicking(false)} />
        </Box>
    );
};

export default DecisionsHome;
