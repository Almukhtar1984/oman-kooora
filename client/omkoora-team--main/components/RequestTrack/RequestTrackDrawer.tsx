import {
    Alert, Badge, Box, Button, Divider, Drawer, Group, Loader, NumberInput,
    Paper, Stack, Text, Textarea, Timeline,
} from "@mantine/core";
import { AlertCircle, Check, Clock, X } from "tabler-icons-react";
import React, { useEffect, useState } from "react";

import {
    useAdvanceRequestFlow, useDeleteMemberAttachment, useRemoveMemberDocument, useRequestFlow, useRequestFlowStages,
} from "../../graphql";
import { acceptAmountNote, canEditRequest, remainingRoad, SIDE_PANEL_KINDS, turnText } from "../../lib/helpers/requestFlow";
import { SidePanel } from "./SidePanel";
import { RequestFile, RequestFileDocument, removableKey } from "./RequestFile";
import { RequestEdit } from "./RequestEdit";
import { RequestEForms } from "../EForms/RequestEForms";

// تتبّع الطلب — الخط الذي يُقرأ، لا الشارة التي تمحو ما قبلها.
//
// شحنةٌ تُتتبّع تقول: خرجت، وصلت المستودع، في الطريق إليك. وطلب الفريق كان
// يقول كلمة واحدة: «بانتظار النادي» — فلا يدري الفريق أدخلت الورقة عين أحد
// أم لا. هنا: ما مرّ بتواريخه، وأين يقف، وما بقي، ومن عليه الدور.
//
// والرسوم في الدرج نفسه لا في صفحة أخرى — «ليش ما سوّيت المدفوعات في نفس
// مسار الطلب؟» (العميل): النادي يطالب أو يُعفي، والفريق يرفع إيصاله، والنادي
// يرى الإيصال بجانب زرّ الاعتماد. ذلك في SidePanel، وهو وحده ما يختلف بين
// لوحة النادي ولوحة الفريق؛ وهذا الملف نفسه في اللوحتين.
//
// ويُبنى الإجراء من `actions` التي يرسلها الخادم: فلا يُعرض زرّ يُرفض ضغطه.

const ACTOR_LABEL: Record<string, string> = {
    team: "الفريق",
    club: "النادي",
    system: "النظام",
};

const CLOSING = ["rejected_initial", "rejected_final", "cancelled"];

const OTHER_LABEL: Record<string, string> = {
    waiting: "بانتظار السداد",
    submitted: "الإيصال بانتظار الاعتماد",
    accepted: "معتمد",
    rejected: "مرفوض",
};
const OTHER_COLOR: Record<string, string> = { waiting: "orange", submitted: "blue", accepted: "teal", rejected: "red" };

const isRefusal = (stage: string) => CLOSING.includes(stage);

type Target = { entity_type: string; entity_id: string } | null;

interface Props {
    opened: boolean;
    onClose: () => void;
    target: Target;
    onActed?: (message?: string) => void;
    onError?: (message: string) => void;
}

export function RequestTrackDrawer({ opened, onClose, target, onActed, onError }: Props) {
    const [pending, setPending] = useState<any>(null);
    const [reason, setReason] = useState("");

    const [getFlow, { data, loading }] = useRequestFlow();
    const { data: stagesData } = useRequestFlowStages();
    const [advance, { loading: advancing }] = useAdvanceRequestFlow();
    const [deleteAttachment] = useDeleteMemberAttachment();
    const [removeDocument_] = useRemoveMemberDocument();
    const [removingId, setRemovingId] = useState<string | null>(null);

    const flow = data?.requestFlow;
    const events = flow?.events || [];
    // مبلغ «قبول مبدئي ومطالبة» يُعدَّل قبل الضغط (2026-12-29)، وقيمته الأولى المقترحة.
    const [acceptAmount, setAcceptAmount] = useState<number | "">("");
    useEffect(() => { setAcceptAmount(flow?.suggestedAmount ?? ""); }, [flow?.id, flow?.suggestedAmount]);
    // ما يخصّ الرسوم وسلسلة الناديين يُقرَّر في لوحته، والباقي هنا.
    const actions = (flow?.actions || []).filter((action: any) => !SIDE_PANEL_KINDS.includes(action.kind));
    const stages = stagesData?.requestFlowStages || [];
    const labelOf = (stage: string) =>
        stages.find((item: any) => item.stage === stage)?.label || stage;

    const load = () => {
        if (target) {
            getFlow({
                variables: { entity_type: target.entity_type, entity_id: target.entity_id },
                fetchPolicy: "network-only",
            });
        }
    };

    useEffect(() => {
        if (opened && target) load();
        if (!opened) { setPending(null); setReason(""); }
    }, [opened, target?.entity_type, target?.entity_id]);

    const acted = (message?: string) => {
        setPending(null);
        setReason("");
        load();
        onActed?.(message);
    };

    // المرفق المكرّر أو الخاطئ يحذفه الفريق من الملف نفسه ما دام يعدّل طلب العضو —
    // وصورة البطاقة المدنية القديمة كذلك (العميل، 2026-12-10).
    const removeDocument = (doc: RequestFileDocument) => {
        const key = removableKey(doc);
        if (!key || removingId) return;
        if (!window.confirm(`حذف «${doc.label}» من مرفقات الطلب؟`)) return;
        setRemovingId(key);
        const finish = (ok: boolean) => {
            setRemovingId(null);
            if (!ok) {
                onError?.("تعذّر حذف المرفق");
                return;
            }
            acted("حُذف المرفق");
        };
        const failed = (error: any) => {
            setRemovingId(null);
            onError?.(error?.graphQLErrors?.[0]?.message || "تعذّر حذف المرفق");
        };
        if (doc.id) {
            deleteAttachment({
                variables: { id: doc.id },
                onCompleted: ({ deleteMemberAttachment: result }: any) => finish(Boolean(result?.status)),
                onError: failed,
            });
            return;
        }
        removeDocument_({
            variables: { idAssembly: flow.entity_id, field: doc.field as string },
            onCompleted: ({ removeMemberDocument: result }: any) => finish(Boolean(result?.status)),
            onError: failed,
        });
    };
    const canRemove = canEditRequest(flow) && flow?.entity_type === "assembly";

    const act = (action: any, note: string) => {
        const billing = action.to === "club_processing" && amountNote && Number(acceptAmount) > 0;
        advance({
            variables: { id: flow.id, to: action.to, reason: note.trim() || null, ...(billing ? { amount: Number(acceptAmount) } : {}) },
            onCompleted: ({ advanceRequestFlow: result }: any) => {
                if (!result?.ok) {
                    // الخادم يقول سببه بلغة تُعرض — فتُعرض كما هي.
                    onError?.(result?.message || "تعذّر تنفيذ الإجراء");
                    return;
                }
                acted(result?.message);
            },
            onError: (error: any) => onError?.(error?.message || "تعذّر تنفيذ الإجراء"),
        });
    };

    const onAction = (action: any) => {
        // الرفض لا يمرّ بلا سبب، والإلغاء لا يمرّ بضغطة واحدة: هو إغلاق الطلب.
        if (action.needsReason || action.to === "cancelled") {
            setPending(action);
            setReason("");
            return;
        }
        act(action, "");
    };

    const remaining = remainingRoad(flow);
    const turn = turnText(flow);
    const missing: string[] = flow?.file?.missing || [];
    // القبول المبدئي يُتّخذ والملف أمام النادي — وما لم يُرفق يُذكَّر به عند الزر.
    const accepting = actions.some((action: any) => action.to === "club_processing");
    // ومبلغه: للنادي في طلبٍ ذي رسوم وهو «مقدَّم» — ويُقال من أين جاء المقترح.
    const amountNote = accepting && flow?.side === "club" && flow?.stage === "submitted" ? acceptAmountNote(flow) : null;
    const priced = Number(flow?.suggestedAmount) > 0;
    const acceptLabel = (action: any) => (action.to === "club_processing" && amountNote
        ? (Number(acceptAmount) > 0 ? `قبول مبدئي ومطالبة بـ ${Number(acceptAmount)} ر.ع` : "قبول مبدئي")
        : action.label);

    return (
        <Drawer
            opened={opened}
            onClose={onClose}
            position="right"
            size="lg"
            title="تتبّع الطلب"
            styles={{ header: { direction: "rtl" }, title: { fontWeight: 600 } }}
        >
            {loading && !flow ? (
                <Group position="center" py="xl"><Loader size="sm" /></Group>
            ) : !flow ? (
                <Alert icon={<AlertCircle size={16} />} color="gray" variant="light">
                    لا يوجد خطّ تتبّع لهذا الطلب — الطلبات المقدَّمة قبل تشغيل التتبّع تظهر بحالتها وحدها.
                </Alert>
            ) : (
                <Stack spacing="md" pb="xl">
                    <Box>
                        <Group spacing={8}>
                            <Badge variant="light">{flow.request_label}</Badge>
                            {flow.subject && <Text weight={600} color="gray.8">{flow.subject}</Text>}
                        </Group>
                        <Text size="xs" color="gray.6" mt={4}>قُدِّم في {flow.createdAt || "—"}</Text>
                    </Box>

                    <Paper
                        withBorder radius="md" p="md"
                        bg={isRefusal(flow.stage) ? "red.0" : flow.done ? "teal.0" : flow.actor === "team" ? "orange.0" : "blue.0"}
                    >
                        <Text size="xs" color="gray.6">الحالة الآن</Text>
                        <Text weight={700} color="gray.8">{flow.label}</Text>
                        {flow.also && !flow.fee_waived && <Text size="sm" color="gray.6">{flow.also}</Text>}
                        {flow.reason && isRefusal(flow.stage) && (
                            <Text size="sm" color="red.7" mt={6}>السبب: {flow.reason}</Text>
                        )}
                        {turn && <Text size="xs" color="gray.7" mt={6}>{turn}</Text>}
                    </Paper>

                    {/* ما نقص من الملف يُكمله الفريق من «تعديل» — ومنه طلب العضوية الذي فتحه انتقالٌ
                        دائم بالبيانات الأساسية وحدها (2026-12-27). */}
                    {canEditRequest(flow) && missing.length > 0 && (
                        <Alert icon={<AlertCircle size={16} />} color="orange" variant="light" title="أكمل المستندات">
                            <Text size="sm">{missing.join("، ")} — أرفقها من «تعديل البيانات والمرفقات»، ثم يراجع النادي الطلب.</Text>
                        </Alert>
                    )}

                    {/* مقدّم الطلب يعدّله من هنا ما دام مفتوحاً — بجانب السبب والملف. */}
                    <RequestEdit flow={flow} onSaved={load} />
                    <RequestEForms flow={flow} />

                    <RequestFile
                        file={flow.file}
                        onRemove={canRemove ? removeDocument : undefined}
                        removingId={removingId}
                    />

                    <SidePanel flow={flow} onActed={acted} onError={(message) => onError?.(message)} />

                    {(flow.otherPayments || []).length > 0 && (
                        // رسوم النادي المُرسِل في الانتقال بين ناديين — لا يُعتمد الطلب قبلها.
                        <Paper withBorder radius="md" p="sm">
                            <Text size="sm" weight={600} color="gray.8" mb={4}>رسوم أخرى على الطلب</Text>
                            {flow.otherPayments.map((payment: any) => (
                                <Group key={payment.id} position="apart" spacing={6}>
                                    <Text size="sm" color="gray.7">{payment.note || payment.label}</Text>
                                    <Group spacing={6}>
                                        <Text size="sm" weight={600}>{Number(payment.amount).toLocaleString("en-US")} ر.ع</Text>
                                        <Badge size="sm" variant="light" color={OTHER_COLOR[payment.status] || "gray"}>
                                            {OTHER_LABEL[payment.status] || payment.status}
                                        </Badge>
                                    </Group>
                                </Group>
                            ))}
                        </Paper>
                    )}

                    <Divider label="الخط" labelPosition="center" />

                    <Timeline active={events.length - 1} bulletSize={22} lineWidth={2}>
                        {events.map((event: any) => (
                            <Timeline.Item
                                key={event.id}
                                color={isRefusal(event.stage) ? "red" : "blue"}
                                bullet={isRefusal(event.stage) ? <X size={12} /> : <Check size={12} />}
                                title={<Text size="sm" weight={600}>{event.label}</Text>}
                            >
                                {event.note && (
                                    <Text size="sm" color={isRefusal(event.stage) ? "red.7" : "gray.7"}>
                                        {event.note}
                                    </Text>
                                )}
                                <Text size="xs" color="gray.6" mt={2}>
                                    {event.createdAt} — {ACTOR_LABEL[event.actor] || event.actor}
                                </Text>
                            </Timeline.Item>
                        ))}

                        {remaining.map((stage: string) => (
                            <Timeline.Item
                                key={`next-${stage}`}
                                color="gray"
                                bullet={<Clock size={12} />}
                                title={<Text size="sm" color="gray.6">{labelOf(stage)}</Text>}
                            />
                        ))}
                    </Timeline>

                    {actions.length > 0 && (
                        <>
                            <Divider label="الإجراء" labelPosition="center" />
                            {accepting && missing.length > 0 && !pending && (
                                <Text size="xs" color="orange.8">
                                    لم يُرفق: {missing.join("، ")}. إن كان لازماً فاختر «رفض مبدئي» واكتبه سبباً —
                                    يعود الطلب إلى الفريق ليستكمله ثم يعيد إرساله.
                                </Text>
                            )}
                            {pending ? (
                                <Stack spacing="xs">
                                    {pending.hint && (
                                        <Alert color={pending.kind === "reopen" ? "blue" : pending.kind === "return_to_team" ? "orange" : "red"} variant="light" p="xs">
                                            <Text size="sm">{pending.hint}</Text>
                                        </Alert>
                                    )}
                                    <Textarea
                                        label={pending.needsReason ? "سبب القرار" : "سبب الإلغاء (اختياري)"}
                                        description={pending.needsReason
                                            ? "يُعرض للطرف الآخر مع القرار — وبه يعرف ما يصحّحه"
                                            : "يُسجَّل في خطّ الطلب"}
                                        placeholder="اكتب السبب"
                                        value={reason}
                                        minRows={2}
                                        withAsterisk={pending.needsReason}
                                        onChange={(event) => setReason(event.currentTarget.value)}
                                    />
                                    <Group position="right" spacing="xs">
                                        <Button variant="outline" onClick={() => setPending(null)}>رجوع</Button>
                                        <Button
                                            color={pending.kind === "reopen" ? "blue" : pending.kind === "return_to_team" ? "orange" : "red"}
                                            loading={advancing}
                                            disabled={pending.needsReason && !reason.trim()}
                                            onClick={() => act(pending, reason)}
                                        >
                                            تأكيد {pending.label}
                                        </Button>
                                    </Group>
                                </Stack>
                            ) : (
                                <Stack spacing="xs">
                                {amountNote && (
                                    <NumberInput
                                        label="المبلغ المطلوب مع القبول"
                                        description={amountNote.text}
                                        styles={amountNote.warn ? (theme) => ({ description: { color: theme.colors.orange[8] } }) : undefined}
                                        value={acceptAmount}
                                        onChange={(value) => setAcceptAmount(value === undefined ? "" : value)}
                                        min={0}
                                        precision={2}
                                        step={1}
                                        hideControls
                                        rightSection={<Text size="xs" color="gray.6" pr={8}>ر.ع</Text>}
                                        rightSectionWidth={40}
                                    />
                                )}
                                <Group spacing="xs">
                                    {actions.map((action: any) => (
                                        <Button
                                            key={`${action.to}-${action.kind || ""}`}
                                            size="xs"
                                            loading={advancing}
                                            // طلبٌ مسعَّر لا يُقبل بمبلغٍ فارغ: الخادم يطالب حينها بالمقترح، لا بما يُرى.
                                            disabled={action.to === "club_processing" && Boolean(amountNote) && priced && !(Number(acceptAmount) > 0)}
                                            color={action.kind === "return_to_team"
                                                ? "orange"
                                                : isRefusal(action.to) && action.kind !== "reopen"
                                                    ? "red"
                                                    : action.to === "approved" ? "teal" : "blue"}
                                            variant={action.to === "cancelled" ? "outline" : "filled"}
                                            onClick={() => onAction(action)}
                                        >
                                            {acceptLabel(action)}
                                        </Button>
                                    ))}
                                </Group>
                                </Stack>
                            )}
                            {/* الفرق بين ما يُرجِع الطلب وما يُغلقه، قبل الضغط (2026-12-27). */}
                            {!pending && actions.some((action: any) => action.hint) && (
                                <Stack spacing={2}>
                                    {actions.filter((action: any) => action.hint).map((action: any) => (
                                        <Text key={`hint-${action.to}-${action.kind || ""}`} size="xs" color="gray.6">
                                            «{action.label}»: {action.hint}
                                        </Text>
                                    ))}
                                </Stack>
                            )}
                        </>
                    )}
                </Stack>
            )}
        </Drawer>
    );
}
