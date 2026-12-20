import {
    Affix, Alert, Badge, Box, Button, Checkbox, Container, Group, Modal, Paper, SegmentedControl, Stack, Text,
    Textarea, Title,
} from "@mantine/core";
import { AlertCircle, Certificate, Eye, FileDescription, Signature, X } from "tabler-icons-react";
import Head from "next/head";
import React, { useEffect, useMemo, useState } from "react";
import { Notyf } from "notyf";

import { useCancelTeamCertificate, useCertificateSigning, useTeamCertificates } from "../graphql";
import DataState from "../components/Loading/DataState";
import { CertificateCandidates } from "../components/Certificates/CertificateCandidates";
import { CertificateInfoForm } from "../components/Certificates/CertificateInfoForm";
import { CertificatePreviewModal } from "../components/Certificates/CertificatePreviewModal";
import { certificatesLabel, SignCertificatesModal } from "../components/Certificates/SignCertificatesModal";
import { SignatureSettingsModal } from "../components/Messages/SignatureSettingsModal";
import { certificateDate, CERTIFICATE_STATUS_COLORS, CERTIFICATE_STATUS_LABELS } from "../lib/helpers/teamCertificate";
import { errorMessage } from "../lib/helpers/signaturePin";

// شهادات انتساب الفرق (العميل، 2026-12-20).
//
// تُنشأ «بانتظار التوقيع» حين يُعتمد إيصال «انتساب فريق للنادي» أو يُعتمد انتساب فريقٍ
// جديد نهائياً، والفريق لا يراها حتى تُوقَّع. المفوَّض بالتوقيع يختار ما ينتظر — أو الكل —
// ويوقّعه برمزٍ واحد. والصادرة تُلغى بسببٍ مكتوب، وتبقى في السجل. وما يستحق شهادةً ولا شهادة
// له (اعتُمد قبل الشهادات، أو أُلغيت شهادته) يُصدر من «إصدار شهادة».
// وإعدادات التوقيع و«بيانات الشهادة» من هنا أيضاً: نادٍ أُطفئت مراسلاته يوقّع شهاداته.

const FILTERS = [
    { label: "بانتظار التوقيع", value: "pending" },
    { label: "صادرة", value: "issued" },
    { label: "ملغاة", value: "cancelled" },
    { label: "الكل", value: "all" },
];

export default function Certificates() {
    const [filter, setFilter] = useState("pending");
    const [picked, setPicked] = useState<string[]>([]);
    const [signing, setSigning] = useState(false);
    const [preview, setPreview] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState<any>(null);
    const [cancelReason, setCancelReason] = useState("");
    const [openInfo, setOpenInfo] = useState(false);
    const [openSettings, setOpenSettings] = useState(false);
    // يتغيّر بعد كل إلغاء: الفريق الذي أُلغيت شهادته يعود إلى «تستحق شهادة».
    const [candidatesKey, setCandidatesKey] = useState(0);

    const [getCertificates, { data, loading }] = useTeamCertificates();
    const [getSigning, { data: signingData }] = useCertificateSigning();
    const [cancel, { loading: cancellingNow }] = useCancelTeamCertificate();

    const variables = filter === "all" ? {} : { status: filter };
    const refresh = () => {
        getCertificates({ variables });
        getSigning();
    };

    useEffect(() => { refresh(); setPicked([]); }, [filter]);

    const rows: any[] = data?.teamCertificates || [];
    const pendingIds = useMemo(() => rows.filter((row) => row.status === "pending").map((row) => row.id), [rows]);
    const allPicked = pendingIds.length > 0 && pendingIds.every((id) => picked.includes(id));
    const signingState = signingData?.certificateSigning;

    const notyf = () => new Notyf({ position: { x: "right", y: "bottom" } });
    const toggle = (id: string) => setPicked((list) => (list.includes(id) ? list.filter((item) => item !== id) : [...list, id]));

    const onCancel = async () => {
        if (!cancelReason.trim()) { notyf().error("اكتب سبب الإلغاء — يصل إلى الفريق"); return; }
        try {
            await cancel({ variables: { id: cancelling.id, reason: cancelReason.trim() } });
            notyf().success("أُلغيت الشهادة — وبقيت في السجل");
            setCancelling(null);
            setCandidatesKey((key) => key + 1);
            refresh();
        } catch (failure) {
            notyf().error(errorMessage(failure, "تعذّر إلغاء الشهادة"));
        }
    };

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>شهادات الانتساب</title></Head>
            <Container size="xl" py="lg">
                <Group position="apart" align="flex-end" mb="md">
                    <Box>
                        <Group spacing={10}>
                            <Certificate size={22} />
                            <Title order={3} color="gray.8">شهادات الانتساب</Title>
                        </Group>
                        <Text size="sm" color="gray.6">
                            تُنشأ حين يُعتمد إيصال «انتساب فريق للنادي»، ولا يراها الفريق حتى يوقّعها المفوَّض برمزه.
                        </Text>
                    </Box>
                    <Group spacing="xs">
                        <Button variant="outline" leftIcon={<FileDescription size={16} />} onClick={() => setOpenInfo(true)}>
                            بيانات الشهادة
                        </Button>
                        <Button variant="outline" leftIcon={<Signature size={16} />} onClick={() => setOpenSettings(true)}>
                            إعدادات التوقيع والختم
                        </Button>
                    </Group>
                </Group>

                {signingState?.dataProblem && (
                    <Alert color="orange" icon={<AlertCircle size={16} />} mb="md">
                        <Group position="apart" spacing="xs">
                            <Text size="sm">{signingState.dataProblem}</Text>
                            <Button size="xs" variant="light" color="orange" onClick={() => setOpenInfo(true)}>أكمل بيانات الإشهار</Button>
                        </Group>
                    </Alert>
                )}

                <CertificateCandidates
                    refreshKey={candidatesKey}
                    onIssued={() => { if (filter === "pending") refresh(); else setFilter("pending"); }}
                />

                <Group position="apart" mb="md">
                    <SegmentedControl value={filter} onChange={setFilter} data={FILTERS} />
                    {filter === "pending" && pendingIds.length > 0 && (
                        <Checkbox
                            label={`تحديد كل المنتظرة (${pendingIds.length})`}
                            checked={allPicked}
                            indeterminate={picked.length > 0 && !allPicked}
                            onChange={(event) => setPicked(event.currentTarget.checked ? pendingIds : [])}
                        />
                    )}
                </Group>

                <DataState
                    loading={loading && !data}
                    empty={rows.length === 0}
                    variant="rows"
                    loadingLabel="جارٍ تحميل الشهادات"
                    emptyLabel={filter === "pending" ? "لا شهادة بانتظار التوقيع" : "لا شهادات في هذه الحالة"}
                >
                    <Stack spacing="sm">
                        {rows.map((row) => (
                            <Paper key={row.id} p="md" radius="md" withBorder>
                                <Group position="apart" align="flex-start" spacing="sm">
                                    <Group spacing="sm" align="flex-start" noWrap sx={{ flex: 1, minWidth: 240 }}>
                                        {row.status === "pending" && (
                                            <Checkbox
                                                mt={4}
                                                checked={picked.includes(row.id)}
                                                onChange={() => toggle(row.id)}
                                                aria-label={`اختيار شهادة ${row.teamName || ""} للتوقيع`}
                                            />
                                        )}
                                        <Box>
                                            <Group spacing={8} mb={4}>
                                                <Text weight={600} color="gray.8">{row.title || `شهادة انتساب ${row.teamName || ""}`}</Text>
                                                <Badge color="blue" variant="light">لعام {row.year}م</Badge>
                                                <Badge color={CERTIFICATE_STATUS_COLORS[row.status] || "gray"} variant="light">
                                                    {CERTIFICATE_STATUS_LABELS[row.status] || row.statusLabel}
                                                </Badge>
                                                {row.fee_waived && <Badge color="gray" variant="light">بإعفاء من الرسوم</Badge>}
                                            </Group>
                                            <Text size="xs" color="gray.6">
                                                {row.serial ? `الرقم: ${row.serial} — ` : ""}
                                                {row.issuedOn
                                                    ? `صدرت ${certificateDate(row.issuedOn)}${row.signerName ? ` — وقّعها ${row.signerName}` : ""}`
                                                    : `أُنشئت ${row.createdAt || ""} ${row.source === "road" ? "عند اعتماد انتساب الفريق" : "عند اعتماد إيصال الرسوم"}`}
                                            </Text>
                                            {row.status === "cancelled" && row.cancelReason && (
                                                <Text size="sm" color="red.7" mt={2}>سبب الإلغاء: {row.cancelReason}</Text>
                                            )}
                                        </Box>
                                    </Group>
                                    <Group spacing="xs" noWrap>
                                        <Button size="xs" variant="light" leftIcon={<Eye size={14} />} onClick={() => setPreview(row.id)}>
                                            {row.status === "issued" ? "عرض وطباعة" : "معاينة"}
                                        </Button>
                                        {row.status === "pending" && (
                                            <Button size="xs" leftIcon={<Signature size={14} />} onClick={() => { setPicked([row.id]); setSigning(true); }}>
                                                توقيع
                                            </Button>
                                        )}
                                        {row.status !== "cancelled" && (
                                            <Button size="xs" variant="outline" color="red" leftIcon={<X size={14} />}
                                                onClick={() => { setCancelling(row); setCancelReason(""); }}>
                                                إلغاء
                                            </Button>
                                        )}
                                    </Group>
                                </Group>
                            </Paper>
                        ))}
                    </Stack>
                </DataState>
            </Container>

            {picked.length > 0 && !signing && (
                <Affix position={{ bottom: 24, left: 24 }}>
                    <Paper shadow="md" radius="md" p="sm" withBorder>
                        <Group spacing="sm">
                            <Text size="sm" weight={600}>المحدّد: {certificatesLabel(picked.length)}</Text>
                            <Button leftIcon={<Signature size={14} />} onClick={() => setSigning(true)}>توقيع المحدّد برمزٍ واحد</Button>
                            <Button variant="subtle" color="gray" onClick={() => setPicked([])}>إلغاء التحديد</Button>
                        </Group>
                    </Paper>
                </Affix>
            )}

            <SignCertificatesModal
                ids={picked}
                opened={signing}
                onClose={() => setSigning(false)}
                onOpenInfo={() => { setSigning(false); setOpenInfo(true); }}
                onSigned={(result) => {
                    notyf().success({ message: result?.message || "صدرت الشهادات", duration: 7000 });
                    setSigning(false);
                    setPicked([]);
                    refresh();
                }}
            />

            <CertificatePreviewModal id={preview} opened={Boolean(preview)} onClose={() => setPreview(null)} />

            <Modal
                opened={openInfo}
                onClose={() => setOpenInfo(false)}
                centered
                size="lg"
                title={<Group spacing={8}><FileDescription size={20} /><Text weight={700}>بيانات الشهادة</Text></Group>}
                styles={{ header: { direction: "rtl" }, body: { direction: "rtl" } }}
            >
                {openInfo && <CertificateInfoForm onSaved={() => getSigning()} />}
            </Modal>

            {openSettings && (
                <SignatureSettingsModal
                    opened
                    onClose={() => { setOpenSettings(false); getSigning(); }}
                    certificateInfo={<CertificateInfoForm onSaved={() => getSigning()} />}
                />
            )}

            <Modal
                opened={Boolean(cancelling)}
                onClose={() => setCancelling(null)}
                centered
                title={<Text weight={700}>إلغاء الشهادة</Text>}
                styles={{ header: { direction: "rtl" }, body: { direction: "rtl" } }}
            >
                <Stack spacing="sm">
                    <Text size="sm" color="gray.7">
                        {cancelling?.status === "issued"
                            ? `تُلغى ${cancelling?.title || "الشهادة"}${cancelling?.serial ? ` (${cancelling.serial})` : ""} فلا يراها الفريق سارية، ويصله السبب. وتبقى في السجل.`
                            : `تُلغى ${cancelling?.title || "الشهادة"} قبل توقيعها، وتبقى في السجل.`}
                    </Text>
                    <Textarea
                        label="سبب الإلغاء"
                        placeholder="مثال: اعتُمد الإيصال خطأً"
                        minRows={2}
                        maxLength={255}
                        value={cancelReason}
                        onChange={(event) => setCancelReason(event.currentTarget.value)}
                        withAsterisk
                    />
                    <Group position="right" spacing="xs">
                        <Button variant="outline" onClick={() => setCancelling(null)}>تراجع</Button>
                        <Button color="red" loading={cancellingNow} onClick={onCancel}>تأكيد الإلغاء</Button>
                    </Group>
                </Stack>
            </Modal>
        </Box>
    );
}
