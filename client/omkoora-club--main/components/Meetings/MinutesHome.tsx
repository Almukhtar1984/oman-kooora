import { Badge, Box, Button, Center, Container, Group, Loader, Paper, Select, SimpleGrid, Stack, Tabs, Text, TextInput, Title, UnstyledButton } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useDebouncedValue } from "@mantine/hooks";
import { useRouter } from "next/router";
import React, { useMemo, useState } from "react";
import { Calendar, CalendarEvent, Check, FileText, Plus, Search, User } from "tabler-icons-react";
import { useMeetingDashboard, useMeetingMinutesList, useMeetingTypes } from "../../graphql";
import { formatMeetingDay, fromDateString, toDateString } from "../../lib/helpers/meetings";
import { isMinutesTab, MINUTES_COLORS, MINUTES_TABS, MinutesTab, PENDING_LABELS } from "../../lib/helpers/minutes";
import { SUBMISSION_COLORS } from "../../lib/helpers/teamMinutes";
import { KpiCard } from "./KpiCard";
import { PickMeetingModal } from "./PickMeetingModal";
import { SectionNav } from "./SectionNav";

// محاضر الاجتماعات والأرشيف (وثيقة العميل، الأقسام 2 و3 و12 و13): ما ينتظر المستخدم أولاً،
// والبحث برقم المحضر أو الاجتماع أو العنوان أو الأسماء أو النص. الملف نفسه في اللوحتين.

const MinutesCard = ({ row, onOpen }: { row: any; onOpen: (id: string) => void }) => {
    const meeting = row.meeting || {};
    const color = MINUTES_COLORS[row.status] || "gray";
    return (
        <UnstyledButton onClick={() => onOpen(meeting.id)} aria-label={`فتح المحضر ${row.reference}`}>
            <Paper withBorder radius="md" p="md" sx={(theme) => ({
                height: "100%", borderInlineStart: `4px solid ${theme.colors[color]?.[6] || theme.colors.gray[5]}`,
                transition: "box-shadow 150ms ease", "&:hover": { boxShadow: theme.shadows.sm },
            })}>
                <Group spacing={8} mb={6}>
                    <Badge color="indigo" variant="light" radius="sm" sx={{ direction: "ltr", fontFamily: "monospace", letterSpacing: 0.5 }}>{row.reference}</Badge>
                    <Badge color={color} variant="filled" radius="sm">{row.statusLabel}</Badge>
                    {row.version > 1 ? <Badge color="grape" variant="light" radius="sm">النسخة {row.version}</Badge> : null}
                    {row.pendingAction ? <Badge color="blue" variant="light" radius="sm">{PENDING_LABELS[row.pendingAction]}</Badge> : null}
                    {row.clubSubmission ? <Badge color={SUBMISSION_COLORS[row.clubSubmission.status] || "gray"} variant="outline" radius="sm">{row.clubSubmission.statusLabel}</Badge> : null}
                </Group>
                <Text weight={700} color="#1E3A8A" lineClamp={2}>{meeting.subject}</Text>
                <Stack spacing={4} mt={8}>
                    <Group spacing={6} noWrap><CalendarEvent size={15} color="#6B7280" /><Text size="sm" color="dimmed" lineClamp={1}>{[formatMeetingDay(meeting), meeting.meetingType?.name].filter(Boolean).join(" · ")}</Text></Group>
                    {meeting.chairName ? <Group spacing={6} noWrap><User size={15} color="#6B7280" /><Text size="sm" color="dimmed" lineClamp={1}>الرئيس: {meeting.chairName}</Text></Group> : null}
                    {row.status === "approved" && row.approverName ? <Group spacing={6} noWrap><Check size={15} color="#0CA678" /><Text size="sm" color="dimmed" lineClamp={1}>اعتمده {row.approverName} · {row.approvedAt}</Text></Group> : null}
                </Stack>
            </Paper>
        </UnstyledButton>
    );
};

export const MinutesHome = () => {
    const router = useRouter();
    // ?search= من «ويطابق البحث أيضاً» في قائمة الاجتماعات.
    const [typed, setSearch] = useState<string | null>(null);
    const search = typed ?? (typeof router.query.search === "string" ? router.query.search : "");
    const [debounced] = useDebouncedValue(search, 300);
    const [idType, setIdType] = useState<string | null>(null);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [picking, setPicking] = useState(false);
    const { data: dashData, loading: dashLoading } = useMeetingDashboard();
    const dash = dashData?.meetingDashboard;
    const { data: typesData } = useMeetingTypes(false);

    // بلا اختيار: ما ينتظره إن وُجد، وإلا كل المحاضر.
    const tab: MinutesTab = isMinutesTab(router.query.tab) ? router.query.tab : dash?.minutesMine ? "mine" : "all";
    const filter = useMemo(() => ({ tab, search: debounced.trim() || null, idType, from: from || null, to: to || null }), [tab, debounced, idType, from, to]);
    const { data, loading } = useMeetingMinutesList(filter);
    const items: any[] = data?.meetingMinutesList?.items || [];
    const total = data?.meetingMinutesList?.total || 0;
    const types = (typesData?.meetingTypes || []).map((type: any) => ({ value: type.id, label: type.name }));
    const filtered = Boolean(debounced.trim() || idType || from || to);

    const setTab = (value: string | null) => router.push({ query: value ? { tab: value } : {} }, undefined, { shallow: true });

    if (dashLoading && !dash) return <Center h={300}><Loader /></Center>;

    const kpis: { label: string; value: number; color: string; tab: MinutesTab }[] = [
        { label: "تنتظر إجراءك", value: dash?.minutesMine || 0, color: "blue", tab: "mine" },
        ...(dash?.canView ? [
            { label: "قيد الإعداد", value: dash?.minutesDraft || 0, color: "gray", tab: "draft" as const },
            { label: "بانتظار الاعتماد", value: dash?.minutesPending || 0, color: "orange", tab: "pending" as const },
            { label: "معتمدة", value: dash?.minutesApproved || 0, color: "teal", tab: "approved" as const },
        ] : []),
    ];

    return (
        <Box py="xl" sx={{ backgroundColor: "#F9FAFB", minHeight: "calc(100vh - 64px)" }}>
            <Container size="xl">
                <Group position="apart" mb="md" align="flex-end">
                    <Box>
                        <Title order={2} color="#1E3A8A" weight={700}>محاضر الاجتماعات</Title>
                        <Text color="gray.6">إعداد المحاضر واعتمادها وتوقيعها، وأرشيف المعتمد منها</Text>
                    </Box>
                    {dash?.canWrite ? <Button leftIcon={<Plus size={18} />} onClick={() => setPicking(true)}>إعداد محضر</Button> : null}
                </Group>
                <SectionNav active="minutes" dash={dash} />

                <SimpleGrid cols={kpis.length} mb="lg" spacing="sm" breakpoints={[{ maxWidth: "md", cols: Math.min(2, kpis.length), spacing: "xs" }]}>
                    {kpis.map((kpi) => <KpiCard key={kpi.tab} label={kpi.label} value={kpi.value} color={kpi.color} active={tab === kpi.tab} onClick={() => setTab(kpi.tab)} />)}
                </SimpleGrid>

                <Paper shadow="sm" radius="md" p="md" withBorder>
                    <Tabs value={tab} onTabChange={setTab}>
                        <Tabs.List mb="md" sx={{ flexWrap: "nowrap", overflowX: "auto", overflowY: "hidden", scrollbarWidth: "none", "& > button[data-active]": { boxShadow: "inset 0 -3px 0 #2563EB", color: "#1E40AF", fontWeight: 700 } }}>
                            {MINUTES_TABS.map((t) => <Tabs.Tab key={t.value} value={t.value}>{t.label}</Tabs.Tab>)}
                        </Tabs.List>
                    </Tabs>
                    <Group spacing="sm" mb="md" align="flex-end">
                        <TextInput sx={{ flex: 2, minWidth: 220 }} icon={<Search size={16} color="#ADB5BD" />} aria-label="بحث في المحاضر"
                            placeholder="بحث: رقم المحضر أو الاجتماع، العنوان، الأسماء، نص المحضر" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
                        <Select sx={{ flex: 1, minWidth: 160 }} placeholder="كل الأنواع" aria-label="نوع الاجتماع" clearable data={types} value={idType} onChange={setIdType} withinPortal />
                        <DateInput sx={{ flex: 1, minWidth: 140 }} placeholder="من تاريخ" aria-label="من تاريخ" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />}
                            value={fromDateString(from)} onChange={(date) => setFrom(toDateString(date))} popoverProps={{ withinPortal: true }} />
                        <DateInput sx={{ flex: 1, minWidth: 140 }} placeholder="إلى تاريخ" aria-label="إلى تاريخ" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />}
                            value={fromDateString(to)} onChange={(date) => setTo(toDateString(date))} popoverProps={{ withinPortal: true }} />
                    </Group>

                    {loading && !data ? <Center h={160}><Loader size="sm" /></Center> : items.length ? (
                        <SimpleGrid cols={2} spacing="md" breakpoints={[{ maxWidth: "md", cols: 1 }]}>
                            {items.map((row) => <MinutesCard key={row.id} row={row} onOpen={(id) => router.push(`/meetings/${id}?tab=minutes`)} />)}
                        </SimpleGrid>
                    ) : (
                        <Stack align="center" spacing={6} py="xl">
                            <FileText size={48} color="#CED4DA" strokeWidth={1.5} />
                            <Text color="dimmed" align="center">
                                {filtered ? "لا محاضر تطابق البحث" : tab === "mine" ? "لا محاضر تنتظر إجراءً منك" : "لا محاضر هنا. يُعدّ محضر الاجتماع بعد تسجيل حضوره."}
                            </Text>
                        </Stack>
                    )}
                    {total > items.length ? <Text size="xs" color="dimmed" mt="sm">تظهر أول {items.length} من {total} — ضيّق البحث لترى البقية.</Text> : null}
                </Paper>
            </Container>
            <PickMeetingModal purpose="minutes" opened={picking} onClose={() => setPicking(false)} />
        </Box>
    );
};

export default MinutesHome;
