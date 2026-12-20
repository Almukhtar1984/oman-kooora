// «إصدار شهادة» (مراجعة 2026-12-21): الشهادة تُنشأ عند اعتماد الإيصال أو الاعتماد النهائي، ولا
// يتكرر أيٌّ منهما. ففريقٌ اعتُمد إيصاله قبل وجود الشهادات، أو أُلغيت شهادته الخاطئة، يظهر
// هنا بسنته، ويُصدر له النادي شهادته — بانتظار التوقيع كغيرها. والخادم يعيد كل فحص.

import React, { useEffect, useState } from "react";
import { Alert, Badge, Button, Group, Stack, Text } from "@mantine/core";
import { CirclePlus } from "tabler-icons-react";
import { Notyf } from "notyf";

import { useCertificateCandidates, useIssueTeamCertificate } from "../../graphql";
import { errorMessage } from "../../lib/helpers/signaturePin";

type Props = {
    /** فريقٌ بعينه (صفحة الفريق)، وإلا فرق النادي كلها. */
    idTeam?: string | null;
    /** يتغيّر بعد كل إصدارٍ أو إلغاء خارج هذا المكوّن، فتُعاد القراءة. */
    refreshKey?: number;
    onIssued?: () => void;
};

export const CertificateCandidates = ({ idTeam = null, refreshKey = 0, onIssued }: Props) => {
    const [load, { data }] = useCertificateCandidates();
    const [issue] = useIssueTeamCertificate();
    const [busy, setBusy] = useState<string | null>(null);

    useEffect(() => { load({ variables: idTeam ? { idTeam } : {} }); }, [idTeam, refreshKey]);

    const rows: any[] = data?.certificateCandidates || [];
    if (!rows.length) return null;

    const onIssue = async (row: any) => {
        const key = `${row.id_team}:${row.year}`;
        setBusy(key);
        try {
            await issue({ variables: { idTeam: row.id_team, year: row.year } });
            new Notyf({ position: { x: "right", y: "bottom" } }).success(`أُنشئت شهادة انتساب ${row.teamName || "الفريق"} لعام ${row.year} — بانتظار التوقيع`);
            load({ variables: idTeam ? { idTeam } : {} });
            onIssued?.();
        } catch (failure) {
            new Notyf({ position: { x: "right", y: "bottom" } }).error(errorMessage(failure, "تعذّر إصدار الشهادة"));
        } finally {
            setBusy(null);
        }
    };

    return (
        <Alert color="blue" variant="light" mb="md" title={idTeam ? "يستحق شهادة انتساب ولا شهادة له" : `فرقٌ تستحق شهادة انتساب ولا شهادة لها (${rows.length})`}>
            <Text size="xs" color="dimmed" mb={6}>
                اعتُمد إيصال انتسابها أو انتسابها على المسار، ولا شهادة سارية لها في تلك السنة — اعتُمدت قبل وجود الشهادات، أو أُلغيت شهادتها.
            </Text>
            <Stack spacing={6}>
                {rows.map((row) => (
                    <Group key={`${row.id_team}:${row.year}`} position="apart" spacing="xs">
                        <Group spacing={8}>
                            <Text size="sm" weight={600}>{row.teamName}</Text>
                            <Badge color="blue" variant="light">لعام {row.year}م</Badge>
                            <Text size="xs" color="dimmed">
                                {row.source === "road" ? (row.fee_waived ? "اعتُمد على المسار بإعفاء" : "اعتُمد على المسار") : "إيصالٌ معتمد"}
                            </Text>
                        </Group>
                        <Button size="xs" leftIcon={<CirclePlus size={14} />} loading={busy === `${row.id_team}:${row.year}`} onClick={() => onIssue(row)}>
                            إصدار شهادة
                        </Button>
                    </Group>
                ))}
            </Stack>
        </Alert>
    );
};

export default CertificateCandidates;
