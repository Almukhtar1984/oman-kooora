import { Box, Button, Container, Group, Loader, Paper, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { AlertTriangle, Check, Clock, X } from "tabler-icons-react";
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useEffect, useRef, useState } from "react";

import { useOnlinePayment, useRefreshOnlinePayment } from "../../../graphql";

// «نتيجة الدفع»: حيث تعيد Paymob الفريق بعد الدفع.
//
// تعرض ما يعرفه الخادم وحده. رابط العودة يقول success=true، وهو يُكتب باليد — فلا
// يُؤخذ منه إلا رقم الدفعة ليُسأل عنها. والإشعار قد يتأخر عن العودة ثواني، فتنتظره
// الصفحة، ثم تطلب من الخادم أن يسأل Paymob مرةً.

const POLL_MS = 3000;
const ASK_AFTER_MS = 5000;
const GIVE_UP_MS = 60000;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) || null;

/** رقم الدفعة: من المسار، أو مما تلحقه Paymob بالرابط المسجّل في لوحتها. */
export const paymentRef = (query: Record<string, string | string[] | undefined>) =>
    first(query.ref) || first(query.merchant_order_id) || first(query.order);

export default function PaymentResult() {
    const router = useRouter();
    const ref = router.isReady ? paymentRef(router.query) : null;
    const [waiting, setWaiting] = useState(true);
    const asked = useRef(false);

    const { data, loading, error, refetch, stopPolling } = useOnlinePayment(ref, waiting ? POLL_MS : 0);
    const [refresh, { loading: asking }] = useRefreshOnlinePayment();
    const payment = data?.onlinePayment;
    const pending = payment?.status === "pending";

    useEffect(() => {
        if (payment && !pending) { setWaiting(false); stopPolling?.(); }
    }, [payment, pending, stopPolling]);

    const ask = () => refresh({ variables: { ref: ref as string }, onCompleted: () => refetch(), onError: () => undefined });

    useEffect(() => {
        if (!pending || asked.current) return;
        const askTimer = setTimeout(() => { asked.current = true; ask(); }, ASK_AFTER_MS);
        const stopTimer = setTimeout(() => setWaiting(false), GIVE_UP_MS);
        return () => { clearTimeout(askTimer); clearTimeout(stopTimer); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pending]);

    const back = (label: string, variant: "filled" | "outline" = "filled") => (
        <Link href="/payments" passHref legacyBehavior><Button component="a" variant={variant}>{label}</Button></Link>
    );

    const what = payment ? `${payment.label ? `رسوم ${payment.label}: ` : ""}${Number(payment.amount).toLocaleString("en-US")} ر.ع` : "";

    let view;
    if (!router.isReady || (ref && loading && !data)) {
        view = <Loader variant="dots" />;
    } else if (!payment) {
        view = (
            <Result icon={<AlertTriangle />} color="orange" title={error ? "تعذّر عرض نتيجة الدفع" : "لا توجد عملية دفع بهذا الرقم"}
                text="حال مطالباتك كلها في «المدفوعات».">
                {back("المدفوعات")}
            </Result>
        );
    } else if (payment.status === "paid") {
        view = (
            <Result
                icon={payment.unapplied ? <AlertTriangle /> : <Check />}
                color={payment.unapplied ? "orange" : "teal"}
                title={payment.unapplied ? "وصلت دفعتك ولم تُحتسب على المطالبة" : "تم الدفع"}
                text={payment.unapplied
                    ? "كانت المطالبة قد سُدّدت أو سُحبت. راجع ناديك برقم العملية."
                    : "بانتظار اعتماد النادي."}
            >
                <Text color="gray.8" weight={600}>{what}</Text>
                <Text size="sm" color="gray.7">رقم العملية: <strong>{payment.gateway_txn_id}</strong>{payment.paid_at ? ` — ${payment.paid_at}` : ""}</Text>
                {payment.test && <Text size="sm" color="red.7">دفع تجريبي — لم يُخصم مال.</Text>}
                {back("المدفوعات")}
            </Result>
        );
    } else if (payment.status === "failed") {
        view = (
            <Result icon={<X />} color="red" title="لم تتم عملية الدفع" text="المطالبة ما زالت قائمة. أعد المحاولة، أو ارفع إيصال التحويل.">
                <Text color="gray.8" weight={600}>{what}</Text>
                {back("العودة إلى المدفوعات")}
            </Result>
        );
    } else {
        view = (
            <Result
                icon={waiting ? <Loader size="sm" color="white" /> : <Clock />} color="blue"
                title={waiting ? "ننتظر تأكيد الدفع" : "لم يصل تأكيد الدفع بعد"}
                text={waiting
                    ? "يصل التأكيد عادةً خلال ثوانٍ. لا تدفع مرةً أخرى."
                    : "إن خُصم المبلغ فستُحتسب دفعتك حين يصل التأكيد. لا تدفع مرةً أخرى قبل أن تتحقق."}
            >
                <Text color="gray.8" weight={600}>{what}</Text>
                {!waiting && (
                    <Group position="center" spacing="xs">
                        <Button loading={asking} onClick={ask}>تحقّق الآن</Button>
                        {back("المدفوعات", "outline")}
                    </Group>
                )}
            </Result>
        );
    }

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>نتيجة الدفع</title></Head>
            <Container size="xs" py={60}>
                <Paper withBorder radius="md" p="xl">
                    <Stack align="center" spacing="md">{view}</Stack>
                </Paper>
            </Container>
        </Box>
    );
}

function Result({ icon, color, title, text, children }: any) {
    return (
        <>
            <ThemeIcon size={56} radius="xl" color={color}>{icon}</ThemeIcon>
            <Title order={3} color="gray.8" align="center">{title}</Title>
            <Text size="sm" color="gray.6" align="center">{text}</Text>
            {children}
        </>
    );
}
