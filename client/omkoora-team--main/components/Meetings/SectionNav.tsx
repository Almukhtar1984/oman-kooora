import { Badge, Button, Group } from "@mantine/core";
import { useRouter } from "next/router";
import React from "react";
import { CalendarEvent, FileText, Gavel, Inbox, ReportAnalytics } from "tabler-icons-react";

// أقسام «الاجتماعات والمحاضر» (وثيقة العميل، القسم 2)، وعلى كلٍّ ما ينتظر المستخدم فيه.
// الملف نفسه في اللوحتين.

type Section = "meetings" | "minutes" | "teams" | "decisions" | "reports";
type Props = { active: Section; dash?: any };

export const SectionNav = ({ active, dash }: Props) => {
    const router = useRouter();
    const item = (key: Section, label: string, path: string, icon: React.ReactNode, waiting?: number | null) => (
        <Button
            variant={active === key ? "filled" : "default"}
            leftIcon={icon}
            rightIcon={waiting ? <Badge color="red" variant="filled" size="sm">{waiting}</Badge> : undefined}
            aria-current={active === key ? "page" : undefined}
            onClick={() => router.push(path)}
        >
            {label}
        </Button>
    );
    return (
        <Group spacing="xs" mb="lg">
            {item("meetings", "الاجتماعات", "/meetings", <CalendarEvent size={18} />, dash?.pendingInvitations)}
            {item("minutes", "المحاضر", "/meetings/minutes", <FileText size={18} />, dash?.minutesMine)}
            {dash?.receivesTeamMinutes ? item("teams", "محاضر الفرق", "/meetings/team-minutes", <Inbox size={18} />, dash.teamMinutesWaiting) : null}
            {item("decisions", "القرارات", "/meetings/decisions", <Gavel size={18} />, dash?.decisions?.mine)}
            {dash?.canView ? item("reports", "التقارير", "/meetings/reports", <ReportAnalytics size={18} />) : null}
        </Group>
    );
};

export default SectionNav;
