import { Button, ButtonProps } from "@mantine/core";
import { CreditCard } from "tabler-icons-react";
import { useRouter } from "next/router";
import React, { useState } from "react";

import { useOnlinePaymentAvailable, useStartOnlinePayment } from "../../graphql";

interface Props extends Omit<ButtonProps, "children"> {
    idPayment: string;
    onError: (message: string) => void;
}

/**
 * «ادفع إلكترونياً» — بجانب رفع الإيصال، ولا يظهر ما لم يُفعَّل الدفع الإلكتروني.
 * يأخذ الفريق إلى صفحة Paymob: بيانات البطاقة تُكتب هناك ولا تمرّ بالمنصة.
 */
export function PayOnlineButton({ idPayment, onError, ...button }: Props) {
    const router = useRouter();
    const { data } = useOnlinePaymentAvailable();
    const [start, { loading }] = useStartOnlinePayment();
    // يبقى الزرّ مشغولاً حتى تنتقل الصفحة، فلا تُفتح دفعتان بضغطتين.
    const [leaving, setLeaving] = useState(false);

    if (!data?.onlinePaymentAvailable) return null;

    const pay = () => {
        if (loading || leaving) return;
        start({
            variables: { idPayment },
            onCompleted: (result: any) => {
                const url = result?.startOnlinePayment?.checkout_url;
                if (!url) { onError("تعذّر فتح صفحة الدفع"); return; }
                setLeaving(true);
                void router.push(url);
            },
            onError: (error: any) => onError(error?.message || "تعذّر فتح صفحة الدفع"),
        });
    };

    return (
        <Button color="teal" leftIcon={<CreditCard size={14} />} loading={loading || leaving} onClick={pay} {...button}>
            ادفع إلكترونياً
        </Button>
    );
}
