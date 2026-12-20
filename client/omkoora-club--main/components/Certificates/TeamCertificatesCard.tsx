// شهادات انتساب الفريق في صفحته عند النادي (العميل، 2026-12-20): كل السنوات وحالها،
// ومعاينةٌ وطباعة، و«إصدار شهادة» لسنةٍ يستحقها بلا شهادة، والتوقيع والإلغاء من «شهادات الانتساب».

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, Group, Stack, Text } from "@mantine/core";
import { Certificate, Eye } from "tabler-icons-react";

import { useTeamCertificates } from "../../graphql";
import { certificateDate, CERTIFICATE_STATUS_COLORS, CERTIFICATE_STATUS_LABELS } from "../../lib/helpers/teamCertificate";
import { CertificateCandidates } from "./CertificateCandidates";
import { CertificatePreviewModal } from "./CertificatePreviewModal";

export const TeamCertificatesCard = ({ idTeam }: { idTeam?: string | null }) => {
    const [load, { data }] = useTeamCertificates();
    const [preview, setPreview] = useState<string | null>(null);

    useEffect(() => { if (idTeam) load({ variables: { idTeam } }); }, [idTeam]);

    const rows: any[] = data?.teamCertificates || [];

    return (
        <Card shadow="none" p="xl" radius="md" withBorder sx={(t) => ({ borderColor: t.colors.gray[2] })}>
            <Group position="apart" mb="md">
                <Group spacing={8}>
                    <Certificate size={18} color="#1E3A8A" />
                    <Text size="md" weight={700} color="#1E3A8A">شهادات الانتساب</Text>
                </Group>
                <Link href="/certificates" style={{ textDecoration: "none" }}>
                    <Button size="xs" variant="subtle" component="span">كل الشهادات</Button>
                </Link>
            </Group>
            <CertificateCandidates idTeam={idTeam} onIssued={() => idTeam && load({ variables: { idTeam } })} />
            {rows.length === 0 ? (
                <Text size="sm" color="dimmed">لا شهادة انتساب لهذا الفريق بعد — تُنشأ حين يُعتمد إيصال «انتساب فريق للنادي».</Text>
            ) : (
                <Stack spacing={6}>
                    {rows.map((row) => (
                        <Group key={row.id} position="apart" spacing="xs" py={4}
                            sx={(t) => ({ borderBottom: `1px solid ${t.colors.gray[1]}` })}>
                            <Group spacing={8}>
                                <Text size="sm" weight={600}>شهادة الانتساب {row.year}م</Text>
                                <Badge size="sm" color={CERTIFICATE_STATUS_COLORS[row.status] || "gray"} variant="light">
                                    {CERTIFICATE_STATUS_LABELS[row.status] || row.statusLabel}
                                </Badge>
                                {row.serial && <Text size="xs" color="dimmed">{row.serial}</Text>}
                                {row.issuedOn && <Text size="xs" color="dimmed">صدرت {certificateDate(row.issuedOn)}</Text>}
                            </Group>
                            <Button size="xs" variant="light" leftIcon={<Eye size={14} />} onClick={() => setPreview(row.id)}>
                                {row.status === "issued" ? "عرض وطباعة" : "معاينة"}
                            </Button>
                        </Group>
                    ))}
                </Stack>
            )}
            <CertificatePreviewModal id={preview} opened={Boolean(preview)} onClose={() => setPreview(null)} />
        </Card>
    );
};

export default TeamCertificatesCard;
