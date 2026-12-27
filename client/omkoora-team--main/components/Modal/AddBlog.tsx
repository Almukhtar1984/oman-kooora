import { Alert, Button, Group, Loader, Overlay, Paper, Select, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { InfoCircle, Robot } from "tabler-icons-react";
import React, { useEffect, useState } from "react";
import { useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import Modal, { Props as ModalProps } from "./Modal";
import { AllBlog, useAddBlog, useDraftNews } from "../../graphql";
import useStore from "../../store/useStore";
import { IMAGE_MIME_TYPE } from "@mantine/dropzone";
import { Notyf } from "notyf";
import { Link } from "@mantine/tiptap";
import { useEditor } from '@tiptap/react';
import Highlight from '@tiptap/extension-highlight';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Superscript from '@tiptap/extension-superscript';
import SubScript from '@tiptap/extension-subscript';
import { FilesDrop, ModalActions, ModalTitle, NewsEditor, Section } from "../News/NewsParts";

type NewsDraft = { subject?: string | null; short_description?: string | null; description?: string | null };

type Props = {
    setSelectedData?: (id: string) => void;
    data?: any;
    // مسودّة يكتبها الذكاء الاصطناعي (خبر مباراة) — يُفتح النموذج بها ليُراجَع
    // ويُرفق بصوره قبل النشر، بدل أن يُنشر الخبر مباشرة.
    draft?: NewsDraft | null;
} & ModalProps;

// النصّ المولَّد أسطرٌ، والمحرّر يقرأ فقرات.
const draftHtml = (text?: string | null) =>
    text ? `<p>${String(text).replace(/\n/g, "</p><p>")}</p>` : "";

const required = (message: string) => (value: string) => (String(value || "").trim() ? null : message);

export const AddBlog = (props: Props) => {
    const userData = useStore((state: any) => state.userData);
    const mobile = useMediaQuery("(max-width: 48em)");
    const { getInputProps, reset, onSubmit, setValues } = useForm({
        initialValues: { subject: "", short_description: "" },
        validate: { subject: required("اكتب عنوان الخبر"), short_description: required("اكتب وصفاً قصيراً يظهر تحت العنوان") },
    });
    const [attachments, setAttachments] = useState<File[]>([]);
    const [loading, setLoading] = useState(false);
    const [content, setContent] = useState("");

    // AI assist
    const [aiBrief, setAiBrief] = useState("");
    const [aiMode, setAiMode] = useState<string>("draft");
    const [aiLoading, setAiLoading] = useState(false);
    const [draftNews] = useDraftNews();

    const [createBlog] = useAddBlog();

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
        onUpdate: ({ editor }) => setContent(editor.getHTML())
    });

    const onFormSubmit = ({ subject, short_description }: any) => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        const idTeam = userData?.person?.member?.team?.id;

        setLoading(true)
        createBlog({
            variables: {
                content: {
                    subject,
                    short_description,
                    description: content,
                    attachment: attachments,
                    id_team: idTeam
                }
            },
            refetchQueries: [AllBlog],
            onCompleted: () => {
                closeModal();
                notyf.success("أُرسل الخبر إلى النادي، ويُنشر بعد قبوله")
            },
            onError: () => {
                setLoading(false)
                notyf.error("حدث خطأ أثناء إضافة الخبر");
            }
        })
    };

    const onGenerateAi = () => {
        const notyf = typeof window !== 'undefined' ? new Notyf({ position: { x: "right", y: "bottom" } }) : null;
        if (!aiBrief.trim()) { notyf?.error("اكتب فكرة الخبر أولاً"); return; }
        setAiLoading(true);
        draftNews({
            variables: { content: { text: aiBrief.trim(), mode: aiMode, category: "news" } },
            onCompleted: (dataRes: any) => {
                setAiLoading(false);
                const d = dataRes?.draftNews;
                if (!d) { notyf?.error("تعذّر التوليد"); return; }
                setValues({ subject: d.subject || "", short_description: d.short_description || "" });
                const html = draftHtml(d.description);
                setContent(html);
                editor?.commands.setContent(html);
                notyf?.success("تم التوليد — راجع وعدّل ثم أرسل");
            },
            onError: ({ graphQLErrors }: any) => {
                setAiLoading(false);
                notyf?.error(graphQLErrors?.[0]?.message || "تعذّر التوليد (تأكد من تفعيل الذكاء الاصطناعي)");
            },
        });
    };

    useEffect(() => {
        if (!props.opened || !props.draft) return;
        setValues({ subject: props.draft.subject || "", short_description: props.draft.short_description || "" });
        const html = draftHtml(props.draft.description);
        setContent(html);
        editor?.commands.setContent(html);
    }, [props.opened, props.draft, editor]);

    const closeModal = () => {
        setLoading(false)
        setAttachments([])
        setContent("")
        editor?.commands.clearContent();
        setAiBrief("")
        props.onClose();
        reset();
    };

    return (
        <Modal
            {...props}
            onClose={closeModal}
            fullScreen={Boolean(mobile)}
            closeOnClickOutside={false}
            title={<ModalTitle>{props.title}</ModalTitle>}
            footer={<ModalActions onCancel={closeModal} submitLabel="إرسال الخبر" loading={loading} form="news_add_form" />}
        >
            {loading ?
                <Overlay opacity={0.9} color="#fff" zIndex={5} >
                    <Stack align={"center"} justify={"center"} h={"100%"} w={"100%"}>
                        <Loader size="xl" variant="dots" />
                        <Text size={"lg"} fw={500}>يتم رفع الخبر وصوره، يرجى الانتظار</Text>
                    </Stack>
                </Overlay>
                : null
            }

            <form onSubmit={onSubmit(onFormSubmit)} id="news_add_form">
                <Stack spacing="lg">
                    <Alert color="blue" icon={<InfoCircle size={18} />} p="sm">
                        يُرسل الخبر إلى النادي، ويظهر «قيد الانتظار» حتى يقبله.
                    </Alert>
                    <Paper p="md" radius="md" withBorder bg="grape.0">
                        <Group spacing={8} mb={8}>
                            <Robot size={18} />
                            <Text weight={600} size="sm">مساعد الذكاء الاصطناعي</Text>
                        </Group>
                        <Textarea
                            placeholder="اكتب فكرة الخبر أو النقاط، أو ألصق نصاً لإعادة صياغته…"
                            minRows={2}
                            autosize
                            value={aiBrief}
                            onChange={(e) => setAiBrief(e.currentTarget.value)}
                        />
                        <Group mt={10} position="apart" spacing="xs">
                            <Select
                                size="xs"
                                w={160}
                                aria-label="طريقة التوليد"
                                value={aiMode}
                                onChange={(v) => setAiMode(v || "draft")}
                                data={[
                                    { value: "draft", label: "صياغة من فكرة" },
                                    { value: "reformulate", label: "إعادة صياغة" },
                                    { value: "improve", label: "تحسين" },
                                ]}
                                withinPortal
                            />
                            <Button size="xs" color="grape" loading={aiLoading} leftIcon={<Robot size={15} />} onClick={onGenerateAi}>
                                توليد بالذكاء الاصطناعي
                            </Button>
                        </Group>
                        <Text size="xs" color="dimmed" mt={6}>سيملأ الحقول تلقائياً — راجعها وعدّلها قبل الإرسال.</Text>
                    </Paper>

                    <Section title="بيانات الخبر">
                        <Stack spacing="sm">
                            <TextInput label="العنوان" placeholder="عنوان الخبر" withAsterisk {...getInputProps("subject")} />
                            <TextInput label="وصف قصير" placeholder="سطرٌ يظهر تحت العنوان في البطاقة" withAsterisk {...getInputProps("short_description")} />
                        </Stack>
                    </Section>

                    <Section title="نص الخبر">
                        <NewsEditor editor={editor} />
                    </Section>

                    <Section title="الصور" hint="الصورة الأولى غلاف الخبر في بطاقته.">
                        <FilesDrop
                            files={attachments}
                            onDrop={setAttachments}
                            accept={IMAGE_MIME_TYPE}
                            multiple
                            label="اسحب الصور إلى هنا أو اضغط للاختيار"
                            hint="صور فقط، حتى 3 ميغابايت للصورة"
                        />
                    </Section>
                </Stack>
            </form>
        </Modal>
    );
};
