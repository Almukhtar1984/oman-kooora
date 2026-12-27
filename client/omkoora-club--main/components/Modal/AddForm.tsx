import { Loader, Overlay, Stack, Text, TextInput } from "@mantine/core";
import React, { useState } from "react";
import { useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import Modal, { Props as ModalProps } from "./Modal";
import { AllForm, useAddForm } from "../../graphql";
import useStore from "../../store/useStore";
import { IMAGE_MIME_TYPE, MS_WORD_MIME_TYPE, MS_EXCEL_MIME_TYPE, PDF_MIME_TYPE, MS_POWERPOINT_MIME_TYPE } from "@mantine/dropzone";
import { Notyf } from "notyf";
import { FilesDrop, ModalActions, ModalTitle, Section } from "../News/NewsParts";

type Props = {
    setSelectedData?: (id: string) => void;
    data?: any;
} & ModalProps;

export const FORM_FILE_TYPES = [...PDF_MIME_TYPE, ...MS_WORD_MIME_TYPE, ...MS_EXCEL_MIME_TYPE, ...MS_POWERPOINT_MIME_TYPE, ...IMAGE_MIME_TYPE];

export const AddForm = (props: Props) => {
    const userData = useStore((state: any) => state.userData);
    const mobile = useMediaQuery("(max-width: 48em)");
    const { getInputProps, reset, onSubmit } = useForm({
        initialValues: { subject: "" },
        validate: { subject: (value: string) => (String(value || "").trim() ? null : "اكتب عنوان الاستمارة") },
    });
    const [attachments, setAttachments] = useState<File[]>([]);
    const [fileError, setFileError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    const [createForm] = useAddForm();

    const onFormSubmit = ({ subject }: any) => {
        if (!attachments.length) { setFileError("اختر ملف الاستمارة"); return; }
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        const idClub = userData?.person?.clubManagement?.club?.id;

        setLoading(true)
        createForm({
            variables: {
                content: {
                    subject,
                    file: attachments?.[0],
                    id_club: idClub
                }
            },
            refetchQueries: [AllForm],
            onCompleted: () => {
                closeModal();
                notyf.success("تمت إضافة الاستمارة")
            },
            onError: () => {
                setLoading(false)
                notyf.error("حدث خطأ أثناء إضافة الاستمارة")
            }
        })
    };

    const closeModal = () => {
        setLoading(false)
        setAttachments([])
        setFileError(null)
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
            footer={<ModalActions onCancel={closeModal} submitLabel="حفظ الاستمارة" loading={loading} form="form_add_form" />}
        >
            {loading ?
                <Overlay opacity={0.9} color="#fff" zIndex={5} >
                    <Stack align={"center"} justify={"center"} h={"100%"} w={"100%"}>
                        <Loader size="xl" variant="dots" />
                        <Text size={"lg"} fw={500}>يتم رفع الملف، يرجى الانتظار</Text>
                    </Stack>
                </Overlay>
                : null
            }

            <form onSubmit={onSubmit(onFormSubmit)} id="form_add_form">
                <Stack spacing="lg">
                    <Section title="بيانات الاستمارة">
                        <TextInput label="العنوان" placeholder="مثال: استمارة تسجيل لاعب" withAsterisk {...getInputProps("subject")} />
                    </Section>
                    <Section title="ملف الاستمارة" hint="يحمّله أعضاء النادي وفرقه من صفحة الاستمارات.">
                        <FilesDrop
                            files={attachments}
                            onDrop={(files) => { setAttachments(files); setFileError(null); }}
                            accept={FORM_FILE_TYPES}
                            label="اسحب الملف إلى هنا أو اضغط للاختيار"
                            hint="PDF أو Word أو Excel أو PowerPoint أو صورة JPG/PNG، حتى 3 ميغابايت"
                        />
                        {fileError ? <Text size="xs" color="red" mt={4}>{fileError}</Text> : null}
                    </Section>
                </Stack>
            </form>
        </Modal>
    );
};
