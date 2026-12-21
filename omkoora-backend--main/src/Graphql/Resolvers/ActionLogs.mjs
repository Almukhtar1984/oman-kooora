import { ApolloError } from 'apollo-server-express';

import { Op } from 'sequelize';
import { ActionLog,Team ,User,Person} from '../../Models/index.mjs';
import { SUPER_ADMIN, callerRole, mayManageClub } from "../../Helpers/accessScope.mjs";

export const resolvers = {
    Query: {
        ActionLog: async (obj, { id }, context, info) => {
            // سجلّ العمليات: سجلّ ناديه لكل نادٍ، والسجلّ كله للسوبر أدمن.
            const row = await ActionLog.findByPk(id);
            if (!row || !(await mayManageClub(context, row.id_club))) return null;
            try {
                return await ActionLog.findByPk(id);
            } catch (error) {
                throw new ApolloError(error);
            }
        },

        allActionLogs: async (obj, args, context, info) => {
            if (callerRole(context) !== SUPER_ADMIN) return [];
            
            try {
                return await ActionLog.findAll();
            } catch (error) {
                throw new ApolloError(error);
            }
        },
        allActionLogsClub: async (obj, { idClub }, context, info) => {
            if (!(await mayManageClub(context, idClub))) return [];
            try {
        
        
                const actionLogs = await ActionLog.findAll({
                    where: {
                        id_club: idClub,
                        level: {
                            [Op.ne]: 1
                        }
                    },
                    include: [
                        {
                            model: Team,
                            as: 'team'
                        },
                        {
                            model: User,
                            as: "user",
                            include: {
                                model: Person,
                                as: "person"
                            }
                        }
                    ]
                });
        
                // Check the length of the result;
        
                // Return the result
                return actionLogs;
        
            } catch (error) {
                throw new ApolloError(error);
            }
        }
        
    }
}