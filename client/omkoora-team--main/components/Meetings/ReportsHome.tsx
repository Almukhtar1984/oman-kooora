import { Alert, Box, Button, Center, Container, Group, Loader, Paper, ScrollArea, Select, SimpleGrid, Stack, Table, Text, Title } from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { useRouter } from "next/router";
import React, { useEffect, useState } from "react";
import { AlertCircle, Calendar, FileSpreadsheet, Lock, Printer, ReportAnalytics } from "tabler-icons-react";
import { useMeetingDashboard, useMeetingReport, useMeetingTypes } from "../../graphql";
import { getImageUrl } from "../../lib/helpers/image";
import { fromDateString, toDateString } from "../../lib/helpers/meetings";
import { isReport, periodPresets, periodText, reportFileName, REPORTS, reportSheet } from "../../lib/helpers/decisions";
import { printHtmlDocument } from "../../lib/helpers/officialLetter";
import { reportHtml } from "../../lib/helpers/reportPrint";
import { SectionNav } from "./SectionNav";
import { errorText } from "./feedback";

// تقارير الاجتماعات والمحاضر والقرارات (وثيقة العميل، القسمان 13 و14): تسعة تقارير بالفترة
// والنوع، تُعرض وتُطبع وتُصدَّر Excel. الملف نفسه في اللوحتين.

const exportExcel = async (report: any) => {
    // المكتبة كبيرة: تُحمَّل عند أول تصدير، لا مع كل صفحة اجتماعات.
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.aoa_to_sheet(reportSheet(report));
    sheet["!cols"] = report.columns.map((_: string, index: number) => ({
        wch: Math.min(50, Math.max(12, report.columns[index].length + 4, ...report.rows.map((row: any) => row.cells[index].length + 2))),
    }));
    const book = XLSX.utils.book_new();
    book.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(book, sheet, "التقرير");
    XLSX.writeFile(book, `${reportFileName(report)}.xlsx`);
};

export const ReportsHome = () => {
    const router = useRouter();
    const { data: dashData, loading: dashLoading } = useMeetingDashboard();
    const dash = dashData?.meetingDashboard;
    const { data: typesData } = useMeetingTypes(false);
    const [fetchReport, { data, loading, error }] = useMeetingReport();
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [idType, setIdType] = useState<string | null>(null);
    const key = isReport(router.query.report) ? router.query.report : "meetings";
    const canView = Boolean(dash?.canView);

    useEffect(() => {
        if (canView) fetchReport({ variables: { key, filter: { from: from || null, to: to || null, idType } } });
    }, [canView, key, from, to, idType]); // eslint-disable-line react-hooks/exhaustive-deps

    const pick = (value: string | null) => value && router.push({ query: { report: value } }, undefined, { shallow: true });

    if (dashLoading && !dash) return <Center h={300}><Loader /></Center>;
    if (dash && !canView) {
        return (
            <Container size="xl" py="xl">
                <SectionNav active="reports" dash={dash} />
                <Stack align="center" py="xl"><Lock color="#ADB5BD" size={64} strokeWidth={1.5} /><Text color="dimmed">التقارير لمن له صلاحية عرض الاجتماعات</Text></Stack>
            </Container>
        );
    }

    // تقريرٌ سابق لا يُعرض تحت عنوان تقريرٍ يُحمَّل.
    const report = !loading && data?.meetingReport?.key === key ? data.meetingReport : null;
    const byType = key !== "board" && key !== "committees";

    return (
        <Box py="xl" sx={{ backgroundColor: "#F9FAFB", minHeight: "calc(100vh - 64px)" }}>
            <Container size="xl">
                <Box mb="md">
                    <Title order={2} color="#1E3A8A" weight={700}>تقارير الاجتماعات</Title>
                    <Text color="gray.6">الاجتماعات والمحاضر والقرارات بحسب الفترة</Text>
                </Box>
                <SectionNav active="reports" dash={dash} />

                <Paper shadow="sm" radius="md" p="md" withBorder mb="md">
                    <Group spacing="sm" align="flex-end">
                        <Select sx={{ flex: "2 1 260px" }} label="التقرير" withinPortal maxDropdownHeight={360} value={key} onChange={pick}
                            data={REPORTS.flatMap((g) => g.items.map((item) => ({ ...item, group: g.group })))} />
                        <DateInput sx={{ flex: "1 1 140px" }} label="من تاريخ" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />} value={fromDateString(from)} onChange={(date) => setFrom(toDateString(date))} popoverProps={{ withinPortal: true }} />
                        <DateInput sx={{ flex: "1 1 140px" }} label="إلى تاريخ" valueFormat="YYYY-MM-DD" clearable icon={<Calendar size={16} />} value={fromDateString(to)} onChange={(date) => setTo(toDateString(date))} popoverProps={{ withinPortal: true }} />
                        {byType ? <Select sx={{ flex: "1 1 160px" }} label="نوع الاجتماع" placeholder="كل الأنواع" clearable withinPortal data={(typesData?.meetingTypes || []).map((t: any) => ({ value: t.id, label: t.name }))} value={idType} onChange={setIdType} /> : null}
                    </Group>
                    <Group spacing={6} mt="sm">
                        {periodPresets(toDateString(new Date())).map((p) => (
                            <Button key={p.label} size="xs" compact variant={from === p.from && to === p.to ? "filled" : "light"} onClick={() => { setFrom(p.from); setTo(p.to); }}>{p.label}</Button>
                        ))}
                        {from || to ? <Button size="xs" compact variant="subtle" onClick={() => { setFrom(""); setTo(""); }}>كل الفترات</Button> : null}
                        <Text size="xs" color="dimmed">الفترة بتاريخ الاجتماع</Text>
                    </Group>
                </Paper>

                <Paper shadow="sm" radius="md" p="md" withBorder>
                    {error ? <Alert color="red" icon={<AlertCircle size={16} />}>{errorText(error, "تعذّر إعداد التقرير")}</Alert> : null}
                    {!report && !error ? <Center h={200}><Loader size="sm" /></Center> : null}
                    {report && !error ? (
                        <>
                            <Group position="apart" mb="md" spacing="sm">
                                <Box>
                                    <Text weight={700} size="lg" color="#1E3A8A">{report.title}</Text>
                                    <Text size="sm" color="dimmed">{report.from || report.to ? <>الفترة: {report.from ? <>من <bdi>{report.from}</bdi> </> : null}{report.to ? <>إلى <bdi>{report.to}</bdi></> : null}</> : periodText()}</Text>
                                </Box>
                                <Group spacing="xs">
                                    <Button size="sm" variant="light" leftIcon={<FileSpreadsheet size={16} />} disabled={!report.rows.length} onClick={() => exportExcel(report)}>تصدير Excel</Button>
                                    <Button size="sm" leftIcon={<Printer size={16} />} onClick={() => printHtmlDocument(reportHtml(report, { logoUrl: getImageUrl }))}>طباعة / حفظ PDF</Button>
                                </Group>
                            </Group>
                            <SimpleGrid cols={Math.min(8, report.summary.length)} spacing="xs" mb="md" breakpoints={[{ maxWidth: "md", cols: 4 }, { maxWidth: "xs", cols: 2 }]}>
                                {report.summary.map((figure: any) => (
                                    <Box key={figure.label} p="xs" sx={{ background: "#F9FAFB", borderRadius: 8 }}>
                                        <Text size="lg" weight={700} color="#1E3A8A">{figure.value}</Text>
                                        <Text size="xs" color="dimmed">{figure.label}</Text>
                                    </Box>
                                ))}
                            </SimpleGrid>
                            {report.rows.length ? (
                                <ScrollArea>
                                    <Table highlightOnHover verticalSpacing="xs" fontSize="sm" sx={{ "& th, & td": { textAlign: "right !important" as any, verticalAlign: "top" } }}>
                                        <thead><tr>{report.columns.map((column: string) => <th key={column} style={{ whiteSpace: "nowrap" }}>{column}</th>)}</tr></thead>
                                        <tbody>
                                            {report.rows.map((row: any, index: number) => {
                                                const path = row.idDecision ? `/meetings/decisions/${row.idDecision}` : row.idMeeting ? `/meetings/${row.idMeeting}` : null;
                                                return (
                                                    <tr key={row.idDecision || row.idMeeting || index} style={path ? { cursor: "pointer" } : undefined} onClick={path ? () => router.push(path) : undefined}>
                                                        {row.cells.map((cell: string, i: number) => <td key={i} style={cell.length > 40 ? { minWidth: 220 } : /^[\x20-\x7e]+$/.test(cell) ? { whiteSpace: "nowrap" } : undefined}><bdi>{cell}</bdi></td>)}
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </Table>
                                </ScrollArea>
                            ) : (
                                <Stack align="center" spacing={6} py="xl"><ReportAnalytics size={48} color="#CED4DA" strokeWidth={1.5} /><Text color="dimmed">لا سجلات في هذه الفترة</Text></Stack>
                            )}
                        </>
                    ) : null}
                </Paper>
            </Container>
        </Box>
    );
};

export default ReportsHome;
