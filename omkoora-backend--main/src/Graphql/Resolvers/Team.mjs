import { ApolloError, AuthenticationError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'
import path from "path";
import { v4 as UUID } from 'uuid';

import logger from "../../Config/logger.mjs";
import { writeUpload } from "../../Helpers/uploadLimits.mjs";
import db from "../../Config/DBContact.mjs";

import {Club, Members, Person, Players, Team, User,TechnicalApparatus, Stadium, Permission} from '../../Models/index.mjs';
import { findTeamNameClash } from "../../Helpers/teamNaming.mjs";
import { firstTooLong, tooLongError } from "../../Helpers/fieldLimits.mjs";
import { futureBirthProblem } from "../../Helpers/personDates.mjs";
import { formatActivities, teamActivities } from "../../Helpers/activities.mjs";
import { openFlow } from "../../Helpers/requestFlowRunner.mjs";
import { openingStage } from "../../Helpers/requestFlow.mjs";
import {alreadyExistUser, hashPassword} from "../../Helpers/index.mjs";
import {createWriteStream} from "fs";
import {__dirname} from "../../app.mjs";
import {CreateNotificationTeam} from "../../Helpers/index.mjs"
import { activationProblem, dayOf, normalizePeriod, periodProblem } from "../../Helpers/teamRegistration.mjs";
import { forgetTeamAccess } from "../../Helpers/teamAccess.mjs";
import { teamHeadAccount, teamPresident } from "../../Helpers/teamPresident.mjs";
import {
    CLUB, SUPER_ADMIN, assertRole, assertTeamScope, callerRole, clubForNewRecord, forbid, sameId,
} from "../../Helpers/accessScope.mjs";

dotenv.config();


const {Op, col} = sequelize;

// Two teams of one club may not share a name: nothing on screen tells them
// apart, so whoever picks from a list of names picks at random. Across clubs a
// repeated name is normal and stays allowed.
const assertTeamNameFree = async (idClub, name, exceptTeamId = null) => {
    if (!idClub || !String(name ?? "").trim()) return;

    const teams = await Team.findAll({
        where: { id_club: idClub },
        attributes: ["id", "name"],
    });

    const clash = findTeamNameClash(teams, name, exceptTeamId);
    if (!clash) return;

    throw new ApolloError(
        `يوجد في النادي فريق بهذا الاسم بالفعل (${clash.name}) — اختر اسماً مختلفاً حتى لا يختلط الفريقان.`,
        "TEAM_NAME_TAKEN"
    );
};

const CLUB_ADMIN_ROLE = "2";

// تسجيل الفريق طلبٌ على الطريق — «ما ممكن… تسجيل الفريق… إلا في الدفع الرسوم»
// (العميل). النادي الذي ينشئه قَبِله بفعله، فيبدأ مقبولاً مبدئياً، ويسدّد الفريق
// رسومه من حسابه، وتُفتح له إضافة اللاعبين عند الاعتماد (requestOutcomes.mjs).
const openTeamRegistration = (team, context) => openFlow({
    request_type: "team_registration",
    entity_type: "team",
    entity_id: team.id,
    id_club: team.id_club,
    id_team: team.id,
    stage: openingStage({ byClub: true }),
    actor: "club",
    id_user: context?.user?.id || null,
});

// النشاط يُخزَّن باسمه الواحد: الواجهة تُرسل اختياراً من قائمة، وأي عميل أقدم
// يُرسل نصّاً — فيُوحَّد هنا قبل أن يصل الجدول، فلا يعود الإحصاء يقسم الرياضة.
const canonicalActivities = (raw) =>
    raw === null || raw === undefined ? raw : formatActivities(teamActivities(raw));

export const resolvers = {
    Query: {
        team: async (obj, {id}, context, info) =>  {
            try {
                return await Team.findByPk(id)
            } catch (error) {
                logger.error(`Team.team: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allTeam: async (obj, {idClub}, context, info) =>  {
            try {
                return await Team.findAll({
                    where: {
                        id_club: idClub
                    }
                })
            } catch (error) {
                logger.error(`Team.allTeam: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allTeams: async (obj, {}, context, info) =>  {
            try {
                return await Team.findAll()
            } catch (error) {
                logger.error(`Team.allTeams: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        statisticsTeam: async (obj, {idTeam}, context, info) =>  {
            if (!idTeam) return null   // team-scoped: no team → no stats (avoids the undefined-where crash)
            try {
                /* status: ["accepted", "rejected", "waiting", "waiting_club"] */
                const numberPlayers = await Players.count({ where: { id_team: idTeam } })
                const numberPlayersWaiting = await Players.count({ where: { id_team: idTeam, status: "waiting" } })
                const numberPlayersRejected = await Players.count({ where: { id_team: idTeam, status: "rejected" } })
                const numberPlayersAccepted = await Players.count({ where: { id_team: idTeam, status: "accepted" } })

                const numberTechnicales = await TechnicalApparatus.count({ where: { id_team: idTeam } })
                const numberMembers = await Members.count({ where: { id_team: idTeam } })
                const numberStadiums = await Stadium.count({ where: { id_team: idTeam } })

                return {
                    numberPlayers: numberPlayers === null ? 0 : numberPlayers,
                    numberPlayersWaiting: numberPlayersWaiting === null ? 0 : numberPlayersWaiting,
                    numberPlayersRejected: numberPlayersRejected === null ? 0 : numberPlayersRejected,
                    numberPlayersAccepted: numberPlayersAccepted === null ? 0 : numberPlayersAccepted,
                    numberTechnicales: numberTechnicales === null ? 0 : numberTechnicales,
                    numberMembers: numberMembers === null ? 0 : numberMembers,
                    numberStadiums: numberStadiums === null ? 0 : numberStadiums
                }
            } catch (error) {
                logger.error(`Team.statisticsTeam: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        statisticsClub: async (obj, {idClub}, context, info) =>  {
            try {
                /* status: ["accepted", "rejected", "waiting", "waiting_club"] */
                const numberTeams = await Team.count({ where: { id_club: idClub } })
                const numberPlayers = await Players.count({
                    include: {
                        model: Team,
                        as: "team",
                        require: true,
                        right: true,
                        where: { id_club: idClub }
                    }
                })
                const numberPlayersWaiting = await Players.count({
                    where: { status: "waiting" },
                    include: {
                        model: Team,
                        as: "team",
                        require: true,
                        right: true,
                        where: { id_club: idClub }
                    }
                })
                const numberPlayersRejected = await Players.count({
                    where: { status: "rejected" },
                    include: {
                        model: Team,
                        as: "team",
                        require: true,
                        right: true,
                        where: { id_club: idClub }
                    }
                })
                const numberPlayersAccepted = await Players.count({
                    where: { status: "accepted" },
                    include: {
                        model: Team,
                        as: "team",
                        require: true,
                        right: true,
                        where: { id_club: idClub }
                    }
                })

                const numberTechnicales = await TechnicalApparatus.count({
                    include: {
                        model: Team,
                        as: "team",
                        require: true,
                        right: true,
                        where: { id_club: idClub }
                    }
                })

                const numberMembers = await Members.count({
                    include: {
                        model: Team,
                        as: "team",
                        require: true,
                        right: true,
                        where: { id_club: idClub }
                    }
                })

                const numberStadiums = await Stadium.count({
                    include: {
                        model: Team,
                        as: "team",
                        require: true,
                        right: true,
                        where: { id_club: idClub }
                    }
                })

                return {
                    numberTeams: numberTeams === null ? 0 : numberTeams,
                    numberPlayers: numberPlayers === null ? 0 : numberPlayers,
                    numberPlayersWaiting: numberPlayersWaiting === null ? 0 : numberPlayersWaiting,
                    numberPlayersRejected: numberPlayersRejected === null ? 0 : numberPlayersRejected,
                    numberPlayersAccepted: numberPlayersAccepted === null ? 0 : numberPlayersAccepted,
                    numberTechnicales: numberTechnicales === null ? 0 : numberTechnicales,
                    numberMembers: numberMembers === null ? 0 : numberMembers,
                    numberStadiums: numberStadiums === null ? 0 : numberStadiums
                }
            } catch (error) {
                logger.error(`Team: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    },

    Team: {
        // حساب رأس الفريق (Helpers/teamPresident.mjs): الرئيس، ثم الحساب الأساسي — لا أيّ حسابٍ فرعي.
        admin: async (team, {}, context, info) =>  {
            try {
                return (await teamHeadAccount(team, context))?.user ?? null
            } catch (error) {
                logger.error(`Team.admin: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        // اسم رئيس الفريق للعرض ومصدره (Helpers/teamPresident.mjs): أوّل اسم إنسان، وإلا manager_name.
        president_name: async (team, {}, context, info) =>  {
            try {
                return (await teamPresident(team, context)).name
            } catch (error) {
                logger.error(`Team.president_name: ${error?.message || error}`)
                return team?.manager_name ?? null
            }
        },
        president_source: async (team, {}, context, info) =>  {
            try {
                return (await teamPresident(team, context)).source
            } catch (error) {
                logger.error(`Team.president_source: ${error?.message || error}`)
                return team?.manager_name ? "manager_name" : null
            }
        },
        club: async ({id_club}, {id}, context, info) =>  {
            try {
                return await Club.findByPk(id_club)
            } catch (error) {
                logger.error(`Team.club: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    },

    Mutation: {
        createTeam: async (obj, {content}, context, info) =>  {
            content.id_club = await clubForNewRecord(context, content.id_club);

            try {
                const period = { start: content.registration_start, end: content.registration_end };
                const badPeriod = periodProblem(period);
                if (badPeriod) return new ApolloError(badPeriod, "BAD_REGISTRATION_PERIOD");
                normalizePeriod(content);

                await assertTeamNameFree(content.id_club, content.name);

                const byClub = context?.user?.role === CLUB_ADMIN_ROLE;
                let team = await Team.create({
                    name:           content.name,
                    category:       content.category,
                    phone:          content.phone,
                    manager_name:    content.manager_name,
                    activities:    canonicalActivities(content.activities),
                    code:    content.code,
                    id_club: content.id_club,
                    registration_start: content.registration_start ?? null,
                    registration_end:   content.registration_end ?? null,
                    // يُسجَّل لاعبوه بعد اعتماد تسجيله.
                    ...(byClub ? { enableAddPlayer: false } : {}),
                })
                if (byClub) await openTeamRegistration(team, context)

                if (team && content.logo) {
                    const listType = ["JPEG", "JPG", "PNG"]

                    const { createReadStream, filename, mimetype, encoding } = await content.logo;

                    const imgType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    const isImage = listType.indexOf(imgType) !== -1

                    if(!isImage) { return new ApolloError("This file is not image") }

                    const imgUniqName = `${UUID()}.${imgType}`;
                    const pathName = path.join(__dirname,   `./../uploads/${imgUniqName}`);

                    const stream = createReadStream();
                    await writeUpload(stream, pathName, { name: filename });

                    await Team.update({logo: imgUniqName}, { where: { id: team.id } })
                }

                return team
            } catch (error) {
                // Our own refusals carry a code the client reads — keep them.
                if (error instanceof ApolloError) throw error
                logger.error(`Team.createTeam: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // Single atomic call used by the "add team" form in the club app.
        // Replaces the previous client-side sequence of createTeam → createAdminMember,
        // which was non-atomic: if the second call failed (e.g. duplicate
        // card_number / phone), the Team row was already committed and the
        // form would refuse to re-submit cleanly, encouraging the user to
        // retry — producing one duplicate Team per click. Wrapping both
        // writes in a single transaction means a manager-side validation
        // failure rolls the Team back as well, so the form is safe to retry.
        createTeamWithAdmin: async (obj, {team, manager}, context, info) => {
            const { user, isAuth } = context;
            if (!isAuth || !user) {
                return new AuthenticationError("Authentication required");
            }
            if (user.role !== "1" && user.role !== "2") {
                return new ApolloError("Only super-admin or club admin can create teams", "FORBIDDEN_ROLE");
            }
            // الفريق ومديره في نادي المستدعي — ولا يُنشئ نادٍ حساباً في نادٍ آخر.
            team.id_club = await clubForNewRecord(context, team?.id_club);

            // مدة التسجيل: بعد آخر يوم يتوقف حساب الفريق حتى يجدّده النادي.
            const badPeriod = periodProblem({ start: team?.registration_start, end: team?.registration_end });
            if (badPeriod) return new ApolloError(badPeriod, "BAD_REGISTRATION_PERIOD");
            normalizePeriod(team);
            // اسم المدير أطول من عموده كان يُسقط المعاملة كلها — بعد أن يُكتب شعار الفريق.
            const tooLong = firstTooLong([Team, team], [Person, manager?.person], [Members, manager], [User, manager]);
            if (tooLong) return tooLongError(tooLong);
            // تاريخ ميلاد مدير الفريق في المستقبل لا يُحفظ (2026-12-30).
            const futureBirth = futureBirthProblem(manager?.person?.date_birth);
            if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");

            // Pre-check duplicates outside the transaction so the user gets
            // a clear, recoverable error before we touch anything.
            const dupPerson = await Person.findOne({
                where: {
                    card_number: manager?.person?.card_number,
                    phone: manager?.person?.phone,
                }
            });
            if (dupPerson) {
                if (dupPerson.card_number === manager.person.card_number) {
                    return new ApolloError("card number already exists", "CARD_NUMBER_ALREADY_EXISTS");
                }
                if (dupPerson.phone === manager.person.phone) {
                    return new ApolloError("phone number already exists", "PHONE_NUMBER_ALREADY_EXISTS");
                }
            }
            const dupUser = await alreadyExistUser(manager?.email);
            if (dupUser !== false) {
                return new ApolloError(dupUser.message, dupUser.code);
            }

            // Logo arrives as a graphql-upload promise. Resolve it before
            // the transaction starts so the write inside the txn is fast.
            let logoFileName = null;
            if (team?.logo) {
                const file = await team.logo;
                const ext = file.filename.split(".").pop().toUpperCase();
                if (!["JPEG", "JPG", "PNG"].includes(ext)) {
                    return new ApolloError("This file is not image", "INVALID_LOGO");
                }
                logoFileName = `${UUID()}.${ext}`;
                const pathName = path.join(__dirname, `./../uploads/${logoFileName}`);
                const stream = file.createReadStream();
                await writeUpload(stream, pathName, { name: file.filename });
            }

            try {
                await assertTeamNameFree(team.id_club, team.name);

                const result = await db.transaction(async (t) => {
                    const teamPayload = { ...team };
                    delete teamPayload.logo;
                    if ("activities" in teamPayload) teamPayload.activities = canonicalActivities(teamPayload.activities);
                    const newTeam = await Team.create(
                        {
                            ...teamPayload, logo: logoFileName,
                            // يُسجَّل لاعبوه بعد اعتماد تسجيله — والحساب يعمل ليسدّد.
                            ...(user.role === CLUB_ADMIN_ROLE ? { enableAddPlayer: false } : {}),
                        },
                        { transaction: t }
                    );

                    const newPerson = await Person.create(manager.person, { transaction: t });

                    const newMember = await Members.create({
                        occupation: manager.occupation || "مدير الفريق",
                        classification: manager.classification || "manager",
                        // MySQL refuses empty strings on DATE/DATETIME columns.
                        membership_date: manager.membership_date && manager.membership_date !== "" ? manager.membership_date : null,
                        membership_date_end: manager.membership_date_end && manager.membership_date_end !== "" ? manager.membership_date_end : null,
                        id_team: newTeam.id,
                        id_person: newPerson.id,
                    }, { transaction: t });

                    const password = await hashPassword(manager.password);
                    const newUser = await User.create({
                        email: manager.email,
                        password,
                        role: "3",
                        activation: true,
                        email_verify: true,
                        id_person: newPerson.id,
                    }, { transaction: t });

                    const fullGrant = "1,2,3,4,5,6,7,8,9,10";
                    await Permission.create({
                        teams: fullGrant, members: fullGrant, technicals: fullGrant,
                        players: fullGrant, transfer_players: fullGrant, loan_players: fullGrant,
                        assembly: fullGrant, inbox: fullGrant, outbox: fullGrant,
                        meeting: fullGrant, blogs: fullGrant, forms: fullGrant,
                        permissions: fullGrant, complaints: fullGrant, expenses: fullGrant,
                        leagues: fullGrant, id_user: newUser.id,
                    }, { transaction: t });

                    return newTeam;
                });
                if (user.role === CLUB_ADMIN_ROLE) await openTeamRegistration(result, context);
                return result;
            } catch (error) {
                if (error instanceof ApolloError) throw error
                logger.error(`createTeamWithAdmin error: ${error.message}`);
                throw new ApolloError(error);
            }
        },

        updateTeam: async (obj, {id, content}, context, info) =>  {
            // بيانات الفريق وإيقافه ومدّته وإضافة لاعبيه بيد ناديه: فريقٌ يكتبها يجدّد لنفسه.
            assertRole(context, [SUPER_ADMIN, CLUB], "النادي وحده يعدّل بيانات الفريق ويوقفه ويفعّله ويحدّد مدة تسجيله");
            await assertTeamScope(context, id);
            const current = await Team.findByPk(id);
            if (callerRole(context) === CLUB && "id_club" in content) {
                if (!sameId(content.id_club, current?.id_club)) forbid("لا يُنقل الفريق إلى نادٍ آخر");
                delete content.id_club;
            }

            try {
                if ("name" in content) {
                    if (current) await assertTeamNameFree(current.id_club, content.name, id);
                }

                if ("registration_start" in content || "registration_end" in content) {
                    const start = "registration_start" in content ? content.registration_start : current?.registration_start;
                    const end = "registration_end" in content ? content.registration_end : current?.registration_end;
                    // The same past end date sent back with an edit of another field is not a new choice.
                    const unchangedEnd = dayOf(end) === dayOf(current?.registration_end);
                    const badPeriod = periodProblem({ start, end }, undefined, { allowPastEnd: unchangedEnd });
                    if (badPeriod) return new ApolloError(badPeriod, "BAD_REGISTRATION_PERIOD");
                    normalizePeriod(content);
                }

                const notActivatable = activationProblem(current, content);
                if (notActivatable) return new ApolloError(notActivatable, "TEAM_REGISTRATION_ENDED");

                let logo = null
                if ("logo" in content) {
                    if (content.logo !== null && content.logo !== undefined) {
                        logo = await content.logo
                    }
                    delete content.logo
                }
                
                if ("activities" in content) content.activities = canonicalActivities(content.activities)

                let result = await Team.update({...content}, { where: { id } })
                forgetTeamAccess();

                // Told only once the change is really made.
                if ("enableAddPlayer" in content) {
                    CreateNotificationTeam("teamUpdateAdd",content?.enableAddPlayer,id,"")
                }
                if ("account_status" in content) {
                    CreateNotificationTeam("teamUpdateStatus",content?.account_status,id,"")
                }


                if (logo && logo !== null && logo !== undefined) {
                    const listType = ["JPEG", "JPG", "PNG"]

                    const { createReadStream, filename, mimetype, encoding } = await logo;

                    const imgType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    const isImage = listType.indexOf(imgType) !== -1

                    if(!isImage) { return new ApolloError("This file is not image") }

                    const imgUniqName = `${UUID()}.${imgType}`;
                    const pathName = path.join(__dirname,   `./../uploads/${imgUniqName}`);

                    const stream = createReadStream();
                    await writeUpload(stream, pathName, { name: filename });

                    await Team.update({logo: imgUniqName}, { where: { id } })
                }

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                if (error instanceof ApolloError) throw error
                logger.error(`Team.updateTeam: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deleteTeam: async (obj, {id}, context, info) =>  {
            assertRole(context, [SUPER_ADMIN, CLUB], "حذف الفريق من صلاحيات ناديه");
            await assertTeamScope(context, id);

            try {
                const team = await Team.destroy({ where: { id } })

                return {
                    status: team === 1
                }
            } catch (error) {
                logger.error(`Team.deleteTeam: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    }
}
