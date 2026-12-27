import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";

import {ClubManagement, Committee, MeetingType, Permission, User,Person} from '../../Models/index.mjs';
import { SCOPE_ALL_COMMITTEES, formatMeetingScope, parseMeetingScope } from "../../Helpers/meetings.mjs";
import {createWriteStream} from "fs";
import {__dirname} from "../../app.mjs";
import {
    CLUB, POWERS_KEY, SUPER_ADMIN, TEAM, assertRole, callerRole, clubOfAccount, forbid, isTeamHead, keysOf, mayManageClub, mayManageTeam,
    mayReadAccount, sameId, teamOfAccount,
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
    if (!keysOf(own?.permissions).includes(POWERS_KEY[action])) forbid("منح الصلاحيات ليس من صلاحيات حسابك");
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

// ───────────────── نطاق الاجتماعات (القسم 16، 2026-12-28) ─────────────────
//
// رموز الاجتماعات تعمل داخل نطاقٍ لكل حساب (permissions.meeting_scope): NULL كل الاجتماعات،
// أو أنواعٌ ولجانٌ بعينها. يُرسَل من نافذة الصلاحيات قائمةً: ["all"] لكل الاجتماعات، أو
// type:<id> وcommittee:<id> وcommittees:all.
//   - حقلٌ لم يُرسَل (نافذةٌ قديمة لا تعرفه): لا تغيير — لا يُمسح النطاق بصمت.
//   - قائمةٌ فارغة تُرفض: لا يصير الحساب «لا شيء» ولا «كل شيء» بالخطأ.
//   - الأنواع والجان من نادي صاحب الحساب، ونوع «اجتماع لجنة» يُختار بلجانه لا نوعاً.
//   - من نطاقه محدود لا يمنح أوسع منه، ولا «كل الاجتماعات».
export const MEETING_SCOPE_ALL = "all";

/** نطاق المانح: null لمن لا حدّ له (السوبر أدمن، ومدير النادي، ورئيس الفريق). */
const granterScope = async (context) => {
    const { user } = context;
    const role = callerRole(context);
    if (role === SUPER_ADMIN) return null;
    if (role === CLUB) {
        const management = await ClubManagement.findOne({ where: { id_person: user.id_person } });
        if (String(management?.role) === MANAGER) return null;
    }
    if (role === TEAM && await isTeamHead(user)) return null;
    const own = await Permission.findOne({ where: { id_user: user.id }, attributes: ["meeting_scope"] });
    return parseMeetingScope(own?.meeting_scope);
};

/** هل النطاق wanted داخل have؟ (null = كل الاجتماعات) */
const scopeCovers = (have, wanted) => {
    if (!have) return true;
    if (!wanted) return false;
    if ([...wanted.types].some((type) => !have.types.has(type))) return false;
    if (wanted.allCommittees && !have.allCommittees) return false;
    return have.allCommittees || [...wanted.committees].every((id) => have.committees.has(id));
};

/**
 * ما يُحفظ في meeting_scope من المرسَل: نصٌّ، أو null لكل الاجتماعات — أو undefined فلا يُغيَّر.
 * @param {object} target صاحب الصلاحية
 */
const meetingScopeValue = async (context, content, target) => {
    const sent = content?.meeting_scope;
    if (sent === undefined || sent === null) return undefined;
    const tokens = [...new Set(sent.map((token) => String(token ?? "").trim()).filter(Boolean))];
    if (!tokens.length) forbid("اختر نطاق الاجتماعات: «كل الاجتماعات»، أو أنواعاً ولجاناً بعينها", "MEETING_SCOPE_EMPTY");

    let value = null;
    if (tokens.includes(MEETING_SCOPE_ALL)) {
        if (tokens.length > 1) forbid("«كل الاجتماعات» لا تُجمع مع أنواعٍ أو لجان", "MEETING_SCOPE_INVALID");
    } else {
        const team = String(target?.role) === TEAM;
        const idClub = await clubOfAccount(target);
        const parsed = parseMeetingScope(tokens.join(","));
        const understood = parsed.types.size + parsed.committees.size + (parsed.allCommittees ? 1 : 0);
        if (understood !== tokens.length) forbid("في نطاق الاجتماعات ما لا يُفهم — اختر من القائمة", "MEETING_SCOPE_INVALID");
        if (team && (parsed.committees.size || parsed.allCommittees)) {
            forbid("اللجان لاجتماعات النادي — نطاق حساب الفريق أنواع اجتماعات", "MEETING_SCOPE_INVALID");
        }
        if (parsed.types.size) {
            const types = await MeetingType.findAll({ where: { id: [...parsed.types] }, attributes: ["id", "id_club", "code"], raw: true });
            const valid = types.filter((type) => !type.id_club || sameId(type.id_club, idClub));
            if (valid.length !== parsed.types.size) forbid("نوع اجتماعٍ ليس من أنواع النادي", "MEETING_SCOPE_INVALID");
            if (valid.some((type) => type.code === "committee")) {
                forbid("«اجتماع لجنة» يُختار بلجانه أو بـ«كل اللجان»، لا نوعاً", "MEETING_SCOPE_INVALID");
            }
        }
        if (parsed.committees.size) {
            const committees = await Committee.findAll({ where: { id: [...parsed.committees], id_club: idClub }, attributes: ["id"], raw: true });
            if (committees.length !== parsed.committees.size) forbid("لجنةٌ ليست من لجان النادي", "MEETING_SCOPE_INVALID");
        }
        value = formatMeetingScope(tokens);
    }
    if (!scopeCovers(await granterScope(context), parseMeetingScope(value))) {
        forbid("لا تمنح نطاق اجتماعاتٍ أوسع من نطاقك", "MEETING_SCOPE_WIDER");
    }
    return value;
};

/** النطاق كما يُعرض: null لكل الاجتماعات، وإلا قائمته. */
const scopeTokens = (stored) => (stored === null || stored === undefined
    ? null
    : String(stored).split(",").map((token) => token.trim()).filter(Boolean));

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
        meeting_scope: (row) => scopeTokens(row.meeting_scope),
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
            const sentScope = await meetingScopeValue(context, content, targetUser);
            const inherited = sentScope === undefined ? await granterScope(context) : null;
            const meeting_scope = sentScope !== undefined ? sentScope
                : inherited ? formatMeetingScope([...inherited.types].map((id) => `type:${id}`)
                    .concat([...inherited.committees].map((id) => `committee:${id}`), inherited.allCommittees ? [SCOPE_ALL_COMMITTEES] : []))
                : null;

            try {
                return await Permission.create({ ...permissionRow(context, content), meeting_scope, id_user: content.id_user })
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
            const meeting_scope = await meetingScopeValue(context, content, targetUser);

            try {
                let result = await Permission.update({
                    ...permissionRow(context, content, existing),
                    ...(meeting_scope === undefined ? {} : { meeting_scope }),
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
