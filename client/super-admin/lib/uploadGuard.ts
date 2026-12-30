// طلبٌ فيه ملفٌ يبلغ حدّ الخادم لا يُرسل: كان الملف يقطعه graphql-upload عند 10 ملايين بايت فيسقط
// الخادم كله (502 لصاحبه ولمن معه، 2026-12-29). يُقال هنا، في كل نموذجٍ يرفع ملفاً، قبل أن تُرسل بايتة.
//
// الجواب خطأٌ بكود FILE_TOO_LARGE كما يقوله الخادم، فيعرضه النموذج إن كان يعرض أخطاءه؛ وإن لم يعرضه
// (نماذج كثيرة لا تقول إلا أكواداً تعرفها) عرضه هذا — مرةً واحدة (lib/fileNotices.ts).
import { ApolloLink, Observable } from "@apollo/client";
import { GraphQLError } from "graphql";
import { fileTooLargeText, oversizedFiles } from "./helpers/uploadLimits";
import { notifyUnlessShown } from "./fileNotices";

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
