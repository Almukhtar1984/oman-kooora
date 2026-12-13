import { Anchor, Group, Text } from "@mantine/core";
import Link from "next/link";
import React from "react";
import { useMeetingSearchElsewhere } from "../../graphql";

// البحث نفسه في المحاضر والقرارات (وثيقة العميل، القسم 12: «بحث شامل في جميع الاجتماعات
// والمحاضر والقرارات»). الملف نفسه في اللوحتين.

export const SearchElsewhere = ({ search }: { search: string }) => {
    const { data } = useMeetingSearchElsewhere(search);
    const minutes = data?.meetingMinutesList?.total || 0;
    const decisions = data?.meetingDecisions?.total || 0;
    if (!search || (!minutes && !decisions)) return null;
    const query = encodeURIComponent(search);
    return (
        <Group spacing="md" mb="md">
            <Text size="sm" color="dimmed">ويطابق البحث أيضاً:</Text>
            {minutes ? <Anchor component={Link} size="sm" href={`/meetings/minutes?tab=all&search=${query}`}>المحاضر ({minutes})</Anchor> : null}
            {decisions ? <Anchor component={Link} size="sm" href={`/meetings/decisions?tab=all&search=${query}`}>القرارات ({decisions})</Anchor> : null}
        </Group>
    );
};

export default SearchElsewhere;
