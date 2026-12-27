// بطاقة الاستمارة المحفوظة: رقمها وحالها وخاناتها، والعرض والتوقيع (العميل، 2026-12-20).
import React from "react";
import { Alert, Badge, Button, Group, Paper, Stack, Text } from "@mantine/core";
import { AlertTriangle, Check, Eye, Signature } from "tabler-icons-react";

import { EFORM_STATUS_BADGES, EFORM_STATUS_COLORS } from "../../lib/helpers/eForms";

export type EFormCardView = {
    id: string;
    form_label?: string | null;
    serial?: string | null;
    version?: number | null;
    status?: string | null;
    statusCode?: string | null;
    statusLabel?: string | null;
    subject?: string | null;
    request_label?: string | null;
    stage_label?: string | null;
    changedSince?: boolean | null;
    canSign?: boolean | null;
    signBlocker?: string | null;
    mySlot?: string | null;
    slots?: {
        key: string; label: string; party?: string | null; open?: boolean | null; opensLabel?: string | null;
        signed?: boolean | null; signerName?: string | null; signerTitle?: string | null; signedAt?: string | null;
    }[] | null;
};

type Props = {
    form: EFormCardView;
    onView: (form: EFormCardView) => void;
    onSign: (form: EFormCardView) => void;
    /** في درج الطلب يُعرف صاحبه، فلا يُكرَّر اسمه. */
    showSubject?: boolean;
};

const slotLine = (slot: NonNullable<EFormCardView["slots"]>[number]) => {
    if (slot.signed) return `${slot.label}: ${[slot.signerName, slot.signerTitle].filter(Boolean).join(" — ") || "موقّعة"}`;
    if (slot.open) return `${slot.label}${slot.party ? ` (${slot.party})` : ""}: بانتظار التوقيع`;
    return `${slot.label}${slot.party ? ` (${slot.party})` : ""}: تُفتح ${slot.opensLabel || "لاحقاً"}`;
};

export const EFormCard = ({ form, onView, onSign, showSubject = false }: Props) => {
    const cancelled = form.status === "cancelled";
    const mySlot = (form.slots || []).find((slot) => slot.key === form.mySlot) || null;
    return (
        <Paper withBorder radius="md" p="sm" data-testid="eform-card" bg={cancelled ? "gray.0" : "white"}>
            <Stack spacing={6}>
                <Group position="apart" noWrap align="flex-start">
                    <Stack spacing={0} sx={{ minWidth: 0 }}>
                        <Text weight={700} size="sm" color={cancelled ? "dimmed" : undefined}>
                            {form.form_label} {form.serial}{form.version && form.version > 1 ? ` — الإصدار ${form.version}` : ""}
                        </Text>
                        {showSubject && (form.subject || form.request_label) ? (
                            <Text size="xs" color="dimmed">{[form.subject, form.request_label, form.stage_label].filter(Boolean).join(" — ")}</Text>
                        ) : null}
                    </Stack>
                    <Badge color={EFORM_STATUS_COLORS[form.statusCode || ""] || "gray"} variant="light" sx={{ flexShrink: 0 }}>
                        {EFORM_STATUS_BADGES[form.statusCode || ""] || form.statusLabel}
                    </Badge>
                </Group>
                {form.statusLabel && form.statusLabel !== EFORM_STATUS_BADGES[form.statusCode || ""] ? (
                    <Text size="xs" color={form.statusCode === "awaiting" ? "orange.8" : "dimmed"}>{form.statusLabel}</Text>
                ) : null}
                {(form.slots || []).length ? (
                    <Stack spacing={2}>
                        {(form.slots || []).map((slot) => (
                            <Group key={slot.key} spacing={6} noWrap>
                                {slot.signed ? <Check size={14} color="teal" /> : <Text size="xs" color="dimmed">•</Text>}
                                <Text size="xs" color={slot.signed ? "teal.8" : "dimmed"}>{slotLine(slot)}</Text>
                            </Group>
                        ))}
                    </Stack>
                ) : null}
                {form.changedSince ? (
                    <Alert color="orange" icon={<AlertTriangle size={14} />} p="xs">
                        <Text size="xs">تغيّرت بيانات الطلب بعد التوقيع — الموقَّع باقٍ كما وُقّع.</Text>
                    </Alert>
                ) : null}
                <Group spacing="xs">
                    <Button size="xs" variant="light" leftIcon={<Eye size={14} />} onClick={() => onView(form)}>عرض وطباعة</Button>
                    {!cancelled && form.canSign ? (
                        <Button size="xs" leftIcon={<Signature size={14} />} onClick={() => onSign(form)}>
                            {mySlot ? `توقيع: ${mySlot.label}` : "توقيع"}
                        </Button>
                    ) : null}
                </Group>
                {!cancelled && !form.canSign && form.signBlocker ? (
                    <Text size="xs" color="dimmed">{form.signBlocker}</Text>
                ) : null}
            </Stack>
        </Paper>
    );
};

export default EFormCard;
