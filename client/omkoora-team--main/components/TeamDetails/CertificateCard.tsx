import React, { useState } from "react";
import Link from "next/link";
import { Box, Button, Group, Paper, Text, ThemeIcon } from "@mantine/core";
import { Certificate, Eye, Printer } from "tabler-icons-react";
import { Notyf } from "notyf";

import { useTeamCertificate } from "../../graphql";
import { getImageUrl } from "../../lib/helpers/image";
import { printHtmlDocument } from "../../lib/helpers/officialLetter";
import { errorMessage } from "../../lib/helpers/signaturePin";
import { certificateDate, teamCertificateHtml } from "../../lib/helpers/teamCertificate";
import { CertificatePreviewModal } from "../Certificates/CertificatePreviewModal";

// «شهادة الانتساب {Y}» في رئيسية الفريق (العميل، 2026-12-20): أحدث شهادةٍ صدرت للفريق ولم
// تُلغَ، بعرضها وطباعتها — وكل السنوات في «شهادات الانتساب».

/** الشهادة التي تُعرض في الرئيسية: أحدث سنةٍ صادرةٍ سارية، أو null. */
export const currentCertificate = (rows?: any[] | null) =>
    (rows || []).filter((row) => row?.status === "issued").sort((a, b) => (b.year || 0) - (a.year || 0))[0] || null;

export const CertificateCard = ({ certificates }: { certificates?: any[] | null }) => {
    const current = currentCertificate(certificates);
    const [preview, setPreview] = useState(false);
    const [load, { loading }] = useTeamCertificate();

    if (!current) return null;

    const print = async () => {
        try {
            const result = await load({ variables: { id: current.id } });
            const full = result?.data?.teamCertificate;
            if (!full) throw result?.error || new Error("no certificate");
            printHtmlDocument(teamCertificateHtml(full, { logoUrl: getImageUrl }));
        } catch (failure) {
            new Notyf({ position: { x: "right", y: "bottom" } }).error(errorMessage(failure, "تعذّر تجهيز الشهادة للطباعة"));
        }
    };

    return (
        <Paper
            role="region"
            aria-label={`شهادة الانتساب ${current.year}`}
            radius="md"
            p="md"
            mb="lg"
            withBorder
            sx={(t) => ({ borderColor: t.colors.teal[3], background: t.colors.teal[0], boxShadow: "0 4px 12px rgba(0,0,0,0.05)" })}
        >
            <Group position="apart" spacing="sm">
                <Group spacing="sm" noWrap>
                    <ThemeIcon color="teal" variant="filled" radius="xl" size={36}>
                        <Certificate size={20} />
                    </ThemeIcon>
                    <Box>
                        <Text weight={700} color="teal.9">شهادة الانتساب {current.year}</Text>
                        <Text size="xs" color="gray.7">
                            انتساب فريقك {current.clubName ? `لـ${current.clubName} ` : ""}معتمدٌ حتى 31 ديسمبر {current.year}م
                            {current.serial ? ` — ${current.serial}` : ""}
                            {current.issuedOn ? ` — صدرت ${certificateDate(current.issuedOn)}` : ""}
                        </Text>
                    </Box>
                </Group>
                <Group spacing="xs">
                    <Button size="xs" variant="light" color="teal" leftIcon={<Eye size={14} />} onClick={() => setPreview(true)}>عرض</Button>
                    <Button size="xs" color="teal" leftIcon={<Printer size={14} />} loading={loading} onClick={print}>طباعة</Button>
                    <Link href="/certificates" style={{ textDecoration: "none" }}>
                        <Button size="xs" variant="subtle" color="gray" component="span">كل السنوات</Button>
                    </Link>
                </Group>
            </Group>
            <CertificatePreviewModal id={current.id} opened={preview} onClose={() => setPreview(false)} />
        </Paper>
    );
};

export default CertificateCard;
