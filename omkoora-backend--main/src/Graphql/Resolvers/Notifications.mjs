import { ApolloError } from 'apollo-server-express';

import { Notification } from '../../Models/index.mjs';
import { callerClubId, callerTeamId } from '../../Helpers/clubScope.mjs';
import {
    CLUB_ADMIN_ROLE, TEAM_ADMIN_ROLE, clubFeedWhere, markReadWhere, teamFeedWhere,
} from '../../Helpers/notificationScope.mjs';

/**
 * المستدعي كما يقرؤه الخادم من حسابه، لا من المعرّف الذي ترسله الواجهة:
 * دوره، وناديه إن كان حساب نادٍ، وفريقه إن كان حساب فريق.
 */
const notificationCaller = async (context) => {
    const user = context?.user;
    if (!context?.isAuth || !user) return { role: null };
    const role = String(user.role);
    if (role === CLUB_ADMIN_ROLE) return { role, idClub: await callerClubId(context) };
    if (role === TEAM_ADMIN_ROLE) return { role, idTeam: await callerTeamId(context) };
    return { role };
};

const latest = (where) => Notification.findAll({
    where,
    order: [['createdAt', 'DESC']],
    limit: 10
});

export const resolvers = {
    Query: {
        // إشعارات النادي: ناديك وحده، أياً كان idClub المرسَل (المشرف العام يختار).
        allNotificationClub: async (obj, { idClub }, context, info) => {
            try {
                const where = clubFeedWhere(await notificationCaller(context), idClub);
                return where ? await latest(where) : [];
            } catch (error) {
                throw new ApolloError(error.message);
            }
        },
        // إشعارات الفريق: فريقك وحده، أياً كان idTeam المرسَل (المشرف العام يختار).
        allNotificationTeam: async (obj, { idTeam }, context, info) => {
            try {
                const where = teamFeedWhere(await notificationCaller(context), idTeam);
                return where ? await latest(where) : [];
            } catch (error) {
                throw new ApolloError(error.message);
            }
        },

        // Notifications addressed to the signed-in account (e.g. stadium owner).
        allNotificationUser: async (obj, {}, context, info) => {
            try {
                const user = context?.user;
                if (!context?.isAuth || !user) return [];
                return await Notification.findAll({
                    where: { id_user: user.id },
                    order: [['createdAt', 'DESC']],
                    limit: 20
                });
            } catch (error) {
                throw new ApolloError(error.message);
            }
        },
    },

    Mutation: {
        markMyNotificationsAsRead: async (obj, {}, context, info) => {
            try {
                const user = context?.user;
                if (!context?.isAuth || !user) return false;
                await Notification.update({ isRead: true }, { where: { id_user: user.id, isRead: false } });
                return true;
            } catch (error) {
                throw new ApolloError(error.message);
            }
        },
        // يعلّم صندوقك أنت مقروءاً: ناديك أو فريقك، لا ما يُرسَل من معرّفات.
        markNotificationsAsRead: async (obj, { idClub, idTeam }, context, info) => {
            try {
                const where = markReadWhere(await notificationCaller(context), { idClub, idTeam });
                if (!where) return false;

                await Notification.update(
                    { isRead: true },
                    { where: { ...where, isRead: false } }
                );
                return true;
            } catch (error) {
                throw new ApolloError(error.message);
            }
        },
    }
};
