import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";

import {ClubManagement, Permission, User,Person} from '../../Models/index.mjs';
import {createWriteStream} from "fs";
import {__dirname} from "../../app.mjs";
import {
    CLUB, SUPER_ADMIN, TEAM, assertRole, callerRole, clubOfAccount, forbid, mayManageClub, mayManageTeam, sameId, teamOfAccount,
} from "../../Helpers/accessScope.mjs";

/** حسابٌ يقرأ المستدعي صلاحياته: حسابه، أو حسابٌ في ناديه (للنادي) أو فريقه (للفريق). */
const mayReadAccount = async (context, account) => {
    const role = callerRole(context);
    if (role === SUPER_ADMIN || sameId(account.id, context?.user?.id)) return true;
    if (role === CLUB) return sameId(await clubOfAccount(account), await clubOfAccount(context.user));
    if (role === TEAM) return sameId(await teamOfAccount(account), await teamOfAccount(context.user));
    return false;
};


dotenv.config();


const {Op, col} = sequelize;

// أقسام الصلاحيات كما تُخزَّن: لكل قسمٍ أرقام ما يُسمح به فيه.
const SECTIONS = [
    "teams", "members", "technicals", "players", "transfer_players", "loan_players", "assembly", "inbox",
    "outbox", "meeting", "blogs", "forms", "permissions", "complaints", "expenses", "leagues",
];
const MANAGER = "1";    // club_management.role: كامل الصلاحيات بصفته، لا بسجلّ صلاحياته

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
            assertRole(context, [SUPER_ADMIN, CLUB], "منح الصلاحيات من صلاحيات النادي");
            if (!content?.id_user) forbid("id_user is required", "BAD_USER_INPUT");
            const targetUser = await User.findByPk(content.id_user);
            if (!targetUser) forbid("Target user not found", "USER_NOT_EXIST");
            if (targetUser.role === "1") forbid("Cannot manage super-admin permissions");
            await assertMayGrant(context, targetUser, content);

            try {
                return await Permission.create({
                    teams: (content.teams || []).join(','),
                    members: (content.members || []).join(','),
                    technicals: (content.technicals || []).join(','),
                    players: (content.players || []).join(','),
                    transfer_players: (content.transfer_players || []).join(','),
                    loan_players: (content.loan_players || []).join(','),
                    assembly: (content.assembly || []).join(','),
                    inbox: (content.inbox || []).join(','),
                    outbox: (content.outbox || []).join(','),
                    meeting: (content.meeting || []).join(','),
                    blogs: (content.blogs || []).join(','),
                    forms: (content.forms || []).join(','),
                    permissions: (content.permissions || []).join(','),
                    complaints: (content.complaints || []).join(','),
                    expenses: (content.expenses || []).join(','),
                    leagues: (content.leagues || []).join(','),

                    id_user:   content.id_user
                })
            } catch (error) {
                console.log(error)
                // logger.error(`Permission.createPermission: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        updatePermission: async (obj, {id, content}, context, info) =>  {
            assertRole(context, [SUPER_ADMIN, CLUB], "منح الصلاحيات من صلاحيات النادي");
            const existing = await Permission.findByPk(id);
            const targetUser = existing ? await User.findByPk(existing.id_user) : null;
            if (!existing) forbid("Permission not found", "PERMISSION_NOT_FOUND");
            if (targetUser?.role === "1") forbid("Cannot manage super-admin permissions");
            await assertMayGrant(context, targetUser, content, existing);

            try {
                let result = await Permission.update({
                    teams: (content.teams || []).join(','),
                    members: (content.members || []).join(','),
                    technicals: (content.technicals || []).join(','),
                    players: (content.players || []).join(','),
                    transfer_players: (content.transfer_players || []).join(','),
                    loan_players: (content.loan_players || []).join(','),
                    assembly: (content.assembly || []).join(','),
                    inbox: (content.inbox || []).join(','),
                    outbox: (content.outbox || []).join(','),
                    meeting: (content.meeting || []).join(','),
                    blogs: (content.blogs || []).join(','),
                    forms: (content.forms || []).join(','),
                    permissions: (content.permissions || []).join(','),
                    complaints: (content.complaints || []).join(','),
                    expenses: (content.expenses || []).join(','),
                    leagues: (content.leagues || []).join(','),
                }, { where: { id } })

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
