import { Badge, Button, Group } from "@mantine/core";
import { useRouter } from "next/router";
import React from "react";
import { CalendarEvent, FileText } from "tabler-icons-react";

// أقسام «الاجتماعات والمحاضر» (وثيقة العميل، القسم 2). ما لم يُبنَ بعد لا يظهر.
// الملف نفسه في اللوحتين.

type Props = { active: "meetings" | "minutes"; waiting?: number | null };

export const SectionNav = ({ active, waiting }: Props) => {
    const router = useRouter();
    const item = (key: Props["active"], label: string, path: string, icon: React.ReactNode, badge?: React.ReactNode) => (
        <Button
            variant={active === key ? "filled" : "default"}
            leftIcon={icon}
            rightIcon={badge}
            aria-current={active === key ? "page" : undefined}
            onClick={() => router.push(path)}
        >
            {label}
        </Button>
    );
    return (
        <Group spacing="xs" mb="lg">
            {item("meetings", "الاجتماعات", "/meetings", <CalendarEvent size={18} />)}
            {item("minutes", "المحاضر", "/meetings/minutes", <FileText size={18} />,
                waiting ? <Badge color="red" variant="filled" size="sm">{waiting}</Badge> : undefined)}
        </Group>
    );
};

export default SectionNav;
