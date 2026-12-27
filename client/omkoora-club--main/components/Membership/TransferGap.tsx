import { Badge, Button, Stack, Text } from "@mantine/core";
import React from "react";

// «عضويته غير مكتملة» (طلبات النادي، 2026-12-27): من انتقل إلى النادي انتقالاً دائماً — لاعباً
// أو جهازاً فنياً — وليس له فيه عضوية معتمدة. شارةٌ لا تمنع شيئاً. ومن لم يُفتح طلب عضويته
// (انتقالٌ قديم، أو تعذّر فتحه عند الاعتماد) يفتحه النادي من هنا.

export type TransferGapKind = "no_card" | "missing" | "pending" | "rejected";

const LINE: Record<TransferGapKind, string> = {
    no_card: "أضف رقمه المدني في بطاقته، ثم افتح طلب عضويته",
    missing: "انتقل إلى ناديك انتقالاً دائماً ولم يُفتح طلب عضويته",
    pending: "طلب عضويته قيد المراجعة — يُكمل فريقه المستندات",
    rejected: "طلب عضويته مرفوض — يُعاد فتحه من «مسار الطلبات»",
};

type Props = {
    gap?: string | null;
    canOpen?: boolean;
    opening?: boolean;
    onOpen?: () => void;
};

export const TransferGap = ({ gap, canOpen = false, opening = false, onOpen }: Props) => {
    if (!gap || !(gap in LINE)) return null;
    const kind = gap as TransferGapKind;
    return (
        <Stack spacing={2} mt={4} align="flex-start">
            <Badge color={kind === "pending" ? "yellow" : kind === "rejected" ? "red" : "orange"} variant="light" size="sm">
                عضويته غير مكتملة
            </Badge>
            <Text size="xs" color="gray.6">{LINE[kind]}</Text>
            {kind === "missing" && canOpen && onOpen && (
                <Button size="xs" variant="light" compact loading={opening} onClick={onOpen}>
                    فتح طلب عضوية
                </Button>
            )}
        </Stack>
    );
};

export default TransferGap;
