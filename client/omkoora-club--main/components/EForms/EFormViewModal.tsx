// عرض الاستمارة المحفوظة وطباعتها بتوقيعاتها (العميل، 2026-12-20).
//
// النص من قالبها (lib/helpers/eForms.ts) ومن لقطتها كما حفظها الخادم، والتوقيعات والأختام صورٌ
// يعطيها الخادم لأطرافها وحدهم. وما لم يُوقَّع يُطبع خطاً فارغاً يُوقَّع عليه باليد.
import React, { useEffect, useRef } from "react";
import { Alert, Box, Button, Group, Loader, Modal, Stack, Text } from "@mantine/core";
import { AlertTriangle, FileText, Printer } from "tabler-icons-react";

import { useEForm } from "../../graphql";
import { buildSavedEForm, eFormHtml, EFormType, savedWatermark } from "../../lib/helpers/eForms";
import { getImageUrl } from "../../lib/helpers/image";

type Props = { id: string | null; opened: boolean; onClose: () => void };

export const EFormViewModal = ({ id, opened, onClose }: Props) => {
    const [load, { data, loading, error }] = useEForm();
    const frame = useRef<HTMLIFrameElement>(null);

    useEffect(() => {
        if (opened && id) load({ variables: { id } });
    }, [opened, id, load]);

    const view = data?.eForm && data.eForm.id === id ? data.eForm : null;
    let html = "";
    if (view) {
        const { form, data: snapshot } = buildSavedEForm(view.template, view.form_type as EFormType, view.snapshot);
        html = eFormHtml(form, snapshot, {
            club: snapshot.club?.logo ? getImageUrl(snapshot.club.logo) : null,
            team: snapshot.team?.logo ? getImageUrl(snapshot.team.logo) : null,
        }, { serial: view.serial, version: view.version, slots: view.slots, watermark: savedWatermark(view.status) });
    }

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            size="70rem"
            title={<Group spacing={8}><FileText size={20} /><Text weight={700}>{view ? `${view.form_label} ${view.serial}` : "الاستمارة"}</Text></Group>}
            styles={{ header: { direction: "rtl" }, body: { direction: "rtl" } }}
        >
            <Stack spacing="sm">
                {loading && !view ? <Group position="center" py="xl"><Loader size="sm" /></Group> : null}
                {error && !view ? (
                    <Alert color="red" role="alert">{error.graphQLErrors?.[0]?.message || "تعذّر فتح الاستمارة"}</Alert>
                ) : null}
                {view ? (
                    <>
                        <Group position="apart">
                            <Text size="sm" color="dimmed">{view.statusLabel}</Text>
                            <Button leftIcon={<Printer size={16} />} onClick={() => frame.current?.contentWindow?.print()}>طباعة</Button>
                        </Group>
                        {view.changedSince ? (
                            <Alert color="orange" icon={<AlertTriangle size={16} />}>
                                تغيّرت بيانات الطلب بعد توقيع هذه الاستمارة — الموقَّع يبقى كما وُقّع. ولتحديثها يُعاد الطلب للتعديل فيصدر إصدارٌ جديد.
                            </Alert>
                        ) : null}
                        <Box sx={(theme) => ({ border: `1px solid ${theme.colors.gray[3]}`, borderRadius: 8, overflow: "hidden" })}>
                            <iframe ref={frame} title="الاستمارة" srcDoc={html} style={{ width: "100%", height: "70vh", border: 0, background: "white" }} />
                        </Box>
                    </>
                ) : null}
            </Stack>
        </Modal>
    );
};

export default EFormViewModal;
