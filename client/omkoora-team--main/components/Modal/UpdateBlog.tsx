import { Loader, Overlay, Stack, Text, TextInput } from "@mantine/core";
import React, { useEffect, useState } from "react";
import { useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import Modal, { Props as ModalProps } from "./Modal";
import { AllBlog, useUpdateBlog } from "../../graphql";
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

type Props = {
    setSelectedData?: (id: string) => void;
    data?: any;
} & ModalProps;

const required = (message: string) => (value: string) => (String(value || "").trim() ? null : message);

export const UpdateBlog = (props: Props) => {
    const mobile = useMediaQuery("(max-width: 48em)");
    const { getInputProps, reset, onSubmit, setValues } = useForm({
        initialValues: { subject: "", short_description: "" },
        validate: { subject: required("اكتب عنوان الخبر"), short_description: required("اكتب وصفاً قصيراً يظهر تحت العنوان") },
    });
    const [attachments, setAttachments] = useState<File[]>([]);
    const [loading, setLoading] = useState(false);
    const [content, setContent] = useState(props.data?.description || "");

    const [updateBlog] = useUpdateBlog();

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

    // «content» في useEditor يُقرأ مرة واحدة حين يُنشأ المحرّر، والخبر يصل بعدها:
    // فكان المحرّر يُفتح فارغاً ونصّ الخبر لا يظهر للتعديل.
    useEffect(() => {
        if (!props.opened || !props.data) return;
        setValues({ subject: props.data?.subject || "", short_description: props.data?.short_description || "" });
        setContent(props.data?.description || "");
        if (editor && !editor.isDestroyed) editor.commands.setContent(props.data?.description || "", false);
    }, [props.data, props.opened, editor]);

    const onFormSubmit = ({ subject, short_description }: any) => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        setLoading(true)
        updateBlog({
            variables: {
                id: props?.data?.id,
                content: {
                    subject,
                    short_description,
                    description: content,
                    attachment: attachments
                }
            },
            refetchQueries: [AllBlog],
            onCompleted: () => {
                closeModal();
                notyf.success("تم تعديل الخبر")
            },
            onError: () => {
                setLoading(false)
                notyf.error("حدث خطأ أثناء تعديل الخبر")
            }
        })
    };

    const closeModal = () => {
        setLoading(false)
        setAttachments([])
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
            footer={<ModalActions onCancel={closeModal} submitLabel="حفظ التعديلات" loading={loading} form="news_edit_form" />}
        >
            {loading ?
                <Overlay opacity={0.9} color="#fff" zIndex={5} >
                    <Stack align={"center"} justify={"center"} h={"100%"} w={"100%"}>
                        <Loader size="xl" variant="dots" />
                        <Text size={"lg"} fw={500}>يتم حفظ الخبر، يرجى الانتظار</Text>
                    </Stack>
                </Overlay>
                : null
            }

            <form onSubmit={onSubmit(onFormSubmit)} id="news_edit_form">
                <Stack spacing="lg">
                    <Section title="بيانات الخبر">
                        <Stack spacing="sm">
                            <TextInput label="العنوان" placeholder="عنوان الخبر" withAsterisk {...getInputProps("subject")} />
                            <TextInput label="وصف قصير" placeholder="سطرٌ يظهر تحت العنوان في البطاقة" withAsterisk {...getInputProps("short_description")} />
                        </Stack>
                    </Section>

                    <Section title="نص الخبر">
                        <NewsEditor editor={editor} minHeight={160} />
                    </Section>

                    <Section title="استبدال الصور" hint="إن اخترت صوراً هنا حلّت محلّ صور الخبر الحالية، وإن تركتها بقيت كما هي.">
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
