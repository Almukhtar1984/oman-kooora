import {
    Alert, Anchor, Badge, Box, Button, Checkbox, Group, Menu, MultiSelect, NumberInput, Paper, Select, Stack, Text,
    Textarea, Title,
} from "@mantine/core";
import { AlertCircle, Bell, CalendarPlus, DotsVertical, FileCheck, Lock, Settings, X } from "tabler-icons-react";
import Link from "next/link";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Notyf } from "notyf";

import {
    useClubRenewals, useExtendRenewal, useSaveRenewalDays, useSendRenewalReminders, useWaiveRenewal,
    useWithdrawRenewalReminder,
} from "../../graphql";
import { claimYearOptions, defaultClaimYear } from "../../lib/helpers/teamCertificate";
import {
    addDays, daysLeftText, daysText, ltrDate, omanToday, remindable, RENEWAL_MAX_DAYS, RENEWAL_MIN_DAYS, RENEWAL_NOTE,
    RENEWAL_LOCK_RULE, RENEWAL_STAGE_COLOR, RENEWAL_STAGE_LABEL, RenewalStage, renewalActions, validDays,
} from "../../lib/helpers/renewal";
import Modal from "../Modal/Modal";

// تجديد انتساب الفرق بمهلةٍ وقفل (العميل، 2026-12-31): «النادي من صفحة الطلبات يعمل تذكيراً:
// الرجاء تجديد شهادة الانتساب». من جدّد، ومن بقي له كم يوماً، ومن انقفلت لوحته — وما يُفعل بكلٍّ.

const COUNT_ORDER: RenewalStage[] = ["locked", "overdue", "review", "due", "open", "none", "renewed", "waived"];

const notyf = () => new Notyf({ position: { x: "right", y: "bottom" }, duration: 6000 });

const footer = (onCancel: () => void, action: React.ReactNode) => (
    <Box py={16} px={20} bg="slate.0">
        <Group position="right" spacing="xs">
            <Button variant="outline" bg="white" onClick={onCancel}>إلغاء</Button>
            {action}
        </Group>
    </Box>
);

export function RenewalPanel() {
    const [year, setYear] = useState<string | null>(String(defaultClaimYear()));
    const { data, loading } = useClubRenewals(year ? Number(year) : null);
    const list = data?.clubRenewals;
    const rows: any[] = useMemo(() => list?.rows || [], [list]);
    const today = list?.today || omanToday();

    const [send, { loading: sending }] = useSendRenewalReminders();
    const [extend, { loading: extending }] = useExtendRenewal();
    const [waive, { loading: waiving }] = useWaiveRenewal();
    const [withdraw, { loading: withdrawing }] = useWithdrawRenewalReminder();
    const [saveDays, { loading: savingDays }] = useSaveRenewalDays();
    // ضغطتان سريعتان لا ترسلان مرتين.
    const busy = useRef(false);

    // ——— نافذة الإرسال ———
    const [sendOpen, setSendOpen] = useState(false);
    const [teamIds, setTeamIds] = useState<string[]>([]);
    const [amount, setAmount] = useState<number | "">("");
    const [days, setDays] = useState<number | "">("");
    const [lock, setLock] = useState(true);
    const [note, setNote] = useState("");

    const candidates = useMemo(() => rows.filter((row) => remindable(row.stage)).map((row) => row.team.id), [rows]);
    const teamOptions = useMemo(() => rows.map((row) => ({
        value: row.team.id,
        label: remindable(row.stage) ? row.team.name : `${row.team.name} (${RENEWAL_STAGE_LABEL[row.stage as RenewalStage]})`,
        disabled: !remindable(row.stage),
    })), [rows]);
    const allPicked = candidates.length > 0 && candidates.every((id) => teamIds.includes(id));

    const openSend = () => {
        setTeamIds(candidates);
        setAmount(list?.amount ?? "");
        setDays(list?.days ?? 30);
        setLock(true);
        setNote(`${RENEWAL_NOTE} لعام ${year}`);
        setSendOpen(true);
    };
    const dueOf = (n: number | "") => (validDays(n) ? addDays(today, Number(n)) : "");

    const run = (work: () => Promise<any>) => {
        if (busy.current) return;
        busy.current = true;
        work().finally(() => { busy.current = false; });
    };

    const onSend = () => {
        if (!teamIds.length) { notyf().error("اختر فريقاً واحداً على الأقل"); return; }
        if (!(Number(amount) > 0)) { notyf().error("اكتب مبلغ الانتساب، أكبر من صفر"); return; }
        if (!validDays(days)) { notyf().error(`المهلة بين ${RENEWAL_MIN_DAYS} و${RENEWAL_MAX_DAYS} يوماً`); return; }
        run(() => send({
            variables: {
                content: { year: Number(year), amount: Number(amount), days: Number(days), lock, note: note.trim() || undefined },
                idTeams: teamIds,
            },
        }).then((res: any) => {
            const result = res?.data?.sendRenewalReminders;
            if (result?.created || result?.attached) {
                notyf().success(result.message);
                setSendOpen(false);
            } else {
                notyf().error(result?.message || "لم يُرسل أي تذكير");
            }
        }).catch((error: any) => notyf().error(error?.message || "تعذّر الإرسال")));
    };

    // ——— أفعال الصف ———
    const [extendRow, setExtendRow] = useState<any>(null);
    const [extendDays, setExtendDays] = useState<number | "">(7);
    const [waiveRow, setWaiveRow] = useState<any>(null);
    const [reason, setReason] = useState("");
    const [withdrawRow, setWithdrawRow] = useState<any>(null);
    const [daysOpen, setDaysOpen] = useState(false);
    const [clubDays, setClubDays] = useState<number | "">(30);
    useEffect(() => { if (list?.days) setClubDays(list.days); }, [list?.days]);

    const extendBase = (row: any) => {
        const due = row?.claim?.due_date;
        return !due || due < today ? today : due;
    };

    const onExtend = () => {
        if (!validDays(extendDays)) { notyf().error(`التمديد بين ${RENEWAL_MIN_DAYS} و${RENEWAL_MAX_DAYS} يوماً`); return; }
        run(() => extend({ variables: { id: extendRow.claim.id, days: Number(extendDays) } })
            .then((res: any) => { notyf().success(res?.data?.extendRenewal?.message || "مُدّدت المهلة"); setExtendRow(null); })
            .catch((error: any) => notyf().error(error?.message || "تعذّر التمديد")));
    };
    const onWaive = () => {
        if (!reason.trim()) { notyf().error("اكتب سبب الإعفاء"); return; }
        run(() => waive({ variables: { id: waiveRow.claim.id, reason: reason.trim() } })
            .then((res: any) => { notyf().success(res?.data?.waiveRenewal?.message || "أُعفي الفريق"); setWaiveRow(null); })
            .catch((error: any) => notyf().error(error?.message || "تعذّر الإعفاء")));
    };
    const onWithdraw = () => {
        run(() => withdraw({ variables: { id: withdrawRow.claim.id, reason: reason.trim() || undefined } })
            .then((res: any) => { notyf().success(res?.data?.withdrawRenewalReminder?.message || "سُحب التذكير"); setWithdrawRow(null); })
            .catch((error: any) => notyf().error(error?.message || "تعذّر السحب")));
    };
    const onSaveDays = () => {
        if (!validDays(clubDays)) { notyf().error(`المهلة بين ${RENEWAL_MIN_DAYS} و${RENEWAL_MAX_DAYS} يوماً`); return; }
        run(() => saveDays({ variables: { days: Number(clubDays) } })
            .then((res: any) => { notyf().success(res?.data?.saveRenewalDays?.message || "حُفظت المهلة"); setDaysOpen(false); })
            .catch((error: any) => notyf().error(error?.message || "تعذّر الحفظ")));
    };

    return (
        <Paper p="md" radius="md" withBorder mt="xl" aria-label="تجديد انتساب الفرق">
            <Group position="apart" align="flex-start" mb="sm">
                <Box>
                    <Group spacing={8}>
                        <Bell size={20} />
                        <Title order={4} color="gray.8">تجديد انتساب الفرق</Title>
                    </Group>
                    <Text size="sm" color="gray.6">
                        مهلة التجديد {daysText(list?.days || 30)}{" "}
                        <Anchor component="button" size="sm" onClick={() => setDaysOpen(true)}>
                            <Group spacing={2} display="inline-flex"><Settings size={13} /> تغيير</Group>
                        </Anchor>
                    </Text>
                </Box>
                <Group spacing="xs">
                    <Select
                        aria-label="سنة الانتساب"
                        data={claimYearOptions()}
                        value={year}
                        onChange={setYear}
                        w={110}
                        size="sm"
                    />
                    <Button leftIcon={<Bell size={16} />} onClick={openSend} disabled={!rows.length}>
                        إرسال تذكير التجديد
                    </Button>
                </Group>
            </Group>

            {list && (
                <Group spacing={6} mb="sm">
                    {COUNT_ORDER.filter((stage) => list.counts?.[stage] > 0).map((stage) => (
                        <Badge key={stage} color={RENEWAL_STAGE_COLOR[stage]} variant="light" size="lg">
                            {RENEWAL_STAGE_LABEL[stage]}: {list.counts[stage]}
                        </Badge>
                    ))}
                </Group>
            )}

            {loading && !data ? (
                <Text size="sm" color="gray.6">جارٍ تحميل الفرق…</Text>
            ) : rows.length === 0 ? (
                <Text size="sm" color="gray.6">لا فرق في النادي</Text>
            ) : (
                <Stack spacing={6}>
                    {rows.map((row) => {
                        const claim = row.claim;
                        const actions = renewalActions(row);
                        const stage = row.stage as RenewalStage;
                        return (
                            <Paper key={row.team.id} p="sm" radius="sm" withBorder data-stage={stage}>
                                {/* على الجوال تنزل الأزرار تحت الاسم ولا تقطع حاله. */}
                                <Group position="apart" align="center" spacing="xs">
                                    <Box sx={{ minWidth: 0, flex: "1 1 220px" }}>
                                        <Group spacing={8}>
                                            <Text weight={600} color="gray.8">{row.team.name}</Text>
                                            <Badge color={RENEWAL_STAGE_COLOR[stage]} variant={stage === "locked" ? "filled" : "light"}
                                                leftSection={stage === "locked" ? <Lock size={11} /> : undefined}>
                                                {RENEWAL_STAGE_LABEL[stage]}
                                            </Badge>
                                        </Group>
                                        {claim && (
                                            <Text size="xs" color="gray.6" mt={2}>
                                                {Number(claim.amount).toLocaleString("en-US")} ر.ع
                                                {claim.due_date ? ` — آخر موعد ${ltrDate(claim.due_date)}` : ""}
                                                {claim.due_date && !["renewed", "waived"].includes(stage) ? ` — ${daysLeftText(claim.days_left)}` : ""}
                                                {claim.due_date && claim.lock_after_due && !["renewed", "waived"].includes(stage)
                                                    ? stage === "review" && claim.days_left < 0
                                                        // مضى الموعد ولم يُقفل: إيصاله رُفع في الموعد (مراجعة 2026-12-31).
                                                        ? " — رُفع الإيصال في الموعد فلا قفل ما دام عندك"
                                                        : " — بقفل"
                                                    : ""}
                                                {stage === "waived" && claim.decision_note ? ` — ${claim.decision_note}` : ""}
                                            </Text>
                                        )}
                                    </Box>
                                    {(actions.extend || actions.waive || actions.withdraw || actions.review) && (
                                        <Group spacing={4} noWrap>
                                            {actions.review && (
                                                <Button component={Link} href="/payments" size="xs" variant="light" leftIcon={<FileCheck size={14} />}>
                                                    مراجعة الإيصال
                                                </Button>
                                            )}
                                            <Menu position="bottom-end" withinPortal>
                                                <Menu.Target>
                                                    <Button size="xs" variant="subtle" px={6} aria-label={`أفعال ${row.team.name}`}>
                                                        <DotsVertical size={16} />
                                                    </Button>
                                                </Menu.Target>
                                                <Menu.Dropdown>
                                                    {actions.extend && (
                                                        <Menu.Item icon={<CalendarPlus size={15} />} onClick={() => { setExtendDays(7); setExtendRow(row); }}>
                                                            تمديد المهلة
                                                        </Menu.Item>
                                                    )}
                                                    {actions.waive && (
                                                        <Menu.Item icon={<FileCheck size={15} />} onClick={() => { setReason(""); setWaiveRow(row); }}>
                                                            إعفاء مكتوب
                                                        </Menu.Item>
                                                    )}
                                                    {actions.withdraw && (
                                                        <Menu.Item color="red" icon={<X size={15} />} onClick={() => { setReason(""); setWithdrawRow(row); }}>
                                                            سحب التذكير
                                                        </Menu.Item>
                                                    )}
                                                </Menu.Dropdown>
                                            </Menu>
                                        </Group>
                                    )}
                                </Group>
                            </Paper>
                        );
                    })}
                </Stack>
            )}

            <Modal
                title="إرسال تذكير التجديد"
                size="lg"
                opened={sendOpen}
                onClose={() => setSendOpen(false)}
                footer={footer(() => setSendOpen(false), (
                    <Button loading={sending} disabled={sending} onClick={onSend}>
                        {teamIds.length > 1 ? `إرسال التذكير (${teamIds.length})` : "إرسال التذكير"}
                    </Button>
                ))}
            >
                <Box p={20}>
                    <Stack spacing="sm">
                        <Checkbox
                            label={`تحديد كل من لم يُذكَّر (${candidates.length})`}
                            description="من جدّد أو عليه تذكيرٌ قائم لهذه السنة لا يُذكَّر مرتين"
                            checked={allPicked}
                            indeterminate={!allPicked && candidates.some((id) => teamIds.includes(id))}
                            disabled={!candidates.length}
                            onChange={(event) => setTeamIds(event.currentTarget.checked ? candidates : [])}
                        />
                        <MultiSelect
                            label="الفرق"
                            data={teamOptions}
                            value={teamIds}
                            onChange={setTeamIds}
                            searchable
                            clearable
                            nothingFound="لا فريق بهذا الاسم"
                            maxDropdownHeight={260}
                            withinPortal
                            withAsterisk
                            styles={{ values: { maxHeight: 132, overflowY: "auto" } }}
                        />
                        <Group grow align="flex-start">
                            <NumberInput
                                label="رسوم الانتساب (ر.ع)"
                                value={amount}
                                onChange={setAmount}
                                min={0}
                                precision={3}
                                hideControls
                                withAsterisk
                            />
                            <NumberInput
                                label="المهلة بالأيام"
                                description={dueOf(days) ? `آخر موعد: ${ltrDate(dueOf(days))}` : `من ${RENEWAL_MIN_DAYS} إلى ${RENEWAL_MAX_DAYS}`}
                                value={days}
                                onChange={setDays}
                                min={RENEWAL_MIN_DAYS}
                                max={RENEWAL_MAX_DAYS}
                                withAsterisk
                            />
                        </Group>
                        <Checkbox
                            label="قفل لوحة الفريق بعد الموعد"
                            description={RENEWAL_LOCK_RULE}
                            checked={lock}
                            onChange={(event) => setLock(event.currentTarget.checked)}
                        />
                        <Textarea label="نص التذكير" value={note} onChange={(event) => setNote(event.currentTarget.value)} autosize minRows={2} maxLength={255} />
                        <Alert icon={<AlertCircle size={16} />} color="red" variant="light">
                            يظهر للفريق شريطٌ أحمر في كل صفحات لوحته، ويصله إشعارٌ الآن وقبل الموعد بسبعة أيام وبيوم
                            {lock ? "، وعند القفل" : ""}.
                        </Alert>
                    </Stack>
                </Box>
            </Modal>

            <Modal
                title={`تمديد المهلة — ${extendRow?.team?.name || ""}`}
                size="md"
                opened={Boolean(extendRow)}
                onClose={() => setExtendRow(null)}
                footer={footer(() => setExtendRow(null), <Button loading={extending} onClick={onExtend}>تمديد</Button>)}
            >
                <Box p={20}>
                    <NumberInput
                        label="أيام التمديد"
                        description={validDays(extendDays) && extendRow
                            ? `الموعد الجديد: ${ltrDate(addDays(extendBase(extendRow), Number(extendDays)))}${extendRow?.stage === "locked" ? " — وتُفتح اللوحة فوراً" : ""}`
                            : undefined}
                        value={extendDays}
                        onChange={setExtendDays}
                        min={RENEWAL_MIN_DAYS}
                        max={RENEWAL_MAX_DAYS}
                    />
                </Box>
            </Modal>

            <Modal
                title={`إعفاء مكتوب — ${waiveRow?.team?.name || ""}`}
                size="md"
                opened={Boolean(waiveRow)}
                onClose={() => setWaiveRow(null)}
                footer={footer(() => setWaiveRow(null), <Button loading={waiving} onClick={onWaive}>إعفاء</Button>)}
            >
                <Box p={20}>
                    <Text size="sm" color="gray.7" mb="sm">
                        تُعتمد مطالبة الانتساب بلا مال، وتُفتح لوحة الفريق، وتُنشأ شهادة انتسابه بانتظار التوقيع.
                    </Text>
                    <Textarea label="سبب الإعفاء" value={reason} onChange={(event) => setReason(event.currentTarget.value)} autosize minRows={2} maxLength={255} withAsterisk />
                </Box>
            </Modal>

            <Modal
                title={`سحب التذكير — ${withdrawRow?.team?.name || ""}`}
                size="md"
                opened={Boolean(withdrawRow)}
                onClose={() => setWithdrawRow(null)}
                footer={footer(() => setWithdrawRow(null), <Button color="red" loading={withdrawing} onClick={onWithdraw}>سحب التذكير</Button>)}
            >
                <Box p={20}>
                    <Text size="sm" color="gray.7" mb="sm">
                        يُرفع الموعد والقفل والشريط الأحمر، وتبقى المطالبة في «المدفوعات» (وتُحذف من هناك إن كانت خطأً).
                    </Text>
                    <Textarea label="السبب (اختياري)" value={reason} onChange={(event) => setReason(event.currentTarget.value)} autosize minRows={2} maxLength={200} />
                </Box>
            </Modal>

            <Modal
                title="مهلة التجديد الافتراضية"
                size="sm"
                opened={daysOpen}
                onClose={() => setDaysOpen(false)}
                footer={footer(() => setDaysOpen(false), <Button loading={savingDays} onClick={onSaveDays}>حفظ</Button>)}
            >
                <Box p={20}>
                    <NumberInput
                        label="الأيام"
                        description="تُقترح في كل تذكيرٍ جديد، وتُغيَّر فيه إن شئت"
                        value={clubDays}
                        onChange={setClubDays}
                        min={RENEWAL_MIN_DAYS}
                        max={RENEWAL_MAX_DAYS}
                    />
                </Box>
            </Modal>
        </Paper>
    );
}

export default RenewalPanel;
