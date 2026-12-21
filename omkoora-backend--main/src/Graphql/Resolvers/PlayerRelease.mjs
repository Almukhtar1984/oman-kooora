import { ApolloError } from 'apollo-server-express';

import logger from "../../Config/logger.mjs";
import { savePrivateUpload } from "../../Helpers/privateFiles.mjs";
import { Club, Players, PlayerRelease, Team } from '../../Models/index.mjs';
import { callerClubId, callerTeamId, clubOfTeam } from "../../Helpers/clubScope.mjs";
import { SUPER_ADMIN, actingClubId, assertRecordScope, callerRole, mayManageTeam } from "../../Helpers/accessScope.mjs";
import {
    RELEASE_WAITING, RELEASE_ACCEPTED, canRequestRelease, releaseDecision,
} from "../../Helpers/playerRelease.mjs";
import { CreateNotificationClub, CreateNotificationTeam } from "../../Helpers/index.mjs";
import { openFlow, decideOnRoad } from "../../Helpers/requestFlowRunner.mjs";
import { openingStage } from "../../Helpers/requestFlow.mjs";

const SUPER_ADMIN_ROLE = "1";
const CLUB_ADMIN_ROLE = "2";

const LETTER_TYPES = ["JPEG", "JPG", "PNG", "PDF", "DOC", "DOCX"];

// Store the resignation letter and return the filename to keep on the row.
const storeLetter = async (upload) => {
    const { filename } = await upload;
    const parts = String(filename || "").split(".");
    const type = parts[parts.length - 1].toUpperCase();

    if (!LETTER_TYPES.includes(type)) {
        throw new ApolloError("صيغة خطاب الاستقالة غير مدعومة (PDF أو صورة أو Word)", "LETTER_TYPE_UNSUPPORTED");
    }

    return savePrivateUpload(upload, { allowed: LETTER_TYPES });
};

export const resolvers = {
    Query: {
        allPlayerReleases: async (obj, { idClub, idTeam, status }, context) => {
            try {
                const where = {};
                // A club sees its own requests whatever it asks for, a team its own
                // team's; nobody reads another club's resignations. Anyone else —
                // with no club and no team — used to get everybody's ({}).
                const role = callerRole(context);
                const mine = await actingClubId(context);
                const myTeam = await callerTeamId(context);
                if (mine) where.id_club = mine;
                else if (myTeam) where.id_team = myTeam;
                else if (role === SUPER_ADMIN) { if (idClub) where.id_club = idClub; }
                else return [];

                if (idTeam && !myTeam) where.id_team = idTeam;
                if (status) where.status = status;

                return await PlayerRelease.findAll({ where, order: [["createdAt", "DESC"]] });
            } catch (error) {
                logger.error(`PlayerRelease.allPlayerReleases: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        playerRelease: async (obj, { id }, context) => {
            try {
                const row = await PlayerRelease.findByPk(id);
                if (!row) return null;

                const mine = await callerClubId(context);
                if (mine && row.id_club !== mine) {
                    throw new ApolloError("هذا الطلب لا يخصّ ناديك", "FORBIDDEN_RELEASE");
                }
                // ومن لا نادي له: السوبر أدمن، أو الفريق في طلبه هو.
                if (!(await mayManageTeam(context, row.id_team, { team: true }))) return null;
                return row;
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`PlayerRelease.playerRelease: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },
    },

    Mutation: {
        createPlayerRelease: async (obj, { content }, context) => {
            // النادي للاعبي فرقه، والفريق للاعبيه — ويُطلب للاعبٍ معتمد أيضاً.
            const player = await Players.findByPk(content.id_player);
            await assertRecordScope(context, player, { lock: false }, "هذا اللاعب لا يتبع ناديك أو فريقك");

            try {

                // Only the club the player actually plays for may start this.
                const idClub = await clubOfTeam(player?.id_team);
                const mine = await callerClubId(context);
                if (player && mine && idClub && mine !== idClub) {
                    throw new ApolloError("هذا اللاعب لا يتبع ناديك", "FORBIDDEN_PLAYER");
                }
                // والفريق يطلب استقالة لاعبيه هو، لا لاعبي فريقٍ آخر في ناديه.
                const myTeam = await callerTeamId(context);
                if (player && myTeam && player.id_team !== myTeam) {
                    throw new ApolloError("هذا اللاعب ليس في فريقك", "FORBIDDEN_PLAYER");
                }

                const open = player
                    ? await PlayerRelease.findOne({
                        where: { id_player: player.id, status: RELEASE_WAITING },
                    })
                    : null;

                const verdict = canRequestRelease(player, open);
                if (!verdict.ok) throw new ApolloError(verdict.message, verdict.code);
                // «حتى بالنسبة للاستقالة من المشترط ترفق الاستقالة» (العميل، 2026-11-19):
                // طلب الفريق لا يصل إلى النادي بلا خطاب. والنادي حين يسجّلها بنفسه يملك قراره.
                if (myTeam && !content.letter) {
                    throw new ApolloError("أرفق خطاب الاستقالة — من شروط طلب الاستقالة", "LETTER_REQUIRED");
                }

                const letter = content.letter ? await storeLetter(content.letter) : null;

                const release = await PlayerRelease.create({
                    id_player: player.id,
                    id_team: player.id_team,
                    id_club: idClub,
                    reason: content.reason || null,
                    letter,
                    status: RELEASE_WAITING,
                    requested_at: new Date(),
                    id_requested_by: context?.user?.id || null,
                });

                // The club decides, so the club is the one told about it.
                if (idClub) {
                    void CreateNotificationClub("player", "create", idClub, "", player.id);
                }

                // والاستقالة طلبٌ كغيره: لها مسارها وخطّها. وإن فتحها النادي
                // بنفسه بدأت مقبولةً مبدئياً، ومرّت بالرسوم والاعتماد كغيرها.
                const byClub = context?.user?.role === CLUB_ADMIN_ROLE;
                await openFlow({
                    request_type: "player_release",
                    entity_type: "player_release",
                    entity_id: release.id,
                    id_club: idClub,
                    id_team: player.id_team,
                    stage: openingStage({ byClub }),
                    actor: byClub ? "club" : "team",
                    id_user: context?.user?.id || null,
                });

                return release;
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`PlayerRelease.createPlayerRelease: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        decidePlayerRelease: async (obj, { id, status, note }, context) => {
            try {
                const release = await PlayerRelease.findByPk(id);
                if (!release) throw new ApolloError("الطلب غير موجود", "RELEASE_NOT_FOUND");

                // The owner's rule: the player's own club decides, alone.
                const role = context?.user?.role;
                const mine = await callerClubId(context);
                const isOwningClub = role === CLUB_ADMIN_ROLE && mine && mine === release.id_club;
                if (!isOwningClub && role !== SUPER_ADMIN_ROLE) {
                    throw new ApolloError(
                        "اعتماد إخلاء الطرف من صلاحية النادي صاحب اللاعب",
                        "FORBIDDEN_RELEASE_DECISION"
                    );
                }

                const decision = releaseDecision(release.status, status);
                if (!decision.valid) {
                    throw new ApolloError(
                        release.status === RELEASE_WAITING
                            ? "قرار غير مفهوم — اعتماد أو رفض"
                            : "هذا الطلب تمّ البتّ فيه مسبقاً",
                        "RELEASE_DECISION_INVALID"
                    );
                }

                // على الطريق نفسه: «اعتماد» هنا هو خطوة النادي التالية (قبول
                // مبدئي، أو اعتماد نهائي بعد السداد) — وإخلاء الطرف يقع عند
                // الاعتماد النهائي وحده (requestOutcomes.mjs).
                const road = await decideOnRoad({
                    entity_type: "player_release",
                    entity_id: release.id,
                    decision: status,
                    reason: note || null,
                    id_user: context?.user?.id || null,
                    open: { request_type: "player_release", id_club: release.id_club, id_team: release.id_team },
                });
                if (road) {
                    if (!road.ok) throw new ApolloError(road.message, road.code);
                    return { status: true, message: road.message };
                }

                // رفضُ طلبٍ قُدّم قبل أن يوجد الخط: يُكتب كما كان.
                await release.update({
                    status: decision.status,
                    note: note || null,
                    decided_at: new Date(),
                    id_decided_by: context?.user?.id || null,
                });

                if (decision.frees) {
                    // The whole point: he leaves the team and becomes registrable
                    // elsewhere. His record, and this one, keep where he came from.
                    await Players.update({ id_team: null }, { where: { id: release.id_player } });
                }

                if (release.id_team) {
                    void CreateNotificationTeam("player", decision.frees ? "accepted" : "rejected",
                        release.id_team, release.id_player, "player");
                }

                return { status: true };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`PlayerRelease.decidePlayerRelease: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },
    },

    PlayerRelease: {
        player: async ({ id_player }) => (id_player ? await Players.findByPk(id_player) : null),
        team: async ({ id_team }) => (id_team ? await Team.findByPk(id_team) : null),
        club: async ({ id_club }) => (id_club ? await Club.findByPk(id_club) : null),
    },
};
