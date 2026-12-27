// حقول المبالغ (موظف نادٍ، 2026-12-27): «يغيّر المبلغ وهو يمرّر الصفحة». فالعجلة لا تمسّ
// المبلغ — تُفقد الحقلَ تركيزه فتمرّ الصفحة — والضغط في الحقل يحدّد كل ما فيه فيُكتب فوقه.
import type { FocusEvent, WheelEvent } from "react";

export const amountFieldProps = {
    onWheel: (event: WheelEvent<HTMLInputElement>) => event.currentTarget.blur(),
    onFocus: (event: FocusEvent<HTMLInputElement>) => event.currentTarget.select(),
};

/** هل يُعدَّل مبلغ هذه المطالبة؟ في الانتظار وبعد رفع الإيصال، لا المعتمدة ولا الإلكترونية. */
export const canEditAmount = (payment: any): boolean =>
    Boolean(payment) && ["waiting", "submitted"].includes(payment.status) && !payment.payment_method;
