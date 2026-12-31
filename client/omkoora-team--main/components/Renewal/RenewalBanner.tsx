import { Alert, Button, Group, Text } from "@mantine/core";
import { AlertTriangle, FileCheck } from "tabler-icons-react";
import Link from "next/link";
import React from "react";

import { useTeamRenewal } from "../../graphql";
import { bannerOf } from "../../lib/helpers/renewal";

// الشريط الأحمر في كل صفحات لوحة الفريق (العميل، 2026-12-31): «الرجاء تجديد شهادة الانتساب»،
// والأيام الباقية، وزرّ «جدّد الآن» إلى المطالبة نفسها في «المدفوعات».

export function RenewalBanner() {
    const { data } = useTeamRenewal();
    const banner = bannerOf(data?.teamRenewal?.claims);
    if (!banner) return null;

    if (banner.tone === "review") {
        return (
            <Alert icon={<FileCheck size={18} />} color="blue" variant="light" mb="md" role="status">
                <Text size="sm" weight={600}>{banner.text}</Text>
            </Alert>
        );
    }

    return (
        <Alert
            icon={<AlertTriangle size={18} />}
            color="red"
            variant="filled"
            mb="md"
            role="alert"
            aria-label="تجديد شهادة الانتساب"
        >
            <Group position="apart" noWrap spacing="sm">
                <Text size="sm" weight={600}>{banner.text}</Text>
                <Link href={`/payments?pay=${banner.claim.id}`} passHref legacyBehavior>
                    <Button component="a" size="xs" color="gray" variant="white" sx={{ flexShrink: 0 }}>جدّد الآن</Button>
                </Link>
            </Group>
        </Alert>
    );
}

export default RenewalBanner;
