import { Alert, Badge, Box, Group, Paper, Radio, ScrollArea, SimpleGrid, Stack, Table, Text } from "@mantine/core";
import { AlertTriangle, Calendar, InfoCircle } from "tabler-icons-react";
import React from "react";

// معاينة ملف Excel قبل الحفظ (2026-12-30): ما سيُكتب، وأول الصفوف كما قرأها النظام — التاريخ
// باسم الشهر حتى يُرى المقلوب — والصفوف التي فيها مشكلة برقمها وسببها. وحين تدلّ تواريخ الملف
// النصّية على شهر/يوم يُسأل المستخدم عن الترتيب ولا يُخمَّن.
// خلل قراءة التاريخ في ملف اللاعبين (أغسطس–ديسمبر) أفسد آلاف التواريخ ولم يرَه أحد قبل الحفظ.

export type SheetSample = { line: number; name?: string | null; civil?: string | null; birth?: string | null; birthNote?: string | null; phone?: string | null };
export type SheetIssue = { line: number; name?: string | null; message: string; kind?: string; skipped?: boolean };

export const DATE_ORDERS = [
    { value: "dmy", label: "يوم/شهر/سنة (25/3/2008)" },
    { value: "mdy", label: "شهر/يوم/سنة (3/25/2008)" },
];

export const Figure = ({ label, value, color }: { label: string; value: number; color: string }) => (
    <Paper withBorder radius="md" p="sm" ta="center">
        <Text size="xl" weight={700} color={value ? color : "gray.5"}>{(value || 0).toLocaleString("en-US")}</Text>
        <Text size="xs" color="gray.6">{label}</Text>
    </Paper>
);

export const Figures = ({ items }: { items: { label: string; value: number; color: string }[] }) => (
    <SimpleGrid cols={items.length > 3 ? 4 : items.length} breakpoints={[{ maxWidth: "sm", cols: 2 }]} spacing="xs">
        {items.map((item) => <Figure key={item.label} {...item} />)}
    </SimpleGrid>
);

export const SheetNotices = ({ notices }: { notices?: string[] | null }) => (notices?.length ? (
    <Alert variant="light" color="yellow" icon={<InfoCircle />} data-testid="sheet-notices">
        {notices.map((notice) => <Text size="sm" key={notice}>{notice}</Text>)}
    </Alert>
) : null);

/** سؤال ترتيب التاريخ: يُعرض حين تدلّ تواريخ الملف على شهر/يوم، ويعيد المعاينة بالمختار. */
export const DateOrderChoice = ({ question, value, onChange, disabled }: {
    question?: string | null; value: string | null; onChange: (order: string) => void; disabled?: boolean;
}) => (
    <Alert variant="light" color={value ? "teal" : "orange"} icon={<Calendar />} data-testid="date-order">
        <Text size="sm" weight={600} mb={6}>{question}</Text>
        <Radio.Group value={value || ""} onChange={(order) => onChange(String(order))} name="dateOrder">
            <Stack spacing={6}>
                {DATE_ORDERS.map((order) => <Radio key={order.value} value={order.value} label={order.label} disabled={disabled} />)}
            </Stack>
        </Radio.Group>
        {!value ? <Text size="xs" color="orange.8" mt={6}>اختر الترتيب ليُعرض التاريخ كما سيُحفظ، ثم أكّد.</Text> : null}
    </Alert>
);

/** أول الصفوف كما قرأها النظام — التاريخ قبل الرقم: هو ما يُتحقَّق منه، ويُرى على الهاتف بلا تمرير. */
export const SampleTable = ({ sample, civilLabel = "الرقم المدني" }: { sample?: SheetSample[] | null; civilLabel?: string }) => (sample?.length ? (
    <Box data-testid="sheet-sample">
        <Text size="sm" weight={600} mb={6}>أول الصفوف كما قرأها النظام — تأكّد من التاريخ قبل التأكيد</Text>
        <ScrollArea type="auto">
            <Table fontSize="xs" verticalSpacing={6} withBorder miw={420}>
                <thead>
                    <tr>
                        <th style={{ textAlign: "right" }}>الصف</th>
                        <th style={{ textAlign: "right" }}>الاسم</th>
                        <th style={{ textAlign: "right" }}>تاريخ الميلاد</th>
                        <th style={{ textAlign: "right" }}>{civilLabel}</th>
                    </tr>
                </thead>
                <tbody>
                    {sample.map((row) => (
                        <tr key={row.line}>
                            <td>{row.line}</td>
                            <td>{row.name || "—"}</td>
                            <td>
                                {row.birth || "—"}
                                {row.birthNote ? <Text size="xs" color="orange.8">{row.birthNote}</Text> : null}
                            </td>
                            <td dir="ltr" style={{ textAlign: "right" }}>{row.civil || "—"}</td>
                        </tr>
                    ))}
                </tbody>
            </Table>
        </ScrollArea>
    </Box>
) : null);

const KINDS: Record<string, { label: string; color: string }> = {
    rejected: { label: "مرفوض", color: "red" },
    duplicate: { label: "مكرّر", color: "gray" },
    warning: { label: "تنبيه", color: "orange" },
    skipped: { label: "لم يُطبَّق", color: "orange" },
    note: { label: "ملاحظة", color: "blue" },
};

/** الصفوف التي فيها مشكلة: رقم الصف، والاسم، والنوع، والسبب. */
export const IssuesTable = ({ issues, total }: { issues?: SheetIssue[] | null; total?: number | null }) => (issues?.length ? (
    <Box data-testid="sheet-issues">
        <Group spacing={6} mb={6}>
            <AlertTriangle size={16} color="#e8590c" />
            <Text size="sm" weight={600}>صفوف فيها ملاحظة ({total ?? issues.length})</Text>
        </Group>
        <ScrollArea.Autosize mah={260} type="auto">
            <Table fontSize="xs" verticalSpacing={6} withBorder>
                <thead>
                    <tr>
                        <th style={{ textAlign: "right" }}>الصف</th>
                        <th style={{ textAlign: "right" }}>الاسم</th>
                        <th style={{ textAlign: "right" }}>السبب</th>
                    </tr>
                </thead>
                <tbody>
                    {issues.map((issue, index) => {
                        const kind = KINDS[issue.kind || (issue.skipped ? "skipped" : "note")] || KINDS.note;
                        return (
                            <tr key={`${issue.line}-${index}`}>
                                <td>{issue.line}</td>
                                <td>{issue.name || "—"}</td>
                                <td><Badge size="xs" color={kind.color} variant="light" mr={6}>{kind.label}</Badge>{issue.message}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </Table>
        </ScrollArea.Autosize>
        {total && total > issues.length ? (
            <Text size="xs" color="gray.6" mt={6}>تظهر أول {issues.length} من {total}. أصلحها في الملف ثم ارفعه ثانيةً لترى الباقي.</Text>
        ) : null}
    </Box>
) : null);
