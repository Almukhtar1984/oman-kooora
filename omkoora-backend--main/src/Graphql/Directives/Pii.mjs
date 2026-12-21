import { defaultFieldResolver } from "graphql";
import { mapSchema, getDirective, MapperKind } from "@graphql-tools/utils";

import { canReadPii } from "../../Helpers/piiScope.mjs";

// @pii على حقلٍ شخصي (رقم مدني، هاتف، تاريخ ميلاد، صور البطاقة والاستمارات):
// يُرجَع null لمن لا يحقّ له — المتصفّح المجهول، وصاحب توكن البوّابة في سجلّ غيره، والحساب
// في سجلٍّ خارج نطاقه. القرار في Helpers/piiAccess.mjs (للمجهول والبوّابة) وHelpers/piiScope.mjs
// (للحسابات).
//
// @pii(never: true) لحقلٍ لا يُرجَع لأحد أبداً (تجزئة كلمة المرور).
//
// يُطبَّق بعد @date و@imgUrl فيلفّهما: الحقل المحجوب لا يُنسَّق ولا يُبنى رابطه.
export default function piiDirective(directiveName) {
    return {
        piiDirectiveTypeDefs: `directive @${directiveName}(never: Boolean = false) on FIELD_DEFINITION`,

        piiDirectiveTransformer: (schema) => mapSchema(schema, {
            [MapperKind.OBJECT_FIELD]: (fieldConfig, _fieldName, typeName) => {
                const directive = getDirective(schema, fieldConfig, directiveName)?.[0];
                if (!directive) return fieldConfig;

                if (directive.never) {
                    fieldConfig.resolve = () => null;
                    return fieldConfig;
                }

                const { resolve = defaultFieldResolver } = fieldConfig;
                // الجواب قد يكون وعداً (نطاق الحساب يُسأل عنه القاعدة)، وقد يكون قيمة.
                fieldConfig.resolve = (source, args, context, info) => {
                    const allowed = canReadPii(context, typeName, source);
                    if (typeof allowed?.then !== "function") return allowed ? resolve(source, args, context, info) : null;
                    return allowed.then((yes) => (yes ? resolve(source, args, context, info) : null));
                };
                return fieldConfig;
            },
        }),
    };
}
