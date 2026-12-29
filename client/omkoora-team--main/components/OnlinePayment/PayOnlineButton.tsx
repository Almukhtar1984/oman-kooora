import { Button, ButtonProps, Text } from "@mantine/core";
import { CreditCard } from "tabler-icons-react";
import { useRouter } from "next/router";
import React, { useState } from "react";

import { useOnlinePaymentAvailable, useStartOnlinePayment } from "../../graphql";

// المال إلى حساب الجهة التي أصدرت المطالبة (2026-12-27): بلا حسابٍ مربوط لا زرّ.
// كالخادم (paymentAccounts.NO_ENTITY_ACCOUNT): لا حساب يُدفع إليه — لا المنصة ولا الجهة (2026-12-29).
export const NO_ENTITY_ACCOUNT = "الدفع الإلكتروني غير متاح الآن — ارفع إيصال التحويل";

interface Props extends Omit<ButtonProps, "children"> {
    idPayment: string;
    /**
     * من المطالبة نفسها (online_payable): للنادي الذي أصدرها حسابٌ مفعّل. وبلا قيمة
     * (مطالبةٌ لم تُطلب فيها) يُسأل الخادم عن نادي الفريق كما كان.
     */
    available?: boolean | null;
    /** يقول لماذا لا زرّ — في نافذة الدفع ولوحة الطلب، لا في كل سطرٍ من القائمة. */
    explain?: boolean;
    /** حساب النادي في الوضع التجريبي (online_test): بطاقةٌ تجريبية ولا مال يُدفع. */
    test?: boolean | null;
    onError: (message: string) => void;
}

/**
 * «ادفع إلكترونياً» — بجانب رفع الإيصال، ولا يظهر ما لم يربط مُصدر المطالبة حسابه.
 * يأخذ الفريق إلى صفحة Paymob: بيانات البطاقة تُكتب هناك ولا تمرّ بالمنصة.
 */
export function PayOnlineButton({ idPayment, available, explain = false, test = false, onError, ...button }: Props) {
    const router = useRouter();
    const known = available !== undefined && available !== null;
    const { data } = useOnlinePaymentAvailable(known);
    const [start, { loading }] = useStartOnlinePayment();
    // يبقى الزرّ مشغولاً حتى تنتقل الصفحة، فلا تُفتح دفعتان بضغطتين.
    const [leaving, setLeaving] = useState(false);

    const on = known ? Boolean(available) : Boolean(data?.onlinePaymentAvailable);
    if (!on) {
        return explain && (known || data) ? <Text size="xs" color="gray.6" mb="sm">{NO_ENTITY_ACCOUNT}</Text> : null;
    }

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
        <Button color={test ? "yellow" : "teal"} leftIcon={<CreditCard size={14} />} loading={loading || leaving} onClick={pay} {...button}>
            {test ? "ادفع إلكترونياً — تجريبي بلا مال" : "ادفع إلكترونياً"}
        </Button>
    );
}
