// قفل لوحة الفريق بعد مهلة تجديد الانتساب — جانب قاعدة البيانات من teamRenewal.mjs.
//
// القفل في الخادم لا في الواجهة وحدها: يُلفّ حول كل Query وMutation مرةً واحدة عند بناء
// المخطط (كحارس الأقسام)، فكل طلبٍ من حساب فريقٍ مقفول خارج القائمة المسموحة يُرفض برمز
// TEAM_RENEWAL_DUE — ولو أُرسل إلى الخادم مباشرة.
//
// يُسأل في كل طلبٍ من حساب فريق، فتُحفظ مطالبات التجديد ذات القفل لكل فريقٍ نصف دقيقة. لكن
// «مقفول» لا يُصدَّق من الذاكرة أبداً: كلما قالت الذاكرة إن الفريق مقفول تُقرأ القاعدة من جديد.
// وكذلك كلما كان فيها موعدٌ مضى ولو لم يقفل (إيصالٌ رُفع في الموعد): رفضه يقفل الفريق في الطلب التالي.
// فاعتماد النادي، والتمديد، والإعفاء، وسحب التذكير، وإشعار البوابة، تفتح القفل في الطلب التالي
// نفسه، ولو جرت في عمليةٍ أخرى للخادم. وبدء القفل عند منتصف الليل لا يحتاج ذاكرةً تُمحى: التاريخ
// يُقارَن من جديد في كل طلب.
//
// وحسابات النادي والسوبر أدمن وغيرها لا تُسأل: القفل لحسابات الفريق (دور 3) وحدها.

import sequelize from "sequelize";
import { defaultFieldResolver } from "graphql";
import { mapSchema, MapperKind } from "@graphql-tools/utils";
import { ApolloError } from "apollo-server-express";

import { Club, Members, RequestPayment, Team } from "../Models/index.mjs";
import { EXPENSE_KEYS, mayWriteExpenses } from "./accessScope.mjs";
import { isModuleEnabled } from "./clubModules.mjs";
import { PAYMENT_SUBMITTED, PAYMENT_WAITING, TEAM_REGISTRATION } from "./clubFees.mjs";
import {
    claimIdOfPayment, isPastDue, isRenewed, lockingClaims, lockMessage, omanToday, PAY_FORBIDDEN_MESSAGE, RENEWAL_DUE_CODE,
    RENEWAL_OPEN_FIELDS, RENEWAL_PAY_FIELDS, RENEWAL_PAY_FORBIDDEN_CODE,
} from "./teamRenewal.mjs";

const { Op } = sequelize;

const TEAM_ROLE = "3";
const TTL_MS = 30 * 1000;

const people = new Map();   // id_person → { idTeam, at }
const teams = new Map();    // id_team → { claims, at }

/** ينسى ما حُفظ — يُستدعى بعد كل ما يغيّر مطالبة تجديد، فلا ينتظر أحدٌ نصف دقيقة في هذه العملية. */
export const forgetRenewalLocks = () => { teams.clear(); };

const CLAIM_FIELDS = [
    "id", "id_team", "id_club", "fee_type", "entity_id", "status", "payment_method",
    "due_date", "lock_after_due", "year", "amount", "paid_at",
];

const teamOfPerson = async (idPerson) => {
    const hit = people.get(idPerson);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.idTeam;
    // حساب الفريق: مستخدمُ شخصٍ في قائمة أعضاء ذلك الفريق — كما في callerTeamId.
    const member = await Members.findOne({ where: { id_person: idPerson }, attributes: ["id_team"] });
    const idTeam = member?.id_team || null;
    people.set(idPerson, { idTeam, at: Date.now() });
    return idTeam;
};

/**
 * مطالبات التجديد التي قد تقفل هذا الفريق: انتسابٌ مستقل بموعدٍ وخيار القفل، لم يُعتمد بعد.
 * ونادٍ أُطفئ قسم «الفرق» له لا يقفل فرقه: لا يرى صفحة التجديد ليمدّد أو يعفي، ولا يدفع
 * فريقه (حارس الأقسام يرفض الدفع).
 */
const readClaims = async (idTeam) => {
    const claims = await RequestPayment.findAll({
        where: {
            id_team: idTeam, fee_type: TEAM_REGISTRATION, entity_id: null,
            lock_after_due: true, due_date: { [Op.ne]: null },
            status: [PAYMENT_WAITING, PAYMENT_SUBMITTED],
        },
        attributes: CLAIM_FIELDS,
    });
    if (!claims.length) return [];
    const team = await Team.findByPk(idTeam, { attributes: ["id", "id_club"] });
    const club = team?.id_club ? await Club.findByPk(team.id_club, { attributes: ["id", "disabled_modules"] }) : null;
    if (club && !isModuleEnabled(club.disabled_modules, "teams")) return [];
    // ما جُدّد (دفعٌ إلكتروني حقيقي بانتظار الاعتماد) لا يقفل ولا يُبقي الذاكرة تُسأل.
    return claims.map((claim) => (claim.get ? claim.get({ plain: true }) : claim)).filter((claim) => !isRenewed(claim));
};

/**
 * ما يقفل هذا الفريق الآن — فارغةٌ حين لا قفل. fresh: من القاعدة لا من الذاكرة، وتُحدَّث الذاكرة به —
 * صفحة التجديد والشريط يسألان هكذا، فيتّفق ما تعرضه اللوحة وما يقرّره الحارس.
 */
export const renewalLockOfTeam = async (idTeam, { today = omanToday(), fresh = false } = {}) => {
    if (!idTeam) return [];
    const hit = teams.get(idTeam);
    // الذاكرة تكفي حين لا موعد فيها مضى: قفلٌ يبدأ عند منتصف الليل يُحسب منها بتاريخ اليوم.
    if (!fresh && hit && Date.now() - hit.at < TTL_MS && !hit.claims.some((claim) => isPastDue(claim, today))) return [];
    const claims = await readClaims(idTeam);
    teams.set(idTeam, { claims, at: Date.now() });
    return lockingClaims(claims, today);
};

/** ما يقفل فريق هذا الحساب — لحسابات الفريق وحدها، وفارغةٌ لغيرها. */
export const renewalLockOfUser = async (user, options) => {
    if (!user || String(user.role) !== TEAM_ROLE || !user.id_person) return [];
    return renewalLockOfTeam(await teamOfPerson(user.id_person), options);
};

/** مرةً واحدة في الطلب، مهما سُئل من حقل. */
export const renewalLockOfContext = (context) => {
    if (!context.__renewalLock) context.__renewalLock = renewalLockOfUser(context.user);
    return context.__renewalLock;
};

/** هل يرفع هذا الحساب إيصال التجديد ويدفعه؟ رأس الفريق، أو من له «إضافة» في المصروفات. */
export const mayPayRenewal = (context) => mayWriteExpenses(context, EXPENSE_KEYS.create);

/**
 * @throws ApolloError TEAM_RENEWAL_DUE لحساب فريقٍ مقفول يطلب ما ليس في القائمة،
 *         و RENEWAL_PAY_FORBIDDEN لمن يدفع وليس له المالية.
 */
export const assertRenewalOpen = async (context, field, args = {}) => {
    if (!context?.isAuth || String(context?.user?.role) !== TEAM_ROLE) return;
    if (RENEWAL_OPEN_FIELDS.includes(field)) return;
    const locking = await renewalLockOfContext(context);
    if (!locking.length) return;
    if (RENEWAL_PAY_FIELDS.includes(field)) {
        if (!(await mayPayRenewal(context))) throw new ApolloError(PAY_FORBIDDEN_MESSAGE, RENEWAL_PAY_FORBIDDEN_CODE);
        const id = claimIdOfPayment(field, args);
        // الدفع في القفل لمطالبات التجديد التي تقفله: لا يُسدَّد غيرها من صفحة التجديد.
        if (id === null || locking.some((claim) => String(claim.id) === String(id))) return;
    }
    const first = locking[0];
    throw new ApolloError(lockMessage(first), RENEWAL_DUE_CODE, { id_payment: first.id, due_date: first.due_date });
};

const guarded = (fieldConfig, fieldName) => {
    const { resolve = defaultFieldResolver } = fieldConfig;
    return {
        ...fieldConfig,
        resolve: async (source, args, context, info) => {
            await assertRenewalOpen(context, fieldName, args);
            return resolve(source, args, context, info);
        },
    };
};

export const teamRenewalGuardTransformer = (schema) => mapSchema(schema, {
    [MapperKind.QUERY_ROOT_FIELD]: guarded,
    [MapperKind.MUTATION_ROOT_FIELD]: guarded,
});
