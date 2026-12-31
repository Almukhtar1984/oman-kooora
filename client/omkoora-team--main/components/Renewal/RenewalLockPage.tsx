import {
    Alert, Anchor, Badge, Box, Button, Center, Container, FileInput, Group, Loader, Paper, Stack, Text, TextInput, Title,
} from "@mantine/core";
import { AlertCircle, FileText, Lock, Logout, Upload } from "tabler-icons-react";
import React, { useEffect, useRef, useState } from "react";
import { Notyf } from "notyf";

import { useLogout, useSubmitPaymentReceipt, useTeamRenewal } from "../../graphql";
import { clearAuth } from "../../lib/helpers/authToken";
import { getImageUrl } from "../../lib/helpers/image";
import { lockCardState, lockMessageOf, ltrDate } from "../../lib/helpers/renewal";
import { PayOnlineButton } from "../OnlinePayment/PayOnlineButton";
import useStore from "../../store/useStore";

// «ينغلق النظام كامل» (العميل، 2026-12-31): الفريق يدخل باسمه وكلمة مروره فلا يرى إلا هذه الصفحة —
// «تجديد شهادة الانتساب» — يدفع إلكترونياً أو يرفع الإيصال. والخادم يرفض ما سواها، فلا قائمة ولا قسم.
//
// الدفع الإلكتروني الحقيقي يفتح اللوحة فور تأكيده. والإيصال المرفوع يبقيها مقفلة حتى يعتمده النادي،
// والمرفوض يظهر سببه ويُعاد رفعه.

const notyf = () => new Notyf({ position: { x: "right", y: "bottom" }, duration: 6000 });

function ReceiptForm({ claim, onSent }: { claim: any; onSent: () => void }) {
    const [reference, setReference] = useState("");
    const [receipt, setReceipt] = useState<File | null>(null);
    const [submit, { loading }] = useSubmitPaymentReceipt();
    const busy = useRef(false);

    const onSubmit = () => {
        if (!reference.trim()) { notyf().error("أدخل الرقم المرجعي للتحويل"); return; }
        if (!receipt) { notyf().error("أرفق صورة الإيصال"); return; }
        if (busy.current) return;
        busy.current = true;
        submit({
            variables: { id: claim.id, reference_number: reference.trim(), receipt },
            onCompleted: () => {
                busy.current = false;
                notyf().success("تم رفع الإيصال — يبقى عند النادي للمراجعة، وتُفتح اللوحة عند اعتماده");
                setReference(""); setReceipt(null);
                onSent();
            },
            onError: (error) => { busy.current = false; notyf().error(error?.message || "تعذّر رفع الإيصال"); },
        });
    };

    return (
        <Stack spacing="xs">
            <TextInput
                label="الرقم المرجعي للتحويل"
                placeholder="الرقم الذي يظهر في إشعار التحويل"
                value={reference}
                onChange={(event) => setReference(event.currentTarget.value)}
                withAsterisk
            />
            <FileInput
                label="صورة الإيصال"
                description="صورة (JPG / PNG) أو ملف PDF"
                accept="image/jpeg,image/jpg,image/png,application/pdf"
                value={receipt}
                onChange={setReceipt}
                withAsterisk
            />
            <Group position="right">
                <Button leftIcon={<Upload size={15} />} loading={loading} onClick={onSubmit}>إرسال الإيصال</Button>
            </Group>
        </Stack>
    );
}

function ClaimCard({ claim, canPay, onChanged }: { claim: any; canPay: boolean; onChanged: () => void }) {
    const state = lockCardState(claim, canPay);
    return (
        <Paper p="md" radius="md" withBorder data-claim={claim.id} data-state={state}>
            <Group position="apart" mb="xs">
                <Text weight={700} color="gray.8">
                    {claim.label || "انتساب فريق للنادي"}{claim.year ? ` — ${claim.year}` : ""}
                </Text>
                <Badge color="red" variant="light" size="lg">{Number(claim.amount).toLocaleString("en-US")} ر.ع</Badge>
            </Group>
            {claim.due_date && (
                <Text size="sm" color="red.7" mb="sm">انتهت المهلة في {ltrDate(claim.due_date)}</Text>
            )}

            {state === "review" && (
                <Alert color="blue" variant="light" title="إيصالك عند النادي للمراجعة">
                    <Text size="sm">تُفتح لوحة الفريق حين يعتمد النادي الإيصال.{claim.reference_number ? ` الرقم المرجعي: ${claim.reference_number}` : ""}</Text>
                    {claim.receipt && (
                        <Anchor href={getImageUrl(claim.receipt)} target="_blank" rel="noreferrer" size="sm">
                            <Group spacing={4} mt={4}><FileText size={14} /> الإيصال المرفوع</Group>
                        </Anchor>
                    )}
                </Alert>
            )}
            {state === "test" && (
                <Alert color="yellow" variant="light" title="دفعة تجريبية بلا مال">
                    <Text size="sm">الدفعة التجريبية لا تفتح اللوحة — تنتظر قرار النادي، أو ادفع دفعاً حقيقياً أو ارفع إيصالاً.</Text>
                </Alert>
            )}
            {state === "ask" && (
                <Alert color="gray" variant="light" icon={<Lock size={16} />}>
                    <Text size="sm">التجديد ودفعه لرئيس الفريق أو لمن له صلاحية المالية — اطلب منه الدفع أو رفع الإيصال.</Text>
                </Alert>
            )}
            {state === "pay" && (
                <Stack spacing="sm">
                    {claim.decision_note && (
                        <Alert color="red" variant="light" icon={<AlertCircle size={16} />} title="رفض النادي الإيصال">
                            <Text size="sm">{claim.decision_note} — أعد رفع الإيصال.</Text>
                        </Alert>
                    )}
                    <PayOnlineButton
                        fullWidth
                        idPayment={claim.id}
                        available={claim.online_payable}
                        test={claim.online_test}
                        onError={(message) => notyf().error(message)}
                    />
                    <ReceiptForm claim={claim} onSent={onChanged} />
                </Stack>
            )}
        </Paper>
    );
}

export function RenewalLockPage() {
    const userData = useStore((state: any) => state.userData);
    const { data, loading, refetch } = useTeamRenewal();
    const renewal = data?.teamRenewal;
    const [logOut, { loading: leaving }] = useLogout();

    // النادي مدّد أو أعفى أو اعتمد، أو وصل الدفع: تُفتح اللوحة دون تسجيل خروج.
    useEffect(() => {
        if (renewal && !renewal.locked && userData?.renewal_locked) {
            useStore.setState({ userData: { ...userData, renewal_locked: false } });
        }
    }, [renewal, userData]);

    const onLogout = () => logOut({
        onCompleted: () => {
            clearAuth();
            if (typeof window !== "undefined") window.location.replace("/login/");
        },
    });

    const teamName = userData?.person?.member?.team?.name;
    const claims = (renewal?.claims || []).filter((claim: any) => claim.renewal_stage === "locked");

    return (
        <Box bg="gray.0" sx={{ minHeight: "100vh" }} dir="rtl">
            <Box bg="white" py="sm" px="lg" sx={(theme) => ({ borderBottom: `1px solid ${theme.colors.gray[3]}` })}>
                <Group position="apart">
                    <Text weight={700} color="gray.8">{teamName || "لوحة الفريق"}</Text>
                    <Button variant="subtle" color="gray" leftIcon={<Logout size={16} />} loading={leaving} onClick={onLogout}>
                        تسجيل الخروج
                    </Button>
                </Group>
            </Box>
            <Container size="sm" py="xl">
                <Stack spacing="md">
                    <Group spacing={10}>
                        <Lock size={26} color="#c92a2a" />
                        <Title order={2} color="gray.9">تجديد شهادة الانتساب</Title>
                    </Group>
                    <Alert color="red" variant="filled" icon={<AlertCircle size={18} />}>
                        <Text size="sm" weight={600}>
                            {lockMessageOf(claims[0], renewal?.message)}
                        </Text>
                    </Alert>
                    {loading && !data ? (
                        <Center py="xl"><Loader variant="dots" /></Center>
                    ) : (
                        claims.map((claim: any) => (
                            <ClaimCard key={claim.id} claim={claim} canPay={Boolean(renewal?.canPay)} onChanged={() => { void refetch(); }} />
                        ))
                    )}
                </Stack>
            </Container>
        </Box>
    );
}

export default RenewalLockPage;
