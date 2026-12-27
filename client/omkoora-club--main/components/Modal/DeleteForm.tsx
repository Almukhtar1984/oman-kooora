import { Text } from "@mantine/core";
import { Trash } from "tabler-icons-react";
import React, { useState } from "react";
import Modal, { Props as ModalProps } from "./Modal";
import { AllForm, useDeleteForm } from "../../graphql";
import { Notyf } from "notyf";
import { ConfirmBody, ModalActions, ModalTitle } from "../News/NewsParts";

type Props = {
    data?: any;
} & ModalProps;

export const DeleteForm = ({ data, ...props }: Props) => {
    const [deleteForm] = useDeleteForm();
    const [busy, setBusy] = useState(false);

    const onSubmit = () => {
        const notyf = new Notyf({ position: { x: "right", y: "bottom" } });
        setBusy(true);
        deleteForm({
            variables: {
                id: data?.id
            },
            refetchQueries: [AllForm]
        })
        .then(() => {
            closeModal();
            notyf.success("تم حذف الاستمارة")
        })
        .catch(reason => {
            console.log(reason)
            notyf.error("حدث خطأ أثناء حذف الاستمارة")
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
            title={<ModalTitle>حذف استمارة</ModalTitle>}
            footer={<ModalActions onCancel={closeModal} submitLabel="حذف" color="red" loading={busy} onSubmit={onSubmit} />}
        >
            <ConfirmBody icon={<Trash size={24} />} color="red" title="هل تريد حذف هذه الاستمارة؟">
                {data?.subject ? <Text size="sm" color="dimmed">«{data.subject}»</Text> : null}
                <Text size="xs" color="dimmed">تُحذف من صفحة الاستمارات في النادي وفرقه.</Text>
            </ConfirmBody>
        </Modal>
    );
};
