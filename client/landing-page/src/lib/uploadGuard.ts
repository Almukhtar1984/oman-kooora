// طلبٌ فيه ملفٌ يبلغ حدّ الخادم لا يُرسل: كان الملف يقطعه graphql-upload عند 10 ملايين بايت فيسقط
// الخادم كله (502 لصاحبه ولمن معه، 2026-12-29). يُقال هنا، في كل نموذجٍ يرفع ملفاً، قبل أن تُرسل بايتة.
//
// الجواب خطأٌ بكود FILE_TOO_LARGE كما يقوله الخادم، فيعرضه النموذج إن كان يعرض أخطاءه؛ وإن لم يعرضه
// (نماذج كثيرة لا تقول إلا أكواداً تعرفها) عرضه هذا — مرةً واحدة.
import { ApolloLink, Observable } from "@apollo/client";
import { GraphQLError } from "graphql";
import { MAX_UPLOAD_SIZE, fileTooLargeText, oversizedFiles, rejectionText } from "./helpers/uploadLimits";

const shownAlready = (message: string) =>
    Array.from(document.querySelectorAll(".notyf__message")).some((node) => node.textContent?.trim() === message);

export const notifyUnlessShown = (message: string, wait = 300) => {
    if (typeof window === "undefined") return;
    window.setTimeout(async () => {
        if (shownAlready(message)) return;
        const { Notyf } = await import("notyf");
        new Notyf({ position: { x: "right", y: "bottom" } }).open({ type: "error", message, duration: 10000 });
    }, wait);
};

export const uploadGuardLink = new ApolloLink((operation, forward) => {
    const [first] = oversizedFiles(operation.variables);
    if (!first) return forward(operation);
    const message = fileTooLargeText(first);
    notifyUnlessShown(message);
    return new Observable((observer) => {
        observer.next({ errors: [new GraphQLError(message, { extensions: { code: "FILE_TOO_LARGE" } })] });
        observer.complete();
    });
});

/**
 * لخاصية onReject في Dropzone: كان الملف الأكبر من maxSize يُترك بصمت، فلا يعرف المستخدم لماذا لم
 * يُرفق. maxSize: الحدّ نفسه الذي في الـ Dropzone، لتقول الرسالة حدّه هو.
 */
export const fileRejected = (maxSize = MAX_UPLOAD_SIZE) => (rejections: Parameters<typeof rejectionText>[0]) => {
    const message = rejectionText(rejections, maxSize);
    if (message) notifyUnlessShown(message, 0);
};
