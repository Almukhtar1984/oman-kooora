import { Button, Group, NumberInput, Stack, Text, Textarea } from "@mantine/core";
import { Edit } from "tabler-icons-react";
import React, { useEffect, useState } from "react";

import { useUpdateRequestPaymentAmount } from "../../graphql";
import { amountFieldProps, canEditAmount } from "../../lib/helpers/amountInput";
import { paymentSubject } from "../../lib/helpers/paymentSearch";

// «تعديل المبلغ» لمطالبةٍ خاطئة (موظف نادٍ، 2026-12-27): مبلغٌ جديد وسببٌ يراه الفريق.
// في الانتظار رفعاً أو خفضاً، وبعد رفع الإيصال خفضاً فقط والإيصال يبقى. والخادم يتحقق.

interface Props {
    payment: any;
    onDone: (message?: string) => void;
    onError: (message: string) => void;
}

export function EditAmount({ payment, onDone, onError }: Props) {
    const [open, setOpen] = useState(false);
    const [amount, setAmount] = useState<number | "">(Number(payment?.amount) || "");
    const [reason, setReason] = useState("");
    const [update, { loading }] = useUpdateRequestPaymentAmount();

    useEffect(() => { setOpen(false); setAmount(Number(payment?.amount) || ""); setReason(""); }, [payment?.id, payment?.amount, payment?.status]);

    if (!canEditAmount(payment)) return null;
    const afterReceipt = payment.status === "submitted";
    const current = Number(payment.amount);
    const next = Number(amount);
    const invalid = !(next > 0) || next === current || (afterReceipt && next > current) || !reason.trim();

    if (!open) {
        return (
            <Button size="xs" variant="subtle" color="gray" leftIcon={<Edit size={14} />} onClick={() => setOpen(true)}>
                تعديل المبلغ
            </Button>
        );
    }

    const save = () => update({
        variables: { id: payment.id, amount: next, reason: reason.trim() },
        onCompleted: (result: any) => onDone(result?.updateRequestPaymentAmount?.message),
        onError: (error: any) => onError(error?.message || "تعذّر تعديل المبلغ"),
    });

    return (
        <Stack spacing="xs" mt="sm">
            {/* لمن المطالبة التي يُعدَّل مبلغها (2026-12-29). */}
            {payment.subject && <Text size="sm" weight={600} color="gray.8">عن: {paymentSubject(payment)}</Text>}
            <NumberInput
                label="المبلغ الصحيح"
                description={afterReceipt
                    ? `رفع الفريق إيصاله — يُخفض المبلغ فقط (الحالي ${current} ر.ع)، والإيصال يبقى`
                    : `المبلغ الحالي ${current} ر.ع`}
                value={amount}
                onChange={(value) => setAmount(value === undefined ? "" : value)}
                min={0}
                max={afterReceipt ? current : undefined}
                precision={2}
                hideControls
                rightSection={<Text size="xs" color="gray.6" pr={8}>ر.ع</Text>}
                rightSectionWidth={40}
                {...amountFieldProps}
            />
            <Textarea
                label="سبب التعديل"
                description="يراه الفريق في الإشعار وفي خطّ الطلب"
                placeholder="مثل: العضو تحت 18 سنة"
                minRows={2}
                autosize
                value={reason}
                onChange={(event) => setReason(event.currentTarget.value)}
                withAsterisk
            />
            <Group spacing="xs">
                <Button size="xs" loading={loading} disabled={invalid} onClick={save}>
                    {next > 0 && next !== current ? `تعديل إلى ${next} ر.ع` : "تعديل المبلغ"}
                </Button>
                <Button size="xs" variant="subtle" color="gray" onClick={() => setOpen(false)}>رجوع</Button>
            </Group>
        </Stack>
    );
}
