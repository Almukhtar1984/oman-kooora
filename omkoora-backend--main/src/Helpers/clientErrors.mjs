// أخطاءٌ تصل إلى formatError ملفوفةً في خطأٍ عامّ، فتُقال للمستخدم بالعربية وبكودها:
//   — خانةٌ أطول من عمودها رفضتها القاعدة («Data too long for column 'x'») → FIELD_TOO_LONG.
//   — ملفٌ أكبر من الحدّ (graphql-upload، أو رسالتنا ملفوفةً في ApolloError) → FILE_TOO_LARGE.
// وإلا null: يبقى الخطأ كما هو، ويُخفى في الإنتاج ما لا كود له.

import { tooLongFromDatabase } from "./fieldLimits.mjs";
import { MAX_UPLOAD_BYTES, isTooLarge, tooLargeText } from "./uploadLimits.mjs";

export const friendlyError = (formattedError, models = {}) => {
    const code = formattedError?.extensions?.code;
    const tooLong = !code || code === "INTERNAL_SERVER_ERROR"
        ? tooLongFromDatabase(formattedError?.message, models) : null;
    if (tooLong) {
        return {
            message: tooLong.message,
            path: formattedError.path,
            extensions: { code: "FIELD_TOO_LONG", field: tooLong.field },
        };
    }
    if (code !== "FILE_TOO_LARGE" && isTooLarge(formattedError)) {
        return {
            message: tooLargeText(formattedError),
            path: formattedError.path,
            extensions: { code: "FILE_TOO_LARGE", maxBytes: MAX_UPLOAD_BYTES },
        };
    }
    return null;
};
