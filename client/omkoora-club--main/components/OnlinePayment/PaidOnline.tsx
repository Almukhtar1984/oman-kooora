import { Badge, Group, Text } from "@mantine/core";
import React from "react";

import { isGatewayPayment, isTestPayment } from "../../lib/helpers/onlinePayment";

/** «مدفوع إلكترونياً» ورقم العملية — مكان الإيصال ورقمه. ولغير المدفوع إلكترونياً لا شيء. */
export function PaidOnline({ payment }: { payment: any }) {
    if (!isGatewayPayment(payment)) return null;
    return (
        <Group spacing={8} mt={4}>
            {isTestPayment(payment)
                ? <Badge color="red" variant="filled">دفع تجريبي — لم يُدفع مال</Badge>
                : <Badge color="teal" variant="filled">مدفوع إلكترونياً</Badge>}
            <Text size="sm" color="gray.7">
                رقم العملية: <strong>{payment.gateway_txn_id}</strong>
                {payment.paid_at ? ` — بتاريخ ${payment.paid_at}` : ""}
            </Text>
        </Group>
    );
}
