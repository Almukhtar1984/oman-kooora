import {
    ActionIcon,
    Box,
    Button,
    Col,
    Grid,
    Group,
    Loader,
    Overlay,
    TextInput,
    Textarea,
    Paper,
    Divider,
    Stack,
    Text,
    Select,
    MultiSelect,
    Radio,
    Badge,
} from "@mantine/core";
import {ArrowBackUp, Check, DeviceFloppy, Eye, Paperclip, Trash, X, Robot, Signature} from "tabler-icons-react";
import { SignOnSendModal } from "../Messages/SignOnSendModal";
import { isSignError, SignIntent, signIntentLabel, signVariable } from "../../lib/helpers/signOnSend";
import React, {useEffect, useMemo, useRef, useState} from "react";
import { useForm } from "@mantine/form";
import Modal, { Props as ModalProps } from "./Modal";
import {
    AllMessagesSender, useAddMessage, useAllTeams, useDraftMessage, useMessage, useSendMessage, useUpdateMessage,
} from "../../graphql";
import useStore from "../../store/useStore";
import {
    Dropzone,
    FileRejection,
    MS_EXCEL_MIME_TYPE,
    MS_POWERPOINT_MIME_TYPE,
    MS_WORD_MIME_TYPE,
    PDF_MIME_TYPE,
} from "@mantine/dropzone";
import {Notyf} from "notyf";

import {RichTextEditor, Link} from "@mantine/tiptap";

import { useEditor } from '@tiptap/react';
import Highlight from '@tiptap/extension-highlight';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Superscript from '@tiptap/extension-superscript';
import SubScript from '@tiptap/extension-subscript';
import { MessagePreview } from "../Messages/MessagePreview";
import { MESSAGE_PRIORITIES, messageSenderName, replySubject } from "../../lib/helpers/messages";
import { MAX_UPLOAD_SIZE } from "../../lib/helpers/uploadLimits";

type Props = {
    setSelectedData?: (id: string) => void;
    // تعديل مسودة من الصادر ثم إرسالها (العميل، 2026-12-08).
    draftId?: string | null;
    // الرد على رسالة وصلت: يذهب إلى مُرسِلها ويحمل رقم معاملتها.
    replyTo?: any | null;
    // قرار اجتماعٍ يُحوَّل إلى معاملة (وثيقة الاجتماعات، القسم 17): نصّه جاهزٌ للتعديل،
    // والمعاملة تبقى مربوطةً به.
    fromDecision?: { id: string; subject: string; content: string; priority: string } | null;
} & ModalProps;

// Only the extensions createMessage stores (see Resolvers/Message.mjs) — the
// backend rejects anything else after the message row is already created.
const ATTACHMENT_MIME_TYPES = [
    "image/png",
    "image/jpeg",
    "video/mp4",
    "text/csv",
    "application/zip",
    "application/x-zip-compressed",
    ...PDF_MIME_TYPE,
    ...MS_WORD_MIME_TYPE,
    ...MS_EXCEL_MIME_TYPE,
    ...MS_POWERPOINT_MIME_TYPE,
];
// حدّ الخادم (graphqlUploadExpress): أصغر من عشرة ملايين بايت — كان 10 × 1024² فيمرّ ما يرفضه الخادم.
const MAX_ATTACHMENT_SIZE = MAX_UPLOAD_SIZE;

const PRIORITIES = MESSAGE_PRIORITIES.map(({ label, value }) => ({ label, value }));

// The club writes to all of its teams by default — a message with no receiving
// team reaches every team of the club (allMessageTeamReceiver). Making one team
// mandatory took that away: «أنا بس أختار الجميع… تروح للكل» (the client).
const initialValues = {
    subject: "",
    priority: null as string | null,
    recipients: "all" as "all" | "some",
    id_teams_receiver: [] as string[],
};

const errorOf = (error: any, fallback: string) => error?.graphQLErrors?.[0]?.message || fallback;

export const AddMessage = ({ draftId = null, replyTo = null, fromDecision = null, ...props }: Props) => {
    const userData = useStore((state: any) => state.userData);
    const idClub = userData?.person?.clubManagement?.club?.id;
    const clubName = userData?.person?.clubManagement?.club?.name;
    const form = useForm({
        initialValues,
        validate: {
            subject: (value) => (value?.trim() ? null : "الموضوع مطلوب"),
            priority: (value) => (value ? null : "اختر الاولوية"),
            id_teams_receiver: (value, values) =>
                values.recipients === "some" && !value.length ? "اختر فريقاً واحداً على الأقل" : null,
        },
    });
    const {values, getInputProps, reset, onSubmit, setFieldValue, setFieldError, setValues} = form;
    const [attachments, setAttachments] = useState<File[]>([]);
    // مرفقات المسودة المحفوظة، وما أُزيل منها.
    const [savedAttachments, setSavedAttachments] = useState<any[]>([]);
    const [removedAttachments, setRemovedAttachments] = useState<string[]>([]);
    const [loading, setLoading] = useState(false);
    const [busyLabel, setBusyLabel] = useState("جاري إرسال الرسالة يرجى الانتظار");
    const [previewing, setPreviewing] = useState(false);
    // «الختم والتوقيع» (العميل، 2026-12-10): الرمز يبقى هنا حتى «تأكيد الإرسال» وحده.
    const [signIntent, setSignIntent] = useState<SignIntent | null>(null);
    const [signOpen, setSignOpen] = useState(false);
    const [content, setContent] = useState("");

    // AI assist
    const [aiBrief, setAiBrief] = useState("");
    const [aiTone, setAiTone] = useState<string>("formal");
    const [aiLoading, setAiLoading] = useState(false);
    const [draftMessage] = useDraftMessage();

    const openRef = useRef<() => void>(null);
    const [createMessage] = useAddMessage();
    const [updateMessage] = useUpdateMessage();
    const [sendMessage] = useSendMessage();
    const [getMessage] = useMessage();
    const [getAllTeam, {data: dataAllTeams, loading: loadingTeams}] = useAllTeams();

    const isReply = Boolean(replyTo?.id);
    const isDraftEdit = Boolean(draftId);

    useEffect(() => {
        if (idClub) getAllTeam({variables: {idClub}});
    }, [idClub]);

    // Read the list straight from the query result: a per-call onCompleted is
    // skipped when Apollo answers from cache, which left the dropdown empty
    // (and an empty Mantine Select never opens).
    const teams = useMemo(
        () => (dataAllTeams?.allTeam || []).map((item: any) => ({label: item.name, value: item.id})),
        [dataAllTeams]
    );

    const editor = useEditor({
        extensions: [
            StarterKit,
            Underline,
            Link,
            Superscript,
            SubScript,
            Highlight,
            TextAlign.configure({ types: ['heading', 'paragraph'] }),
        ],
        content,
        onUpdate: ({editor}) => setContent(editor.isEmpty ? "" : editor.getHTML())
    });

    const fillEditor = (html: string) => {
        setContent(html);
        editor?.commands.setContent(html);
    };

    // المسودة تُفتح بما حُفظ فيها: الموضوع والأولوية والمستقبِلون والنص والمرفقات.
    useEffect(() => {
        if (!props.opened || !draftId) return;
        getMessage({variables: {id: draftId}, fetchPolicy: "network-only"}).then(({data}: any) => {
            const message = data?.message;
            if (!message) return;
            const picked: string[] = message.draft_receivers?.length
                ? message.draft_receivers
                : message.team_receiver?.id ? [message.team_receiver.id] : [];
            setValues({
                subject: message.subject || "",
                priority: message.priority || null,
                recipients: picked.length ? "some" : "all",
                id_teams_receiver: picked,
            });
            fillEditor(message.content || "");
            setSavedAttachments(message.attachment || []);
        });
    }, [draftId, props.opened]);

    // الرد: «رد: الموضوع» إلى مُرسِل الرسالة.
    useEffect(() => {
        if (!props.opened || !isReply) return;
        setValues({...initialValues, subject: replySubject(replyTo?.subject), priority: replyTo?.priority || null});
    }, [replyTo?.id, props.opened]);

    // القرار: موضوعه ونصّه كما هُيّئا، والمستقبِل يختاره المُرسِل — لا «جميع الفرق» تلقائياً.
    useEffect(() => {
        if (!props.opened || !fromDecision || !editor) return;
        setValues({...initialValues, recipients: "some", subject: fromDecision.subject, priority: fromDecision.priority});
        fillEditor(fromDecision.content);
    }, [fromDecision?.id, props.opened, Boolean(editor)]);
    const decisionLink = fromDecision ? {id_meeting_decision: fromDecision.id} : {};
    const refetchQueries = fromDecision ? [AllMessagesSender, "MeetingDecisionDetails"] : [AllMessagesSender];

    const receiverLabel = () => {
        if (isReply) return messageSenderName(replyTo) || "مُرسِل الرسالة";
        if (values.recipients === "all") return `جميع فرق النادي${teams.length ? ` (${teams.length})` : ""}`;
        const names = teams.filter((team: any) => values.id_teams_receiver.includes(team.value)).map((team: any) => team.label);
        return names.join("، ");
    };

    const keptAttachments = savedAttachments.filter((item) => !removedAttachments.includes(item.id));

    // ما يُرسل كما كان قبل نظام المعاملات، ويُزاد عليه الرد والمسودة عند الحاجة.
    const payload = ({subject, priority, recipients, id_teams_receiver}: typeof initialValues) => ({
        content: content,
        subject: subject.trim(),
        priority: priority as string,
        attachment: attachments,
        id_club_sender: idClub,
        id_team_receiver: null,
        // Several teams → the server writes one message per team.
        ...(!isReply && recipients === "some" ? {id_teams_receiver} : {}),
        id_team_sender: ""
    });

    // بلا نادٍ لا تصل الرسالة أحداً، و«جميع الفرق» لنادٍ بلا فرق لا تصل أحداً.
    const blocked = (recipients: string) => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        if (!idClub) {
            notyf.error("تعذّر تحديد ناديك — سجّل الدخول مرة أخرى");
            return true;
        }
        if (!isReply && recipients === "all" && !loadingTeams && teams.length === 0) {
            setFieldError("recipients", "لا توجد فرق في ناديك لتصلها الرسالة");
            return true;
        }
        return false;
    };

    const busy = (label: string) => {
        setBusyLabel(label);
        setLoading(true);
    };

    const onFormSubmit = (formValues: typeof initialValues) => {
        if (loading) return;
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        if (blocked(formValues.recipients)) return;

        busy("جاري إرسال الرسالة يرجى الانتظار");
        const done = () => {
            closeModal();
            notyf.success("تم ارسال الرسالة");
        };
        const failed = (error: any) => {
            setLoading(false);
            // رمزٌ خاطئ أو توقيعٌ لا يجوز: لم تُرسل الرسالة، ويُمحى الرمز ليُعاد.
            if (isSignError(error)) setSignIntent(null);
            notyf.error(errorOf(error, "حدث خطأ أثناء إرسال الرسالة"));
        };

        // المسودة: تُحفظ بما عُدّل ثم تُرسل.
        if (isDraftEdit) {
            updateMessage({variables: {id: draftId as string, content: draftContent(formValues)}})
                .then(() => sendMessage({variables: {id: draftId as string, sign: signVariable(signIntent)}, refetchQueries: [AllMessagesSender]}))
                .then(done)
                .catch(failed);
            return;
        }

        createMessage({
            variables: {
                content: {
                    ...payload(formValues),
                    ...(isReply ? {id_parent_message: replyTo.id} : {}),
                    ...decisionLink,
                },
                sign: signVariable(signIntent),
            },
            refetchQueries,
            onCompleted: done,
            onError: failed,
        })
    };

    const draftContent = ({subject, priority, recipients, id_teams_receiver}: typeof initialValues) => ({
        content,
        subject: subject.trim(),
        priority: priority as string,
        attachment: attachments,
        id_team_receiver: null,
        id_teams_receiver: recipients === "some" ? id_teams_receiver : [],
        remove_attachments: removedAttachments,
    });

    // «حفظ كمسودة» (العميل، 2026-12-08): يكفيها الموضوع، ولا يراها المستقبِل.
    const onSaveDraft = () => {
        if (loading) return;
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        if (form.validateField("subject").hasError) return;
        if (!idClub) {
            notyf.error("تعذّر تحديد ناديك — سجّل الدخول مرة أخرى");
            return;
        }
        busy("جاري حفظ المسودة");
        const saved = () => {
            closeModal();
            // المسودة لا تُوقَّع: الختم والتوقيع عند إرسالها.
            notyf.success(signIntent ? "تم حفظ المسودة — الختم والتوقيع عند إرسالها" : "تم حفظ المسودة");
        };
        const failed = (error: any) => {
            setLoading(false);
            notyf.error(errorOf(error, "تعذّر حفظ المسودة"));
        };
        if (isDraftEdit) {
            updateMessage({
                variables: {id: draftId as string, content: draftContent(values)},
                refetchQueries,
            }).then(saved).catch(failed);
            return;
        }
        createMessage({
            variables: {
                content: {
                    ...payload(values),
                    priority: values.priority as string,
                    is_draft: true,
                    ...(isReply ? {id_parent_message: replyTo.id} : {}),
                    ...decisionLink,
                }
            },
            refetchQueries,
            onCompleted: saved,
            onError: failed,
        });
    };

    // «معاينة» (العميل، 2026-12-08): الرسالة كما ستصل، قبل الإرسال.
    const onPreview = () => {
        if (form.validate().hasErrors) return;
        if (blocked(values.recipients)) return;
        setPreviewing(true);
    };

    const onGenerateAi = () => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        if (!aiBrief.trim()) { notyf.error("اكتب موضوع الرسالة أولاً"); return; }
        setAiLoading(true);
        draftMessage({
            variables: { content: { brief: aiBrief.trim(), tone: aiTone, recipientType: "team" } },
            onCompleted: (dataRes: any) => {
                setAiLoading(false);
                const d = dataRes?.draftMessage;
                if (!d) { notyf.error("تعذّر التوليد"); return; }
                setFieldValue("subject", d.subject || "");
                const html = d.content ? `<p>${String(d.content).replace(/\n/g, "</p><p>")}</p>` : "";
                fillEditor(html);
                notyf.success("تم التوليد — راجع وعدّل ثم أرسل");
            },
            onError: ({ graphQLErrors }: any) => {
                setAiLoading(false);
                notyf.error(graphQLErrors?.[0]?.message || "تعذّر التوليد (تأكد من تفعيل الذكاء الاصطناعي)");
            },
        });
    };

    const onDrop = (files: File[]) => setAttachments((current) => [...current, ...files]);

    const onReject = (rejections: FileRejection[]) => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        const names = rejections.map(({file}) => file.name).join("، ");
        notyf.error(`لم يتم إرفاق: ${names} (الأنواع المسموحة: صور PNG/JPG، PDF، Word، Excel، PowerPoint، CSV، ZIP، MP4 — حتى 10MB)`);
    };

    const removeAttachment = (index: number) =>
        setAttachments((current) => current.filter((_, i) => i !== index));

    const closeModal = () => {
        setLoading(false)
        setPreviewing(false)
        setSignIntent(null)
        setSignOpen(false)
        setAttachments([])
        setSavedAttachments([])
        setRemovedAttachments([])
        setContent("")
        setAiBrief("")
        editor?.commands.clearContent()
        reset();
        props.onClose();
    };

    const selectProps = {
        withinPortal: true,
        clearable: true,
        withAsterisk: true,
        maxDropdownHeight: 240,
    };

    return (
        <Modal
            {...props} onClose={closeModal}
            footer={
                <Box py={16} px={20} bg="slate.0">
                    <Group position={"right"} spacing={"xs"}>
                        {previewing
                            ? <Button variant="outline" rightIcon={<ArrowBackUp size={15} />} bg="white" onClick={() => setPreviewing(false)}>رجوع للتعديل</Button>
                            : <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal}>إلغاء</Button>}
                        <Button variant="light" rightIcon={<DeviceFloppy size={15} />} onClick={onSaveDraft} disabled={loading}>حفظ كمسودة</Button>
                        <Button
                            variant={signIntent ? "filled" : "light"}
                            color="grape"
                            rightIcon={signIntent ? <Check size={15} /> : <Signature size={15} />}
                            onClick={() => setSignOpen(true)}
                            disabled={loading}
                        >
                            {signIntentLabel(signIntent)}
                        </Button>
                        {!previewing && <Button variant="light" color="teal" rightIcon={<Eye size={15} />} onClick={onPreview} disabled={loading}>معاينة</Button>}
                        <Button rightIcon={<Check size={15} />} type="submit" form="submit_form" loading={loading} disabled={loading}>تأكيد الإرسال</Button>
                    </Group>
                </Box>
            }
        >
            {loading ?
                <Overlay opacity={0.9} color="#fff" zIndex={5} >
                    <Stack align={"center"} justify={"center"} h={"100%"} w={"100%"}>
                        <Loader size="xl" variant="dots" />
                        <Text size={"lg"} fw={500}>{busyLabel}</Text>
                    </Stack>
                </Overlay>
                : null
            }

            {previewing ?
                <Box p={20}>
                    {signIntent && (
                        <Badge color="grape" variant="light" size="lg" mb="sm" leftSection={<Signature size={14} />}>
                            {signIntent.withStamp ? "تُرسل موقّعة ومختومة باسمك" : "تُرسل موقّعة باسمك"}
                        </Badge>
                    )}
                    <MessagePreview
                        subject={values.subject.trim()}
                        content={content}
                        priority={values.priority}
                        senderName={clubName || "النادي"}
                        receiverName={receiverLabel()}
                        reference={isReply ? replyTo?.reference : null}
                        attachments={[...keptAttachments.map((item) => item.label || item.content), ...attachments.map((file) => file.name)]}
                    />
                </Box>
                : null
            }

            {/* النموذج يبقى في الصفحة أثناء المعاينة: «تأكيد الإرسال» يرسله، والمحرّر يحفظ نصّه. */}
            <Box sx={() => ({padding: 20, display: previewing ? "none" : undefined})}>
                <form onSubmit={onSubmit(onFormSubmit)} id="submit_form">
                    <Grid gutter={20}>
                        {isReply ?
                            <Col span={12}>
                                <Paper p="sm" radius="md" withBorder bg="blue.0" data-reply-to>
                                    <Group spacing={8}>
                                        <ArrowBackUp size={16} />
                                        <Text size="sm">رد على: <b>{replyTo?.subject}</b> — إلى {messageSenderName(replyTo) || "مُرسِل الرسالة"}</Text>
                                        {replyTo?.reference && <Badge variant="outline" dir="ltr">{replyTo.reference}</Badge>}
                                    </Group>
                                </Paper>
                            </Col>
                            : null
                        }
                        <Col span={12}>
                            <Paper p="md" radius="md" withBorder bg="grape.0">
                                <Group spacing={8} mb={8}>
                                    <Robot size={18} />
                                    <Text weight={600} size="sm">صياغة بالذكاء الاصطناعي</Text>
                                </Group>
                                <Textarea
                                    placeholder="اكتب موضوع الرسالة ونقاطها، ودع الذكاء الاصطناعي يصوغها رسمياً…"
                                    minRows={2}
                                    autosize
                                    value={aiBrief}
                                    onChange={(e) => setAiBrief(e.currentTarget.value)}
                                />
                                <Group mt={10} position="apart">
                                    <Select
                                        size="xs"
                                        w={140}
                                        withinPortal
                                        value={aiTone}
                                        onChange={(v) => setAiTone(v || "formal")}
                                        data={[
                                            { value: "formal", label: "رسمية" },
                                            { value: "friendly", label: "ودّية" },
                                            { value: "firm", label: "حازمة" },
                                        ]}
                                    />
                                    <Button
                                        size="xs"
                                        color="grape"
                                        loading={aiLoading}
                                        leftIcon={<Robot size={15} />}
                                        onClick={onGenerateAi}
                                    >
                                        صياغة بالذكاء الاصطناعي
                                    </Button>
                                </Group>
                                <Text size="xs" color="dimmed" mt={6}>سيملأ العنوان والمحتوى — راجعهما قبل الإرسال.</Text>
                            </Paper>
                            <Divider my="md" label="أو أدخلها يدوياً" labelPosition="center" />
                        </Col>
                        <Col span={12} >
                            <TextInput
                                placeholder="الموضوع"
                                label="الموضوع"
                                withAsterisk
                                {...getInputProps("subject")}
                            />
                        </Col>

                        <Col span={12}>
                            <Text component={"label"} >المحتوى</Text>
                            <RichTextEditor editor={editor} mih={120} >
                                <RichTextEditor.Toolbar>
                                    <RichTextEditor.ControlsGroup>
                                        <RichTextEditor.Bold />
                                        <RichTextEditor.Italic />
                                        <RichTextEditor.Underline />
                                        <RichTextEditor.Strikethrough />
                                        <RichTextEditor.ClearFormatting />
                                        <RichTextEditor.Highlight />
                                        <RichTextEditor.Code />
                                    </RichTextEditor.ControlsGroup>

                                    <RichTextEditor.ControlsGroup>
                                        <RichTextEditor.H1 />
                                        <RichTextEditor.H2 />
                                        <RichTextEditor.H3 />
                                        <RichTextEditor.H4 />
                                    </RichTextEditor.ControlsGroup>

                                    <RichTextEditor.ControlsGroup>
                                        <RichTextEditor.Blockquote />
                                        <RichTextEditor.Hr />
                                        <RichTextEditor.BulletList />
                                        <RichTextEditor.OrderedList />
                                        <RichTextEditor.Subscript />
                                        <RichTextEditor.Superscript />
                                    </RichTextEditor.ControlsGroup>

                                    <RichTextEditor.ControlsGroup>
                                        <RichTextEditor.Link />
                                        <RichTextEditor.Unlink />
                                    </RichTextEditor.ControlsGroup>

                                    <RichTextEditor.ControlsGroup>
                                        <RichTextEditor.AlignLeft />
                                        <RichTextEditor.AlignCenter />
                                        <RichTextEditor.AlignJustify />
                                        <RichTextEditor.AlignRight />
                                    </RichTextEditor.ControlsGroup>
                                </RichTextEditor.Toolbar>
                                <RichTextEditor.Content />
                            </RichTextEditor>
                        </Col>

                        <Col xs={12} sm={6}>
                            <Select
                                {...selectProps}
                                label="الاولوية"
                                placeholder="اختر نوع الاولوية"
                                data={PRIORITIES}
                                {...getInputProps("priority")}
                            />
                        </Col>

                        {!isReply ?
                            <Col xs={12} sm={6}>
                                <Radio.Group
                                    label="المرسل اليه"
                                    withAsterisk
                                    description={values.recipients === "all" && teams.length
                                        ? `تصل الرسالة إلى كل فرق النادي (${teams.length})`
                                        : undefined}
                                    {...getInputProps("recipients")}
                                >
                                    <Group mt={8}>
                                        <Radio value="all" label="جميع الفرق" />
                                        <Radio value="some" label="فرق محددة" />
                                    </Group>
                                </Radio.Group>
                            </Col>
                            : null
                        }

                        {!isReply && values.recipients === "some" ?
                            <Col span={12}>
                                <MultiSelect
                                    {...selectProps}
                                    searchable
                                    label="الفرق المرسل اليها"
                                    placeholder="اختر فريقاً أو أكثر"
                                    data={teams}
                                    nothingFound={loadingTeams ? "جاري تحميل الفرق..." : "لا توجد فرق لهذا النادي"}
                                    {...getInputProps("id_teams_receiver")}
                                />
                            </Col>
                            : null
                        }

                        <Col span={12} >
                            <Text size={"sm"} mb={10} >
                                المرفقات
                                {attachments.length + keptAttachments.length > 0 ? <Text color={"green"} span={true}> ({attachments.length + keptAttachments.length}) </Text> : null}
                            </Text>
                            <Dropzone
                                openRef={openRef}
                                activateOnClick={false}
                                multiple={true}
                                onDrop={onDrop}
                                onReject={onReject}
                                styles={{ inner: { pointerEvents: 'all' } }}
                                maxSize={MAX_ATTACHMENT_SIZE}
                                accept={ATTACHMENT_MIME_TYPES}
                            >
                                <Group position="center">
                                    <Button onClick={() => openRef.current?.()}>اختار ملف / اسحب ملف الى هنا</Button>
                                </Group>
                            </Dropzone>

                            {keptAttachments.length > 0 || attachments.length > 0 ?
                                <Stack spacing={6} mt={10}>
                                    {keptAttachments.map((item) => (
                                        <Group key={item.id} position="apart" noWrap data-attachment>
                                            <Group spacing={6} noWrap>
                                                <Paperclip size={16} />
                                                <Text size="sm">{item.label || item.content}</Text>
                                            </Group>
                                            <ActionIcon color="red" aria-label="حذف المرفق" onClick={() => setRemovedAttachments((current) => [...current, item.id])}>
                                                <Trash size={16} />
                                            </ActionIcon>
                                        </Group>
                                    ))}
                                    {attachments.map((file, index) => (
                                        <Group key={`${file.name}-${index}`} position="apart" noWrap data-attachment>
                                            <Group spacing={6} noWrap>
                                                <Paperclip size={16} />
                                                <Text size="sm">{file.name}</Text>
                                            </Group>
                                            <ActionIcon color="red" aria-label="حذف المرفق" onClick={() => removeAttachment(index)}>
                                                <Trash size={16} />
                                            </ActionIcon>
                                        </Group>
                                    ))}
                                </Stack>
                                : null
                            }
                        </Col>
                    </Grid>
                </form>
            </Box>
            <SignOnSendModal
                opened={signOpen}
                onClose={() => setSignOpen(false)}
                intent={signIntent}
                onConfirm={setSignIntent}
                onRemove={() => setSignIntent(null)}
            />
        </Modal>
    );
};
