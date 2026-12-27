import { Group, Loader, Overlay, Stack, Text, TextInput } from "@mantine/core";
import { Paperclip } from "tabler-icons-react";
import React, { useEffect, useState } from "react";
import { useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import Modal, { Props as ModalProps } from "./Modal";
import { AllForm, useUpdateForm } from "../../graphql";
import { Notyf } from "notyf";
import { FilesDrop, ModalActions, ModalTitle, Section } from "../News/NewsParts";
import { FORM_FILE_TYPES } from "./AddForm";

type Props = {
    setSelectedData?: (id: string) => void;
    data?: any;
} & ModalProps;

export const UpdateForm = (props: Props) => {
    const mobile = useMediaQuery("(max-width: 48em)");
    const { getInputProps, reset, onSubmit, setValues } = useForm({
        initialValues: { subject: "" },
        validate: { subject: (value: string) => (String(value || "").trim() ? null : "اكتب عنوان الاستمارة") },
    });
    const [attachments, setAttachments] = useState<File[]>([]);
    const [loading, setLoading] = useState(false);

    const [updateForm] = useUpdateForm();

    useEffect(() => {
        if (props.data) setValues({ subject: props.data?.subject || "" });
    }, [props.data, props.opened]);

    const onFormSubmit = ({ subject }: any) => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        setLoading(true)
        updateForm({
            variables: {
                id: props?.data?.id,
                content: {
                    subject,
                    file: attachments?.[0]
                }
            },
            refetchQueries: [AllForm],
            onCompleted: () => {
                closeModal();
                notyf.success("تم تعديل الاستمارة")
            },
            onError: () => {
                setLoading(false)
                notyf.error("حدث خطأ أثناء تعديل الاستمارة")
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
            size="lg"
            onClose={closeModal}
            fullScreen={Boolean(mobile)}
            closeOnClickOutside={false}
            title={<ModalTitle>{props.title}</ModalTitle>}
            footer={<ModalActions onCancel={closeModal} submitLabel="حفظ التعديلات" loading={loading} form="form_edit_form" />}
        >
            {loading ?
                <Overlay opacity={0.9} color="#fff" zIndex={5} >
                    <Stack align={"center"} justify={"center"} h={"100%"} w={"100%"}>
                        <Loader size="xl" variant="dots" />
                        <Text size={"lg"} fw={500}>يتم حفظ الاستمارة، يرجى الانتظار</Text>
                    </Stack>
                </Overlay>
                : null
            }

            <form onSubmit={onSubmit(onFormSubmit)} id="form_edit_form">
                <Stack spacing="lg">
                    <Section title="بيانات الاستمارة">
                        <TextInput label="العنوان" placeholder="عنوان الاستمارة" withAsterisk {...getInputProps("subject")} />
                    </Section>
                    <Section title="استبدال الملف" hint="اترك هذا فارغاً ليبقى الملف الحالي.">
                        {props.data?.file ? (
                            <Group spacing={6} noWrap mb="xs">
                                <Paperclip size={14} color="#868E96" />
                                <Text size="xs" color="dimmed">للاستمارة ملفٌ مرفق الآن.</Text>
                            </Group>
                        ) : null}
                        <FilesDrop
                            files={attachments}
                            onDrop={setAttachments}
                            accept={FORM_FILE_TYPES}
                            label="اسحب الملف الجديد إلى هنا أو اضغط للاختيار"
                            hint="PDF أو Word أو Excel أو PowerPoint أو صورة JPG/PNG، حتى 3 ميغابايت"
                        />
                    </Section>
                </Stack>
            </form>
        </Modal>
    );
};
