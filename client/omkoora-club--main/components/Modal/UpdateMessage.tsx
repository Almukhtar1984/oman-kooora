import React from "react";
import { Props as ModalProps } from "./Modal";
import { AddMessage } from "./AddMessage";

// تعديل الرسالة عاد للمسودات وحدها (العميل، 2026-12-08: «حفظ كمسودة» ثم التعديل
// والإرسال) — والمرسلة لا تُعدَّل، يرفضها الخادم. التعديل هو نموذج الكتابة نفسه
// بما حُفظ في المسودة: المستقبِلون والمرفقات والمعاينة والإرسال.
type Props = {
    setSelectedData?: (id: string) => void;
    data?: any;
} & ModalProps;

export const UpdateMessage = ({ data, ...props }: Props) => (
    <AddMessage {...props} draftId={data || null} />
);
