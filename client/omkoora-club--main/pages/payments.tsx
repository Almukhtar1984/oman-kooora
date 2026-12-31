import {
    Alert, Anchor, Badge, Box, Button, Checkbox, Container, Group, MultiSelect, NumberInput, Paper, PasswordInput,
    SegmentedControl, Select, Stack, Text, Textarea, TextInput, Title,
} from "@mantine/core";
import { AlertCircle, AlertTriangle, BuildingBank, Certificate, Check, Coin, FileText, Plus, Search, Trash, X } from "tabler-icons-react";
import Head from "next/head";
import Link from "next/link";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Notyf } from "notyf";

import {
    useAllTeams, useCertificateSigning, useClubFees, useCreateRequestPayments, useDecidePayment, useRequestPayments,
    useWithdrawRequestPayment,
} from "../graphql";
import { getImageUrl } from "../lib/helpers/image";
import { errorMessage, normalizePin, PIN_LENGTH } from "../lib/helpers/signaturePin";
import { claimYearOptions, defaultClaimYear } from "../lib/helpers/teamCertificate";
import { isGatewayPayment, isPaidOnline, isTestPayment } from "../lib/helpers/onlinePayment";
import { matchesPayment, paymentSubject } from "../lib/helpers/paymentSearch";
import { isRegistrationOver, isTeamActive } from "../lib/helpers/teamRegistration";
import DataState from "../components/Loading/DataState";
import { PaidOnline } from "../components/OnlinePayment/PaidOnline";
import { EditAmount } from "../components/Fees/EditAmount";
import { amountFieldProps } from "../lib/helpers/amountInput";
import Modal from "../components/Modal/Modal";
import useStore from "../store/useStore";

// المدفوعات: كل دفعة تسمّي الطلب الذي تسدّده.
//
// كان الفريق يحوّل مبلغاً واحداً عن عدة طلبات فلا يعرف النادي أيّها سُدّد —
// «ويصير خربطة». هنا: دفعة واحدة لطلب واحد، بإيصالها ورقمها المرجعي.

const STATUS_LABEL: Record<string, string> = {
    waiting: "بانتظار الدفع",
    submitted: "إيصال بانتظار اعتمادك",
    accepted: "معتمد",
    rejected: "مرفوض",
};

const STATUS_COLOR: Record<string, string> = {
    waiting: "yellow",
    submitted: "blue",
    accepted: "teal",
    rejected: "red",
};

// فريقٌ موقوف أو انتهت مدته لا يدخل في «تحديد الكل»، ويُختار باليد — ويُعلَّم في
// القائمة حتى يعرف النادي ما يختار.
const idleNote = (team: any): string | null =>
    isRegistrationOver(team?.registration_end) ? "انتهت مدته" : team?.account_status === false ? "موقوف" : null;

// «انتساب فريق للنادي» رسومٌ سنوية، وشهادة الانتساب تُصدَر لسنتها (العميل، 2026-12-20).
const TEAM_REGISTRATION = "team_registration";

// «غرامات» (العميل، 2026-12-21): بلا سعرٍ محفوظ، فلا تأتي من قائمة الأسعار — متاحةٌ دائماً،
// ويكتب النادي مبلغها وسببها.
const FINE = "fine";

/** اعتماد إيصال هذه المطالبة يُنشئ شهادة انتساب: انتسابٌ مستقل لا طلبٌ على المسار. */
export const certifiesOnAccept = (row: any) => row?.fee_type === TEAM_REGISTRATION && !row?.entity_type;

export default function Payments() {
    const userData = useStore((state: any) => state.userData);

    const [statusFilter, setStatusFilter] = useState("submitted");
    const [search, setSearch] = useState("");
    const [billing, setBilling] = useState(false);
    const [rejecting, setRejecting] = useState<any>(null);
    const [rejectNote, setRejectNote] = useState("");
    // دفعةٌ تجريبية بلا مال: اعتمادها يُتمّ الطلب بلا رسوم، فيُسأل عنه أولاً (مراجعة 2026-12-27).
    const [testAccepting, setTestAccepting] = useState<any>(null);

    // المطالبة تبقى بعد الإغلاق حتى تنتهي حركة النافذة، فلا تومض فارغة وهي تختفي.
    const [withdrawing, setWithdrawing] = useState<any>(null);
    const [withdrawOpen, setWithdrawOpen] = useState(false);
    const [withdrawReason, setWithdrawReason] = useState("");

    const [feeType, setFeeType] = useState<string | null>(null);
    const [teamIds, setTeamIds] = useState<string[]>([]);
    const [amount, setAmount] = useState<number | "">(0);
    const [note, setNote] = useState("");
    // «لعام» — لمطالبة الانتساب وحدها: القادمة في نوفمبر وديسمبر، وإلا الحالية.
    const [claimYear, setClaimYear] = useState<string | null>(String(defaultClaimYear()));

    // نافذة اعتماد إيصال الانتساب: سنة الشهادة إن لم تُعرف، و«وقّع الشهادة الآن» برمز المفوَّض.
    const [accepting, setAccepting] = useState<any>(null);
    const [acceptYear, setAcceptYear] = useState<string | null>(null);
    const [signNow, setSignNow] = useState(true);
    const [acceptPin, setAcceptPin] = useState("");
    const [acceptProblem, setAcceptProblem] = useState<string | null>(null);
    // ضغطتان سريعتان على «إرسال المطالبة» كانتا تطالبان الفريق مرتين.
    const sending = useRef(false);

    const [getPayments, { data, loading }] = useRequestPayments();
    const [getFees, { data: feesData }] = useClubFees();
    const [getTeams, { data: teamsData }] = useAllTeams();
    const [decide, { loading: deciding }] = useDecidePayment();
    const [bill, { loading: billingNow }] = useCreateRequestPayments();
    const [withdraw, { loading: withdrawingNow }] = useWithdrawRequestPayment();
    const [getSigning, { data: signingData }] = useCertificateSigning();
    const signing = signingData?.certificateSigning;

    const variables = statusFilter === "all" ? {} : { status: statusFilter };

    useEffect(() => {
        getPayments({ variables, fetchPolicy: "cache-and-network" });
    }, [statusFilter, getPayments]);

    useEffect(() => { getFees({ fetchPolicy: "cache-and-network" }); }, [getFees]);

    useEffect(() => {
        const idClub = userData?.person?.clubManagement?.club?.id;
        if (idClub) getTeams({ variables: { idClub }, fetchPolicy: "cache-and-network" });
    }, [userData, getTeams]);

    const rows = (data?.requestPayments || []).filter((row: any) => matchesPayment(row, search));
    const fees = feesData?.clubFees || [];
    const teams = teamsData?.allTeam || [];

    const pricedOptions = useMemo(() => fees
        .filter((fee: any) => fee.active)
        .map((fee: any) => ({
            value: fee.fee_type,
            label: `${fee.label} — ${Number(fee.amount).toLocaleString("en-US")} ر.ع`,
        })), [fees]);
    const feeOptions = [...pricedOptions, { value: FINE, label: "غرامات" }];

    const teamOptions = useMemo(() => teams.map((team: any) => {
        const idle = idleNote(team);
        return { value: team.id, label: idle ? `${team.name} (${idle})` : team.name };
    }), [teams]);

    // «تحديد الكل» يحدّد الفرق العاملة وحدها.
    const activeTeamIds: string[] = useMemo(() => teams
        .filter((team: any) => isTeamActive(team))
        .map((team: any) => team.id), [teams]);
    const idleCount = teams.length - activeTeamIds.length;
    const allActivePicked = activeTeamIds.length > 0 && activeTeamIds.every((id) => teamIds.includes(id));
    const someActivePicked = activeTeamIds.some((id) => teamIds.includes(id));

    const onPickAll = (checked: boolean) => setTeamIds(checked
        ? Array.from(new Set([...teamIds, ...activeTeamIds]))
        : teamIds.filter((id) => !activeTeamIds.includes(id)));

    const notyf = () => new Notyf({ position: { x: "right", y: "bottom" } });
    const refresh = () => getPayments({ variables, fetchPolicy: "network-only" });

    // اختيار نوع الرسوم يجلب سعر النادي، ويبقى قابلاً للتعديل لهذا الطلب وحده.
    const onPickFee = (value: string | null) => {
        setFeeType(value);
        const fee = fees.find((item: any) => item.fee_type === value);
        setAmount(value === FINE ? "" : Number(fee?.amount) || 0);
    };

    const closeBilling = () => {
        setBilling(false);
        setFeeType(null); setTeamIds([]); setAmount(0); setNote(""); setClaimYear(String(defaultClaimYear()));
    };
    const billsYear = feeType === TEAM_REGISTRATION;
    const fines = feeType === FINE;

    // المبلغ والنوع والبيان واحدٌ لكل الفرق المختارة. والخادم يتخطّى من عليه
    // المطالبة نفسها قائمةً، ويقول كم طالب وكم تخطّى.
    const onBill = () => {
        if (sending.current || billingNow) return;
        if (!feeType || teamIds.length === 0) { notyf().error("اختر الفرق ونوع الرسوم"); return; }
        if (billsYear && !claimYear) { notyf().error("اختر سنة الانتساب"); return; }
        if (fines && !(Number(amount) > 0)) { notyf().error("اكتب مبلغ الغرامة، أكبر من صفر"); return; }
        if (fines && !note.trim()) { notyf().error("اكتب سبب الغرامة"); return; }
        sending.current = true;
        bill({
            variables: {
                content: {
                    fee_type: feeType, amount: Number(amount) || 0, note: note.trim() || undefined,
                    ...(billsYear ? { year: Number(claimYear) } : {}),
                },
                idTeams: teamIds,
            },
            onCompleted: (res: any) => {
                sending.current = false;
                const result = res?.createRequestPayments;
                const message = result?.message || "تمت المطالبة";
                if (result?.created?.length) {
                    notyf().success({ message, duration: 7000 });
                    closeBilling();
                    refresh();
                } else {
                    // لم يُطالَب أحد: تبقى النافذة ليغيّر النادي اختياره أو البيان.
                    notyf().error({ message, duration: 7000 });
                }
            },
            onError: (error) => {
                sending.current = false;
                notyf().error(error?.message || "تعذّرت المطالبة");
            },
        });
    };

    const onWithdraw = () => {
        if (!withdrawing) return;
        withdraw({
            variables: { id: withdrawing.id, reason: withdrawReason.trim() || undefined },
            onCompleted: (res: any) => {
                notyf().success(res?.withdrawRequestPayment?.message || "حُذفت المطالبة");
                setWithdrawOpen(false);
                refresh();
            },
            onError: (error) => notyf().error(error?.message || "تعذّر حذف المطالبة"),
        });
    };

    const onAccept = (row: any, { confirmedTest = false } = {}) => {
        if (isTestPayment(row) && !confirmedTest) { setTestAccepting(row); return; }
        // إيصال الانتساب يُنشئ شهادةً: نافذةٌ تسأل عن سنتها إن لم تُعرف، وتعرض التوقيع الآن.
        if (certifiesOnAccept(row)) {
            setAccepting(row);
            setAcceptYear(row.certificate_year ? null : String(defaultClaimYear()));
            setSignNow(true);
            setAcceptPin("");
            setAcceptProblem(null);
            getSigning();
            return;
        }
        decide({
            variables: { id: row.id, status: "accepted" },
            onCompleted: () => { notyf().success("تم اعتماد الإيصال"); refresh(); },
            onError: (error) => notyf().error(error?.message || "تعذّر اعتماد الإيصال"),
        });
    };

    const canSignNow = Boolean(signing?.canSign);
    const willSign = canSignNow && signNow;

    const onConfirmAccept = async () => {
        if (!accepting) return;
        if (!accepting.certificate_year && !acceptYear) { setAcceptProblem("اختر سنة الانتساب التي يسدّدها الإيصال"); return; }
        if (willSign && normalizePin(acceptPin).length !== PIN_LENGTH) { setAcceptProblem(`أدخل رمز التوقيع (${PIN_LENGTH} أرقام)`); return; }
        setAcceptProblem(null);
        try {
            const result = await decide({
                variables: {
                    id: accepting.id,
                    status: "accepted",
                    ...(accepting.certificate_year ? {} : { year: Number(acceptYear) }),
                    ...(willSign ? { pin: acceptPin } : {}),
                },
            });
            notyf().success({ message: result?.data?.decidePayment?.message || "تم اعتماد الإيصال", duration: 8000 });
            setAccepting(null);
            refresh();
        } catch (failure) {
            // رمزٌ خاطئ لا يعتمد الإيصال: يُمحى الرمز ويُعاد، أو يُعتمد بلا توقيع.
            setAcceptPin("");
            setAcceptProblem(errorMessage(failure, "تعذّر اعتماد الإيصال"));
        }
    };

    const onReject = () => {
        if (!rejectNote.trim()) { notyf().error("اذكر سبب الرفض ليصل للفريق"); return; }
        decide({
            variables: { id: rejecting.id, status: "rejected", note: rejectNote.trim() },
            onCompleted: (res: any) => {
                // رفض إيصال تجديدٍ بعد موعده يقفل لوحة الفريق — والخادم يقول ذلك.
                notyf().success({ message: res?.decidePayment?.message || "تم رفض الإيصال — عاد الطلب لانتظار الدفع", duration: 7000 });
                setRejecting(null); setRejectNote("");
                refresh();
            },
            onError: (error) => notyf().error(error?.message || "تعذّر رفض الإيصال"),
        });
    };

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>المدفوعات</title></Head>
            <Container size="xl" py="lg">
                <Group position="apart" align="flex-end" mb="md">
                    <Box>
                        <Group spacing={10}>
                            <Coin size={22} />
                            <Title order={3} color="gray.8">المدفوعات</Title>
                        </Group>
                        <Text size="sm" color="gray.6">
                            كل دفعة تسمّي الطلب الذي تسدّده، بإيصالها ورقمها المرجعي — فلا يختلط مبلغ بمبلغ.
                        </Text>
                    </Box>
                    <Group spacing="xs">
                        <Link href="/fees" style={{ textDecoration: "none" }}>
                            <Button variant="outline">أسعار الرسوم</Button>
                        </Link>
                        <Link href="/payment_statement" style={{ textDecoration: "none" }}>
                            <Button variant="outline" leftIcon={<BuildingBank size={16} />}>كشف الدفع الإلكتروني</Button>
                        </Link>
                        <Button leftIcon={<Plus size={16} />} onClick={() => setBilling(true)}>
                            مطالبة فريق برسوم
                        </Button>
                    </Group>
                </Group>

                <Group position="apart" mb="md">
                    <TextInput
                        icon={<Search size={16} />}
                        placeholder="ابحث باسم اللاعب أو الرقم المدني أو الرقم المرجعي"
                        value={search}
                        onChange={(event) => setSearch(event.currentTarget.value)}
                        w={340}
                    />
                    <SegmentedControl
                        value={statusFilter}
                        onChange={setStatusFilter}
                        data={[
                            { label: "بانتظار اعتمادك", value: "submitted" },
                            { label: "بانتظار الدفع", value: "waiting" },
                            { label: "معتمدة", value: "accepted" },
                            { label: "الكل", value: "all" },
                        ]}
                    />
                </Group>

                <DataState
                    loading={loading && !data}
                    empty={rows.length === 0}
                    variant="rows"
                    loadingLabel="جارٍ تحميل المدفوعات"
                    emptyLabel="لا توجد مدفوعات في هذه الحالة"
                >
                    <Stack spacing="sm">
                        {rows.map((row: any) => (
                            <Paper key={row.id} p="md" radius="md" withBorder>
                                {/* The buttons drop under the details when there is no room beside them
                                    — on a phone they used to be pushed out past the card's edge. */}
                                <Group position="apart" align="flex-start" spacing="sm">
                                    <Box sx={{ flex: 1, minWidth: 240 }}>
                                        <Group spacing={8} mb={4}>
                                            <Text weight={600} color="gray.8">{row.label || row.fee_type}</Text>
                                            {row.subject && <Text color="gray.7">— {paymentSubject(row)}</Text>}
                                            <Badge color="blue" variant="light">
                                                {Number(row.amount).toLocaleString("en-US")} ر.ع
                                            </Badge>
                                            {row.fee_type === TEAM_REGISTRATION && row.certificate_year && (
                                                <Badge color="gray" variant="light">لعام {row.certificate_year}م</Badge>
                                            )}
                                            <Badge color={STATUS_COLOR[row.status] || "gray"} variant="light">
                                                {row.status === "submitted" && isGatewayPayment(row)
                                                    ? "دفع بانتظار اعتمادك"
                                                    : row.payment_method === "waived" ? "معفاة بقرار النادي"
                                                        : STATUS_LABEL[row.status] || row.status}
                                            </Badge>
                                        </Group>
                                        <Text size="xs" color="gray.6">
                                            الفريق: {row?.team?.name || "—"} — تاريخ المطالبة: {row?.createdAt || "—"}
                                        </Text>
                                        <PaidOnline payment={row} />
                                        {row.reference_number && !isGatewayPayment(row) && (
                                            <Text size="xs" color="gray.6" mt={2}>
                                                الرقم المرجعي: {row.reference_number}
                                                {row.paid_at ? ` — تاريخ الدفع: ${row.paid_at}` : ""}
                                            </Text>
                                        )}
                                        {row.note && (
                                            <Text size="sm" color="gray.7" mt={4}>{row.fee_type === FINE ? "سبب الغرامة" : "بيان الطلب"}: {row.note}</Text>
                                        )}
                                        {row.decision_note && (row.payment_method === "waived" ? (
                                            // إعفاءٌ مكتوب من «تجديد انتساب الفرق» (2026-12-31): سببه، لا «سبب الرفض».
                                            <Text size="sm" color="teal.7" mt={2}>إعفاء مكتوب: {row.decision_note}</Text>
                                        ) : (
                                            // قرارك السابق على الإيصال — ولا يمحو بيان الطلب.
                                            <Text size="sm" color="red.7" mt={2}>سبب الرفض: {row.decision_note}</Text>
                                        ))}
                                        {row.receipt && (
                                            <Anchor href={getImageUrl(row.receipt)} target="_blank" rel="noreferrer" size="sm" mt={6}>
                                                <Group spacing={4}><FileText size={14} /> الإيصال</Group>
                                            </Anchor>
                                        )}
                                        {/* مبلغٌ خاطئ يُصحَّح بسببٍ يراه الفريق (2026-12-27). */}
                                        <EditAmount
                                            payment={row}
                                            onDone={(message) => { notyf().success(message || "عُدّل المبلغ"); refresh(); }}
                                            onError={(message) => notyf().error(message)}
                                        />
                                    </Box>

                                    {/* مطالبةٌ لم تُدفع تُسحب من هنا، إلا مطالبة طلبٍ على المسار:
                                        تُسحب بإلغاء طلبها، وإلا بقي الطلب عالقاً بلا مطالبة. */}
                                    {row.status === "waiting" && (row.entity_type ? (
                                        <Text size="xs" color="gray.6" maw={220}>
                                            مرتبطة بطلب — تُسحب بإلغائه من «مسار الطلبات»
                                        </Text>
                                    ) : (
                                        <Button
                                            size="xs" variant="outline" color="red" leftIcon={<Trash size={14} />}
                                            onClick={() => { setWithdrawing(row); setWithdrawReason(""); setWithdrawOpen(true); }}
                                        >
                                            حذف
                                        </Button>
                                    ))}

                                    {row.status === "submitted" && (
                                        <Group spacing="xs" noWrap>
                                            <Button
                                                size="xs" color="teal" leftIcon={<Check size={14} />}
                                                loading={deciding}
                                                onClick={() => onAccept(row)}
                                            >
                                                {isGatewayPayment(row) ? "اعتماد الدفع" : "اعتماد الإيصال"}
                                            </Button>
                                            {/* ما دُفع إلكترونياً وصل مالُه: ردّه يطالب الفريق به مرتين. */}
                                            {!isPaidOnline(row) && (
                                                <Button
                                                    size="xs" variant="outline" color="red" leftIcon={<X size={14} />}
                                                    onClick={() => { setRejecting(row); setRejectNote(""); }}
                                                >
                                                    رفض
                                                </Button>
                                            )}
                                        </Group>
                                    )}
                                </Group>
                            </Paper>
                        ))}
                    </Stack>
                </DataState>
            </Container>

            <Modal
                title="دفعة تجريبية — لم يُدفع مال"
                size="md"
                opened={Boolean(testAccepting)}
                onClose={() => setTestAccepting(null)}
                footer={
                    <Box py={16} px={20} bg="slate.0">
                        <Group position="right" spacing="xs">
                            <Button
                                color="red"
                                onClick={() => {
                                    setRejecting(testAccepting);
                                    setRejectNote("دفعة تجريبية بلا مال — ادفع المبلغ فعلاً");
                                    setTestAccepting(null);
                                }}
                            >
                                رفضها وإعادتها للانتظار
                            </Button>
                            <Button
                                variant="outline" color="gray"
                                onClick={() => { const row = testAccepting; setTestAccepting(null); onAccept(row, { confirmedTest: true }); }}
                            >
                                اعتمادها رغم ذلك
                            </Button>
                        </Group>
                    </Box>
                }
            >
                <Text p={20} size="sm">
                    دُفعت هذه المطالبة ببطاقة Paymob تجريبية، ولم يُدفع أي مال.
                    اعتمادها يُتمّ الطلب بلا رسوم. ارفضها لتعود بانتظار الدفع، إلا إن قصدت الإعفاء منها.
                </Text>
            </Modal>

            <Modal
                title="مطالبة فريق برسوم"
                size="lg"
                opened={billing}
                onClose={() => setBilling(false)}
                footer={
                    <Box py={16} px={20} bg="slate.0">
                        <Group position="right" spacing="xs">
                            <Button variant="outline" bg="white" onClick={() => setBilling(false)}>إلغاء</Button>
                            <Button loading={billingNow} disabled={billingNow} onClick={onBill}>
                                {teamIds.length > 1 ? `إرسال المطالبة (${teamIds.length})` : "إرسال المطالبة"}
                            </Button>
                        </Group>
                    </Box>
                }
            >
                <Box p={20}>
                    <Stack spacing="sm">
                        <Checkbox
                            label={`تحديد كل الفرق (${activeTeamIds.length})`}
                            description={idleCount > 0
                                ? `الفرق العاملة فقط؛ الموقوفة والمنتهية مدتها (${idleCount}) تُختار باليد إن أردت`
                                : undefined}
                            checked={allActivePicked}
                            indeterminate={someActivePicked && !allActivePicked}
                            disabled={activeTeamIds.length === 0}
                            onChange={(event) => onPickAll(event.currentTarget.checked)}
                        />
                        <MultiSelect
                            label="الفرق"
                            placeholder={teamIds.length ? undefined : "اختر فريقاً أو أكثر"}
                            description={teamIds.length > 1 ? `المختار: ${teamIds.length} — المبلغ والبيان واحد للجميع` : undefined}
                            data={teamOptions}
                            value={teamIds}
                            onChange={setTeamIds}
                            searchable
                            clearable
                            nothingFound="لا فريق بهذا الاسم"
                            maxDropdownHeight={260}
                            withinPortal
                            withAsterisk
                            // ستة وثلاثون فريقاً مختاراً لا تمدّ النافذة إلى ما لا نهاية.
                            styles={{ values: { maxHeight: 132, overflowY: "auto" } }}
                        />
                        <Select
                            label="نوع الرسوم"
                            placeholder="اختر الخدمة"
                            data={feeOptions}
                            value={feeType}
                            onChange={onPickFee}
                            withAsterisk
                            description={pricedOptions.length === 0 && !feeType ? "لم تسعّر أي خدمة بعد — اضبط الأسعار أولاً. والغرامات لا تحتاج سعراً" : undefined}
                        />
                        {billsYear && (
                            <Select
                                label="لعام"
                                description="السنة التي تُدفع عنها رسوم الانتساب — وشهادة الانتساب تُصدَر لها. ولا يُطالَب فريقٌ مرتين بالسنة نفسها."
                                data={claimYearOptions()}
                                value={claimYear}
                                onChange={setClaimYear}
                                withAsterisk
                                withinPortal
                            />
                        )}
                        <NumberInput
                            label="المبلغ"
                            description={fines ? "تحدّده أنت لهذه الغرامة" : "سعر ناديك، ويمكن تعديله لهذا الطلب وحده"}
                            withAsterisk={fines}
                            min={0}
                            precision={2}
                            hideControls
                            value={amount}
                            onChange={(value) => setAmount(fines ? value : Number(value) || 0)}
                            rightSection={<Text size="xs" color="gray.5" pr={8}>ر.ع</Text>}
                            {...amountFieldProps}
                        />
                        <Textarea
                            label={fines ? "سبب الغرامة" : "بيان الطلب"}
                            placeholder={fines ? "مثال: التأخر عن مباراة الجولة الثالثة" : "مثال: تسجيل اللاعب فلان — طلب رقم ١٢"}
                            withAsterisk={fines}
                            description={fines
                                ? "يصل الفريقَ مع الغرامة. ومن عليه غرامة لم يدفعها للسبب نفسه لا يُغرَّم مرتين"
                                : billsYear
                                    ? "يصل مع الإشعار، فيعرف الفريق ما يسدّد"
                                    : "يصل مع الإشعار، فيعرف الفريق أيّ طلب يسدّد — ولا يُطالَب فريقٌ مرتين بالنوع والبيان نفسيهما"}
                            minRows={2}
                            maxLength={255}
                            value={note}
                            onChange={(event) => setNote(event.currentTarget.value)}
                        />
                    </Stack>
                </Box>
            </Modal>

            <Modal
                title="حذف المطالبة"
                opened={withdrawOpen}
                onClose={() => setWithdrawOpen(false)}
                footer={
                    <Box py={16} px={20} bg="slate.0">
                        <Group position="right" spacing="xs">
                            <Button variant="outline" bg="white" onClick={() => setWithdrawOpen(false)}>إلغاء</Button>
                            <Button color="red" loading={withdrawingNow} onClick={onWithdraw}>تأكيد الحذف</Button>
                        </Group>
                    </Box>
                }
            >
                <Box p={20}>
                    <Group spacing={8} mb={10} noWrap align="flex-start">
                        <AlertTriangle size={16} color="#e03131" />
                        <Text size="sm" color="gray.7">
                            تُحذف مطالبة «{withdrawing?.label || withdrawing?.fee_type}»
                            {" "}({Number(withdrawing?.amount || 0).toLocaleString("en-US")} ر.ع) على {withdrawing?.team?.name || "الفريق"}
                            {withdrawing?.note ? ` — ${withdrawing.note}` : ""}، ويصل الفريقَ إشعارٌ بسحبها.
                        </Text>
                    </Group>
                    <Textarea
                        label="سبب الحذف (اختياري)"
                        placeholder="مثال: مطالبة مكررة"
                        description="يصل مع الإشعار إلى الفريق"
                        minRows={2}
                        value={withdrawReason}
                        onChange={(event) => setWithdrawReason(event.currentTarget.value)}
                    />
                </Box>
            </Modal>

            <Modal
                title="اعتماد إيصال الانتساب"
                opened={Boolean(accepting)}
                onClose={() => setAccepting(null)}
                footer={
                    <Box py={16} px={20} bg="slate.0">
                        <Group position="right" spacing="xs">
                            <Button variant="outline" bg="white" onClick={() => setAccepting(null)}>إلغاء</Button>
                            <Button color="teal" leftIcon={<Check size={16} />} loading={deciding} onClick={onConfirmAccept}>
                                {willSign ? "اعتماد الإيصال وتوقيع الشهادة" : "اعتماد الإيصال"}
                            </Button>
                        </Group>
                    </Box>
                }
            >
                <Box p={20}>
                    <Stack spacing="sm">
                        <Group spacing={8} noWrap align="flex-start">
                            <Certificate size={18} color="#1E3A8A" />
                            <Text size="sm" color="gray.7">
                                يُعتمد إيصال «{accepting?.label}» ({Number(accepting?.amount || 0).toLocaleString("en-US")} ر.ع) من{" "}
                                {accepting?.team?.name || "الفريق"}، وتُنشأ شهادة انتساب الفريق
                                {accepting?.certificate_year ? ` لعام ${accepting.certificate_year}م` : ""}.
                            </Text>
                        </Group>
                        {accepting && !accepting.certificate_year && (
                            <Select
                                label="لعام"
                                description="لم تُذكر السنة في المطالبة — اختر السنة التي يسدّدها الإيصال، وتُصدَر الشهادة لها"
                                data={claimYearOptions()}
                                value={acceptYear}
                                onChange={setAcceptYear}
                                withAsterisk
                                withinPortal
                            />
                        )}
                        {canSignNow ? (
                            <>
                                <Checkbox
                                    label={signing?.withStamp ? "وقّع الشهادة الآن (مع ختم النادي)" : "وقّع الشهادة الآن"}
                                    checked={signNow}
                                    onChange={(event) => setSignNow(event.currentTarget.checked)}
                                />
                                {signNow && (
                                    <PasswordInput
                                        label="رمز التوقيع"
                                        description="تصدر الشهادة موقّعة ويُبلَّغ الفريق. والرمز الخاطئ لا يعتمد الإيصال."
                                        inputMode="numeric"
                                        maxLength={PIN_LENGTH}
                                        autoComplete="off"
                                        value={acceptPin}
                                        onChange={(event) => setAcceptPin(event.currentTarget.value)}
                                    />
                                )}
                            </>
                        ) : (
                            <Alert color="gray" icon={<AlertCircle size={16} />}>
                                تُنشأ الشهادة «بانتظار التوقيع»، ويوقّعها المفوَّض من «شهادات الانتساب».
                                {(signing?.dataProblem || signing?.blocker) ? ` (${signing?.dataProblem || signing?.blocker})` : ""}
                            </Alert>
                        )}
                        {acceptProblem && <Alert color="red" icon={<AlertCircle size={16} />}>{acceptProblem}</Alert>}
                    </Stack>
                </Box>
            </Modal>

            <Modal
                title="رفض الإيصال"
                opened={Boolean(rejecting)}
                onClose={() => setRejecting(null)}
                footer={
                    <Box py={16} px={20} bg="slate.0">
                        <Group position="right" spacing="xs">
                            <Button variant="outline" bg="white" onClick={() => setRejecting(null)}>إلغاء</Button>
                            <Button color="red" loading={deciding} onClick={onReject}>تأكيد الرفض</Button>
                        </Group>
                    </Box>
                }
            >
                <Box p={20}>
                    <Group spacing={8} mb={10}>
                        <AlertTriangle size={16} color="#e03131" />
                        <Text size="sm" color="gray.7">
                            يعود الطلب لانتظار الدفع، ويصل السبب للفريق ليرفع إيصالاً صحيحاً.
                        </Text>
                    </Group>
                    <Textarea
                        label="سبب الرفض"
                        placeholder="مثال: الإيصال غير واضح، أو الرقم المرجعي لا يطابق التحويل"
                        minRows={3}
                        value={rejectNote}
                        onChange={(event) => setRejectNote(event.currentTarget.value)}
                        withAsterisk
                    />
                </Box>
            </Modal>
        </Box>
    );
}
