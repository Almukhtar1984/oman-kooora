import { Text } from "@mantine/core";
import { Check, X } from "tabler-icons-react";
import React, { useState } from "react";
import Modal, { Props as ModalProps } from "./Modal";
import { AllBlog, useUpdateBlog } from "../../graphql";
import { Notyf } from "notyf";
import { ConfirmBody, ModalActions, ModalTitle } from "../News/NewsParts";

type Props = {
    id: string;
    status: string;
    /** عنوان الخبر، يُذكر في السؤال. */
    subject?: string;
} & ModalProps;

// قبول خبر الفريق أو رفضه: المقبول يُنشر، والمرفوض يبقى عند الفريق.

export const ChangeStatusBlogModal = ({ id, status, subject, opened, ...props }: Props) => {
    const [updateBlog] = useUpdateBlog();
    const [busy, setBusy] = useState(false);
    const accept = status === "accepted";

    const onSubmit = () => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        setBusy(true);
        updateBlog({
            variables: {
                id,
                content: {
                    status: status,
                }
            },
            refetchQueries: [AllBlog]
        })
        .then(() => {
            closeModal();
            notyf.success(accept ? "قُبل الخبر ونُشر" : "رُفض الخبر");
        })
        .catch(reason => {
            console.log(reason)
            notyf.error("تعذّر تعديل حالة الخبر");
        })
        .finally(() => setBusy(false));
    };

    const closeModal = () => {
        props.onClose();
    };

    return (
        <Modal
            {...props}
            size="sm"
            opened={opened}
            onClose={closeModal}
            title={<ModalTitle>{accept ? "قبول خبر" : "رفض خبر"}</ModalTitle>}
            footer={
                <ModalActions
                    onCancel={closeModal}
                    submitLabel={accept ? "قبول ونشر" : "رفض"}
                    color={accept ? "teal" : "red"}
                    loading={busy}
                    onSubmit={onSubmit}
                />
            }
        >
            <ConfirmBody
                icon={accept ? <Check size={24} /> : <X size={24} />}
                color={accept ? "teal" : "red"}
                title={accept ? "هل تريد قبول هذا الخبر؟" : "هل تريد رفض هذا الخبر؟"}
            >
                {subject ? <Text size="sm" color="dimmed">«{subject}»</Text> : null}
                <Text size="xs" color="dimmed">{accept ? "يظهر خبراً مقبولاً في قائمة الأخبار." : "يبقى خبراً مرفوضاً، ويراه الفريق كذلك."}</Text>
            </ConfirmBody>
        </Modal>
    );
};
