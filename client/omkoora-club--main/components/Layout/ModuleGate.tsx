import { Alert, Button, Center, Stack, Text } from "@mantine/core";
import { Lock } from "tabler-icons-react";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { ReactElement } from "react";

import useStore from "../../store/useStore";
import { App, closedModule, disabledModulesOf, MODULE_LABELS } from "../../lib/helpers/clubModules";

// صفحةٌ في قسمٍ أطفأه السوبر أدمن: لا تُعرض لمن فتح رابطها، ويُقال له لماذا.
// الخادم يرفض عملياتها أيضاً — هذا للقارئ لا للحماية وحده.
// الملف نفسه في لوحتي النادي والفريق، و`app` وحده يختلف.

export function ModuleGate({ app, children }: { app: App; children: ReactElement }) {
    const router = useRouter();
    const userData = useStore((state: any) => state.userData);
    const closed = closedModule(app, router.pathname, disabledModulesOf(userData));

    if (!closed) return children;

    return (
        <Center py={80}>
            <Stack align="center" spacing="md" maw={460}>
                <Alert icon={<Lock size={18} />} color="gray" variant="light" title={`قسم «${MODULE_LABELS[closed]}» غير مفعّل`}>
                    <Text size="sm">
                        هذا القسم غير مفعّل لناديكم. للتفعيل تواصلوا مع إدارة المنصة.
                    </Text>
                </Alert>
                <Button component={Link} href="/" variant="light">العودة إلى الرئيسية</Button>
            </Stack>
        </Center>
    );
}
