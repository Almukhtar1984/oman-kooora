import {
    Alert, Anchor, Badge, Box, Button, Center, Container, Divider, Group, Loader, Menu, Modal, Paper, SimpleGrid, Stack, Text, Textarea,
    Timeline, Title,
} from "@mantine/core";
import Link from "next/link";
import { useRouter } from "next/router";
import React, { useState } from "react";
import {
    AlertCircle, ArrowBackUp, ArrowRight, Ban, CalendarTime, Check, DotsVertical, MailForward, Pencil, Refresh, UserCheck,
} from "tabler-icons-react";
import {
    useCancelMeetingDecision, useCloseMeetingDecision, useMeetingDecision, useReactivateMeetingDecision, useReturnMeetingDecision,
} from "../../graphql";
import { formatArabicDate } from "../../lib/helpers/meetings";
import { ACTION_LABELS, messageFromDecision, UPDATE_LABELS } from "../../lib/helpers/decisions";
import { AddMessage } from "../Modal/AddMessage";
import { MessageStatusBadge } from "../Messages/MessageBadges";
import { DecisionBadges, DecisionFiles, DecisionProgress, DueDate, Field } from "./DecisionBits";
import { AssignModal, ProgressModal } from "./DecisionModals";
import { errorText, toast } from "./feedback";

// صفحة القرار (وثيقة العميل، القسمان 9 و17): بياناته ومن صدر عنه، وتحديث تنفيذه، واعتماد
// إغلاقه، وتحويله إلى معاملة، وسجل ما جرى. الأزرار ما يقوله الخادم. الملف نفسه في اللوحتين.

type Ask = "close" | "return" | "cancel" | "reactivate";

const ASKS: Record<Ask, { title: string; hint: string; label: string; required: boolean; action: string; color: string; max: number; done: string }> = {
    close: { title: "اعتماد إغلاق القرار", hint: "يصير القرار مكتملاً باسمك وتاريخ اليوم، ويُبلَّغ المسؤول.", label: "ملاحظة (اختياري)", required: false, action: "اعتماد الإغلاق", color: "teal", max: 2000, done: "أُغلق القرار: مكتمل" },
    return: { title: "إعادة القرار للتنفيذ", hint: "يعود القرار إلى المسؤول قيد التنفيذ، وتصله ملاحظتك.", label: "ما ينقص ليكتمل التنفيذ", required: true, action: "إعادة للمسؤول", color: "orange", max: 2000, done: "أُعيد القرار للمسؤول" },
    cancel: { title: "إلغاء القرار", hint: "يتوقف تنفيذه ولا يُحسب متأخراً، ويبقى في المحضر والسجل بسبب إلغائه.", label: "سبب الإلغاء", required: true, action: "إلغاء القرار", color: "red", max: 500, done: "أُلغي القرار" },
    reactivate: { title: "إعادة القرار إلى التنفيذ", hint: "يعود القرار قيد التنفيذ، ويُبلَّغ المسؤول.", label: "السبب", required: true, action: "إعادة للتنفيذ", color: "grape", max: 500, done: "عاد القرار قيد التنفيذ" },
};

export const DecisionView = ({ id }: { id: string }) => {
    const router = useRouter();
    const { data, loading, error } = useMeetingDecision(id);
    const [close, { loading: closing }] = useCloseMeetingDecision();
    const [giveBack, { loading: returning }] = useReturnMeetingDecision();
    const [cancel, { loading: cancelling }] = useCancelMeetingDecision();
    const [reactivate, { loading: reactivating }] = useReactivateMeetingDecision();
    const [ask, setAsk] = useState<Ask | null>(null);
    const [reason, setReason] = useState("");
    const [modal, setModal] = useState<"progress" | "assign" | "message" | null>(null);

    const decision = data?.meetingDecision;
    const back = () => router.push("/meetings/decisions");
    const backLink = (
        <Anchor component="button" type="button" size="sm" mb="sm" onClick={back} sx={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <ArrowRight size={16} /> القرارات والتوصيات
        </Anchor>
    );

    if (loading && !decision) return <Center h={300}><Loader /></Center>;
    if (!decision) {
        return (
            <Container size="md" py="xl">
                {backLink}
                <Alert color="red" icon={<AlertCircle size={16} />} title="تعذّر فتح القرار">{errorText(error, "القرار غير موجود أو ليس لديك الاطلاع عليه")}</Alert>
            </Container>
        );
    }

    const can = decision.permissions || {};
    const copy = ask ? ASKS[ask] : null;
    const stop = () => { setAsk(null); setReason(""); };

    const confirm = async () => {
        if (!ask) return;
        const note = reason.trim();
        const work = { close: () => close({ variables: { id, note: note || null } }), return: () => giveBack({ variables: { id, note } }), cancel: () => cancel({ variables: { id, reason: note } }), reactivate: () => reactivate({ variables: { id, reason: note } }) };
        try {
            await work[ask]();
            toast().success(ASKS[ask].done);
            stop();
        } catch (failure) {
            toast().error(errorText(failure));
        }
    };

    return (
        <Box py="xl" sx={{ backgroundColor: "#F9FAFB", minHeight: "calc(100vh - 64px)" }}>
            <Container size="lg">
                {backLink}
                <Paper withBorder shadow="sm" radius="md" p="lg" mb="md">
                    <Group position="apart" align="flex-start" spacing="sm" mb="sm">
                        <DecisionBadges decision={decision} />
                        <Group spacing="xs">
                            {can.canClose ? <Button size="sm" color="teal" variant={decision.awaitingClosure ? "filled" : "light"} leftIcon={<Check size={16} />} onClick={() => setAsk("close")}>اعتماد الإغلاق</Button> : null}
                            {can.canReturn ? <Button size="sm" variant="light" color="orange" leftIcon={<ArrowBackUp size={16} />} onClick={() => setAsk("return")}>إعادة للمسؤول</Button> : null}
                            {can.canUpdate ? <Button size="sm" variant={decision.pendingAction === "execute" ? "filled" : "light"} leftIcon={<Pencil size={16} />} onClick={() => setModal("progress")}>تحديث التنفيذ</Button> : null}
                            {can.canAssign || can.canConvert || can.canCancel || can.canReactivate ? (
                                <Menu withinPortal position="bottom-end">
                                    <Menu.Target><Button size="sm" variant="default" px="xs" aria-label="إجراءات القرار"><DotsVertical size={16} /></Button></Menu.Target>
                                    <Menu.Dropdown>
                                        {can.canAssign ? <Menu.Item icon={<UserCheck size={16} />} onClick={() => setModal("assign")}>تعديل التكليف والموعد</Menu.Item> : null}
                                        {can.canConvert ? <Menu.Item icon={<MailForward size={16} />} onClick={() => setModal("message")}>تحويل إلى معاملة</Menu.Item> : null}
                                        {can.canReactivate ? <Menu.Item icon={<Refresh size={16} />} onClick={() => setAsk("reactivate")}>إعادة إلى التنفيذ</Menu.Item> : null}
                                        {can.canCancel ? <Menu.Item icon={<Ban size={16} />} color="red" onClick={() => setAsk("cancel")}>إلغاء القرار</Menu.Item> : null}
                                    </Menu.Dropdown>
                                </Menu>
                            ) : null}
                        </Group>
                    </Group>

                    <Title order={4} weight={600} sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word", lineHeight: 1.7 }}>{decision.text}</Title>

                    {!decision.issued ? <Alert mt="md" color="gray">يصير {decision.kindLabel === "توصية" ? "التوصية نافذة" : "القرار نافذاً"} ويصل المسؤول عنه بعد اعتماد محضر الاجتماع.</Alert> : null}
                    {decision.pendingAction ? <Alert mt="md" color={decision.pendingAction === "close" ? "cyan" : "blue"}>{ACTION_LABELS[decision.pendingAction]}{decision.closureRequesterName ? <> — سلّمه {decision.closureRequesterName}، <bdi>{decision.closureRequestedAt}</bdi></> : null}</Alert> : null}
                    {!decision.pendingAction && decision.awaitingClosure ? <Alert mt="md" color="cyan">سُلّم التنفيذ <bdi>{decision.closureRequestedAt}</bdi>، وينتظر اعتماد الإغلاق.</Alert> : null}

                    <Divider my="md" />
                    <SimpleGrid cols={4} breakpoints={[{ maxWidth: "md", cols: 2 }, { maxWidth: "xs", cols: 1 }]} spacing="md">
                        <Field label="المسؤول عن التنفيذ">
                            <Text size="sm" weight={500}>{decision.responsible?.name || "لم يُسند"}</Text>
                            {decision.responsible?.title ? <Text size="xs" color="dimmed">{decision.responsible.title}</Text> : null}
                            {decision.responsible && !decision.responsible.hasAccount ? <Text size="xs" color="dimmed">بلا حساب: يحدّثه المقرر نيابةً عنه</Text> : null}
                        </Field>
                        <Field label="تاريخ التكليف"><Text size="sm" weight={500}><bdi>{decision.assignedAt || "—"}</bdi></Text></Field>
                        <Field label="تاريخ الاستحقاق"><DueDate decision={decision} /></Field>
                        <Field label="نسبة الإنجاز"><DecisionProgress value={decision.progress} /></Field>
                        <Field label="الاجتماع">
                            {decision.idMeeting
                                ? <Anchor component={Link} href={`/meetings/${decision.idMeeting}`} size="sm">{decision.meetingTitle}</Anchor>
                                : <Text size="sm" weight={500}>{decision.meetingTitle}</Text>}
                            <Text size="xs" color="dimmed">{[formatArabicDate(decision.meetingDate), decision.owner].filter(Boolean).join(" · ")}</Text>
                        </Field>
                        <Field label="المحضر">
                            {decision.idMeeting && decision.minutesReference
                                ? <Anchor component={Link} href={`/meetings/${decision.idMeeting}?tab=minutes`} size="sm"><bdi>{decision.minutesReference}</bdi></Anchor>
                                : <Text size="sm"><bdi>{decision.minutesReference || "—"}</bdi></Text>}
                        </Field>
                        <Field label="بند جدول الأعمال">{decision.agendaTitle || "—"}</Field>
                        {decision.closedAt ? <Field label={decision.status === "cancelled" ? "ألغاه" : "اعتمد إغلاقه"}><Text size="sm" weight={500}>{decision.closerName || "—"} · <bdi>{decision.closedAt}</bdi></Text></Field> : <Field label="آخر تحديث"><Text size="sm" weight={500}><bdi>{decision.lastActivityAt || "—"}</bdi></Text></Field>}
                    </SimpleGrid>
                    {decision.files?.length ? <Box mt="md"><Text size="xs" color="dimmed" mb={4}>المرفقات</Text><DecisionFiles files={decision.files} /></Box> : null}
                </Paper>

                {decision.messages?.length ? (
                    <Paper withBorder shadow="sm" radius="md" p="md" mb="md">
                        <Text weight={600} mb="xs">المعاملات المرتبطة</Text>
                        <Stack spacing={8}>
                            {decision.messages.map((message: any) => (
                                <Group key={message.id} position="apart" spacing="xs">
                                    <Box sx={{ minWidth: 0 }}>
                                        <Text size="sm" weight={500} lineClamp={1}>{message.subject}</Text>
                                        <Text size="xs" color="dimmed"><bdi>{message.reference}</bdi>{message.team_receiver?.name || message.club_receiver?.name ? ` — إلى ${message.team_receiver?.name || message.club_receiver?.name}` : ""}</Text>
                                    </Box>
                                    <MessageStatusBadge status={message.status} />
                                </Group>
                            ))}
                        </Stack>
                        <Anchor component={Link} href="/messages" size="sm" mt="xs" sx={{ display: "inline-block" }}>فتح المراسلات</Anchor>
                    </Paper>
                ) : null}

                <Paper withBorder shadow="sm" radius="md" p="md">
                    <Text weight={600} mb="md">سجل التنفيذ</Text>
                    {decision.updates?.length ? (
                        <Timeline bulletSize={18} lineWidth={2}>
                            {decision.updates.map((entry: any) => (
                                <Timeline.Item key={entry.id} bullet={<CalendarTime size={10} />}
                                    title={<Group spacing={6}><Badge size="sm" variant="light" color={UPDATE_LABELS[entry.kind]?.color || "gray"}>{UPDATE_LABELS[entry.kind]?.label || entry.kind}</Badge>{entry.kind === "progress" ? <Text size="sm">{entry.statusLabel}{entry.progress !== null ? ` — ${entry.progress}%` : ""}</Text> : null}</Group>}>
                                    {entry.note ? <Text size="sm" sx={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{entry.note}</Text> : null}
                                    <DecisionFiles files={entry.files} />
                                    <Text size="xs" color="dimmed">{entry.userName ? `${entry.userName} · ` : ""}<bdi>{entry.createdAt}</bdi></Text>
                                </Timeline.Item>
                            ))}
                        </Timeline>
                    ) : <Text size="sm" color="dimmed">{decision.issued ? "لا تحديثات بعد." : "يبدأ السجل بعد اعتماد المحضر."}</Text>}
                </Paper>
            </Container>

            <ProgressModal opened={modal === "progress"} onClose={() => setModal(null)} decision={decision} />
            {can.canAssign ? <AssignModal opened={modal === "assign"} onClose={() => setModal(null)} decision={decision} /> : null}
            {can.canConvert && modal === "message" ? (
                <AddMessage opened title="تحويل القرار إلى معاملة" onClose={() => setModal(null)} fromDecision={{ id: decision.id, ...messageFromDecision(decision) }} />
            ) : null}
            <Modal opened={Boolean(copy)} onClose={stop} title={copy?.title} centered>
                {copy ? (
                    <Stack>
                        <Text size="sm">{copy.hint}</Text>
                        <Textarea label={copy.label} withAsterisk={copy.required} autosize minRows={3} maxLength={copy.max} value={reason} onChange={(event) => setReason(event.currentTarget.value)} />
                        <Group position="right">
                            <Button variant="default" onClick={stop}>رجوع</Button>
                            <Button color={copy.color} loading={closing || returning || cancelling || reactivating} disabled={copy.required && !reason.trim()} onClick={confirm}>{copy.action}</Button>
                        </Group>
                    </Stack>
                ) : null}
            </Modal>
        </Box>
    );
};

export default DecisionView;
