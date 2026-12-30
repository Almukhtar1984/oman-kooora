import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";
import { personCreateDates, personPatchDates } from "../../Helpers/personDates.mjs";
import { firstTooLong, tooLongError } from "../../Helpers/fieldLimits.mjs";

import {Club, ClubManagement, Members, Person, User} from '../../Models/index.mjs';
import {alreadyExistUser, hashPassword} from "../../Helpers/index.mjs";
import {
    CLUB, SUPER_ADMIN, assertClubScope, assertRole, callerRole, clubForNewRecord, forbid, mayManageClub, sameId,
} from "../../Helpers/accessScope.mjs";
import { credentialsPatch } from "../../Helpers/accountAccess.mjs";

dotenv.config();

const {Op, col} = sequelize;

// صفة الإداري في ناديه (club_management.role): مديرٌ بكامل الصلاحيات، أو مشرفٌ بما أُعطي.
const MANAGER = "1";
const SUPERVISOR = "2";

/** سجلّ الإداري، بعد التأكد أنه في نادي المستدعي (والسوبر أدمن كل نادٍ). */
const managementInScope = async (context, id) => {
    assertRole(context, [SUPER_ADMIN, CLUB], "إدارة حسابات النادي ليست من صلاحيات حسابك");
    const record = await ClubManagement.findByPk(id);
    if (!record && callerRole(context) === SUPER_ADMIN) forbid("هذا الحساب غير موجود", "NOT_FOUND");
    await assertClubScope(context, record?.id_club, "هذا الحساب ليس من حسابات ناديك");
    return record;
};

export const resolvers = {
    Query: {
        // إداريٌّ في نادي المستدعي، أو سجلّه هو.
        clubManagement: async (obj, {id}, context, info) =>  {
            try {
                const row = await ClubManagement.findByPk(id)
                const visible = row && (sameId(row.id_person, context?.user?.id_person) || await mayManageClub(context, row.id_club))
                return visible ? row : null
            } catch (error) {
                logger.error(`ClubManagement.clubManagement: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allClubManagement: async (obj, {idClub}, context, info) =>  {
            if (!(await mayManageClub(context, idClub))) return []
            try {
                return await ClubManagement.findAll({
                    where: {
                        id_club: idClub
                    }
                })
            } catch (error) {
                logger.error(`ClubManagement.allClubManagement: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    },

    ClubManagement: {
        club: async ({id_club}, {}, context, info) =>  {
            try {
                return await Club.findByPk(id_club)
            } catch (error) {
                logger.error(`ClubManagement.club: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        person: async ({id_person }, {}, context, info) =>  {
            try {
                return await Person.findByPk(id_person )
            } catch (error) {
                logger.error(`ClubManagement.person: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    },

    Mutation: {
        createClubManagement: async (obj, {content}, context, info) =>  {
            const id_club = await clubForNewRecord(context, content.id_club);
            // والنادي يضيف مشرفين، والمدير يعيّنه السوبر أدمن.
            const role = callerRole(context) === CLUB ? SUPERVISOR : content.role;
            const tooLong = firstTooLong([Person, content?.user?.person], [User, content?.user]);
            if (tooLong) return tooLongError(tooLong);

            try {
                const onePerson = await Person.findOne({ where: {card_number: content.user.person.card_number} })
                if (onePerson) {
                    return new ApolloError("card number already exists", "CARD_NUMBER_ALREADY_EXISTS")
                }

                let alreadyExist = await alreadyExistUser(content.user.email);

                if (alreadyExist !== false) {
                    return new ApolloError(alreadyExist.message, alreadyExist.code)
                }

                let person = await Person.create(personCreateDates(content.user.person))

                let result = null
                if (person) {
                    result = await ClubManagement.create({
                        membership_date: content.membership_date,
                        membership_date_end: content.membership_date_end,
                        ...(role ? { role } : {}),
                        id_club,
                        id_person: person.id,
                    })

                    let password = await hashPassword(content.user.password);

                    // حساب إداري النادي دوره «نادٍ» دائماً، أيّاً كان ما في الطلب.
                    await User.create({
                        email: content.user.email,
                        id_person: person.id,
                        role: CLUB,
                        password,
                        activation: true,
                        email_verify: true
                    })
                }

                return result
            } catch (error) {
                logger.error(`ClubManagement.createClubManagement: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // idPerson باقٍ في الطلب لأن الشاشات ترسله، ولا يُعتمد: صاحب السجلّ من السجلّ نفسه.
        // وكذلك role: ترسله لوحة السوبر أدمن بقيمته، ولا يُغيَّر من هنا.
        updateClubManagement: async (obj, {id, content}, context, info) =>  {
            const record = await managementInScope(context, id);
            const idPerson = record.id_person;
            const wanted = content.user || {};
            const tooLong = firstTooLong([Person, wanted.person], [User, wanted]);
            if (tooLong) return tooLongError(tooLong);
            // البريد المستعمل يُرفض هنا، قبل أن يُكتب شيء.
            const { patch: userPatch } = await credentialsPatch(idPerson, CLUB, wanted);

            try {
                let person = null
                if (wanted.person) {
                    person = await Person.update(personPatchDates({...wanted.person}), { where: { id: idPerson } })
                }

                let result = await ClubManagement.update({membership_date: content.membership_date, membership_date_end: content.membership_date_end}, { where: { id } })

                // Password is touched only when the caller sent a new non-empty
                // value, otherwise the existing hash stays put. (The previous
                // version had a typo — `passwor` — so an empty password field
                // was written straight through, wiping the hash and locking the
                // manager out on the next login.)
                if (userPatch.password) {
                    userPatch.password = await hashPassword(userPatch.password);
                }

                let user = null
                if (Object.keys(userPatch).length > 0) {
                    user = await User.update(userPatch, { where: { id_person: idPerson, role: CLUB } })
                }

                return {
                    status: (result && result[0] === 1)
                        || (person && person[0] === 1)
                        || (user && user[0] === 1)
                }
            } catch (error) {
                logger.error(`ClubManagement.updateClubManagement: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deleteClubManagement: async (obj, {id}, context, info) =>  {
            const record = await managementInScope(context, id);
            if (callerRole(context) === CLUB) {
                if (sameId(record.id_person, context.user.id_person)) forbid("لا تحذف حسابك من ناديك");
                // نادٍ بلا مدير لا يبقى فيه من يملك كامل الصلاحيات.
                if (String(record.role) === MANAGER) {
                    const others = await ClubManagement.count({
                        where: { id_club: record.id_club, role: MANAGER, id: { [Op.ne]: record.id } },
                    });
                    if (!others) forbid("هذا آخر مدير لناديك — لا يُحذف");
                }
            }

            try {
                const team = await ClubManagement.destroy({ where: { id } })

                return {
                    status: team === 1
                }
            } catch (error) {
                logger.error(`ClubManagement.deleteClubManagement: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    }
}