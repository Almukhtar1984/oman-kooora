import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";
import { personCreateDates, personPatchDates } from "../../Helpers/personDates.mjs";
import { firstTooLong, tooLongError } from "../../Helpers/fieldLimits.mjs";

import {AttachmentPerson, Club, Members, Person, TechnicalApparatus,Players, Team, Transfer,Sanction,ParticipatingPlayers,ParticipatingTeams,League,ScorerMatch,ParticipatingPlayersMatch} from '../../Models/index.mjs';
import { removeFile, savePrivateUpload } from "../../Helpers/privateFiles.mjs";
import {ATTACH, DUPLICATE, PHONE_TAKEN, classifyExistingPerson} from "../../Helpers/playerRegistration.mjs";
import { assertTeamInCallerClub, assertTeamInChosenClub } from "../../Helpers/clubScope.mjs";
import { addPlayerRefusal, openFlow, decideOnRoad } from "../../Helpers/requestFlowRunner.mjs";
import { openingStage } from "../../Helpers/requestFlow.mjs";
import { match } from 'assert';
import {isIdentical} from "../../Helpers/isIdentical.mjs"
import {CreateNotificationClub} from "../../Helpers/index.mjs"
import {
    SUPER_ADMIN, assertRecordScope, assertRecordsScope, assertRole, assertStatusByCaller, assertTeamScope, keepTeam,
} from "../../Helpers/accessScope.mjs";


dotenv.config();


const {Op, col, literal} = sequelize;



const CLUB_ADMIN_ROLE = "2";
const PENDING_PLAYER = ["waiting", "waiting_club"];
const MOVE_IN_FLIGHT = ["waiting", "waiting_club_from", "waiting_club_to", "waiting_payment"];

/**
 * قبول النادي تسجيلَ لاعب أو رفضه — على مسار الطلب، لا بكتابة الحالة.
 *
 * زرّ «قبول» في بطاقة اللاعب كان يفعّله فوراً فيتخطّى الرسوم، والخطّ واقفٌ عند
 * «مقدم من الفريق». الآن القبول هو خطوة النادي التالية على الطريق (قبول مبدئي،
 * أو اعتماد نهائي بعد السداد)، والرفض رفضٌ بسببه.
 *
 * يرجع null لما ليس تسجيلاً معلّقاً يبتّ فيه نادٍ — فيمضي على عادته: لاعبٌ
 * معلّق لأنه في انتقال، أو حالةٌ أخرى كالإيقاف، أو مستدعٍ ليس نادياً.
 */
const decideRegistration = async (player, { status, note }, context) => {
    if (context?.user?.role !== CLUB_ADMIN_ROLE) return null;
    if (!["accepted", "rejected"].includes(status)) return null;
    if (!PENDING_PLAYER.includes(player.status)) return null;

    const moving = await Transfer.count({
        where: { id_player: player.id, status: { [Op.in]: MOVE_IN_FLIGHT } },
    });
    if (moving) return null;

    const team = player.id_team ? await Team.findByPk(player.id_team) : null;
    return decideOnRoad({
        entity_type: "player",
        entity_id: player.id,
        decision: status,
        reason: note || null,
        id_user: context?.user?.id || null,
        open: { request_type: "player_registration", id_club: team?.id_club || null, id_team: player.id_team || null },
    });
};

export const resolvers = {
    Query: {
        player: async (obj, {id}, context, info) =>  {
            try {
                return await Players.findByPk(id)
            } catch (error) {
                logger.error(`Players.player: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        playerAccepted: async (obj, {id}, context, info) =>  {
            try {
                //return await Players.findByPk(id)
                return await Players.findAll({
                    where: {
                      id,
                      status: 'accepted'
                    }
                  });
            } catch (error) {
                logger.error(`Players.playerAccepted: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        
        allPlayers: async (obj, {idTeam}, context, info) =>  {
            // Public query returning player PII: require a team. Never dump ALL
            // players (that was a bulk-PII exposure to unauthenticated callers).
            // For a global list use allPlayersAcceptedExternal (paginated, @auth).
            if (!idTeam) return []
            try {
                return await Players.findAll({
                    where: { id_team: idTeam }
                })
            } catch (error) {
                logger.error(`allPlayers: ${error?.message}`)
                throw new ApolloError(error)
            }
        },

        allPlayersAccpted: async (obj, {idTeam}, context, info) =>  {
            // Team-scoped admin query: no team → no rows (avoids the crash and a
            // global cross-team dump).
            if (!idTeam) return []
            try {
                return await Players.findAll({
                    where: {
                        id_team: idTeam,
                        status:'accepted'
                    }
                })
            } catch (error) {
                logger.error(`allPlayersAccpted: ${error?.message}`)
                throw new ApolloError(error)
            }
        },
        // Public, paginated list of accepted players for the mobile app.
        // Cap the page size so a public caller can't pull the whole table at once.
        allPlayersAcceptedExternal: async (obj, { limit = 50, offset = 0 }, context, info) => {
            try {
                const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 100);
                const safeOffset = Math.max(0, Number(offset) || 0);
                const [players, totalCount] = await Promise.all([
                    Players.findAll({
                        where: { status: 'accepted' },
                        limit: safeLimit,
                        offset: safeOffset
                    }),
                    Players.count({
                        where: { status: 'accepted' }
                    })
                ]);

                return {
                    players,
                    totalCount
                };
            } catch (error) {
                logger.error("Error fetching players:", error);
                throw new ApolloError("Failed to fetch players", "INTERNAL_SERVER_ERROR", { originalError: error });
            }
        },
        allPlayersClub: async (obj, {idClub}, context, info) =>  {
            try {
                return await Players.findAll({
                    include: {
                        model: Team,
                        as: "team",
                        required: true,
                        right: true,
                        where: {
                            id_club: idClub
                        }
                    }
                })
            } catch (error) {
                logger.error(`Players.allPlayersClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allPlayersByClass: async (obj, {idTeam, className}, context, info) =>  {
            // Require a team — never dump all players' PII (see allPlayers).
            if (!idTeam) return []
            try {
                const where = { id_team: idTeam }
                if (className) where.class = className
                return await Players.findAll({ where })
            } catch (error) {
                logger.error(`allPlayersByClass: ${error?.message}`)
                throw new ApolloError(error)
            }
        },
        allPlayersByClassAccpted: async (obj, {idTeam, className}, context, info) =>  {
            // Team-scoped admin query: no team → no rows.
            if (!idTeam) return []
            try {
                const where = { id_team: idTeam, status: 'accepted' }
                if (className) where.class = className
                return await Players.findAll({ where })
            } catch (error) {
                logger.error(`allPlayersByClassAccpted: ${error?.message}`)
                throw new ApolloError(error)
            }
        },
        allPlayersClubByClass: async (obj, {idClub, className}, context, info) =>  {
            try {
                return await Players.findAll({
                    where: {
                        class: className
                    },
                    include: {
                        model: Team,
                        as: "team",
                        required: true,
                        right: true,
                        where: {
                            id_club: idClub
                        }
                    }
                })
            } catch (error) {
                logger.error(`Players.allPlayersClubByClass: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },


        allPlayersClubTransferred: async (obj, {idClub}, context, info) =>  {
            try {
                return await Players.findAll({
                    where: {
                        [Op.or]: [
                            {"$transfer.id_club_to$": idClub},
                            {"$team.id_club$": idClub}
                        ]
                    },
                    include: [
                        {
                            model: Team,
                            as: "team",
                            required: true,
                            right: true
                        },
                        {
                            model: Transfer,
                            as: "transfer",
                            required: true,
                            right: true,
                            on: {
                                id_player: {[Op.eq]: col("player.id")},
                                [Op.or]: [
                                    {id_team_from: {[Op.eq]: col("team.id")}},
                                    {id_team_to: {[Op.eq]: col("team.id")}}
                                ]
                            },
                            where: {
                                id: {
                                    [Op.eq]: literal(`(
                                        SELECT transfers.id FROM transfers
                                        WHERE transfers.id_player = transfer.id_player
                                          AND transfers.deletedAt IS NULL
                                        ORDER BY transfers.createdAt DESC
                                        LIMIT 0, 1
                                    )`)
                                },
                                transition_type: "transition"
                            }
                        }
                    ]
                })
            } catch (error) {
                logger.error(`Players.allPlayersClubTransferred: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allPlayersClubLoaned: async (obj, {idClub}, context, info) =>  {
            try {
                // The loans page is the club's loan record, mirroring the
                // transfers page: every loan the club was a party to, whether it
                // is still running, still waiting for an answer, or already over.
                //
                // Two earlier restrictions kept it empty. Matching on the
                // player's *current* team hid pending incoming loans (the player
                // still sits in the loaning team until the receiving club
                // accepts), so we match on the club owning team_from, team_to or
                // id_club_to instead. And keying on the player's *latest*
                // transfer hid a live loan as soon as any newer transfer row was
                // added, so we key on the loan rows themselves.
                //
                // Finished loans are soft-deleted by the loanCleanup schedule
                // once date_end passes, which is why a club with hundreds of past
                // loans saw nothing at all — so deletedAt is deliberately not
                // filtered here. Player.latestLoan reads them back the same way.
                const esc = Players.sequelize.escape(idClub);
                return await Players.findAll({
                    where: {
                        id: {
                            [Op.in]: literal(`(
                                SELECT tr.id_player
                                FROM transfers tr
                                LEFT JOIN teams tf ON tf.id = tr.id_team_from
                                LEFT JOIN teams tt ON tt.id = tr.id_team_to
                                WHERE tr.transition_type IN ('loan', 'returning')
                                  AND (tf.id_club = ${esc} OR tt.id_club = ${esc} OR tr.id_club_to = ${esc})
                            )`)
                        }
                    }
                })
            } catch (error) {
                logger.error(`Players.allPlayersClubLoaned: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        
        statPlayer: async (_, { id }, context) => {
            // Detailed stats are for signed-in members only, but the login can be
            // a portal token (the mobile app) OR a dashboard account — the data
            // is the same for any viewer; this is purely a "must be logged in"
            // gate. A portal token never satisfies @auth(requires: user), which
            // is why this is checked here instead of on the schema field.
            if (!context?.portalPerson && !(context?.isAuth && context?.user)) {
                throw new ApolloError("يلزم تسجيل الدخول", "AUTH_REQUIRED");
            }

            // Fetch the player by ID
            const player = await Players.findByPk(id, {
                include: [
                    {
                        model: Team,
                        as: 'team'
                    },
                    {
                        model: Person,
                        as: 'person'
                    },
                ]
            });
        
            if (!player) {
                throw new Error('Player not found');
            }
        
            // Fetch related data
            const sanctions = await Sanction.findAll({
                where: { id_player: player.id },
                paranoid: false // Include soft-deleted records
            });
        
            // Fetch Participation data where id_player matches
            const participation = await ParticipatingPlayers.findAll({
                where: { id_player: player.id },
                include: [
                    {
                        model: ParticipatingTeams,
                        as: 'participating_team',
                        include: [
                            {
                                model: League,
                                as: 'league'
                            }
                        ]
                    }
                ]
            });
        
            // Fetch all ParticipatingPlayersMatch records where id_player matches in ParticipatingTeams
            const participatingPlayerMatches = await ParticipatingPlayersMatch.findAll({
                include: [
                    {
                        model: ParticipatingPlayers,
                        as: 'participating_player',
                        where: {
                            id_player: player.id
                        },
                        include: [
                            {
                                model: ParticipatingTeams,
                                as: 'participating_team'
                            }
                        ]
                    }
                ]
            });
        
            // Calculate the sum of instances of participating_player_match
            const participatingPlayerMatchCount = participatingPlayerMatches.length;
        
            // Fetch and count the number of goals scored by the player
            const GoalScoreCount = await ScorerMatch.count({
                where: { id_participating_player: participation.map(p => p.id) }
            });
        
            // Construct the StatPlayer object
            const statPlayer = {
                team: player.team,
                Goal: GoalScoreCount, // Return the count of goals scored
                Person: player.person,
                Participation: participation,
                participatingPlayerMatchCount, // Add the count as a separate field
                Sanctions: sanctions
            };
        
            return statPlayer;
        }
        
        
        
    },

    Player: {
        person: async (parent, {}, context, info) =>  {
            // Prefer eager-loaded relation, then per-request DataLoader
            // (batches all Player.person calls in this response into one
            // SELECT … WHERE id IN (…)), then fall back to a single
            // findByPk if loaders aren't wired into context.
            if (parent?.person) return parent.person;
            if (!parent?.id_person) return null;
            try {
                if (context?.loaders?.person) {
                    return await context.loaders.person.load(parent.id_person);
                }
                return await Person.findByPk(parent.id_person)
            } catch (error) {
                logger.error(`Players.person: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        // Lightweight counts for the mobile app (no migration — computed).
        transfers_count: async ({ id }) => {
            if (!id) return 0;
            try { return await Transfer.count({ where: { id_player: id, transition_type: "transition" } }); }
            catch (error) { logger.error(`Players.transfers_count: ${error?.message || error}`); return 0; }
        },
        loans_count: async ({ id }) => {
            if (!id) return 0;
            try { return await Transfer.count({ where: { id_player: id, transition_type: "loan" } }); }
            catch (error) { logger.error(`Players.loans_count: ${error?.message || error}`); return 0; }
        },
        competitions_count: async ({ id }) => {
            if (!id) return 0;
            try { return await ParticipatingPlayers.count({ where: { id_player: id } }); }
            catch (error) { logger.error(`Players.competitions_count: ${error?.message || error}`); return 0; }
        },
        transfer: async ({id}, {}, context, info) =>  {
            if (!id) return [];
            try {
                if (context?.loaders?.transfersByPlayer) {
                    return await context.loaders.transfersByPlayer.load(id);
                }
                return await Transfer.findAll({
                    where: { id_player: id },
                    order: [['createdAt', 'DESC']]
                })
            } catch (error) {
                logger.error(`Players.transfer: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        lastTransfer: async ({id}, {}, context, info) =>  {
            try {
                return await Transfer.findOne({
                    where: {
                        id_player: id
                    },
                    order: [['createdAt', 'DESC']]
                })
            } catch (error) {
                logger.error(`Players.lastTransfer: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        lastLoan: async ({id}, {}, context, info) =>  {
            try {
                return await Transfer.findOne({
                    where: {
                        id_player: id,
                        transition_type: {
                            [Op.in]: ["loan", "returning"]
                        }
                    },
                    order: [['createdAt', 'DESC']]
                })
            } catch (error) {
                logger.error(`Players.lastLoan: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // Same as lastLoan, but it also sees loans the loanCleanup schedule has
        // already closed (soft-deleted once date_end passed). The loans page
        // needs those to show the club's finished loans; lastLoan stays
        // paranoid so the league/print squad lists keep counting live loans only.
        latestLoan: async ({id}, {}, context, info) =>  {
            try {
                const forPlayer = {
                    id_player: id,
                    transition_type: {
                        [Op.in]: ["loan", "returning"]
                    }
                };

                // A request still waiting for an answer is the one the club has
                // to act on, so it wins over a more recent row. Without this a
                // pending loan is hidden behind a later (already finished) loan
                // of the same player, and the accept/reject actions never show.
                const pending = await Transfer.findOne({
                    where: {...forPlayer, status: "waiting"},
                    order: [['createdAt', 'DESC']]
                });
                if (pending) return pending;

                return await Transfer.findOne({
                    where: forPlayer,
                    order: [['createdAt', 'DESC']],
                    paranoid: false
                })
            } catch (error) {
                logger.error(`Players.latestLoan: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        team: async (parent, {}, context, info) =>  {
            if (parent?.team) return parent.team;
            if (!parent?.id_team) return null;
            try {
                if (context?.loaders?.team) {
                    return await context.loaders.team.load(parent.id_team);
                }
                return await Team.findByPk(parent.id_team)
            } catch (error) {
                logger.error(`Players.team: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        club: async ({id_team}, {}, context, info) =>  {
            try {
                return await Club.findAll({
                    include: {
                        model: Team,
                        as: "team",
                        required: true,
                        right: true,
                        where: {
                            id: id_team
                        }
                    }
                })
            } catch (error) {
                logger.error(`Players.club: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        attachmentsPlayer: async (parent, {}, context, info) =>  {
            if (parent?.attachmentsPlayer) return parent.attachmentsPlayer;
            if (!parent?.id) return [];
            try {
                if (context?.loaders?.attachmentsByPlayer) {
                    return await context.loaders.attachmentsByPlayer.load(parent.id);
                }
                return await AttachmentPerson.findAll({
                    where: { id_player: parent.id }
                })
            } catch (error) {
                logger.error(`Players.attachmentsPlayer: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    },

    Mutation: {
        createPlayer: async (obj, { content }, context, info) => {
            try {
                // The club the registration form showed. Only checked, never stored:
                // the player belongs to the club through his team.
                const idChosenClub = content.id_club;
                delete content.id_club;
                const tooLong = firstTooLong([Person, content.person], [Players, content]);
                if (tooLong) return tooLongError(tooLong);

                if (content.id_team) {
                    // The team must be one of the caller's own: identical team
                    // names across clubs make a wrong pick impossible to notice.
                    // A public registration has no club of its own, so it is held
                    // to the club its form showed instead.
                    try {
                        await assertTeamInCallerClub(context, content.id_team);
                        await assertTeamInChosenClub(content.id_team, idChosenClub);
                    } catch (e) {
                        if (e?.code === "TEAM_NOT_IN_CLUB") return new ApolloError(e.message, e.code);
                        throw e;
                    }

                    const refusal = await addPlayerRefusal(await Team.findByPk(content.id_team));
                    if (refusal) return new ApolloError(refusal, "ADD_PLAYER_DISABLED");
                }

                // Look the person up by civil number first — it is the identity
                // key. An OR query returns whichever row the engine reaches
                // first, so a stranger sharing the phone could mask the real
                // match and the club would be told the phone was taken.
                const onePerson =
                    (content.person.card_number
                        ? await Person.findOne({ where: { card_number: content.person.card_number } })
                        : null)
                    || (content.person.phone
                        ? await Person.findOne({ where: { phone: content.person.phone } })
                        : null);

                // A civil number already in the database does not mean the club
                // is registering a duplicate: the person may not be a player at
                // all, or may be a player sitting on no team. Only a player who
                // is already on a team is a real duplicate (that is a transfer).
                const existingPlayer = onePerson
                    ? await Players.findOne({ where: { id_person: onePerson.id } })
                    : null;
                const verdict = classifyExistingPerson(onePerson, existingPlayer, content.person);

                if (verdict?.action === PHONE_TAKEN) {
                    return new ApolloError("phone number already exists", "PHONE_NUMBER_ALREADY_EXISTS");
                }
                if (verdict?.action === DUPLICATE) {
                    return new ApolloError("card number already exists", "CARD_NUMBER_ALREADY_EXISTS");
                }

                const nationalID = content.nationalID;
                const nationalIDBack = content.nationalIDBack;
                const parentApproval = content.parentApproval;
        
                if (!nationalID) {
                    return new ApolloError("National ID is missing", "MISSING_NATIONAL_ID");
                }
                
                if (!nationalIDBack) {
                    return new ApolloError("National ID Back is missing", "MISSING_NATIONAL_BACK_ID");
                }
                console.log("nationalID",nationalID)
                const { createReadStream, filename, mimetype, encoding } = await  nationalID;
        
                const stream = createReadStream();
                const chunks = [];
                for await (const chunk of stream) {
                    chunks.push(chunk);
                }
                const buffer = Buffer.concat(chunks);
        
                const isTextIdentical = true; // await isIdentical(buffer, content.person.card_number);
        
                if (!isTextIdentical) {
                    return new ApolloError("Card number does not match", "CARD_NUMBER_DONT_MATCH");
                }
        
                // Reuse the person we already know instead of creating a second
                // record for the same human being.
                let person = verdict ? onePerson : await Person.create(personCreateDates(content.person));
        
                if (content.nationalID) delete content.nationalID;
                if (content.nationalIDBack) delete content.nationalIDBack;
                if (content.parentApproval) delete content.parentApproval;
                if (!content.type) content.type = "internal";
                // اللاعب الذي يسجّله النادي بنفسه قبِله النادي بفعله — لكنه لا
                // يُفعَّل بذلك: يبدأ مقبولاً مبدئياً ويمرّ برسوم فريقه واعتماده.
                const byClub = context?.user?.role === CLUB_ADMIN_ROLE;
                content.status = byClub ? "waiting_club" : "waiting";
        
                let result = null;
                if (verdict?.action === ATTACH) {
                    // A player record hanging on no team: put them on the team the
                    // club picked and refresh their details from the form.
                    await Players.update({ ...content, id_person: person.id }, { where: { id: existingPlayer.id } });
                    result = await Players.findByPk(existingPlayer.id);
                } else if (person) {
                    result = await Players.create({ ...content, id_person: person.id });
                }
        
                const validImageTypes = ["JPEG", "JPG", "PNG"];
        
                if (result && nationalID) {
                    const fileType = filename.split(".").pop().toUpperCase();
                    if (!validImageTypes.includes(fileType)) {
                        return new ApolloError("National ID is not image", "NATIONAL_ID_NOT_IMAGE");
                    }
        
                    const uniqName = await savePrivateUpload(nationalID, { allowed: [fileType] });
                    await Players.update({ nationalID: uniqName }, { where: { id: result.id } });
                }
        
                if (result && nationalIDBack) {
                    const { filename } = await nationalIDBack;
                    const fileType = filename.split(".").pop().toUpperCase();
                    if (!validImageTypes.includes(fileType)) {
                        return new ApolloError("National ID is not image", "NATIONAL_ID_NOT_IMAGE");
                    }
        
                    const uniqName = await savePrivateUpload(nationalIDBack, { allowed: [fileType] });
                    await Players.update({ nationalIDBack: uniqName }, { where: { id: result.id } });
                }
        
                if (result && parentApproval) {
                    const { filename } = await parentApproval;
                    const fileType = filename.split(".").pop().toUpperCase();
                    if (fileType !== "PDF") {
                        return new ApolloError("The Parent Approval is not pdf", "PARENT_APPROVAL_NOT_PDF");
                    }

                    const uniqName = await savePrivateUpload(parentApproval, { allowed: [fileType] });
                    await Players.update({ parentApproval: uniqName }, { where: { id: result.id } });
                }

                if (result && content.id_team) {
                    try {
                        const team = await Team.findByPk(content.id_team);
                        if (team && team.id_club) {
                            await CreateNotificationClub("player", "create", team.id_club, team.name, result.id);
                            // ويُفتح للطلب مساره، فيصير للفريق خطٌّ يتتبّعه بدل
                            // شارة واحدة تقول حالته الآن وتمحو ما قبلها.
                            await openFlow({
                                request_type: "player_registration",
                                entity_type: "player",
                                entity_id: result.id,
                                id_club: team.id_club,
                                id_team: team.id,
                                stage: openingStage({ byClub }),
                                actor: byClub ? "club" : "team",
                                id_user: context?.user?.id || null,
                            });
                        }
                    } catch (notifyErr) {
                        console.error("createPlayer: notification failed", notifyErr);
                    }
                }

                return result;
            } catch (error) {
                console.error(error);
                return new ApolloError(error.message || "Internal server error", "INTERNAL_SERVER_ERROR");
            }
        },
        

        // لا شاشة تستعملها: الاستيراد من uploadPlayersSheet، وفيه طريق الطلبات ونطاق الفريق.
        createListPlayer: async (obj, { content }, context, info) => {
            assertRole(context, [SUPER_ADMIN], "استورد اللاعبين من «رفع ملف»");
            console.log("**** create list player");
            console.log("content", content);
            try {
                let allResults = [];
                let alreadyExistsCount = 0; // already-in-DB (by civil id / phone)
                let failedCount = 0;        // rows that couldn't be inserted

                const clean = (v) => (v === null || v === undefined ? "" : String(v).trim());

                for (let index = 0; index < content.length; index++) {
                    const element = content[index] || {};
                    const src = element.person || {};

                    // NOT-NULL person columns: coerce missing values to "" so
                    // incomplete rows (no phone / birth date) still import
                    // instead of aborting the whole batch.
                    const person = {
                        first_name:  clean(src.first_name),
                        second_name: clean(src.second_name),
                        third_name:  clean(src.third_name),
                        tribe:       clean(src.tribe),
                        phone:       clean(src.phone),
                        date_birth:  clean(src.date_birth),
                        card_number: clean(src.card_number) || null,
                        personal_picture: src.personal_picture || null,
                    };

                    // Need at least a name to create a person.
                    if (!person.first_name && !person.second_name) { failedCount++; continue; }

                    // Duplicate check: by civil id, and by phone ONLY when it is
                    // non-empty (otherwise every blank-phone row would match).
                    const orConds = [];
                    if (person.card_number) orConds.push({ card_number: person.card_number });
                    if (person.phone) orConds.push({ phone: person.phone });
                    if (orConds.length) {
                        const onePerson = await Person.findOne({ where: { [Op.or]: orConds } });
                        if (onePerson) { alreadyExistsCount++; continue; }
                    }

                    try {
                        const created = await Person.create(person);
                        const { person: _p, ...playerFields } = element;
                        if (!playerFields.type) playerFields.type = "internal";
                        const result = await Players.create({ ...playerFields, id_person: created.id });
                        allResults.push(result);
                    } catch (rowErr) {
                        logger?.error?.(`createListPlayer row failed: ${rowErr.message}`);
                        failedCount++;
                    }
                }

                // Return the created players as an array to match the schema
                // ([Player!]). Skipped/duplicate rows are not errors — the valid
                // players are saved and returned.
                logger?.info?.(`createListPlayer: created ${allResults.length}, duplicates ${alreadyExistsCount}, failed ${failedCount}, total ${content.length}`);
                return allResults;
            } catch (error) {
                console.log("error", error);
                throw new ApolloError(error.message, error.code || "INTERNAL_SERVER_ERROR");
            }
        }
        
        ,
        

        updatePlayer: async (obj, { id, idPerson: asked, content }, context, info) => {
            // صاحب السجلّ من السجلّ نفسه: idPerson في الطلب كان يفتح هاتف أي شخصٍ ورقمه المدني.
            const row = await Players.findByPk(id);
            await assertRecordScope(context, row);
            keepTeam(context, content, row);
            const idPerson = row ? row.id_person : asked;

            try {
                const tooLong = firstTooLong([Person, content.person], [Players, content]);
                if (tooLong) return tooLongError(tooLong);

                const nationalID = content.nationalID;
                const nationalIDBack = content.nationalIDBack;
                const parentApproval = content.parentApproval;
        
                // Check if card_number exists in content.person
                if (content?.person?.card_number) {
                    // Look up an existing Person with the same card_number
                    const existingPerson = await Person.findOne({
                        where: { card_number: content.person.card_number }
                    });
        
                    // If a different person has the same card_number, throw an error
                    if (existingPerson && existingPerson.id !== idPerson) {
                        throw new ApolloError("CARD_NUMBER_ALREADY_EXISTS", "CARD_NUMBER_ALREADY_EXISTS");
                    }
                }
        
                // Remove these fields from content as they will be handled separately
                if ("nationalID" in content) delete content.nationalID;
                if ("nationalIDBack" in content) delete content.nationalIDBack;
                if ("parentApproval" in content) delete content.parentApproval;
        
                // Update the person information if content.person exists
                let person = null;
                if (content.person) {
                    // personal_picture is uploaded via the dedicated addImagePlayer
                    // mutation, never via updatePlayer. If a stale form ever sends
                    // an empty/undefined value here, dropping it prevents the saved
                    // image from being silently nulled (e.g. after a transfer/loan
                    // when the receiving team edits the player).
                    const personPatch = personPatchDates({ ...content.person });
                    if (!personPatch.personal_picture) {
                        delete personPatch.personal_picture;
                    }
                    person = await Person.update(personPatch, { where: { id: idPerson } });
                }
                if (!content.type) {
                    content.type = "internal";
                }
                // Update the player information
                let result = await Players.update(content, { where: { id } });
        
                // Process file uploads for nationalID, nationalIDBack, and parentApproval
                const listType = ["JPEG", "JPG", "PNG"];
        
                if (nationalID) {
                    const { filename } = await nationalID;
                    const fileType = filename.split(".").pop().toUpperCase();
        
                    if (!listType.includes(fileType)) {
                        throw new ApolloError("National ID is not a valid image type");
                    }
        
                    const uniqName = await savePrivateUpload(nationalID, { allowed: [fileType] });
        
                    await Players.update({ nationalID: uniqName }, { where: { id } });
                }
        
                if (nationalIDBack) {
                    const { filename } = await nationalIDBack;
                    const fileType = filename.split(".").pop().toUpperCase();
        
                    if (!listType.includes(fileType)) {
                        throw new ApolloError("National ID Back is not a valid image type");
                    }
        
                    const uniqName = await savePrivateUpload(nationalIDBack, { allowed: [fileType] });
        
                    await Players.update({ nationalIDBack: uniqName }, { where: { id } });
                }
        
                if (parentApproval) {
                    const { filename } = await parentApproval;
                    const fileType = filename.split(".").pop().toUpperCase();
        
                    if (fileType !== "PDF") {
                        throw new ApolloError("The Parent Approval is not a PDF");
                    }
        
                    const uniqName = await savePrivateUpload(parentApproval, { allowed: [fileType] });
        
                    await Players.update({ parentApproval: uniqName }, { where: { id } });
                }
        
                return {
                    status: result[0] === 1 || (person && person[0] === 1)
                };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error("Error in updatePlayer:", error);
                throw new ApolloError(error.message || "An unexpected error occurred");
            }
        }
        ,
        changeStatusPlayer: async (obj, {id, status, note}, context, info) =>  {
            const player = await Players.findByPk(id)
            await assertRecordScope(context, player)
            assertStatusByCaller(context, status)

            try {
                const road = player ? await decideRegistration(player, { status, note }, context) : null
                if (road) {
                    if (road.ok && note) await Players.update({ note }, { where: { id } })
                    return { status: road.ok, message: road.message }
                }

                let result = await Players.update({status, note}, { where: { id } })

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                logger.error(`Players.changeStatusPlayer: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        changeStatusPlayersBulk: async (obj, {ids, status, note}, context, info) =>  {
            assertStatusByCaller(context, status)
            await assertRecordsScope(context, await Players.findAll({ where: { id: { [Op.in]: ids || [] } } }))

            try {
                if (!ids || ids.length === 0) {
                    return { success: 0, total: 0 }
                }

                const patch = note !== undefined && note !== null ? {status, note} : {status}

                // تسجيلٌ معلّق يقبله النادي أو يرفضه يمرّ بالطريق — واحداً واحداً،
                // لأن لكل لاعب مرحلته؛ وما سواه يُكتب دفعةً كما كان.
                const players = await Players.findAll({ where: { id: { [Op.in]: ids } } })
                const legacy = []
                let onRoad = 0
                let refused = 0
                const reasons = new Set()
                for (const player of players) {
                    const road = await decideRegistration(player, { status, note }, context)
                    if (!road) { legacy.push(player.id); continue }
                    if (road.ok) onRoad += 1
                    else { refused += 1; reasons.add(road.message) }
                }

                const [affected] = legacy.length
                    ? await Players.update(patch, { where: { id: { [Op.in]: legacy } } })
                    : [0]

                const parts = []
                if (onRoad && status === "accepted") {
                    parts.push(`قُبل ${onRoad} مبدئياً — طالِب بالرسوم أو اعفِ منها من مسار الطلبات`)
                }
                if (refused) parts.push(`تعذّر ${refused}: ${[...reasons].join("، ")}`)

                return {
                    success: affected + onRoad,
                    total: ids.length,
                    message: parts.length ? parts.join(" — ") : null,
                }
            } catch (error) {
                logger.error(`changeStatusPlayersBulk error: ${error.message}`)
                throw new ApolloError(error)
            }
        },

        deletePlayer: async (obj, {id}, context, info) =>  {
            const player = await Players.findByPk(id)
            await assertRecordScope(context, player)

            try {
                const result = await Players.destroy({
                    where: { id }
                })

                if (result === 1) {
                    await Person.destroy({
                        where: { id: player.id_person }
                    })
                }

                return {
                    status: result === 1
                }
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`Players.deletePlayer: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        addAttachmentPlayer: async (obj, {idPlayer, attachments}, context, info) =>  {
            // مرفقات اللاعب تُضاف بعد اعتماده أيضاً، كما في الشاشتين.
            if (idPlayer) await assertRecordScope(context, await Players.findByPk(idPlayer), { lock: false });

            try {
                if (!idPlayer) throw new ApolloError("معرف اللاعب مطلوب", "PLAYER_REQUIRED");

                const uploads = attachments || [];
                const allResult = [];

                // Await each file to disk BEFORE moving to the next: graphql-upload
                // needs the streams consumed in order, and we must not create the
                // DB row until the bytes are actually written.
                for (const upload of uploads) {
                    const storedName = await savePrivateUpload(upload);
                    const result = await AttachmentPerson.create({ id_player: idPlayer, content: storedName });
                    allResult.push(result);
                }

                return allResult;
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`addAttachmentPlayer failed: ${error?.message}`);
                throw new ApolloError(error?.message || "فشل إضافة المرفقات", "ATTACHMENT_UPLOAD_FAILED");
            }
        },

        deleteAttachmentPlayer: async (obj, {id}, context, info) =>  {
            const attachment = await AttachmentPerson.findByPk(id)
            await assertRecordScope(context, attachment?.id_player
                ? await Players.findByPk(attachment.id_player, { paranoid: false }) : null, { lock: false })

            try {
                const result = await AttachmentPerson.destroy({ where: { id } })

                if (result === 1 && attachment?.content) {
                    // File may already be missing on disk; the DB row is gone, that's the source of truth.
                    await removeFile(attachment.content).catch((err) =>
                        logger.warn(`deleteAttachmentPlayer: could not remove ${attachment.content}: ${err?.message}`))
                }

                return {
                    status: result === 1
                }
            } catch (error) {
                throw new ApolloError(error)
            }
        },

        // يُحوَّل اللاعب المعتمد أيضاً (الشاشة تعرضه له)، والسجلّ الجديد يبدأ «منتظراً».
        convertPlayerToTechnical: async (_, { idPlayer, classification, membership_date, membership_date_end }, context) => {
            await assertRecordScope(context, await Players.findByPk(idPlayer), { lock: false });
            console.log("==========================")
            console.log("idPlayer",idPlayer)
            console.log("classification",classification)
            console.log("membership_date",membership_date)
            console.log("membership_date_end",membership_date_end)
            try {
                // Find the player by ID
                const player = await Players.findByPk(idPlayer, {
                    include: [{ model: Person, as: "person" }, { model: Team, as: "team" }]
                });

                if (!player) {
                    throw new ApolloError("Player not found", "PLAYER_NOT_FOUND");
                }

             
                // Create new Technical Apparatus record
                const technical = await TechnicalApparatus.create({
                    id_person: player.id_person, // Link to the same person
                    id_team: player.id_team, // Link to the same team
                    classification,
                    membership_date,
                    membership_date_end,
                    occupation: player.job, // Automatically use the player's job
                    testimony_experience: "", 
                });

                // Remove player record (optional)
                await Players.destroy({ where: { id: idPlayer } });

                return technical;
            } catch (error) {
                console.error("Error converting player to technical:", error);
                throw new ApolloError("Failed to convert player to technical", "CONVERSION_FAILED");
            }
        },

        convertTechnicalToPlayer: async (_, { idTechnical, activity, player_center, class: playerClass }, context) => {
            await assertRecordScope(context, await TechnicalApparatus.findByPk(idTechnical), { lock: false });
            try {
          
                // Find the Technical Apparatus by ID
                const technical = await TechnicalApparatus.findByPk(idTechnical, {
                    include: [{ model: Person, as: "person" }, { model: Team, as: "team" }]
                });
        
                if (!technical) {
                    throw new ApolloError("Technical Apparatus not found", "TECHNICAL_NOT_FOUND");
                }
        
                // Create a new Player record
                const player = await Players.create({
                    id_person: technical.id_person, // Link to the same person
                    id_team: technical.id_team, // Link to the same team
                    activity,
                    player_center,
                    class: playerClass,
                    job: technical.occupation, // Automatically use the technical's job
                    status: "waiting"
                });
        
                // Remove the Technical Apparatus record
                await TechnicalApparatus.destroy({ where: { id: idTechnical } });
        
                // Return the newly created player
                return player;
            } catch (error) {
                console.error("Error converting technical to player:", error);
                throw new ApolloError("Failed to convert technical to player", "CONVERSION_FAILED");
            }
        },
        associatePlayer: async (_, { id_player, id_team }, context) => {
            // إلى فريقٍ من فرق النادي، أو إلى الفريق نفسه.
            await assertTeamScope(context, id_team, { team: true });

            try {
              if (!context?.isAuth || !context?.user) {
                  throw new ApolloError("يلزم تسجيل الدخول", "AUTH_REQUIRED");
              }
              // Only into a team of the caller's own club.
              await assertTeamInCallerClub(context, id_team);

              // Attaching is for a player who hangs on no team. Moving one who
              // already plays somewhere is a transfer, and going through here
              // would skip both clubs' approval.
              const player = await Players.findByPk(id_player);
              if (!player) throw new ApolloError("اللاعب غير موجود", "PLAYER_NOT_FOUND");
              if (player.id_team && player.id_team !== id_team) {
                  throw new ApolloError(
                      "هذا اللاعب منضم بالفعل إلى فريق — النقل يتم عبر طلب انتقال",
                      "PLAYER_ALREADY_ON_TEAM"
                  );
              }

              const result = await Players.update(
                { id_team },
                { where: { id: id_player } }
              );
          
              return {
                status: result[0] === 1
              };
            } catch (error) {
              if (error instanceof ApolloError) throw error;
              if (error?.code === "TEAM_NOT_IN_CLUB") throw new ApolloError(error.message, error.code);
              logger.error(`Players.associatePlayer: ${error?.message || error}`);
              throw new ApolloError("Failed to associate player to team");
            }
          },
          

    
    }
}