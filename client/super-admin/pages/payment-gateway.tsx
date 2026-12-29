import React, { useEffect, useState } from "react";
import Head from "next/head";
import Link from "next/link";
import {
    ActionIcon, Alert, Badge, Box, Button, Container, CopyButton, Group, Loader, Modal, Paper, PasswordInput, SegmentedControl,
    Select, Stack, Switch, Text, TextInput, ThemeIcon, Title,
} from "@mantine/core";
import {
    IconAlertTriangle, IconBuildingBank, IconCheck, IconCircleCheck, IconCopy, IconCreditCard, IconDeviceFloppy, IconInfoCircle,
    IconPlugConnected,
} from "@tabler/icons";
import { Notyf } from "notyf";

import {
    GatewayMode, LinkingKind, useAllClubs, usePaymentGateway, useSavePaymentGateway, useSetEntityAccountsEnabled,
    useSetPaymentGatewayActive, useTestPaymentGateway,
} from "../graphql";

// «الدفع الإلكتروني»: حساب المنصة في Paymob، ومفتاحا «ربط حسابات الأندية» و«ربط حسابات الفرق».
//
// قاعدتان (2026-12-29): رسوم الأندية إلى حساب المنصة — قرار صاحب المنصة: «مبدئيا كلش في حساب الاستاذ الى ان
// نفعللهم ميزة ربط حسباتهم… ومبدءيا مطفية». وتحصيلات الفرق إلى حساب الفريق وحده — شرط العميل (2026-12-24):
// «دون مرور الأموال عبر حساب منصة الطموح». ولكلٍّ مفتاحه هنا، مستقلّاً ومطفأً افتراضياً. ووضع المنصة
// الحقيقي (للرسوم وحدها) يُفعَّل هنا بيد السوبر أدمن، بعد اختبارٍ ناجح وبتأكيد.
//
// لكل وضعٍ مفاتيحه: التجريبي للتجربة والحقيقي للمال، والمفعّل واحد. وبلا مفعّلٍ مكتمل
// لا يرى أي فريق زرّ «ادفع إلكترونياً». والمفاتيح تُكتب هنا ولا تُعرض ثانية.

const MODE_LABEL: Record<GatewayMode, string> = { test: "التجريبي", live: "الحقيقي" };

type KeyField = "secret_key" | "public_key" | "hmac_secret" | "api_key";

const KEYS: { field: KeyField; label: string; hint: string }[] = [
    { field: "secret_key", label: "المفتاح السري — Secret Key", hint: "يحتوي sk_test أو sk_live" },
    { field: "public_key", label: "المفتاح العام — Public Key", hint: "يحتوي pk_test أو pk_live" },
    { field: "hmac_secret", label: "سرّ التوقيع — HMAC Secret", hint: "به نتأكد أن إشعار الدفع من Paymob" },
    { field: "api_key", label: "مفتاح الـAPI — API Key", hint: "اختياري: به نسأل Paymob عن دفعةٍ تأخّر إشعارها" },
];

const EMPTY = { secret_key: "", public_key: "", hmac_secret: "", api_key: "" };

const notyf = () => new Notyf({ duration: 4000, ripple: true, position: { x: "left", y: "bottom" } });

// المفتاحان ونصّاهما، وما تقوله نافذة التأكيد قبل كل تبديل.
const LINKING: { kind: LinkingKind; title: string; on: string; off: string; confirmOn: string; confirmOff: string }[] = [
    {
        kind: "club",
        title: "ربط حسابات الأندية",
        on: "مفعّل: من ربط حسابه في Paymob وفعّله تُدفع إليه رسومه، والبقية إلى حساب المنصة.",
        off: "مطفأ: كل رسوم الأندية الإلكترونية تُدفع إلى حساب المنصة، ولو كان للنادي حسابٌ محفوظ.",
        confirmOn: "تظهر صفحة «الدفع الإلكتروني» لمدير النادي. من ربط حسابه في Paymob وفعّله تُدفع إليه رسوم ناديه مباشرة، والبقية إلى حساب المنصة كما الآن.",
        confirmOff: "كل رسوم الأندية تُدفع إلى حساب المنصة، ولو كان للنادي حسابٌ مفعّل. تختفي صفحة الربط من لوحة النادي وتبقى مفاتيحه المحفوظة، والدفعات التي بدأت تكمل على حسابها.",
    },
    {
        kind: "team",
        title: "ربط حسابات الفرق",
        on: "مفعّل: يربط الفريق حسابه في Paymob، وتنزل فيه تحصيلاته («المدفوعات والمطالبات المالية») مباشرة.",
        off: "مطفأ: لا تحصيلات إلكترونية للفرق — لا ربط ولا روابط جديدة. ولا تُدفع إلى حساب المنصة أبداً (شرط العميل).",
        confirmOn: "تظهر صفحة «الدفع الإلكتروني» لرئيس الفريق. من ربط حسابه وفعّله يفتح روابط تحصيل، وتنزل مدفوعاتها في حساب فريقه مباشرة.",
        confirmOff: "تتوقف التحصيلات الإلكترونية: لا روابط جديدة، والروابط المفتوحة تقول إن الدفع متوقف مؤقتاً. لا يُحذف شيء، والدفعات التي بدأت تكمل على حساب الفريق، ويعود كل شيء بإعادة التفعيل.",
    },
];

const CopyRow = ({ label, value }: { label: string; value: string }) => (
    <TextInput
        label={label}
        value={value}
        readOnly
        styles={{ input: { direction: "ltr", textAlign: "left" } }}
        rightSection={
            <CopyButton value={value}>
                {({ copied, copy }) => (
                    <ActionIcon onClick={copy} aria-label={`نسخ ${label}`} color={copied ? "teal" : "gray"}>
                        {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                    </ActionIcon>
                )}
            </CopyButton>
        }
    />
);

const PaymentGateway = () => {
    const { data, loading, error, refetch } = usePaymentGateway();
    const { data: clubsData } = useAllClubs();
    const [save, { loading: saving }] = useSavePaymentGateway();
    const [setActive, { loading: switching }] = useSetPaymentGatewayActive();
    const [test, { loading: testing }] = useTestPaymentGateway();
    const [setLinking, { loading: linkingBusy }] = useSetEntityAccountsEnabled();
    // ما يُطلب تأكيده قبل أن يُرسل: تبديل الربط، وتفعيل الوضع الحقيقي (مالٌ حقيقي).
    const [confirming, setConfirming] = useState<null | { kind: "linking"; which: LinkingKind; enabled: boolean } | { kind: "live" }>(null);

    const gateway = data?.paymentGateway;
    const [mode, setMode] = useState<GatewayMode>("test");
    const account = gateway?.accounts?.find((item: any) => item.mode === mode);

    const [keys, setKeys] = useState(EMPTY);
    const [card, setCard] = useState("");
    const [omannet, setOmannet] = useState("");
    const [clubId, setClubId] = useState<string | null>(null);
    const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

    // يفتح على الوضع المفعّل.
    useEffect(() => {
        const active = gateway?.accounts?.find((item: any) => item.active);
        if (active) setMode(active.mode);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [Boolean(gateway)]);

    useEffect(() => {
        setKeys(EMPTY);
        setCard(account?.integration_card || "");
        setOmannet(account?.integration_omannet || "");
        setClubId(account?.id_club || null);
        setTestResult(null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, data]);

    const clubs = (clubsData?.allClub || [])
        .filter((club: any) => club?.id && String(club.name || "").trim())
        .map((club: any) => ({ value: String(club.id), label: String(club.name).trim() }))
        .sort((a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, "ar"));
    const savedClubId = account?.id_club ? String(account.id_club) : null;
    const savedClubName = clubs.find((club: { value: string }) => club.value === savedClubId)?.label;
    // النادي المحصور به الوضع التجريبي — يدفع بالمال الحقيقي حين يُفعَّل الحقيقي (المفعّل واحد).
    const trialClubId = gateway?.accounts?.find((item: any) => item.mode === "test")?.id_club;
    const trialClubName = trialClubId ? clubs.find((club: { value: string }) => club.value === String(trialClubId))?.label : undefined;
    const [savingClub, setSavingClub] = useState(false);

    const run = async (work: () => Promise<string | undefined>, fallback: string) => {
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
            variables: {
                content: {
                    mode, ...typed, integration_card: card.trim(), integration_omannet: omannet.trim(),
                },
            },
        });
        return result?.data?.savePaymentGateway?.message || "حُفظت الإعدادات";
    }, "تعذّر الحفظ");

    // نادي التجربة يُحفظ لحظة اختياره، لا ينتظر «حفظ» المفاتيح.
    const onClub = async (value: string | null) => {
        const previous = clubId;
        setClubId(value);
        setSavingClub(true);
        try {
            await save({ variables: { content: { mode: "test", id_club: value || "" } } });
            const name = clubs.find((club: { value: string }) => club.value === value)?.label;
            notyf().success(name ? `حُفظ: الزرّ لفرق «${name}» وحدها` : "حُفظ: بلا نادٍ — الزرّ لكل الفرق");
            await refetch();
        } catch (failure: any) {
            setClubId(previous);
            notyf().error(failure?.message || "تعذّر حفظ النادي");
        } finally {
            setSavingClub(false);
        }
    };

    const onActive = (active: boolean) => {
        // تشغيل الحقيقي يقبض مالاً حقيقياً: بتأكيدٍ يقول ذلك.
        if (active && mode === "live") { setConfirming({ kind: "live" }); return; }
        void sendActive(active);
    };
    const sendActive = (active: boolean) => run(async () => {
        const result = await setActive({ variables: { mode, active } });
        return result?.data?.setPaymentGatewayActive?.message;
    }, "تعذّر التغيير");

    const onConfirm = async () => {
        const what = confirming;
        setConfirming(null);
        if (what?.kind === "live") return sendActive(true);
        if (what?.kind === "linking") {
            return run(async () => {
                const result = await setLinking({ variables: { kind: what.which, enabled: what.enabled } });
                return result?.data?.setEntityAccountsEnabled?.message;
            }, "تعذّر التغيير");
        }
        return undefined;
    };

    const onTest = async () => {
        setTestResult(null);
        try {
            const result = await test({ variables: { mode } });
            setTestResult(result?.data?.testPaymentGateway || null);
        } catch (failure: any) {
            setTestResult({ ok: false, message: failure?.message || "تعذّر الاختبار" });
        }
    };

    const missing: string[] = account?.missing || [];

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>الدفع الإلكتروني</title></Head>
            <Container size="sm" py="xl">
                <Group spacing={12} mb="lg">
                    <ThemeIcon size={42} radius="md" variant="light" color="cyan"><IconCreditCard size={26} /></ThemeIcon>
                    <Box>
                        <Title order={2} color="gray.8">الدفع الإلكتروني</Title>
                        <Text color="gray.6" size="sm">حساب المنصة في Paymob — به تدفع الفرق رسومها بالبطاقة.</Text>
                    </Box>
                </Group>

                {loading && !gateway ? (
                    <Group position="center" py={60}><Loader variant="dots" /></Group>
                ) : !gateway ? (
                    <Alert icon={<IconAlertTriangle size={18} />} color="red" radius="md">
                        {error?.message || "تعذّر تحميل الإعدادات"}
                    </Alert>
                ) : (
                    <Stack spacing="lg">
                        {/* مفتاحان مستقلان (2026-12-29)، مطفآن افتراضياً. */}
                        <Paper p="md" radius="md" withBorder>
                            <Stack spacing="md">
                                {LINKING.map(({ kind, title, on, off }) => {
                                    const enabled = Boolean(kind === "club" ? gateway.club_accounts_enabled : gateway.team_accounts_enabled);
                                    return (
                                        <Group key={kind} position="apart" noWrap align="flex-start">
                                            <Box>
                                                <Text weight={600} color="gray.8">{title}</Text>
                                                <Text size="xs" color="gray.6">{enabled ? on : off}</Text>
                                            </Box>
                                            <Switch
                                                size="lg" aria-label={title}
                                                checked={enabled}
                                                disabled={linkingBusy}
                                                onChange={(event) => setConfirming({ kind: "linking", which: kind, enabled: event.currentTarget.checked })}
                                            />
                                        </Group>
                                    );
                                })}
                                {gateway.linking_updated_at && (
                                    <Text size="xs" color="gray.5">
                                        آخر تغيير: {gateway.linking_updated_at}{gateway.linking_updated_by ? ` — ${gateway.linking_updated_by}` : ""}
                                    </Text>
                                )}
                            </Stack>
                            <Button component={Link} href="/payment-accounts" size="xs" variant="subtle" mt="xs" px={0}>حسابات الجهات</Button>
                        </Paper>

                        <SegmentedControl
                            fullWidth radius="md" value={mode} onChange={(value) => setMode(value as GatewayMode)}
                            data={(["test", "live"] as GatewayMode[]).map((value) => ({
                                value,
                                label: `الوضع ${MODE_LABEL[value]}${gateway.accounts.find((item: any) => item.mode === value)?.active ? " — مفعّل" : ""}`,
                            }))}
                        />

                        {mode === "live" && (
                            <Alert icon={<IconBuildingBank size={18} />} color="orange" radius="md" title="الوضع الحقيقي: مالٌ حقيقي إلى حساب المنصة">
                                <Text size="sm">
                                    حين يُفعَّل تُدفع إليه رسوم الأندية بالبطاقة
                                    {gateway.club_accounts_enabled ? "، إلا نادياً ربط حسابه وفعّله" : ""}. ولا تُدفع إليه تحصيلات الفرق أبداً.
                                    لا يُفعَّل إلا بعد «اختبار الاتصال» بنجاح منذ آخر حفظ، وتغيير مفاتيحه يوقفه حتى يُختبر ويُفعَّل من جديد.
                                </Text>
                            </Alert>
                        )}

                        {mode === "test" && (
                            <Paper p="lg" radius="md" withBorder>
                                <Group spacing={8} mb={4} noWrap>
                                    <IconInfoCircle size={18} color="#f08c00" />
                                    <Text weight={600} color="gray.8">نادي التجربة</Text>
                                </Group>
                                <Text size="xs" color="gray.6" mb="sm">
                                    بطاقات Paymob التجريبية منشورة للجميع ولا يُخصم بها مال. اختر النادي الذي تجرّب عليه،
                                    فلا يظهر زرّ «ادفع إلكترونياً» إلا لفرقه. يُحفظ لحظة الاختيار.
                                </Text>
                                <Select
                                    aria-label="نادي التجربة"
                                    placeholder="اكتب اسم النادي للبحث…"
                                    data={clubs} value={clubId} onChange={onClub}
                                    searchable clearable disabled={savingClub}
                                    nothingFound="لا نادي بهذا الاسم"
                                    withinPortal dropdownPosition="bottom" maxDropdownHeight={300} zIndex={400}
                                    rightSection={savingClub ? <Loader size="xs" /> : undefined}
                                />
                                <Text size="xs" mt={6} weight={500} color={savedClubId ? "teal.7" : "orange.7"}>
                                    {savedClubId
                                        ? `محفوظ: يظهر الزرّ لفرق «${savedClubName || "النادي المختار"}» وحدها`
                                        : "لم يُختر نادٍ: إن فُعّل الوضع التجريبي ظهر الزرّ لكل الفرق"}
                                </Text>
                            </Paper>
                        )}

                        <Paper p="md" radius="md" withBorder>
                            <Group position="apart" noWrap>
                                <Box>
                                    <Text weight={600} color="gray.8">تفعيل الوضع {MODE_LABEL[mode]}</Text>
                                    <Text size="xs" color="gray.6">
                                        {missing.length
                                            ? `أكمل أولاً: ${missing.join("، ")}`
                                            : mode === "live" && !account?.last_test_ok && !account?.active
                                                ? "اختبر الاتصال بنجاح أولاً — ثم فعّله"
                                                : "يظهر للفرق زرّ «ادفع إلكترونياً»، ويتوقف الوضع الآخر. ورفع الإيصال يبقى في الحالين."}
                                    </Text>
                                    {account?.last_tested_at && (
                                        <Text size="xs" color={account.last_test_ok ? "teal.7" : "red.7"} mt={2}>
                                            آخر اختبار: {account.last_tested_at} — {account.last_test_ok ? "ناجح" : "فشل"}
                                        </Text>
                                    )}
                                </Box>
                                <Switch
                                    size="lg" aria-label={`تفعيل الوضع ${MODE_LABEL[mode]}`}
                                    checked={Boolean(account?.active)}
                                    disabled={switching || (!account?.active && (missing.length > 0 || (mode === "live" && !account?.last_test_ok)))}
                                    onChange={(event) => onActive(event.currentTarget.checked)}
                                />
                            </Group>
                        </Paper>

                        <Paper p="lg" radius="md" withBorder>
                            <Text weight={600} color="gray.8">مفاتيح الوضع {MODE_LABEL[mode]}</Text>
                            <Text size="xs" color="gray.6" mb="md">
                                من لوحة Paymob: Settings ثم API Keys. تُحفظ مشفّرة ولا تُعرض ثانية.
                            </Text>
                            <Stack spacing="sm">
                                {KEYS.map(({ field, label, hint }) => {
                                    const stored = account?.[field];
                                    return (
                                        <PasswordInput
                                            key={field}
                                            label={
                                                <Group spacing={8}>
                                                    <span>{label}</span>
                                                    {stored?.stored
                                                        ? <Badge size="sm" color="teal" variant="light">محفوظ{stored.last4 ? ` …${stored.last4}` : ""}</Badge>
                                                        : <Badge size="sm" color="gray" variant="light">غير محفوظ</Badge>}
                                                </Group>
                                            }
                                            description={hint}
                                            placeholder={stored?.stored ? "اتركه فارغاً ليبقى المحفوظ" : "الصق المفتاح هنا"}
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

                            <Group mt="lg" spacing="sm">
                                <Button leftIcon={<IconDeviceFloppy size={18} />} loading={saving} onClick={onSave}>حفظ</Button>
                                <Button
                                    variant="light" leftIcon={<IconPlugConnected size={16} />} loading={testing}
                                    disabled={!account?.secret_key?.stored} onClick={onTest}
                                >
                                    اختبار الاتصال
                                </Button>
                            </Group>
                            {testResult && (
                                <Alert
                                    mt="md" radius="md" color={testResult.ok ? "teal" : "red"}
                                    icon={testResult.ok ? <IconCircleCheck size={18} /> : <IconAlertTriangle size={18} />}
                                >
                                    <Text size="sm">{testResult.message}</Text>
                                </Alert>
                            )}
                        </Paper>

                        <Paper p="lg" radius="md" withBorder>
                            <Text weight={600} color="gray.8">روابط تُسجَّل في Paymob</Text>
                            <Text size="xs" color="gray.6" mb="md">في صفحة رقم التكامل نفسه: Webhook URL وRedirect URL.</Text>
                            <Stack spacing="sm">
                                <CopyRow label="رابط الإشعار — Webhook URL" value={gateway.webhook_url} />
                                <CopyRow label="رابط العودة — Redirect URL" value={gateway.redirection_url} />
                            </Stack>
                            <Text size="sm" mt="md" color={gateway.last_event_verified === false ? "red.7" : "gray.7"}>
                                {!gateway.last_event_at
                                    ? "لم يصل أي إشعار من Paymob بعد."
                                    : gateway.last_event_verified
                                        ? `آخر إشعار: ${gateway.last_event_at} — توقيعه صحيح.`
                                        : `آخر إشعار: ${gateway.last_event_at} — توقيعه غير صحيح. راجع سرّ التوقيع (HMAC).`}
                            </Text>
                        </Paper>
                    </Stack>
                )}
            </Container>

            <Modal
                opened={Boolean(confirming)}
                onClose={() => setConfirming(null)}
                centered
                title={confirming?.kind === "live"
                    ? "تفعيل الوضع الحقيقي لحساب المنصة"
                    : confirming
                        ? `${confirming.enabled ? "تفعيل" : "إطفاء"} ${LINKING.find((item) => item.kind === confirming.which)?.title || ""}`
                        : ""}
            >
                <Stack spacing="sm">
                    {confirming?.kind === "live" ? (
                        <>
                            <Text size="sm">
                                تُدفع إلى حساب المنصة في Paymob بالمال الحقيقي رسومُ الأندية
                                {gateway?.club_accounts_enabled ? "، إلا نادياً ربط حسابه وفعّله" : ""}، ويتوقف الوضع التجريبي. ولا تُدفع إليه
                                تحصيلات الفرق.
                            </Text>
                            {/* المفعّل وضعٌ واحد: لا يبقى لنادي التجربة وضعٌ تجريبي (Helpers/paymentAccounts.platformAccountFor). */}
                            <Alert icon={<IconAlertTriangle size={18} />} color="orange" radius="md" title="النادي التجريبي سيدفع بالمال الحقيقي كذلك">
                                <Text size="sm">
                                    {trialClubName
                                        ? `فرق «${trialClubName}» التي تجرّب الآن تدفع رسومها بالمال الحقيقي مثل باقي الأندية، ولا يبقى دفعٌ تجريبي.`
                                        : "من كان يجرّب الدفع يدفع الآن بالمال الحقيقي مثل باقي الأندية، ولا يبقى دفعٌ تجريبي."}
                                    {" "}فلا تُكمل تجربةً بعد التفعيل إلا بمالٍ حقيقي.
                                </Text>
                            </Alert>
                        </>
                    ) : confirming ? (
                        <Text size="sm">
                            {(() => {
                                const item = LINKING.find((entry) => entry.kind === confirming.which);
                                return confirming.enabled ? item?.confirmOn : item?.confirmOff;
                            })()}
                        </Text>
                    ) : null}
                    <Group position="right" spacing="xs" mt="xs">
                        <Button variant="default" onClick={() => setConfirming(null)}>رجوع</Button>
                        <Button color={confirming?.kind === "live" ? "orange" : "blue"} onClick={() => void onConfirm()}>تأكيد</Button>
                    </Group>
                </Stack>
            </Modal>
        </Box>
    );
};

export default PaymentGateway;
