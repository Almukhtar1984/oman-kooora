import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";

import {Club, Team, Expense, Attachment, Comment, MemberPayment} from '../../Models/index.mjs';
import { summarizeLedger } from "../../Helpers/ledgerSummary.mjs";
import { savePrivateUpload } from "../../Helpers/privateFiles.mjs";
import { EXPENSE_KEYS, SUPER_ADMIN, assertExpenseKey, assertOwnersScope, callerRole, forbid, mayManageClub, mayManageOwners, mayManageTeam } from "../../Helpers/accessScope.mjs";


dotenv.config();


const {Op, col} = sequelize;

export const resolvers = {
    Query: {
        expense: async (obj, {id}, context, info) =>  {
            const row = await Expense.findByPk(id)
            if (!row || !(await mayManageOwners(context, row))) return null
            try {
                return await Expense.findByPk(id)
            } catch (error) {
                logger.error(`Expense.expense: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allExpensesClub: async (obj, {idClub}, context, info) =>  {
            if (!(await mayManageClub(context, idClub))) return []
            try {
                return await Expense.findAll({
                    where: {
                        id_club: idClub
                    }
                })
            } catch (error) {
                logger.error(`Expense.allExpensesClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allExpensesTeam: async (obj, {idTeam}, context, info) =>  {
            if (!(await mayManageTeam(context, idTeam, { team: true }))) return []
            if (!idTeam) return []   // team-scoped: no team → no rows (avoids the undefined-where crash)
            try {
                return await Expense.findAll({
                    where: {
                        id_team: idTeam
                    }
                })
            } catch (error) {
                logger.error(`Expense.allExpensesTeam: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        expenseSummary: async (obj, { idClub, idTeam }, context, info) => {
            // بلا نادٍ ولا فريق كان يجمع مصروفات المنصة كلها.
            const scoped = idClub ? await mayManageClub(context, idClub)
                : idTeam ? await mayManageTeam(context, idTeam, { team: true })
                : callerRole(context) === SUPER_ADMIN
            if (!scoped) forbid("هذه المصروفات ليست لناديك أو فريقك")
            try {
                let whereClause = {};
                if (idClub) {
                    whereClause.id_club = idClub;
                } else if (idTeam) {
                    whereClause.id_team = idTeam;
                }

                // حسابات الأعضاء دفترٌ مستقلّ عن الصادر والوارد، والعميل يريدها في
                // الملخّص: «كم الإيرادات، كم النفقات، وكم حسابات الأعضاء، وكم الصافي».
                const teamIds = idTeam
                    ? [idTeam]
                    : idClub
                        ? (await Team.findAll({ where: { id_club: idClub }, attributes: ["id"] })).map((t) => t.id)
                        : [];

                const [expenses, memberPayments] = await Promise.all([
                    Expense.findAll({ where: whereClause, attributes: ["value"] }),
                    teamIds.length
                        ? MemberPayment.findAll({ where: { id_team: { [Op.in]: teamIds } }, attributes: ["amount", "status"] })
                        : [],
                ]);

                return summarizeLedger({
                    values: expenses.map((exp) => exp.value),
                    memberPayments,
                });
            } catch (error) {
                logger.error(`Expense.expenseSummary: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },
   
    },

    Expense: {
        team: async ({id_team}, {id}, context, info) =>  {
            try {
                return await Team.findByPk(id_team)
            } catch (error) {
                logger.error(`Expense.team: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        club: async ({id_club}, {id}, context, info) =>  {
            try {
                return await Club.findByPk(id_club)
            } catch (error) {
                logger.error(`Expense.club: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    },


    Mutation: {
        // كل كتابةٍ هنا: النطاق (ناديك أو فريقك)، ثم مفتاح القسم كما تطلبه لوحة الفريق (2026-12-29) —
        // Helpers/accessScope.mjs › mayWriteExpenses.
        createExpense: async (obj, {content}, context, info) =>  {
            await assertOwnersScope(context, content)
            await assertExpenseKey(context, EXPENSE_KEYS.create)

            try {
                const attachment = await content.attachment

                if (attachment) {
                    const { filename } = attachment;
                    const listType = ["JPEG", "JPG", "PNG", "PDF"]

                    const fileType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    if(!listType.includes(fileType)) { return new ApolloError("National ID is not image") }

                    const uniqName = await savePrivateUpload(attachment, { allowed: listType });

                    return await Expense.create({...content, attachment: uniqName})
                }
                
                return await Expense.create(content)
            } catch (error) {
                console.log(error)
                // logger.error(`Expense.createExpense: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        updateSessionId: async (obj, { id, session_id }, context, info) => {
            const expense = await Expense.findByPk(id);
            await assertOwnersScope(context, expense || {})
            await assertExpenseKey(context, EXPENSE_KEYS.update)

            try {
                if (!expense) {
                    throw new Error('Expense not found');
                }
                
                // Update the session_id
                expense.session_id = session_id;
                
                // Save the updated expense
                let result = await  await expense.save();
                
                return {
                    status: result[0] === 1
                }
            } catch (error) {
                console.error(error);
                throw new ApolloError('Failed to update session_id', error);
            }
        },
        updateExpense: async (obj, {id, content}, context, info) =>  {
            // المصروف في نطاق المستدعي قبل الحفظ وبعده: لا يُنقل إلى نادٍ أو فريقٍ آخر.
            const stored = await Expense.findByPk(id)
            await assertOwnersScope(context, stored || {})
            await assertOwnersScope(context, {
                id_club: "id_club" in content ? content.id_club : stored?.id_club,
                id_team: "id_team" in content ? content.id_team : stored?.id_team,
            })
            await assertExpenseKey(context, EXPENSE_KEYS.update)

            try {
                const attachment = await content.attachment

                if (attachment) {
                    const { filename } = attachment;
                    const listType = ["JPEG", "JPG", "PNG", "PDF"]

                    const fileType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    if(!listType.includes(fileType)) { return new ApolloError("National ID is not image") }

                    const uniqName = await savePrivateUpload(attachment, { allowed: listType });

                    let result = await Expense.update({...content, attachment: uniqName}, { where: { id } })
                    
                    return {
                        status: result[0] === 1
                    }
                }

                let result = await Expense.update({ ...content }, { where: { id } })

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                logger.error(`Expense.updateExpense: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deleteExpense: async (obj, {id}, context, info) =>  {
            await assertOwnersScope(context, (await Expense.findByPk(id)) || {})
            await assertExpenseKey(context, EXPENSE_KEYS.delete)

            try {
                const expense = await Expense.destroy({ where: { id } })

                return {
                    status: expense === 1
                }
            } catch (error) {
                logger.error(`Expense.deleteExpense: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },


        // createComment / updateComment / deleteComment كانت منسوخةً هنا من الرسائل بلا
        // مخطّط لها، فتُدمج بعد الرسائل وتطغى عليها: التعليق يُحفظ بلا مستنداته ولا
        // تحقّقه ولا إشعاره (اجتماع 2026-11-16). مكانها Message.mjs وحده.
    }
}
