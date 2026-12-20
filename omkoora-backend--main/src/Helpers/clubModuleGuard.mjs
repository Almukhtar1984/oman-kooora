// الحارس: عمليةٌ في قسمٍ أطفأه السوبر أدمن لنادٍ تُرفض لحسابات ذلك النادي وفرقه.
//
// يُلفّ حول كل Mutation له قسم في MODULE_MUTATIONS، مرة واحدة عند بناء المخطط —
// فلا يُنسى في مُحلِّلٍ جديد، ولا يُكتب في كل ملف. ونادي المستدعي وأقسامه
// يُقرآن مرة واحدة في الطلب.

import { defaultFieldResolver } from "graphql";
import { mapSchema, MapperKind } from "@graphql-tools/utils";
import { ApolloError } from "apollo-server-express";

import { Club } from "../Models/index.mjs";
import { callerClubId } from "./clubScope.mjs";
import {
    isAnyModuleEnabled, isModuleEnabled, MODULE_DISABLED_CODE, moduleDisabledMessage, modulesDisabledMessage,
    modulesOfMutation,
} from "./clubModules.mjs";

// حساب النادي وحساب الفريق. السوبر أدمن ومدير المسابقات وأصحاب الوحدات لا
// يتبعون نادياً، فلا يُقيَّدون.
const GUARDED_ROLES = ["2", "3"];

/** ما أُطفئ لنادي المستدعي، مقروءاً مرة في الطلب. */
const disabledForCaller = async (context) => {
    if (!context.__clubModules) {
        context.__clubModules = (async () => {
            const idClub = await callerClubId(context);
            if (!idClub) return null;
            const club = await Club.findByPk(idClub, { attributes: ["id", "disabled_modules"] });
            return club?.disabled_modules ?? null;
        })();
    }
    return context.__clubModules;
};

/** @throws ApolloError MODULE_DISABLED حين يكون القسم مُطفأً لنادي المستدعي. */
export const assertModuleEnabled = async (context, key) => {
    if (!key || !context?.isAuth || !GUARDED_ROLES.includes(context?.user?.role)) return;
    const disabled = await disabledForCaller(context);
    if (!isModuleEnabled(disabled, key)) {
        throw new ApolloError(moduleDisabledMessage(key), MODULE_DISABLED_CODE, { module: key });
    }
};

/** @throws ApolloError MODULE_DISABLED حين تكون الأقسام كلها مُطفأة — ويكفي أحدها. */
export const assertAnyModuleEnabled = async (context, keys) => {
    if (!keys?.length || !context?.isAuth || !GUARDED_ROLES.includes(context?.user?.role)) return;
    const disabled = await disabledForCaller(context);
    if (!isAnyModuleEnabled(disabled, keys)) {
        throw new ApolloError(modulesDisabledMessage(keys), MODULE_DISABLED_CODE, { module: keys[0], modules: keys });
    }
};

export const clubModuleGuardTransformer = (schema) => mapSchema(schema, {
    [MapperKind.MUTATION_ROOT_FIELD]: (fieldConfig, fieldName) => {
        const keys = modulesOfMutation(fieldName);
        if (!keys.length) return fieldConfig;
        const { resolve = defaultFieldResolver } = fieldConfig;
        return {
            ...fieldConfig,
            resolve: async (source, args, context, info) => {
                await assertAnyModuleEnabled(context, keys);
                return resolve(source, args, context, info);
            },
        };
    },
});
