import { defaultFieldResolver } from "graphql";
import { mapSchema, getDirective, MapperKind } from "@graphql-tools/utils";

import { isPlainFileName, maySignFor, signFileName } from "../../Helpers/privateFiles.mjs";

// @privateFile على حقلٍ فيه اسم مستندٍ مرفوع (بطاقة، استمارة، مرفق، إيصال): يُرجِع
// مساره الموقّع تحت /images لمن يقرؤه بحسابه، وnull للمجهول. لماذا هكذا: privateFiles.mjs.
//
// وصفٌّ فيه isPublic يعيد اسمه كما هو: «الصورة الشخصية» في ملف الطلب صورةٌ عامة بين
// مستنداتٍ خاصة.
export default function privateFileDirective(directiveName) {
    return {
        privateFileDirectiveTypeDefs: `directive @${directiveName} on FIELD_DEFINITION`,

        privateFileDirectiveTransformer: (schema) => mapSchema(schema, {
            [MapperKind.OBJECT_FIELD]: (fieldConfig) => {
                if (!getDirective(schema, fieldConfig, directiveName)?.[0]) return fieldConfig;

                const { resolve = defaultFieldResolver } = fieldConfig;
                const apply = (value, source, context) => {
                    if (!value) return null;
                    const name = String(value).split("/").pop();
                    if (source?.isPublic) return name;
                    if (!maySignFor(context) || !isPlainFileName(name)) return null;
                    return signFileName(name);
                };

                // بلا await: وعدٌ لكل حقل في كل صفّ كلفةٌ على القوائم (انظر ImgUrl.mjs).
                fieldConfig.resolve = (source, args, context, info) => {
                    const value = resolve(source, args, context, info);
                    return typeof value?.then === "function"
                        ? value.then((found) => apply(found, source, context))
                        : apply(value, source, context);
                };
                return fieldConfig;
            },
        }),
    };
}
