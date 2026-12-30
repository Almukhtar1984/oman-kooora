// تنبيهات الملف المرفوع، بلا Apollo: تستعملها النوافذ (onReject في Dropzone) وحلقة uploadGuard معاً.
// كانت في uploadGuard.ts، فصارت كل نافذةٍ فيها Dropzone تحمل حلقة Apollo معها — واختبارٌ يستبدل
// @apollo/client لا يُحمَّل (AddListPlayers.test.tsx، 2026-12-30).
import { MAX_UPLOAD_SIZE, rejectionText } from "./helpers/uploadLimits";

const shownAlready = (message: string) =>
    Array.from(document.querySelectorAll(".notyf__message")).some((node) => node.textContent?.trim() === message);

/** يُظهر الخطأ إن لم يُظهره النموذج نفسه (Notyf) في لحظته — فلا يتكرّر. */
export const notifyUnlessShown = (message: string, wait = 300) => {
    if (typeof window === "undefined") return;
    window.setTimeout(async () => {
        if (shownAlready(message)) return;
        const { Notyf } = await import("notyf");
        new Notyf({ position: { x: "right", y: "bottom" } }).open({ type: "error", message, duration: 10000 });
    }, wait);
};

/**
 * لخاصية onReject في Dropzone: كان الملف الأكبر من maxSize يُترك بصمت، فلا يعرف المستخدم لماذا لم
 * يُرفق. maxSize: الحدّ نفسه الذي في الـ Dropzone، لتقول الرسالة حدّه هو.
 */
export const fileRejected = (maxSize = MAX_UPLOAD_SIZE) => (rejections: Parameters<typeof rejectionText>[0]) => {
    const message = rejectionText(rejections, maxSize);
    if (message) notifyUnlessShown(message, 0);
};
