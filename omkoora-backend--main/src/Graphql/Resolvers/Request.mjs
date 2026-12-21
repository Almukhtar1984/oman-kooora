import { ApolloError, AuthenticationError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'
import { v4 as UUID } from 'uuid';

import logger from "../../Config/logger.mjs";

import {Request, Players, Team, Person, Attachment, Notification} from '../../Models/index.mjs';
import { savePrivateUpload } from "../../Helpers/privateFiles.mjs";
import { sendPushToPerson } from "../../Config/firebase.mjs";
import { cardKey, clientIp, lookupThrottle, tooManyAttempts } from "../../Helpers/authThrottle.mjs";
import { findPersonByCredentials } from "../../Helpers/personLookup.mjs";
import { SUPER_ADMIN, callerRole, forbid, mayManageTeam, sameId } from "../../Helpers/accessScope.mjs";

// طلب اللاعب وشكواه: يكتبهما صاحبهما — حسابٌ مرتبطٌ بشخص اللاعب — ويردّ عليهما فريقه
// وناديه. والردّ وحالة الطلب لمن يردّ: يُتجاهلان ممن كتبه.
const ANSWER_FIELDS = ["status", "admin_reply", "note"];
const requestRole = async (context, idPlayer) => {
    const player = idPlayer ? await Players.findByPk(idPlayer, { paranoid: false }) : null;
    if (callerRole(context) === SUPER_ADMIN || (player && await mayManageTeam(context, player.id_team, { team: true }))) return "answer";
    if (player && sameId(player.id_person, context?.user?.id_person)) return "own";
    forbid("هذا الطلب ليس لك ولا للاعبٍ في ناديك أو فريقك");
};
const mayReadRequest = async (context, idPlayer) => {
    try { await requestRole(context, idPlayer); return true; } catch { return false; }
};
const asOwner = (fields) => Object.fromEntries(Object.entries(fields).filter(([key]) => !ANSWER_FIELDS.includes(key)));


dotenv.config();


const {Op, col} = sequelize;

// Files a member may attach to a request/complaint.
const ATTACHMENT_TYPES = ["JPEG", "JPG", "PNG", "MP4", "PDF", "DOC", "DOCX", "XLS", "XLSX", "PPT", "PPTX", "CSV", "ZIP"];

// Short, human-friendly reference the member quotes when following up.
const makeReferenceNumber = () => `REQ-${UUID().replace(/-/g, "").slice(0, 8).toUpperCase()}`;

// Persist one uploaded file in the private folder and record it against the request.
const saveRequestAttachment = async (upload, idRequest) => {
    const { filename } = await upload;
    const ext = filename.split(".").pop().toUpperCase();

    if (ATTACHMENT_TYPES.indexOf(ext) === -1) {
        throw new ApolloError(`Unsupported attachment type: ${ext}`, "REQUEST_ATTACHMENT_TYPE");
    }

    const uniqName = await savePrivateUpload(upload, { allowed: ATTACHMENT_TYPES });
    await Attachment.create({ content: uniqName, id_request: idRequest });
};

// The person behind the request: a portal token (portalPerson) or a dashboard
// account linked to a person (user.id_person). Returns null for neither.
const requestPersonId = (context) =>
    context?.portalPerson?.id || context?.user?.id_person || null;

// The signed-in member, or an auth error. Requests are keyed to a player row,
// so callers also need that person's player ids.
const requirePortalRequestPerson = (context) => {
    const idPerson = requestPersonId(context);
    if (!idPerson) {
        throw new AuthenticationError("You must be signed in to the member portal");
    }
    return idPerson;
};

const playerIdsForPerson = async (idPerson) => {
    const players = await Players.findAll({ where: { id_person: idPerson } });
    return players.map((p) => p.id);
};

export const resolvers = {
    Query: {
        // يقرأ الطلب صاحبه ومن يردّ عليه — كما يكتبه ويعدّله (requestRole).
        request: async (obj, {id}, context, info) =>  {
            try {
                const row = await Request.findByPk(id)
                return row && await mayReadRequest(context, row.id_player) ? row : null
            } catch (error) {
                logger.error(`Request.request: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allRequests: async (obj, {idPlayer, type}, context, info) =>  {
            if (!idPlayer || !(await mayReadRequest(context, idPlayer))) return []
            try {
                return await Request.findAll({
                    where: {
                        id_player: idPlayer,
                        type
                    }
                })
            } catch (error) {
                logger.error(`Request.allRequests: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        
        allRequestsTeam: async (obj, {idTeam}, context, info) =>  {
            if (!idTeam || !(await mayManageTeam(context, idTeam, { team: true }))) return []   // team-scoped: no team → no rows (avoids the undefined-where crash)
            try {
                return await Request.findAll({
                    include: {
                        model: Players,
                        as: "player",
                        required: true,
                        right: true,
                        where: {
                            id_team: idTeam
                        }
                    }
                })
            } catch (error) {
                logger.error(`Request.allRequestsTeam: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        // The signed-in member's own requests. Reads the person from the portal
        // token (or a linked dashboard account) and returns every request filed
        // against any player row that person owns.
        portalRequests: async (obj, args, context, info) => {
            const idPerson = requirePortalRequestPerson(context);
            try {
                const playerIds = await playerIdsForPerson(idPerson);
                if (playerIds.length === 0) return [];

                return await Request.findAll({
                    where: { id_player: { [Op.in]: playerIds } },
                    order: [['createdAt', 'DESC']],
                });
            } catch (error) {
                logger.error(`portalRequests error: ${error.message || error}`);
                throw new ApolloError(error);
            }
        },

        // Same as portalRequests but with an optional type filter
        // ("request" | "complaint"); omit `type` to get both.
        portalMyRequests: async (obj, { type }, context, info) => {
            const idPerson = requirePortalRequestPerson(context);
            try {
                const playerIds = await playerIdsForPerson(idPerson);
                if (playerIds.length === 0) return [];

                const where = { id_player: { [Op.in]: playerIds } };
                if (type) where.type = type;

                return await Request.findAll({
                    where,
                    order: [['createdAt', 'DESC']],
                });
            } catch (error) {
                logger.error(`portalMyRequests error: ${error.message || error}`);
                throw new ApolloError(error);
            }
        },
        // بحث عام عن لاعب بالرقم المدني والهاتف (تطبيق الجوال). الاثنان مطلوبان ومطابقان
        // (بعد توحيد الأرقام كدخول البوّابة)، بعدد محاولات محدود، ويُرجع من اللاعب ما يعرّفه
        // فقط — لا صور البطاقة ولا موافقة ولي الأمر (2026-12-08).
        authexternal: async (obj, {CardNumber, phoneNumber}, context, info) =>  {
            if (!CardNumber || !phoneNumber || !String(CardNumber).trim() || !String(phoneNumber).trim()) {
                return new ApolloError("أدخل الرقم المدني ورقم الهاتف معاً", "LOOKUP_MISSING_FIELDS");
            }
            if (lookupThrottle.attempt({ ip: clientIp(context), id: cardKey(CardNumber) })) {
                return tooManyAttempts();
            }
            try {
                const person = await findPersonByCredentials(phoneNumber, CardNumber);
                if (!person || person === "AMBIGUOUS") {
                    return new ApolloError("Person not found", "PERSON_NOT_FOUND");
                }

                const player = await Players.findOne({ where: { id_person: person.id } });
                if (!player) {
                    return new ApolloError("Player not found", "PLAYER_NOT_FOUND");
                }

                return {
                    id: player.id,
                    activity: player.activity,
                    player_center: player.player_center,
                    number: player.number,
                    status: player.status,
                    class: player.class,
                    type: player.type,
                    id_person: player.id_person,
                    id_team: player.id_team,
                };
            } catch (error) {
                logger.error(`authexternal: ${error?.message || error}`);
                throw new ApolloError("تعذّر البحث");
            }
        }
    },

    Request: {
        player: async ({id_player}, {id}, context, info) =>  {
            try {
                return await Players.findByPk(id_player)
            } catch (error) {
                logger.error(`Request.player: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        attachments: async ({id}, args, context, info) => {
            if (!id) return [];
            try {
                return await Attachment.findAll({ where: { id_request: id } });
            } catch (error) {
                logger.error(`Request.attachments error: ${error.message || error}`);
                throw new ApolloError(error);
            }
        }
    },
    

    Mutation: {
        // A portal member files their own request/complaint. The person comes
        // from the token (never the client), is resolved to their player row,
        // and only member-settable fields are honoured — status/admin_reply stay
        // server-controlled.
        portalCreateRequest: async (obj, { content }, context, info) => {
            const idPerson = requirePortalRequestPerson(context);
            try {
                const playerIds = await playerIdsForPerson(idPerson);
                if (playerIds.length === 0) {
                    throw new ApolloError(
                        "لا يمكن إضافة طلب: حسابك غير مرتبط بسجل لاعب",
                        "PORTAL_NOT_A_PLAYER"
                    );
                }

                const { content: body, type, note, attachments } = content;

                const request = await Request.create({
                    content: body,
                    type,
                    note,
                    id_player: playerIds[0],
                    reference_number: makeReferenceNumber(),
                });

                if (attachments && attachments.length > 0) {
                    for (const upload of attachments) {
                        await saveRequestAttachment(upload, request.id);
                    }
                }

                return request;
            } catch (error) {
                logger.error(`portalCreateRequest error: ${error.message || error}`);
                throw new ApolloError(error);
            }
        },

        createRequest: async (obj, {content}, context, info) =>  {
            const side = await requestRole(context, content?.id_player);

            try {
                // `attachments` are files, not a column — keep them out of create().
                const { attachments, ...asked } = content;
                const fields = side === "own" ? asOwner(asked) : asked;

                const request = await Request.create({
                    ...fields,
                    reference_number: makeReferenceNumber(),
                });

                if (attachments && attachments.length > 0) {
                    for (const upload of attachments) {
                        await saveRequestAttachment(upload, request.id);
                    }
                }

                return request;
            } catch (error) {
                // logger.error(`Request.createRequest: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        updateRequest: async (obj, {id, content}, context, info) =>  {
            const side = await requestRole(context, (await Request.findByPk(id))?.id_player);
            if (content?.id_player) await requestRole(context, content.id_player);

            try {
                // `attachments` are files, not a column — pull them out.
                const { attachments, ...asked } = content;
                const fields = side === "own" ? asOwner(asked) : asked;

                // Writing a reply stamps the time it was sent.
                const isReply = fields.admin_reply !== undefined && fields.admin_reply !== null && String(fields.admin_reply).trim() !== "";
                if (isReply) {
                    fields.replied_at = new Date();
                }

                let result = await Request.update(fields, { where: { id } })

                if (attachments && attachments.length > 0) {
                    for (const upload of attachments) {
                        await saveRequestAttachment(upload, id);
                    }
                }

                // Notify the member (in-app feed + mobile push) that their
                // request/complaint was answered. Best-effort — never break the
                // reply itself if the player/person can't be resolved.
                if (isReply && result[0] === 1) {
                    try {
                        const request = await Request.findByPk(id);
                        const player = request?.id_player ? await Players.findByPk(request.id_player) : null;
                        if (player?.id_person) {
                            const body = "تم الرد على طلبك / شكواك";
                            await Notification.create({
                                body,
                                id_team: player.id_team || null,
                                id_person: player.id_person,
                            });
                            Promise.resolve(
                                sendPushToPerson(player.id_person, { title: "رد على طلبك", body, data: { category: "request_reply", id_request: id } })
                            ).catch(() => {});
                        }
                    } catch (notifyError) {
                        logger.error(`updateRequest notify error: ${notifyError?.message || notifyError}`);
                    }
                }

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                // logger.error(`Request.updateRequest: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deleteRequest: async (obj, {id}, context, info) =>  {
            await requestRole(context, (await Request.findByPk(id))?.id_player);

            try {
                const team = await Request.destroy({ where: { id } })

                return {
                    status: team === 1
                }
            } catch (error) {
                // logger.error(`Request.deleteRequest: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        // لا شاشة تستعملها: صاحب الحساب يشكو باسمه هو.
        createRequestExternal: async (obj, { content }, context, info) => {
            if (callerRole(context) !== SUPER_ADMIN && !sameId(content?.id_person, context?.user?.id_person)) {
                forbid("تُقدَّم الشكوى باسم صاحب الحساب");
            }

            try {
              // Step 1: Find the player by `id_person`
              const player = await Players.findOne({
                where: {
                  id_person: content.id_person,
                },
              });
      
              if (!player) {
                throw new ApolloError("يرجى منك اضافت الشكوى في المتصة المخصصة لحسابك , حسابك ليس حساب لاعب");
              }
      
              // Step 2: Set the player ID in the request content
              const requestData = {
                ...content,      // Copy other content fields
                id_player: player.id,  // Assign player.id to id_player
                reference_number: makeReferenceNumber(),
              };
      
              // Step 3: Create the request
              const newRequest = await Request.create(requestData);
      
              return newRequest;
            } catch (error) {
              // Log error (you can use logger.error here if needed)
              throw new ApolloError(error.message);
            }
          },
    }
}
