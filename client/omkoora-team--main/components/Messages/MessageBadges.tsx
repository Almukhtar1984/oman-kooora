import { Badge, Text } from "@mantine/core";
import React from "react";
import { DRAFT_LABEL, messagePriority, messageStatusColor, messageStatusLabel } from "../../lib/helpers/messages";

// شارات نظام المراسلات (العميل، 2026-12-08): رقم المعاملة، وحالتها، والأولوية.
// الملف نفسه في لوحتي النادي والفريق.

/** رقم المعاملة — لاتينيٌّ يُقرأ من اليسار وسط سطرٍ عربي، والمسودة بلا رقم. */
export const ReferenceText = ({ reference, draft }: { reference?: string | null; draft?: boolean | null }) => {
    if (draft) return <Badge color="gray" variant="outline" size="sm">{DRAFT_LABEL}</Badge>;
    if (!reference) return <Text size="sm" color="dimmed">—</Text>;
    return (
        <Text size="sm" dir="ltr" ff="monospace" sx={{ whiteSpace: "nowrap" }} data-reference>
            {reference}
        </Text>
    );
};

/** حالة المعاملة. ما سبق النظام بلا حالة حتى يضعها المستقبِل. */
export const MessageStatusBadge = ({ status }: { status?: string | null }) => {
    const label = messageStatusLabel(status);
    if (!label) return <Text size="sm" color="dimmed">—</Text>;
    return <Badge color={messageStatusColor(status)} variant="light">{label}</Badge>;
};

export const PriorityBadge = ({ priority }: { priority?: string | null }) => {
    const found = messagePriority(priority);
    if (!found) return <Text size="sm" color="dimmed">—</Text>;
    return <Badge color={found.color}>{found.label}</Badge>;
};
