import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";

import {ClubManagement, Members, Permission, User,Person} from '../../Models/index.mjs';
import {createWriteStream} from "fs";
import {__dirname} from "../../app.mjs";
import {
    CLUB, SUPER_ADMIN, TEAM, assertRole, callerRole, clubOfAccount, forbid, mayManageClub, mayManageTeam, mayReadAccount, sameId,
    teamOfAccount,
} from "../../Helpers/accessScope.mjs";



dotenv.config();


const {Op, col} = sequelize;

// أقسام الصلاحيات كما تُخزَّن: لكل قسمٍ أرقام ما يُسمح به فيه.
const SECTIONS = [
    "teams", "members", "technicals", "players", "transfer_players", "loan_players", "assembly", "inbox",
    "outbox", "meeting", "blogs", "forms", "permissions", "complaints", "expenses", "leagues",
];
const MANAGER = "1";    // club_management.role: كامل الصلاحيات بصفته، لا بسجلّ صلاحياته

// مفاتيح صفحات لوحة الفريق — ما يمنحه الفريق لحساباته. والثلاثة الباقية (الفرق، والانتقالات،
// والإعارات) يمنحها النادي: لا يكتبها الفريق، ولا يمحوها تعديله.
const TEAM_SECTIONS = [
    "members", "technicals", "players", "assembly", "inbox", "outbox", "meeting", "blogs", "forms",
    "permissions", "complaints", "expenses", "leagues",
];
const CLUB_GRANTED = SECTIONS.filter((section) => !TEAM_SECTIONS.includes(section));

// من يملك لوحة الفريق كلها بصفته، لا بسجلّ صلاحياته: رئيس الفريق (كما تقرّر اللوحة
// والمراسلات)، والحساب الأساسي الذي يُنشأ مع الفريق (classification «manager»).
const TEAM_HEADS = ["رئيس", "manager"];
// صفحة «الصلاحيات» في لوحة الفريق: 2 إضافة، 3 تعديل (pages/powers.tsx، TeamManagement.tsx).
const GRANT_KEY = { create: "2", update: "3" };

const keysOf = (value) => String(value ?? "").split(",").filter(Boolean);

/** هل هذا الحساب رأسُ فريقه؟ — من سطر عضويته الذي يُقرأ منه فريقه (teamOfAccount). */
const isTeamHead = async (account) => {
    if (!account?.id_person) return false;
    const member = await Members.findOne({ where: { id_person: account.id_person }, attributes: ["classification"] });
    return TEAM_HEADS.includes(String(member?.classification ?? ""));
};

/**
 * الفريق يمنح صلاحيات حسابات فريقه — لا حسابه هو، ولا حساباً من فريقٍ آخر أو نادياً.
 *
 * رأس الفريق بلا حدّ؛ وغيره يمنح بمفتاح «الصلاحيات» في سجلّه، ولا يمنح أكثر مما عنده،
 * ولا يمسّ صلاحيات رأس الفريق.
 *
 * @param {"create"|"update"} action
 */
const assertTeamMayGrant = async (context, target, content, action) => {
    const { user } = context;
    if (String(target?.role) !== TEAM) forbid("يمنح الفريق صلاحيات حسابات فريقه وحدها");
    if (sameId(target.id, user.id)) forbid("لا تعدّل صلاحيات حسابك — يعدّلها رئيس فريقك");
    if (!sameId(await teamOfAccount(target), await teamOfAccount(user))) forbid("هذا الحساب ليس من حسابات فريقك");
    if (await isTeamHead(user)) return;

    const own = await Permission.findOne({ where: { id_user: user.id } });
    if (!keysOf(own?.permissions).includes(GRANT_KEY[action])) forbid("منح الصلاحيات ليس من صلاحيات حسابك");
    if (await isTeamHead(target)) forbid("صلاحيات رئيس الفريق والحساب الأساسي لا تُعدَّل من هنا");
    const wider = TEAM_SECTIONS.some((section) =>
        (content[section] || []).some((grant) => grant && !keysOf(own?.[section]).includes(String(grant))));
    if (wider) forbid("لا تمنح صلاحيةً ليست عندك");
};

/** سطر الصلاحيات كما يُحفظ. والفريق لا يكتب مفاتيح النادي: تبقى كما كانت، أو فارغة. */
const permissionRow = (context, content, stored = null) => Object.fromEntries(SECTIONS.map((section) => [
    section,
    callerRole(context) === TEAM && CLUB_GRANTED.includes(section)
        ? String(stored?.[section] ?? "")
        : (content[section] || []).join(","),
]));

/**
 * من يمنح الصلاحيات، ولمن: السوبر أدمن لكل حساب، والنادي لحسابات ناديه وفرقه.
 *
 * ولا يوسّع أحدٌ صلاحية نفسه: المشرف الذي أُعطي بعض الأقسام يحفظ نموذجه ويُنقص منه،
 * ولا يزيد. والمدير يملك كامل الصلاحيات أصلاً، فلا يزيده سجلّه شيئاً.
 *
 * @param {object} target   صاحب الصلاحية
 * @param {object} content  ما يُراد حفظه
 * @param {object} [stored] سجلّه القائم
 */
const assertMayGrant = async (context, target, content, stored = null) => {
    if (callerRole(context) !== CLUB) return;
    const { user } = context;
    if (!sameId(await clubOfAccount(user), await clubOfAccount(target))) {
        forbid("هذا الحساب ليس من حسابات ناديك");
    }
    if (!sameId(target.id, user.id)) return;

    const management = await ClubManagement.findOne({ where: { id_person: user.id_person } });
    if (String(management?.role) === MANAGER) return;
    const widens = SECTIONS.some((section) => {
        const has = String(stored?.[section] || "").split(",");
        return (content[section] || []).some((grant) => grant && !has.includes(String(grant)));
    });
    if (widens) forbid("لا توسّع صلاحيات حسابك — يطلبها مدير ناديك");
};

export const resolvers = {
    Query: {
        // صلاحيات حسابٍ في نطاق المستدعي: حسابه، أو حسابات ناديه أو فريقه.
        permission: async (obj, {id}, context, info) =>  {
            try {
                const row = await Permission.findByPk(id)
                const target = row ? await User.findByPk(row.id_user) : null
                return target && await mayReadAccount(context, target) ? row : null
            } catch (error) {
                logger.error(`Permission.permission: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allPermissionsClub: async (obj, {idClub}, context, info) =>  {
            if (!(await mayManageClub(context, idClub))) return []
            try {
                return await Permission.findAll({
                    where: {
                        id_club: idClub
                    }
                })
            } catch (error) {
                logger.error(`Permission.allPermissionsClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allPermissionsTeam: async (obj, {idTeam}, context, info) =>  {
            if (!idTeam || !(await mayManageTeam(context, idTeam, { team: true }))) return []   // team-scoped: no team → no rows (avoids the undefined-where crash)
            try {
                return await Permission.findAll({
                    where: {
                        id_team: idTeam
                    }
                })
            } catch (error) {
                logger.error(`Permission.allPermissionsTeam: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    },

    Permission: {
        user: async ({id_user}, {id}, context, info) =>  {
            try {
                return await User.findByPk(id_user)
            } catch (error) {
                logger.error(`Permission.user: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    },


    Mutation: {
        createPermission: async (obj, {content}, context, info) =>  {
            assertRole(context, [SUPER_ADMIN, CLUB, TEAM], "منح الصلاحيات من صلاحيات النادي والفريق");
            if (!content?.id_user) forbid("id_user is required", "BAD_USER_INPUT");
            const targetUser = await User.findByPk(content.id_user);
            if (!targetUser) forbid("Target user not found", "USER_NOT_EXIST");
            if (targetUser.role === "1") forbid("Cannot manage super-admin permissions");
            if (callerRole(context) === TEAM) {
                await assertTeamMayGrant(context, targetUser, content, "create");
                // سطرٌ ثانٍ لحسابٍ واحد لا يُقرأ منه شيء (يُقرأ الأول): يُعدَّل القائم.
                if (await Permission.findOne({ where: { id_user: targetUser.id } })) {
                    forbid("لهذا الحساب صلاحيات — عدّلها من «تعديل»", "PERMISSION_EXISTS");
                }
            }
            await assertMayGrant(context, targetUser, content);

            try {
                return await Permission.create({ ...permissionRow(context, content), id_user: content.id_user })
            } catch (error) {
                console.log(error)
                // logger.error(`Permission.createPermission: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        updatePermission: async (obj, {id, content}, context, info) =>  {
            assertRole(context, [SUPER_ADMIN, CLUB, TEAM], "منح الصلاحيات من صلاحيات النادي والفريق");
            const existing = await Permission.findByPk(id);
            const targetUser = existing ? await User.findByPk(existing.id_user) : null;
            if (!existing) forbid("Permission not found", "PERMISSION_NOT_FOUND");
            if (targetUser?.role === "1") forbid("Cannot manage super-admin permissions");
            if (callerRole(context) === TEAM) await assertTeamMayGrant(context, targetUser, content, "update");
            await assertMayGrant(context, targetUser, content, existing);

            try {
                let result = await Permission.update(permissionRow(context, content, existing), { where: { id } })

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                logger.error(`Permission.updatePermission: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deletePermission: async (obj, {id}, context, info) =>  {
            console.log("id:",id)
            try {
                const Power = await Permission.findByPk(id)
                //const expense = await Permission.destroy({ where: { id } })
                const person = await Person.findByPk(id)
                console.log("Power",Power)
                console.log("person",person)
                return {
                    //status: expense === 1
                    status: true
                }
            } catch (error) {
                logger.error(`Permission.deletePermission: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    }
}
