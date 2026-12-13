import { Alert, Badge, Box, Center, Container, Group, Loader, Paper, Select, SimpleGrid, Stack, Text, TextInput, Title, UnstyledButton } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useDebouncedValue } from "@mantine/hooks";
import { useRouter } from "next/router";
import React, { useMemo, useState } from "react";
import { AlertCircle, Calendar, CalendarEvent, Inbox, Search, Send, Shield } from "tabler-icons-react";
import { useMeetingDashboard, useTeamMinutesList } from "../../graphql";
import { formatMeetingDay, fromDateString, toDateString } from "../../lib/helpers/meetings";
import { CLUB_STATUS_FILTERS, CLUB_STATUS_LABELS, isClubStatusFilter, listQuery, SUBMISSION_COLORS, teamTitle } from "../../lib/helpers/teamMinutes";
import { KpiCard } from "./KpiCard";
import { SectionNav } from "./SectionNav";
import { errorText } from "./feedback";

// محاضر الاجتماعات الواردة من الفرق (طلب العميل 2026-12-13): محاضر فرق النادي كلها في
// صفحةٍ واحدة، واسم الفريق على كلٍّ منها، وتصفيتها بالفريق والتاريخ والحالة.
// يفتحها حساب النادي؛ والملف نفسه في اللوحتين.

const SubmissionCard = ({ row, onOpen }: { row: any; onOpen: (id: string) => void }) => {
    const color = SUBMISSION_COLORS[row.status] || "gray";
    return (
        <UnstyledButton onClick={() => onOpen(row.id)} aria-label={`فتح محضر ${teamTitle(row.teamName)} ${row.reference}`}>
            <Paper withBorder radius="md" p="md" sx={(theme) => ({
                height: "100%", borderInlineStart: `4px solid ${theme.colors[color]?.[6] || theme.colors.gray[5]}`,
                background: row.status === "sent" ? "#F5F9FF" : "white",
                transition: "box-shadow 150ms ease", "&:hover": { boxShadow: theme.shadows.sm },
            })}>
                <Group position="apart" spacing={8} mb={6}>
                    <Group spacing={6} noWrap sx={{ minWidth: 0 }}><Shield size={18} color="#1E3A8A" /><Text weight={700} color="#1E3A8A" lineClamp={1}>{teamTitle(row.teamName)}</Text></Group>
                    <Badge color={color} variant="filled" radius="sm">{CLUB_STATUS_LABELS[row.status] || row.statusLabel}</Badge>
                </Group>
                <Text weight={600} lineClamp={2}>{row.subject}</Text>
                <Group spacing={8} mt={6}>
                    <Badge color="indigo" variant="light" radius="sm" sx={{ direction: "ltr", fontFamily: "monospace", letterSpacing: 0.5 }}>{row.reference}</Badge>
                    {row.version > 1 ? <Badge color="grape" variant="light" radius="sm">النسخة {row.version}</Badge> : null}
                </Group>
                <Stack spacing={4} mt={8}>
                    <Group spacing={6} noWrap><CalendarEvent size={15} color="#6B7280" /><Text size="sm" color="dimmed" lineClamp={1}>{[formatMeetingDay({ meeting_date: row.meetingDate, weekday: row.weekday }), row.typeName].filter(Boolean).join(" · ")}</Text></Group>
                    <Group spacing={6} noWrap><Send size={15} color="#6B7280" /><Text size="sm" color="dimmed" lineClamp={1}>{["أُرسل", row.sentAt, row.senderName ? `· ${row.senderName}` : null].filter(Boolean).join(" ")}</Text></Group>
                </Stack>
            </Paper>
        </UnstyledButton>
    );
};

export const TeamMinutesHome = () => {
    const router = useRouter();
    // الحالة والفريق في العنوان: الرجوع من المحضر يعيد القائمة كما كانت.
    const status = isClubStatusFilter(router.query.status) ? router.query.status : null;
    const idTeam = typeof router.query.team === "string" ? router.query.team : null;
    const [search, setSearch] = useState("");
    const [debounced] = useDebouncedValue(search, 300);
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const { data: dashData } = useMeetingDashboard();
    const filter = useMemo(() => ({ status, idTeam, search: debounced.trim() || null, from: from || null, to: to || null }), [status, idTeam, debounced, from, to]);
    const { data, previousData, loading, error } = useTeamMinutesList(filter);
    const list = (data || previousData)?.teamMinutesList;
    const items: any[] = list?.items || [];
    const counts = list?.counts || {};
    const teams: any[] = list?.teams || [];
    const filtered = Boolean(debounced.trim() || status || idTeam || from || to);

    const go = (next: { status?: string | null; team?: string | null }) => {
        const query = { status: next.status === undefined ? status : next.status, team: next.team === undefined ? idTeam : next.team };
        router.push({ query: Object.fromEntries(Object.entries(query).filter(([, value]) => value)) }, undefined, { shallow: true });
    };

    const kpis = [
        { label: "بانتظار قرار النادي", value: counts.open || 0, color: "blue", status: "open" },
        { label: "جديدة لم تُفتح", value: counts.unread || 0, color: "cyan", status: "sent" },
        { label: "معتمدة", value: counts.approved || 0, color: "teal", status: "approved" },
        { label: "أُعيدت للفرق", value: counts.returned || 0, color: "orange", status: "returned" },
    ];

    return (
        <Box py="xl" sx={{ backgroundColor: "#F9FAFB", minHeight: "calc(100vh - 64px)" }}>
            <Container size="xl">
                <Box mb="md">
                    <Title order={2} color="#1E3A8A" weight={700}>محاضر الاجتماعات الواردة من الفرق</Title>
                    <Text color="gray.6">ما أرسلته فرق النادي من محاضرها المعتمدة: للاطلاع والاعتماد، أو الإعادة بملاحظات</Text>
                </Box>
                <SectionNav active="teams" dash={dashData?.meetingDashboard} />

                {error && !list ? (
                    <Alert color="red" icon={<AlertCircle size={16} />}>{errorText(error, "تعذّر فتح محاضر الفرق")}</Alert>
                ) : (
                    <>
                        <SimpleGrid cols={4} mb="lg" spacing="sm" breakpoints={[{ maxWidth: "md", cols: 2, spacing: "xs" }]}>
                            {kpis.map((kpi) => (
                                <KpiCard key={kpi.status} label={kpi.label} value={kpi.value} color={kpi.color} active={status === kpi.status}
                                    onClick={() => go({ status: status === kpi.status ? null : kpi.status })} />
                            ))}
                        </SimpleGrid>

                        <Paper shadow="sm" radius="md" p="md" withBorder>
                            <Group spacing="sm" mb="md" align="flex-end">
                                <Select sx={{ flex: 1, minWidth: 190 }} label="الفريق" placeholder="كل الفرق" clearable searchable withinPortal nothingFound="لا فريق بهذا الاسم"
                                    data={teams.map((team) => ({ value: team.id, label: `${teamTitle(team.name)} (${team.total})` }))} value={idTeam} onChange={(value) => go({ team: value })} />
                                <Select sx={{ flex: 1, minWidth: 170 }} label="الحالة" placeholder="كل الحالات" clearable withinPortal
                                    data={CLUB_STATUS_FILTERS} value={status} onChange={(value) => go({ status: value })} />
                                <DateInput sx={{ flex: 1, minWidth: 140 }} label="من تاريخ الاجتماع" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />}
                                    value={fromDateString(from)} onChange={(date) => setFrom(toDateString(date))} popoverProps={{ withinPortal: true }} />
                                <DateInput sx={{ flex: 1, minWidth: 140 }} label="إلى تاريخ" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />}
                                    value={fromDateString(to)} onChange={(date) => setTo(toDateString(date))} popoverProps={{ withinPortal: true }} />
                                <TextInput sx={{ flex: 2, minWidth: 220 }} label="بحث" icon={<Search size={16} color="#ADB5BD" />}
                                    placeholder="اسم الفريق، رقم المحضر، العنوان" value={search} onChange={(event) => setSearch(event.currentTarget.value)} />
                            </Group>

                            {loading && !list ? <Center h={160}><Loader size="sm" /></Center> : items.length ? (
                                <SimpleGrid cols={2} spacing="md" breakpoints={[{ maxWidth: "md", cols: 1 }]}>
                                    {items.map((row) => <SubmissionCard key={row.id} row={row} onOpen={(id) => router.push(`/meetings/team-minutes/${id}${listQuery({ status, team: idTeam })}`)} />)}
                                </SimpleGrid>
                            ) : (
                                <Stack align="center" spacing={6} py="xl">
                                    <Inbox size={48} color="#CED4DA" strokeWidth={1.5} />
                                    <Text color="dimmed" align="center">
                                        {filtered ? "لا محاضر تطابق التصفية" : "لم يصل محضر من الفرق بعد. يظهر هنا المحضر حين يرسله الفريق من حسابه بعد اعتماده."}
                                    </Text>
                                </Stack>
                            )}
                            {(list?.total || 0) > items.length ? <Text size="xs" color="dimmed" mt="sm">تظهر أول {items.length} من {list.total} — ضيّق البحث لترى البقية.</Text> : null}
                        </Paper>
                    </>
                )}
            </Container>
        </Box>
    );
};

export default TeamMinutesHome;
