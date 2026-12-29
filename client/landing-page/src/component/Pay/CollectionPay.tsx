import {
    Alert, Badge, Box, Button, Center, Container, Divider, Group, Image, Loader, NumberInput, Paper, Stack, Text, TextInput,
    Title,
} from "@mantine/core";
import {AlertCircle, Check, Clock, CreditCard, Lock, Printer} from "tabler-icons-react";
import Head from "next/head";
import React, {useEffect, useRef, useState} from "react";

import {usePublicCollection, useRefreshCollectionPayment, useStartCollectionPayment} from "@/graphql";

// صفحة الدفع العامة لتحصيلات الفريق (2026-12-27): omkooora.com/pay/<الرابط>.
//
// بلا تسجيل دخول: الرابط (256 بت) هو الإذن. تعرض اسم الفريق والسبب والمبلغ واسم صاحب
// الرابط وحده، وزرّ الدفع إلى صفحة Paymob بحساب الفريق — بيانات البطاقة تُكتب هناك ولا
// تمرّ بالمنصة. وبعد الدفع: الإيصال، قابلٌ للطباعة والحفظ PDF. وحال الدفعة من الخادم
// وحده، لا مما يقوله رابط العودة. وحين يُطفأ «ربط حسابات الفرق» (2026-12-29) يقول الرابط إن الدفع متوقف مؤقتاً.

const money = (value: number | null | undefined) =>
    `${Number(value || 0).toLocaleString("en-US", {maximumFractionDigits: 3})} ر.ع`;

const Row = ({label, value}: { label: string; value?: React.ReactNode }) => (
    <Group position="apart" noWrap spacing="sm">
        <Text size="sm" color="gray.6">{label}</Text>
        <Text size="sm" weight={600} color="gray.8" sx={{textAlign: "left"}}>{value || "—"}</Text>
    </Group>
);

export function Receipt({receipt}: { receipt: any }) {
    return (
        <Paper p="lg" radius="md" withBorder className="receipt">
            <Group position="apart" mb="sm">
                <Group spacing={8}>
                    <Check size={20} color={receipt.test ? "#f08c00" : "#0ca678"}/>
                    <Title order={4} color="gray.8">{receipt.test ? "إيصال تجريبي — لم يُدفع مال" : "إيصال دفع إلكتروني"}</Title>
                </Group>
                {receipt.test && <Badge color="yellow" variant="filled">تجريبي — بلا مال</Badge>}
            </Group>
            {receipt.test && (
                <Alert color="yellow" radius="md" mb="sm" icon={<AlertCircle size={18}/>}>
                    دُفعت هذه ببطاقة Paymob تجريبية ولم يصل أي مال إلى الفريق. ليست إيصال دفع.
                </Alert>
            )}
            <Stack spacing={8}>
                <Row label="رقم الإيصال" value={<span dir="ltr">{receipt.receipt_no}</span>}/>
                <Row label="الدافع" value={receipt.payer_name}/>
                <Row label="المبلغ" value={money(receipt.amount)}/>
                <Row label="التاريخ (توقيت مسقط)" value={<span dir="ltr">{receipt.paid_at}</span>}/>
                <Row label="الفريق" value={receipt.team_name}/>
                <Row label="المطالبة" value={receipt.title}/>
                <Row label="رقم العملية" value={<span dir="ltr">{receipt.gateway_txn_id}</span>}/>
            </Stack>
            <Divider my="md"/>
            <Text size="xs" color="gray.6">
                {receipt.test ? "تجربةٌ للدفع الإلكتروني فقط." : "دُفع المبلغ عبر Paymob إلى حساب الفريق مباشرة. احتفظ بهذا الإيصال."}
            </Text>
            <Button mt="md" variant="light" leftIcon={<Printer size={16}/>} className="no-print" onClick={() => window.print()}>
                طباعة / حفظ PDF
            </Button>
        </Paper>
    );
}

type Props = { token: string | null; result?: boolean };

export function CollectionPay({token, result = false}: Props) {
    // صفحة النتيجة: يُسأل الخادم مرةً (فيسأل Paymob عن دفعةٍ معلّقة)، ثم يُتابَع حتى يصل الإشعار.
    const [refresh] = useRefreshCollectionPayment();
    const [asked, setAsked] = useState(!result);
    const [polls, setPolls] = useState(0);
    const {data, loading, error, refetch} = usePublicCollection(asked ? token : null);
    const [start, {loading: starting}] = useStartCollectionPayment();
    const [amount, setAmount] = useState<number | "">("");
    const [name, setName] = useState("");
    const [problem, setProblem] = useState<string | null>(null);
    const [leaving, setLeaving] = useState(false);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        if (!result || !token || asked) return;
        refresh({variables: {token}}).catch(() => undefined).finally(() => setAsked(true));
    }, [result, token, asked, refresh]);

    const view = data?.publicCollection;

    // الإشعار قد يتأخر ثوانيَ عن العودة: متابعةٌ كل أربع ثوانٍ، دقيقتين على الأكثر.
    useEffect(() => {
        if (!result || !view?.pending || view?.paid || polls >= 30) return;
        timer.current = setTimeout(() => { setPolls((n) => n + 1); void refetch(); }, 4000);
        return () => { if (timer.current) clearTimeout(timer.current); };
    }, [result, view, polls, refetch]);

    const pay = () => {
        if (!token || starting || leaving) return;
        setProblem(null);
        if (view?.open_amount && !(Number(amount) >= 0.1)) { setProblem("اكتب المبلغ (0.1 ر.ع على الأقل)"); return; }
        start({
            variables: {token, amount: view?.open_amount ? Number(amount) : null, name: view?.kind === "open" ? name.trim() || null : null},
            onCompleted: (res: any) => {
                const url = res?.startCollectionPayment?.checkout_url;
                if (!url) { setProblem("تعذّر فتح صفحة الدفع"); return; }
                setLeaving(true);
                window.location.href = url;
            },
            onError: (err: any) => setProblem(err?.message || "تعذّر فتح صفحة الدفع"),
        });
    };

    const waiting = loading || !asked || (!data && !error);

    return (
        <Box bg="gray.0" sx={{minHeight: "100vh"}}>
            <Head>
                <title>{view?.team_name ? `الدفع — ${view.team_name}` : "الدفع الإلكتروني"}</title>
                {/* رابطٌ خاص هو الإذن: لا يُفهرس، ولا يُرسل إلى موقعٍ آخر في Referer. */}
                <meta name="robots" content="noindex, nofollow"/>
                <meta name="referrer" content="no-referrer"/>
                <style>{"@media print { .no-print { display: none !important; } body { background: #fff; } }"}</style>
            </Head>
            <Container size={480} py={32}>
                <Center mb="lg" className="no-print">
                    <Image src="/logo.jpg" alt="منصة الطموح" width={72} height={72} radius="md"/>
                </Center>

                {waiting ? (
                    <Center py={60}><Loader variant="dots"/></Center>
                ) : !view ? (
                    <Alert icon={<AlertCircle size={18}/>} color="red" radius="md" title="الرابط غير صحيح">
                        تأكد من الرابط كما وصلك، أو اطلب رابطاً جديداً من الفريق.
                    </Alert>
                ) : view.paid && view.receipt ? (
                    <Stack spacing="md">
                        {result && <Alert icon={<Check size={18}/>} color="teal" radius="md" className="no-print">تمّ الدفع — شكراً لك.</Alert>}
                        <Receipt receipt={view.receipt}/>
                    </Stack>
                ) : (
                    <Paper p="lg" radius="md" withBorder>
                        <Text size="sm" color="gray.6">{view.team_name}</Text>
                        <Title order={3} color="gray.8" mb={4}>{view.title}</Title>
                        <Group spacing={6} mb="md">
                            <Badge variant="light">{view.reason}</Badge>
                            {view.test && <Badge color="yellow" variant="light">تجريبي — بلا مال</Badge>}
                        </Group>
                        <Stack spacing={8} mb="md">
                            {view.payer_name && <Row label="الدافع" value={view.payer_name}/>}
                            <Row label="المبلغ" value={view.open_amount ? "تختاره أنت" : money(view.amount)}/>
                            {view.due_date && <Row label="تاريخ الاستحقاق" value={<span dir="ltr">{view.due_date}</span>}/>}
                            {view.note && <Text size="sm" color="gray.7">{view.note}</Text>}
                        </Stack>
                        {view.previous_test && (
                            <Alert color="yellow" radius="md" mb="md" icon={<AlertCircle size={18}/>}>
                                دفعتك السابقة كانت تجريبية ولم يصل بها مال — ادفع الآن.
                            </Alert>
                        )}
                        {view.reversed && (
                            <Alert color="orange" radius="md" mb="md" icon={<AlertCircle size={18}/>}>
                                استُرجعت دفعتك السابقة، فلم تعد محسوبة.
                            </Alert>
                        )}

                        {view.status === "cancelled" ? (
                            <Alert icon={<Lock size={18}/>} color="gray" radius="md">أُلغيت هذه المطالبة — لا دفع بها.</Alert>
                        ) : result && view.pending ? (
                            <Alert icon={<Clock size={18}/>} color="blue" radius="md">
                                نتحقق من دفعتك عند Paymob… ستظهر هنا خلال لحظات. إن خُصم المبلغ فلا تدفع ثانية.
                            </Alert>
                        ) : !view.payable ? (
                            <Alert icon={<AlertCircle size={18}/>} color="orange" radius="md">
                                الدفع الإلكتروني متوقف مؤقتاً لهذا الفريق — تواصل معه.
                            </Alert>
                        ) : (
                            <Stack spacing="sm">
                                {result && <Alert color="orange" radius="md" icon={<AlertCircle size={18}/>}>لم تكتمل الدفعة — يمكنك المحاولة مجدداً.</Alert>}
                                {view.kind === "open" && (
                                    <TextInput label="اسمك (اختياري)" placeholder="يظهر للفريق وفي الإيصال" maxLength={60}
                                        value={name} onChange={(e) => setName(e.currentTarget.value)}/>
                                )}
                                {view.open_amount && (
                                    <NumberInput label="المبلغ (ر.ع)" min={0.1} max={5000} precision={3} hideControls withAsterisk
                                        value={amount} onChange={(v) => setAmount(v === "" ? "" : Number(v))}/>
                                )}
                                {problem && <Text size="sm" color="red.7">{problem}</Text>}
                                <Button size="md" color="teal" leftIcon={<CreditCard size={18}/>} loading={starting || leaving} onClick={pay}>
                                    ادفع{view.open_amount ? "" : ` ${money(view.amount)}`} بالبطاقة
                                </Button>
                                <Text size="xs" color="gray.6" align="center">
                                    تنتقل إلى صفحة Paymob الآمنة، ويذهب المبلغ إلى حساب الفريق مباشرة.
                                </Text>
                            </Stack>
                        )}
                    </Paper>
                )}
            </Container>
        </Box>
    );
}
