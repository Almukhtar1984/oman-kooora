import { Alert, Group, List, Stack, Text, ThemeIcon } from "@mantine/core";
import { Check, X } from "tabler-icons-react";
import React from "react";
import { DateOrderChoice, Figures, IssuesTable, SampleTable, SheetNotices } from "./SheetReview";
import type { PlayersImport } from "./usePlayersImport";

// ما يُعرض من ملف اللاعبين: المعاينة قبل الحفظ، ثم ما كُتب بعده (2026-12-30).
export const PlayersImportReview = ({ flow }: { flow: PlayersImport }) => {
    const { preview, result, error, loading, dateOrder, setDateOrder } = flow;
    const shown = result || preview;
    return (
        <Stack spacing="sm">
            {error ? <Alert variant="light" color="red" icon={<X />}>{error}</Alert> : null}
            {shown ? (
                <Stack spacing="sm" data-testid={result ? "players-import-result" : "players-import-preview"}>
                    {result ? (
                        <Group spacing={8}>
                            <ThemeIcon color="green" radius="xl" size={26}><Check size={16} /></ThemeIcon>
                            <Text weight={700} color="green.8">تمّ الاستيراد</Text>
                        </Group>
                    ) : (
                        <Text weight={700} color="gray.8">
                            {(preview.toCreate || 0) + (preview.birthUpdated || 0) ? "معاينة — لم يُحفظ شيء بعد" : "لا جديد في هذا الملف"}
                        </Text>
                    )}
                    <Figures items={[
                        { label: result ? "أُضيف" : "سيُضاف", value: result ? result.created : shown.toCreate, color: "teal.7" },
                        { label: "مكرّر", value: shown.duplicates, color: "gray.7" },
                        { label: "مرفوض", value: shown.rejected, color: "red.7" },
                        { label: "تنبيه", value: shown.warnings, color: "orange.7" },
                    ]} />
                    {result ? (
                        <List spacing={4} size="sm" center>
                            {result.birthUpdated ? <List.Item>حُدّث تاريخ الميلاد: <b>{result.birthUpdated}</b> لاعب</List.Item> : null}
                            {result.membersBirthUpdated ? <List.Item>وفي سجلّ العضوية: <b>{result.membersBirthUpdated}</b></List.Item> : null}
                            {result.birthUnread ? <List.Item>تاريخ ميلاد لم يُقرأ (حُفظ فارغاً): <b>{result.birthUnread}</b></List.Item> : null}
                        </List>
                    ) : shown.birthUpdated ? (
                        <Text size="sm">سيُكمَل تاريخ ميلاد <b>{shown.birthUpdated}</b> لاعب في الفريق من الملف.</Text>
                    ) : null}
                    <SheetNotices notices={shown.notices} />
                    {!result && preview.dateOrderNeeded ? (
                        <DateOrderChoice question={preview.dateOrderQuestion} value={dateOrder} onChange={setDateOrder} disabled={loading} />
                    ) : null}
                    {!result ? <SampleTable sample={preview.sample} /> : null}
                    <IssuesTable issues={shown.issues} total={shown.issuesTotal} />
                    {result ? (
                        <>
                            <Text size="xs" color="gray.6">افتح صفحة الفريق ← تبويب «الأعضاء» ← «اللاعبين» لمشاهدة القائمة المستوردة.</Text>
                            <Text size="xs" color="orange.8">إعادة رفع الملف نفسه لا تكرّر اللاعبين، وتُكمل تاريخ الميلاد الناقص.</Text>
                        </>
                    ) : null}
                </Stack>
            ) : null}
        </Stack>
    );
};

/** نصّ زرّ التأكيد: ما سيُكتب. */
export const confirmLabel = (flow: PlayersImport) => {
    const plan = flow.preview;
    if (!plan) return "تأكيد الاستيراد";
    if (flow.needsOrder) return "اختر ترتيب التاريخ أولاً";
    const parts = [plan.toCreate ? `إضافة ${plan.toCreate} لاعب` : "", plan.birthUpdated ? `إكمال ${plan.birthUpdated} تاريخ` : ""].filter(Boolean);
    return parts.length ? `تأكيد: ${parts.join(" و")}` : "لا جديد للاستيراد";
};
