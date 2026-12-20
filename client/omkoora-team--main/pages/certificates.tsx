import { Badge, Box, Button, Container, Group, Paper, Stack, Text, Title } from "@mantine/core";
import { Certificate, Eye } from "tabler-icons-react";
import Head from "next/head";
import React, { useEffect, useState } from "react";

import { useTeamCertificates } from "../graphql";
import DataState from "../components/Loading/DataState";
import { CertificatePreviewModal } from "../components/Certificates/CertificatePreviewModal";
import { certificateDate, CERTIFICATE_STATUS_COLORS, CERTIFICATE_STATUS_LABELS } from "../lib/helpers/teamCertificate";

// شهادات انتساب الفريق لناديه، كل السنوات (العميل، 2026-12-20). يراها الفريق حين يوقّعها
// النادي، ويطبعها من هنا أو من الرئيسية. والملغاة تبقى ظاهرةً بسببها، ولا تُطبع.

export default function Certificates() {
    const [load, { data, loading }] = useTeamCertificates();
    const [preview, setPreview] = useState<string | null>(null);

    useEffect(() => { load(); }, [load]);

    const rows: any[] = data?.teamCertificates || [];

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>شهادات الانتساب</title></Head>
            <Container size="lg" py="lg">
                <Box mb="md">
                    <Group spacing={10}>
                        <Certificate size={22} />
                        <Title order={3} color="gray.8">شهادات الانتساب</Title>
                    </Group>
                    <Text size="sm" color="gray.6">
                        شهادة انتساب فريقك للنادي لكل سنة — تصدر بعد أن يعتمد النادي إيصال رسوم الانتساب ويوقّعها.
                    </Text>
                </Box>
                <DataState
                    loading={loading && !data}
                    empty={rows.length === 0}
                    variant="rows"
                    loadingLabel="جارٍ تحميل الشهادات"
                    emptyLabel="لم تصدر لفريقك شهادة انتساب بعد"
                >
                    <Stack spacing="sm">
                        {rows.map((row) => (
                            <Paper key={row.id} p="md" radius="md" withBorder>
                                <Group position="apart" align="flex-start">
                                    <Box>
                                        <Group spacing={8} mb={4}>
                                            <Text weight={600} color="gray.8">شهادة الانتساب {row.year}</Text>
                                            <Badge color={CERTIFICATE_STATUS_COLORS[row.status] || "gray"} variant="light">
                                                {CERTIFICATE_STATUS_LABELS[row.status] || row.statusLabel}
                                            </Badge>
                                        </Group>
                                        <Text size="xs" color="gray.6">
                                            {[row.serial, row.issuedOn ? `صدرت ${certificateDate(row.issuedOn)}` : null, row.signerName].filter(Boolean).join(" — ")}
                                        </Text>
                                        {row.status === "cancelled" && (
                                            <Text size="sm" color="red.7" mt={2}>
                                                أُلغيت فلا تُعتمد{row.cancelReason ? ` — السبب: ${row.cancelReason}` : ""}
                                            </Text>
                                        )}
                                    </Box>
                                    {row.status === "issued" && (
                                        <Button size="xs" variant="light" leftIcon={<Eye size={14} />} onClick={() => setPreview(row.id)}>
                                            عرض وطباعة
                                        </Button>
                                    )}
                                </Group>
                            </Paper>
                        ))}
                    </Stack>
                </DataState>
            </Container>
            <CertificatePreviewModal id={preview} opened={Boolean(preview)} onClose={() => setPreview(null)} />
        </Box>
    );
}
