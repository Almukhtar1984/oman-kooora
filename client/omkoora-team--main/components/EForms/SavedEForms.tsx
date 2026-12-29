// «استمارات الطلبات» في صفحة الاستمارات (العميل، 2026-12-20): ما حُفظ من استمارات طلبات جهتك،
// وما ينتظر توقيع مفوَّضها الآن — بتصميم الصفحة نفسه: بطاقةٌ بعنوانها، وحالات التحميل والخطأ
// والفراغ (ListState)، وشبكة البطاقات.
import React, { useEffect, useState } from "react";
import { Group, Paper, SegmentedControl, SimpleGrid, Stack, Text, Title } from "@mantine/core";
import { Signature } from "tabler-icons-react";
import { Notyf } from "notyf";

import { useMyEForms } from "../../graphql";
import { ListState } from "../News/NewsParts";
import EFormCard, { EFormCardView } from "./EFormCard";
import EFormViewModal from "./EFormViewModal";
import SignEFormModal from "./SignEFormModal";

export const SavedEForms = () => {
    const [filter, setFilter] = useState<"awaiting" | "all">("awaiting");
    const [load, { data, loading, error, refetch }] = useMyEForms();
    const [viewing, setViewing] = useState<string | null>(null);
    const [signing, setSigning] = useState<EFormCardView | null>(null);

    useEffect(() => {
        load({ variables: { awaiting: filter === "awaiting" } });
    }, [filter, load]);

    const forms: EFormCardView[] = data?.myEForms || [];

    return (
        <Paper shadow="sm" radius="md" p="md" withBorder mb="lg" data-testid="saved-eforms">
            <Group position="apart" mb="md" align="flex-start" spacing="sm">
                <Stack spacing={2}>
                    <Title order={4} color="#1E3A8A">استمارات الطلبات</Title>
                    <Text size="sm" color="gray.6">
                        تُولَّد من الانتقال والإعارة والاستقالة وتسجيل العضو (استمارة طلب العضوية، ومعها موافقة ولي الأمر لمن دون 18)، ويوقّعها مفوَّض كل جهة برمزه.
                    </Text>
                </Stack>
                <SegmentedControl
                    size="xs"
                    value={filter}
                    onChange={(value) => setFilter(value as "awaiting" | "all")}
                    data={[{ value: "awaiting", label: "بانتظار توقيعي" }, { value: "all", label: "كل الاستمارات" }]}
                />
            </Group>

            <ListState
                loading={loading && !data}
                error={!data ? error : null}
                onRetry={() => refetch?.()}
                empty={!forms.length}
                emptyIcon={<Signature size={40} color="#CED4DA" strokeWidth={1.5} />}
                emptyText={filter === "awaiting" ? "لا استمارة تنتظر توقيع جهتك الآن" : "لا استمارات محفوظة بعد"}
            >
                <SimpleGrid cols={3} spacing="md" breakpoints={[{ maxWidth: "lg", cols: 2 }, { maxWidth: "sm", cols: 1 }]}>
                    {forms.map((form) => (
                        <EFormCard key={form.id} form={form} showSubject onView={(item) => setViewing(item.id)} onSign={setSigning} />
                    ))}
                </SimpleGrid>
            </ListState>

            <EFormViewModal id={viewing} opened={Boolean(viewing)} onClose={() => setViewing(null)} />
            <SignEFormModal
                form={signing ? { ...signing, slotLabel: (signing.slots || []).find((slot) => slot.key === signing.mySlot)?.label } : null}
                opened={Boolean(signing)}
                onClose={() => setSigning(null)}
                onSigned={(result) => {
                    setSigning(null);
                    new Notyf({ position: { x: "right", y: "bottom" } }).success(`وُقّعت الاستمارة — ${result?.statusLabel || ""}`);
                }}
            />
        </Paper>
    );
};

export default SavedEForms;
