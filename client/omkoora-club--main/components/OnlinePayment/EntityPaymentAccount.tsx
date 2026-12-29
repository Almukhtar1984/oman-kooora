import {
    ActionIcon, Alert, Badge, Box, Button, Container, CopyButton, Group, Loader, Modal, Paper, PasswordInput,
    Stack, Switch, Text, TextInput, ThemeIcon, Title,
} from "@mantine/core";
import {
    AlertTriangle, BuildingBank, Check, CircleCheck, Copy, CreditCard, DeviceFloppy, InfoCircle, Lock, PlugConnected,
} from "tabler-icons-react";
import Head from "next/head";
import React, { useEffect, useState } from "react";
import { Notyf } from "notyf";

import {
    GatewayMode, useMyPaymentAccount, useSaveMyPaymentAccount, useSetMyPaymentAccountActive, useTestMyPaymentAccount,
} from "../../graphql";

// «الدفع الإلكتروني» للجهة (2026-12-27): حساب Paymob الخاص بالنادي أو الفريق.
//
// الجهة تفتح حساب تاجر باسمها وتلصق مفاتيحه هنا، والمال يذهب إليها من صفحة Paymob مباشرة. والمفاتيح
// تُحفظ مشفّرة ولا تُعرض أبداً. ومنذ 2026-12-29 وراء مفتاحٍ عند السوبر أدمن، مطفأ افتراضياً: «ربط حسابات
// الأندية» للنادي (مطفأً: رسومه إلى حساب المنصة)، و«ربط حسابات الفرق» للفريق (مطفأً: لا تحصيلات إلكترونية).
// مطفأً لا تظهر الصفحة في القائمة، ومن فتحها برابطها يُقال له ذلك، والخادم يرفض الحفظ والاختبار والتفعيل.
// الملف نفسه في لوحتي النادي والفريق.

export const MODE_LABEL: Record<GatewayMode, string> = { test: "التجريبي", live: "الحقيقي" };

type KeyField = "secret_key" | "public_key" | "hmac_secret" | "api_key";

export const KEYS: { field: KeyField; label: string; hint: string }[] = [
    { field: "secret_key", label: "المفتاح السري — Secret Key", hint: "يحتوي sk_test أو sk_live" },
    { field: "public_key", label: "المفتاح العام — Public Key", hint: "يحتوي pk_test أو pk_live" },
    { field: "hmac_secret", label: "سرّ التوقيع — HMAC Secret", hint: "به نتأكد أن إشعار الدفع من Paymob" },
    { field: "api_key", label: "مفتاح الـAPI — API Key", hint: "اختياري: به نسأل Paymob عن دفعةٍ تأخّر إشعارها" },
];

const EMPTY: Record<KeyField, string> = { secret_key: "", public_key: "", hmac_secret: "", api_key: "" };

const notyf = () => new Notyf({ duration: 4000, ripple: true, position: { x: "right", y: "bottom" } });

const CopyRow = ({ label, value, description }: { label: string; value: string; description?: string }) => (
    <TextInput
        label={label}
        description={description}
        value={value}
        readOnly
        styles={{ input: { direction: "ltr", textAlign: "left" } }}
        rightSection={
            <CopyButton value={value}>
                {({ copied, copy }) => (
                    <ActionIcon onClick={copy} aria-label={`نسخ ${label}`} color={copied ? "teal" : "gray"}>
                        {copied ? <Check size={16} /> : <Copy size={16} />}
                    </ActionIcon>
                )}
            </CopyButton>
        }
    />
);

/** من يدفع لهذه الجهة، وماذا يرى حين تفعّل حسابها. */
const PAYERS: Record<string, { who: string; what: string; testNote: string }> = {
    club: {
        who: "فرق ناديك", what: "رسوم الطلبات والغرامات ومطالبات النادي",
        testNote: "كل دفعةٍ منها تظهر «تجريبي — بلا مال». لا تعتمدها: ارفضها فتعود بانتظار الدفع.",
    },
    team: {
        who: "أعضاء فريقك وداعموه", what: "تحصيلات الفريق (الاشتراكات والمساهمات والدعم)",
        testNote: "كل دفعةٍ منها تظهر «تجريبي — بلا مال» ولا تدخل المحصّل، ويدفع أصحابها حقاً حين تفعّل الوضع الحقيقي.",
    },
};

export function EntityPaymentAccount() {
    const { data, loading, error, refetch } = useMyPaymentAccount();
    const [save, { loading: saving }] = useSaveMyPaymentAccount();
    const [setActive, { loading: switching }] = useSetMyPaymentAccountActive();
    const [test, { loading: testing }] = useTestMyPaymentAccount();

    const entity = data?.myPaymentAccount;
    const payers = PAYERS[entity?.owner_type] || PAYERS.club;
    // يفتح على الوضع المفعّل، محسوباً من البيانات.
    const [picked, setMode] = useState<GatewayMode | null>(null);
    const activeMode = entity?.accounts?.find((item: any) => item.active)?.mode as GatewayMode | undefined;
    const mode: GatewayMode = picked || activeMode || "test";
    const account = entity?.accounts?.find((item: any) => item.mode === mode);

    const [keys, setKeys] = useState(EMPTY);
    const [card, setCard] = useState("");
    const [omannet, setOmannet] = useState("");
    const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
    // تفعيل التجريبي لجهةٍ حقيقية يُسأل عنه: مطالباتها الحقيقية «تُدفع» به بلا مال (مراجعة 2026-12-27).
    const [confirmTest, setConfirmTest] = useState(false);

    useEffect(() => {
        setKeys(EMPTY);
        setCard(account?.integration_card || "");
        setOmannet(account?.integration_omannet || "");
        setTestResult(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, data]);

    const run = async (work: () => Promise<string | undefined>, fallback: string) => {
        // يبقى على الوضع الذي يعمل فيه: إيقاف الحقيقي (أو تبديل مفاتيحه) لا ينقل الصفحة إلى التجريبي.
        setMode(mode);
        try {
            const message = await work();
            if (message) notyf().success(message);
            await refetch();
        } catch (failure: any) {
            notyf().error(failure?.message || fallback);
        }
    };

    const onSave = () => run(async () => {
        const typed = Object.fromEntries(Object.entries(keys).filter(([, value]) => value.trim()));
        const result = await save({
            variables: { content: { mode, ...typed, integration_card: card.trim(), integration_omannet: omannet.trim() } },
        });
        return result?.data?.saveMyPaymentAccount?.message || "حُفظت المفاتيح";
    }, "تعذّر الحفظ");

    const onActive = (active: boolean) => run(async () => {
        const result = await setActive({ variables: { mode, active } });
        return result?.data?.setMyPaymentAccountActive?.message;
    }, "تعذّر التغيير");

    const onTest = async () => {
        setMode(mode);
        setTestResult(null);
        try {
            const result = await test({ variables: { mode } });
            setTestResult(result?.data?.testMyPaymentAccount || null);
            await refetch();
        } catch (failure: any) {
            setTestResult({ ok: false, message: failure?.message || "تعذّر الاختبار" });
        }
    };

    const missing: string[] = account?.missing || [];
    const suspended = Boolean(account?.suspended);
    // الحقيقي يقبض مالاً: لا يُفعَّل قبل اختبارٍ ناجح منذ آخر حفظ (والخادم يشترطه أيضاً).
    const needsTest = mode === "live" && !account?.last_test_ok;
    const activeHint = suspended
        ? `أوقفت إدارة المنصة هذا الحساب${account?.suspended_reason ? ` — ${account.suspended_reason}` : ""}. تواصل معها لرفع الإيقاف.`
        : missing.length
            ? `أكمل أولاً: ${missing.join("، ")}`
            : needsTest
                ? "اختبر الاتصال بنجاح أولاً — ثم فعّل الوضع الحقيقي."
                : `يظهر لـ${payers.who} زرّ «ادفع إلكترونياً»، ويتوقف الوضع الآخر. ورفع الإيصال يبقى في الحالين.`;

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>الدفع الإلكتروني</title></Head>
            <Container size="sm" py="xl">
                <Group spacing={12} mb="lg" noWrap>
                    <ThemeIcon size={42} radius="md" variant="light" color="cyan"><CreditCard size={26} /></ThemeIcon>
                    <Box>
                        <Title order={2} color="gray.8">الدفع الإلكتروني</Title>
                        <Text color="gray.6" size="sm">
                            حساب {entity?.owner_name ? `«${entity.owner_name}»` : "جهتك"} في Paymob — به يدفع {payers.who} {payers.what}.
                        </Text>
                    </Box>
                </Group>

                {loading && !entity ? (
                    <Group position="center" py={60}><Loader variant="dots" /></Group>
                ) : !entity ? (
                    <Alert icon={<AlertTriangle size={18} />} color="red" radius="md">
                        {error?.message || "تعذّر تحميل الإعدادات"}
                    </Alert>
                ) : !entity.enabled ? (
                    // مفتاح نوع الجهة مطفأ: لا نموذج، والمحفوظ باقٍ حتى يُفعَّل.
                    <Alert icon={<InfoCircle size={18} />} color="blue" variant="light" radius="md" title="ربط حساب الجهة غير مفعّل الآن">
                        <Text size="sm">
                            {entity.owner_type === "team"
                                ? "التحصيلات الإلكترونية للفرق لم تُفعَّل بعد. ربط حساب الفريق ميزةٌ تفعّلها إدارة المنصة، وحين تُفعَّل تظهر هذه الصفحة في القائمة."
                                : "رسوم ناديك الإلكترونية تُدفع الآن إلى حساب المنصة في Paymob. ربط حساب النادي ميزةٌ تفعّلها إدارة المنصة، وحين تُفعَّل تظهر هذه الصفحة في القائمة."}
                        </Text>
                    </Alert>
                ) : (
                    <Stack spacing="lg">
                        <Alert icon={<BuildingBank size={18} />} color="blue" variant="light" radius="md" title="المال إلى حسابك مباشرة">
                            <Text size="sm">
                                افتح حساب تاجر في Paymob عُمان باسم الجهة وحسابها البنكي، ثم انسخ المفاتيح من لوحة Paymob إلى هنا.
                                المبالغ تُحوَّل من Paymob إلى حسابك البنكي، ولا تمرّ بحساب المنصة.
                            </Text>
                        </Alert>

                        {/* زرّان لا SegmentedControl: مؤشّره في اتجاه RTL كان يُرسم على الوضع الآخر عند
                            الفتح (جُرّب في المتصفح 2026-12-27). */}
                        <Button.Group sx={{ width: "100%" }}>
                            {(["test", "live"] as GatewayMode[]).map((value) => {
                                const row = entity.accounts.find((item: any) => item.mode === value);
                                const state = row?.suspended ? " — موقوف" : row?.active ? " — مفعّل" : "";
                                return (
                                    <Button
                                        key={value} sx={{ flex: 1 }} radius="md"
                                        variant={mode === value ? "filled" : "default"} aria-pressed={mode === value}
                                        onClick={() => setMode(value)}
                                    >
                                        الوضع {MODE_LABEL[value]}{state}
                                    </Button>
                                );
                            })}
                        </Button.Group>

                        {mode === "test" && (
                            <Group spacing={8} noWrap align="flex-start">
                                <InfoCircle size={18} color="#f08c00" style={{ flexShrink: 0, marginTop: 2 }} />
                                <Text size="xs" color="gray.7">
                                    الوضع التجريبي ببطاقات Paymob التجريبية ولا يُخصم به مال: جرّب به الدفع والإشعار قبل الحقيقي.
                                </Text>
                            </Group>
                        )}

                        {suspended && (
                            <Alert icon={<Lock size={18} />} color="red" radius="md" title="الحساب موقوف من إدارة المنصة">
                                <Text size="sm">
                                    {account?.suspended_reason || "لا دفع إلكتروني بهذا الحساب حتى يُرفع الإيقاف."} ويبقى رفع الإيصال متاحاً.
                                </Text>
                            </Alert>
                        )}

                        <Paper p="md" radius="md" withBorder>
                            <Group position="apart" noWrap>
                                <Box>
                                    <Text weight={600} color="gray.8">تفعيل الوضع {MODE_LABEL[mode]}</Text>
                                    <Text size="xs" color={suspended ? "red.7" : "gray.6"}>{activeHint}</Text>
                                </Box>
                                <Switch
                                    size="lg" aria-label={`تفعيل الوضع ${MODE_LABEL[mode]}`}
                                    checked={Boolean(account?.active)}
                                    disabled={switching || (!account?.active && (suspended || missing.length > 0 || needsTest))}
                                    onChange={(event) => {
                                        const on = event.currentTarget.checked;
                                        if (on && mode === "test") { setConfirmTest(true); return; }
                                        onActive(on);
                                    }}
                                />
                            </Group>
                        </Paper>

                        <Paper p="lg" radius="md" withBorder>
                            <Text weight={600} color="gray.8">مفاتيح الوضع {MODE_LABEL[mode]}</Text>
                            <Text size="xs" color="gray.6" mb="md">
                                من لوحة Paymob: Settings ثم API Keys. تُحفظ مشفّرة ولا تُعرض ثانيةً — لا لك ولا لإدارة المنصة.
                                {account?.keys_updated_at ? ` آخر تعديل: ${account.keys_updated_at}.` : ""}
                            </Text>
                            <Stack spacing="sm">
                                {KEYS.map(({ field, label, hint }) => {
                                    const stored = Boolean(account?.[field]);
                                    return (
                                        <PasswordInput
                                            key={field}
                                            label={
                                                <Group spacing={8}>
                                                    <span>{label}</span>
                                                    {stored
                                                        ? <Badge size="sm" color="teal" variant="light">محفوظ</Badge>
                                                        : <Badge size="sm" color="gray" variant="light">غير محفوظ</Badge>}
                                                </Group>
                                            }
                                            description={hint}
                                            placeholder={stored ? "اتركه فارغاً ليبقى المحفوظ" : "الصق المفتاح هنا"}
                                            value={keys[field]}
                                            onChange={(event) => { const { value } = event.currentTarget; setKeys((now) => ({ ...now, [field]: value })); }}
                                            autoComplete="new-password"
                                        />
                                    );
                                })}
                                <TextInput
                                    label="رقم تكامل البطاقات — Integration ID"
                                    description="من Payment Integrations في لوحة Paymob، بالوضع نفسه"
                                    inputMode="numeric" value={card} onChange={(event) => setCard(event.currentTarget.value)}
                                />
                                <TextInput
                                    label="رقم تكامل OmanNet"
                                    description="إن كان لبطاقات الخصم العُمانية رقمٌ مستقل — وإلا اتركه فارغاً"
                                    inputMode="numeric" value={omannet} onChange={(event) => setOmannet(event.currentTarget.value)}
                                />
                            </Stack>

                            {mode === "live" && account?.active && (
                                <Alert mt="md" radius="md" color="orange" icon={<AlertTriangle size={18} />}>
                                    <Text size="sm">
                                        تغيير أي مفتاح أو رقم تكامل يوقف الوضع الحقيقي حتى تختبر الاتصال وتفعّله من جديد،
                                        ويُبلَّغ به مدير المنصة — حمايةً من تحويل المال إلى حسابٍ آخر.
                                    </Text>
                                </Alert>
                            )}

                            <Group mt="lg" spacing="sm">
                                <Button leftIcon={<DeviceFloppy size={18} />} loading={saving} onClick={onSave}>حفظ</Button>
                                <Button
                                    variant="light" leftIcon={<PlugConnected size={16} />} loading={testing}
                                    disabled={!account?.secret_key} onClick={onTest}
                                >
                                    اختبار الاتصال
                                </Button>
                            </Group>
                            {testResult ? (
                                <Alert
                                    mt="md" radius="md" color={testResult.ok ? "teal" : "red"}
                                    icon={testResult.ok ? <CircleCheck size={18} /> : <AlertTriangle size={18} />}
                                >
                                    <Text size="sm">{testResult.message}</Text>
                                </Alert>
                            ) : account?.last_tested_at ? (
                                <Text size="xs" mt="sm" color={account.last_test_ok ? "teal.7" : "red.7"}>
                                    آخر اختبار: {account.last_tested_at} — {account.last_test_ok ? "ناجح" : "لم ينجح"}
                                </Text>
                            ) : null}
                        </Paper>

                        <Paper p="lg" radius="md" withBorder>
                            <Text weight={600} color="gray.8">روابط تُسجَّل في Paymob</Text>
                            <Text size="xs" color="gray.6" mb="md">
                                في صفحة رقم التكامل نفسه: Webhook URL وRedirect URL. لكل وضعٍ رابط إشعاره.
                            </Text>
                            <Stack spacing="sm">
                                <CopyRow label="رابط الإشعار — Webhook URL" value={account?.webhook_url || ""} />
                                <CopyRow label="رابط العودة — Redirect URL" value={entity.redirection_url} />
                            </Stack>
                        </Paper>
                    </Stack>
                )}
            </Container>

            <Modal
                opened={confirmTest} onClose={() => setConfirmTest(false)} centered
                title={<Text weight={600}>تفعيل الوضع التجريبي</Text>}
            >
                <Stack spacing="sm">
                    <Text size="sm">
                        في الوضع التجريبي يستطيع {payers.who} «دفع» {payers.what} الحقيقية ببطاقات Paymob التجريبية — ولا يصل أي مال.
                    </Text>
                    <Text size="sm">{payers.testNote} وأوقف الوضع التجريبي حين تنتهي التجربة.</Text>
                    <Group position="right" spacing="xs" mt="xs">
                        <Button variant="default" onClick={() => setConfirmTest(false)}>تراجع</Button>
                        <Button color="yellow" onClick={() => { setConfirmTest(false); onActive(true); }}>فهمت — فعّل التجريبي</Button>
                    </Group>
                </Stack>
            </Modal>
        </Box>
    );
}
