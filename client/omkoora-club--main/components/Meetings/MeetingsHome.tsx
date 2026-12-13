import {
    Alert, Badge, Box, Button, Center, Container, Group, Loader, Paper, Select, SimpleGrid, Stack, Tabs, Text, TextInput,
    Title,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useDebouncedValue } from "@mantine/hooks";
import { useRouter } from "next/router";
import React, { useMemo, useState } from "react";
import { Calendar, CalendarEvent, CalendarPlus, Clock, FileText, Lock, MapPin, Plus, Search, Settings, Video } from "tabler-icons-react";
import { useMeetingDashboard, useMeetingsList, useMeetingTypes, useMyMeetingInvitations } from "../../graphql";
import {
    formatMeetingDay, fromDateString, isMeetingTab, MeetingTab, placeOf, TABS, timeRange, toDateString,
} from "../../lib/helpers/meetings";
import { waitingDecisionsText } from "../../lib/helpers/decisions";
import { waitingMinutesText } from "../../lib/helpers/minutes";
import { KpiCard } from "./KpiCard";
import { MeetingCard } from "./MeetingCard";
import { MeetingFormModal } from "./MeetingFormModal";
import { MeetingTypesModal } from "./MeetingTypesModal";
import { SearchElsewhere } from "./SearchElsewhere";
import { SectionNav } from "./SectionNav";
import { StatStrip } from "./StatStrip";

// الاجتماعات (وثيقة العميل 2026-12-10، الأقسام 2–5 و12): لوحة المؤشرات، والاجتماع القادم،
// والقائمة بالبحث والتصفية، ودعواتي، ومؤشرات المحاضر والقرارات بروابطها. الملف نفسه في لوحتي النادي والفريق: الخادم يقول ما يحقّ لكلٍّ منهما.

type Kpi = { key: string; label: string; value: number; color: string; tab: MeetingTab };

export const MeetingsHome = () => {
    const router = useRouter();
    const queryTab = router.query.tab;
    const [search, setSearch] = useState("");
    const [debounced] = useDebouncedValue(search, 300);
    const [idType, setIdType] = useState<string | null>(null);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [creating, setCreating] = useState(false);
    const [managingTypes, setManagingTypes] = useState(false);

    const { data: dashData, loading: dashLoading } = useMeetingDashboard();
    const dash = dashData?.meetingDashboard;
    const canView = Boolean(dash?.canView);
    const tab: MeetingTab = !canView ? "invitations" : (isMeetingTab(queryTab) ? queryTab : "upcoming");
    const onInvitations = tab === "invitations";

    const filter = useMemo(() => ({
        tab: onInvitations ? "all" : tab, search: debounced.trim() || null, idType, from: from || null, to: to || null,
    }), [tab, onInvitations, debounced, idType, from, to]);
    const { data: listData, loading: listLoading } = useMeetingsList(filter, !canView || onInvitations);
    const { data: invData, loading: invLoading } = useMyMeetingInvitations(false, !dash || !onInvitations);
    const { data: typesData } = useMeetingTypes(!canView);

    const setTab = (value: string | null) => {
        const { tab: _drop, ...rest } = router.query;
        router.push({ query: value && value !== "upcoming" ? { ...rest, tab: value } : rest }, undefined, { shallow: true });
    };

    const open = (id: string) => router.push(`/meetings/${id}`);

    if (dashLoading && !dash) return <Center h={300}><Loader /></Center>;

    if (dash && !canView && !dash.pendingInvitations && !(invData?.myMeetingInvitations || []).length && !dash.canCreate && !dash.minutesMine && !dash.decisions?.assigned && !invLoading) {
        return (
            <Container size="xl">
                <Stack justify="center" align="center" h="calc(100vh - 200px)">
                    <Lock color="#ADB5BD" size={100} strokeWidth={1.5} />
                    <Title size="h5" color="#ADB5BD">ليس لديك الاذن بإكتشاف محتوى الصفحة</Title>
                </Stack>
            </Container>
        );
    }

    const kpis: Kpi[] = canView ? [
        { key: "upcoming", label: "اجتماعات قادمة", value: dash?.upcoming || 0, color: "blue", tab: "upcoming" },
        { key: "held", label: "منعقدة", value: dash?.held || 0, color: "teal", tab: "held" },
        { key: "cancelled", label: "ملغاة", value: dash?.cancelled || 0, color: "red", tab: "cancelled" },
        { key: "total", label: "إجمالي الاجتماعات", value: dash?.total || 0, color: "indigo", tab: "all" },
        { key: "invitations", label: "دعوات بانتظار ردّك", value: dash?.pendingInvitations || 0, color: "grape", tab: "invitations" },
    ] : [
        { key: "invitations", label: "دعوات بانتظار ردّك", value: dash?.pendingInvitations || 0, color: "grape", tab: "invitations" },
    ];

    const next = dash?.nextMeeting;
    const items: any[] = onInvitations ? (invData?.myMeetingInvitations || []) : (listData?.meetings?.items || []);
    const loading = onInvitations ? invLoading && !invData : listLoading && !listData;
    const types = (typesData?.meetingTypes || []).map((type: any) => ({ value: type.id, label: type.name }));
    const filtered = Boolean(debounced.trim() || idType || from || to);

    return (
        <Box py="xl" sx={{ backgroundColor: "#F9FAFB", minHeight: "calc(100vh - 64px)" }}>
            <Container size="xl">
                <Group position="apart" mb="lg" align="flex-end">
                    <Box>
                        <Title order={2} color="#1E3A8A" weight={700}>الاجتماعات</Title>
                        <Text color="gray.6">الاجتماعات ومحاضرها، وما صدر عنها من قرارات</Text>
                    </Box>
                    <Group spacing="xs">
                        {dash?.canManageTypes ? (
                            <Button variant="default" leftIcon={<Settings size={16} />} onClick={() => setManagingTypes(true)}>أنواع الاجتماعات</Button>
                        ) : null}
                        {dash?.canCreate ? (
                            <Button leftIcon={<CalendarPlus size={18} />} onClick={() => setCreating(true)}>اجتماع جديد</Button>
                        ) : null}
                    </Group>
                </Group>

                <SectionNav active="meetings" dash={dash} />

                {dash?.minutesMine || dash?.decisions?.mine ? (
                    <Alert mb="lg" color="blue" icon={<FileText size={18} />}>
                        <Stack spacing={6}>
                            {dash.minutesMine ? (
                                <Group position="apart" spacing="sm">
                                    <Text size="sm">{waitingMinutesText(dash.minutesMine)}: كتابة أو مراجعة أو اعتماد أو توقيع.</Text>
                                    <Button size="xs" variant="light" onClick={() => router.push("/meetings/minutes?tab=mine")}>عرض المحاضر</Button>
                                </Group>
                            ) : null}
                            {dash.decisions?.mine ? (
                                <Group position="apart" spacing="sm">
                                    <Text size="sm">{waitingDecisionsText(dash.decisions.mine)}: تنفيذ أو اعتماد إغلاق.</Text>
                                    <Button size="xs" variant="light" onClick={() => router.push("/meetings/decisions?tab=mine")}>عرض القرارات</Button>
                                </Group>
                            ) : null}
                        </Stack>
                    </Alert>
                ) : null}

                <SimpleGrid cols={kpis.length > 1 ? 5 : 1} mb="lg" spacing="sm" breakpoints={[{ maxWidth: "md", cols: Math.min(3, kpis.length), spacing: "xs" }]}>
                    {kpis.map((kpi) => <KpiCard key={kpi.key} label={kpi.label} value={kpi.value} color={kpi.color} active={tab === kpi.tab} onClick={() => setTab(kpi.tab)} />)}
                </SimpleGrid>

                {canView ? (
                    <SimpleGrid cols={2} mb="lg" spacing="sm" breakpoints={[{ maxWidth: "md", cols: 1 }]}>
                        <StatStrip title="المحاضر" stats={[
                            { label: "قيد الإعداد", value: dash?.minutesDraft || 0, path: "/meetings/minutes?tab=draft" },
                            { label: "بانتظار الاعتماد", value: dash?.minutesPending || 0, path: "/meetings/minutes?tab=pending", color: "orange" },
                            { label: "معتمدة", value: dash?.minutesApproved || 0, path: "/meetings/minutes?tab=approved", color: "teal" },
                        ]} />
                        <StatStrip title="القرارات" stats={[
                            { label: "الإجمالي", value: dash?.decisions?.total || 0, path: "/meetings/decisions?tab=all" },
                            { label: "قيد التنفيذ", value: dash?.decisions?.inProgress || 0, path: "/meetings/decisions?tab=in_progress", color: "yellow" },
                            { label: "مكتملة", value: dash?.decisions?.completed || 0, path: "/meetings/decisions?tab=completed", color: "teal" },
                            { label: "متأخرة", value: dash?.decisions?.late || 0, path: "/meetings/decisions?tab=late", color: "red" },
                        ]} />
                    </SimpleGrid>
                ) : null}

                {canView && next ? (
                    <Paper withBorder radius="md" p="md" mb="lg" sx={{ background: "linear-gradient(90deg, #EFF6FF 0%, #FFFFFF 100%)", borderColor: "#BFDBFE" }}>
                        <Group position="apart" spacing="sm">
                            <Box sx={{ minWidth: 0 }}>
                                <Text size="xs" color="blue" weight={700}>الاجتماع القادم</Text>
                                <Text weight={700} size="lg" color="#1E3A8A" lineClamp={1}>{next.subject}</Text>
                                <Group spacing="md" mt={4}>
                                    <Group spacing={4}><CalendarEvent size={16} color="#6B7280" /><Text size="sm" color="dimmed">{formatMeetingDay(next)}</Text></Group>
                                    <Group spacing={4}><Clock size={16} color="#6B7280" /><Text size="sm" color="dimmed">{timeRange(next.start_time, next.end_time)}</Text></Group>
                                    {placeOf(next) ? <Group spacing={4}>{next.mode === "remote" ? <Video size={16} color="#6B7280" /> : <MapPin size={16} color="#6B7280" />}<Text size="sm" color="dimmed">{placeOf(next)}</Text></Group> : null}
                                </Group>
                            </Box>
                            <Button variant="light" onClick={() => open(next.id)}>عرض الاجتماع</Button>
                        </Group>
                    </Paper>
                ) : null}

                <Paper shadow="sm" radius="md" p="md" withBorder>
                    <Tabs value={tab} onTabChange={setTab}>
                        <Tabs.List mb="md" sx={{ flexWrap: "nowrap", overflowX: "auto", overflowY: "hidden", scrollbarWidth: "none", "& > button[data-active]": { boxShadow: "inset 0 -3px 0 #2563EB", color: "#1E40AF", fontWeight: 700 } }}>
                            {TABS.filter((t) => canView || t.value === "invitations").map((t) => (
                                <Tabs.Tab
                                    key={t.value}
                                    value={t.value}
                                    rightSection={t.value === "invitations" && dash?.pendingInvitations
                                        ? <Badge color="grape" variant="filled" size="sm">{dash.pendingInvitations}</Badge> : null}
                                >
                                    {t.label}
                                </Tabs.Tab>
                            ))}
                        </Tabs.List>
                    </Tabs>

                    {!onInvitations ? (
                        <Group spacing="sm" mb="md" align="flex-end">
                            <TextInput
                                sx={{ flex: 2, minWidth: 220 }}
                                icon={<Search size={16} color="#ADB5BD" />}
                                placeholder="بحث: رقم الاجتماع، العنوان، الرئيس، المقرر، المدعوّون"
                                aria-label="بحث في الاجتماعات"
                                value={search}
                                onChange={(event) => setSearch(event.currentTarget.value)}
                            />
                            <Select sx={{ flex: 1, minWidth: 160 }} placeholder="كل الأنواع" aria-label="نوع الاجتماع" clearable data={types} value={idType} onChange={setIdType} withinPortal />
                            <DateInput sx={{ flex: 1, minWidth: 140 }} placeholder="من تاريخ" aria-label="من تاريخ" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />}
                                value={fromDateString(from)} onChange={(date) => setFrom(toDateString(date))} popoverProps={{ withinPortal: true }} />
                            <DateInput sx={{ flex: 1, minWidth: 140 }} placeholder="إلى تاريخ" aria-label="إلى تاريخ" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />}
                                value={fromDateString(to)} onChange={(date) => setTo(toDateString(date))} popoverProps={{ withinPortal: true }} />
                        </Group>
                    ) : null}

                    {!onInvitations && debounced.trim() ? <SearchElsewhere search={debounced.trim()} /> : null}

                    {loading ? (
                        <Center h={160}><Loader size="sm" /></Center>
                    ) : items.length ? (
                        <SimpleGrid cols={2} spacing="md" breakpoints={[{ maxWidth: "md", cols: 1 }]}>
                            {items.map((meeting) => <MeetingCard key={meeting.id} meeting={meeting} onOpen={open} invitation={onInvitations} />)}
                        </SimpleGrid>
                    ) : (
                        <Stack align="center" spacing={6} py="xl">
                            <CalendarEvent size={48} color="#CED4DA" strokeWidth={1.5} />
                            <Text color="dimmed">
                                {onInvitations ? "لا دعوات لك بعد" : filtered ? "لا اجتماعات تطابق البحث" : tab === "upcoming" ? "لا اجتماعات قادمة" : "لا اجتماعات"}
                            </Text>
                            {!onInvitations && !filtered && dash?.canCreate ? (
                                <Button variant="light" size="xs" leftIcon={<Plus size={14} />} onClick={() => setCreating(true)}>اجتماع جديد</Button>
                            ) : null}
                        </Stack>
                    )}
                    {!onInvitations && (listData?.meetings?.total || 0) > items.length ? (
                        <Text size="xs" color="dimmed" mt="sm">تظهر أول {items.length} من {listData.meetings.total} — ضيّق البحث لترى البقية.</Text>
                    ) : null}
                </Paper>
            </Container>

            <MeetingFormModal opened={creating} onClose={() => setCreating(false)} onSaved={open} />
            {dash?.canManageTypes ? <MeetingTypesModal opened={managingTypes} onClose={() => setManagingTypes(false)} /> : null}
        </Box>
    );
};

export default MeetingsHome;
