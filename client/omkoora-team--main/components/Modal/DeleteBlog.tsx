import { Text } from "@mantine/core";
import { Trash } from "tabler-icons-react";
import React, { useState } from "react";
import Modal, { Props as ModalProps } from "./Modal";
import { AllBlog, useDeleteBlog } from "../../graphql";
import { Notyf } from "notyf";
import { ConfirmBody, ModalActions, ModalTitle } from "../News/NewsParts";

type Props = {
    data?: any;
} & ModalProps;

export const DeleteBlog = ({ data, ...props }: Props) => {
    const [deleteBlog] = useDeleteBlog();
    const [busy, setBusy] = useState(false);

    const onSubmit = () => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        setBusy(true);
        deleteBlog({
            variables: {
                id: data?.id
            },
            refetchQueries: [AllBlog]
        })
        .then(() => {
            closeModal();
            notyf.success("تم حذف الخبر")
        })
        .catch(reason => {
            console.log(reason)
            notyf.error("حدث خطأ أثناء حذف الخبر")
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
            onClose={closeModal}
            title={<ModalTitle>حذف خبر</ModalTitle>}
            footer={<ModalActions onCancel={closeModal} submitLabel="حذف" color="red" loading={busy} onSubmit={onSubmit} />}
        >
            <ConfirmBody icon={<Trash size={24} />} color="red" title="هل تريد حذف هذا الخبر؟">
                {data?.subject ? <Text size="sm" color="dimmed">«{data.subject}»</Text> : null}
                <Text size="xs" color="dimmed">يُحذف من قائمة الأخبار.</Text>
            </ConfirmBody>
        </Modal>
    );
};
