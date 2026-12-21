import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import DataLoader from "dataloader";
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";
import DB from "../../Config/DBContact.mjs";

import {
    Club, ClubManagement, Members, Team, Message, MessageReceipt, Attachment, Comment, Permission, User,
} from '../../Models/index.mjs';
import { savePrivateUpload } from "../../Helpers/privateFiles.mjs";
import { callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import { CreateDirectNotification } from "../../Helpers/index.mjs";
import { notifyNewMessage } from "../../Helpers/Notification/NotificationMessage.mjs";
import { applySignOnSend, prepareSignOnSend } from "./Signature.mjs";
import { linkableDecision } from "./MeetingDecision.mjs";
import {
    attachmentProblem, commentNotice, commentProblem, commentRecipient, extensionOf,
} from "../../Helpers/messageComments.mjs";
import {
    archiveProblem, canSeeMessage, composeProblem, deleteProblem, draftProblem, effectiveStatus,
    formatTransactionNumber, hasMessagePermission, isMessageReceiver, parseDraftReceivers, receiptKeyFor,
    replyTarget, resolveReceivers, sendableProblem, serializeDraftReceivers, statusProblem, transactionYear,
} from "../../Helpers/messageTransactions.mjs";
import { CLUB, SUPER_ADMIN, callerRole, forbid, sameId } from "../../Helpers/accessScope.mjs";

/** يحفظ مستنداً مرفوعاً ويعيد اسمه — بعد التحقق من نوعه. */
const saveDocument = async (upload) => {
    const { filename } = await upload;
    const problem = attachmentProblem(filename);
    if (problem) throw new ApolloError(problem, "INVALID_ATTACHMENT");
    return savePrivateUpload(upload);
};


dotenv.config();


const {Op, col} = sequelize;

// ───────────────────────── نظام المراسلات (العميل، 2026-12-08) ─────────────────────────

const refuse = (problem) => new ApolloError(problem.message, problem.code);

// رئيس الفريق ومدير النادي يملكان كل الصلاحيات — كما تقرّر اللوحتان.
const CLUB_HEAD_ROLE = "1";
const TEAM_HEAD = "رئيس";

/**
 * المستدعي كما تحتاجه قرارات المراسلات: نوعه، وناديه وفريقه، وصلاحيات صندوقيه.
 * يُقرأ مرةً في الطلب.
 */
const messageCaller = (context) => {
    if (!context) return Promise.resolve({ kind: null });
    if (!context.__messageCaller) {
        context.__messageCaller = (async () => {
            const user = context.user;
            if (!context.isAuth || !user) return { kind: null };
            const role = String(user.role);
            if (role === "1") return { kind: "admin", idUser: user.id };
            if (role !== "2" && role !== "3") return { kind: null };

            const permission = await Permission.findOne({ where: { id_user: user.id }, attributes: ["inbox", "outbox"], raw: true });
            if (role === "2") {
                const mgmt = await ClubManagement.findOne({ where: { id_person: user.id_person }, attributes: ["id_club", "role"] });
                return {
                    kind: "club", idUser: user.id, idClub: mgmt?.id_club || null,
                    isHead: String(mgmt?.role ?? "") === CLUB_HEAD_ROLE, permission,
                };
            }
            const member = await Members.findOne({ where: { id_person: user.id_person }, attributes: ["id_team", "classification"] });
            const team = member?.id_team ? await Team.findByPk(member.id_team, { attributes: ["id", "id_club"] }) : null;
            return {
                kind: "team", idUser: user.id, idTeam: team?.id || null, idClub: team?.id_club || null,
                isHead: member?.classification === TEAM_HEAD, permission,
            };
        })();
    }
    return context.__messageCaller;
};

/** نادي فريق — رسالة الفريق بلا فريقٍ مستقبِل تصل ناديه. */
const clubOfTeamId = async (context, idTeam) => {
    if (!idTeam) return null;
    const team = context?.loaders?.team
        ? await context.loaders.team.load(idTeam)
        : await Team.findByPk(idTeam, { attributes: ["id", "id_club"] });
    return team?.id_club || null;
};

const audienceOf = async (context, message) => ({
    senderTeamClub: message?.id_team_sender ? await clubOfTeamId(context, message.id_team_sender) : null,
});

const clubTeamIdsOf = async (idClub) => idClub
    ? (await Team.findAll({ where: { id_club: idClub }, attributes: ["id"] })).map((team) => String(team.id))
    : [];

// إيصالات المستقبِلين، مجمّعةً في الطلب: قائمة الوارد كلها باستعلام واحد.
const receiptKey = (idMessage, key) => `${idMessage}|${key.type}|${key.id}`;
const receiptLoader = (context) => {
    if (!context.__messageReceipts) {
        context.__messageReceipts = new DataLoader(async (keys) => {
            const ids = [...new Set(keys.map((key) => key.split("|")[0]))];
            const rows = await MessageReceipt.findAll({ where: { id_message: { [Op.in]: ids } }, raw: true });
            const byKey = new Map(rows.map((row) => [`${row.id_message}|${row.receiver_type}|${row.receiver_id}`, row]));
            return keys.map((key) => byKey.get(key) || null);
        });
    }
    return context.__messageReceipts;
};

const receiptFor = async (context, message) => {
    const caller = await messageCaller(context);
    const key = receiptKeyFor(message, caller, await audienceOf(context, message));
    return key ? receiptLoader(context).load(receiptKey(message.id, key)) : null;
};

/** يكتب إيصال المستقبِل أو يحدّثه. */
const writeReceipt = async (context, message, key, changes) => {
    const [receipt] = await MessageReceipt.findOrCreate({
        where: { id_message: message.id, receiver_type: key.type, receiver_id: key.id },
        defaults: { status: "pending", ...changes },
    });
    await receipt.update(changes);
    receiptLoader(context).clear(receiptKey(message.id, key));
    return receipt;
};

const userLoader = (context) => {
    if (!context.__messageUsers) {
        context.__messageUsers = new DataLoader(async (ids) => {
            const rows = await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ["id", "id_person"] });
            const byId = new Map(rows.map((row) => [String(row.id), row]));
            return ids.map((id) => byId.get(String(id)) || null);
        });
    }
    return context.__messageUsers;
};

/**
 * رقم معاملة جديد، بلا تكرار ولو أُرسلت رسالتان في اللحظة نفسها.
 *
 * عبارةٌ واحدة تزيد عدّاد السنة وتحفظ الرقم في LAST_INSERT_ID — والقفل على سطر
 * السنة يبقى حتى تنتهي معاملة قاعدة البيانات التي تكتب الرسائل، فلا يأخذ إرسالٌ
 * آخر الرقم نفسه، والإرسال الذي يفشل يُرجع العدّاد (لا رقم ضائع).
 * LAST_INSERT_ID يُقرأ على الاتصال نفسه: المعاملة تثبّت الاتصال.
 */
const allocateTransactionNumber = async (transaction) => {
    const year = transactionYear();
    await DB.query(
        "INSERT INTO message_counters (year, last_number) VALUES (?, LAST_INSERT_ID(1)) " +
        "ON DUPLICATE KEY UPDATE last_number = LAST_INSERT_ID(last_number + 1)",
        { replacements: [year], transaction },
    );
    const [row] = await DB.query("SELECT LAST_INSERT_ID() AS serial", { type: sequelize.QueryTypes.SELECT, transaction });
    return formatTransactionNumber(year, Number(row?.serial));
};

/** الرد يحمل رقم معاملته؛ وما سبق النظام يأخذ رقماً جديداً يُكتب عليه وعلى الرد معاً. */
const referenceFor = async (parent, transaction) => {
    if (parent?.reference) return parent.reference;
    const reference = await allocateTransactionNumber(transaction);
    if (parent) await Message.update({ reference }, { where: { id: parent.id }, transaction });
    return reference;
};

const ATTACHMENT_LABEL_MAX = 100;

/** المرفقات المرفوعة، مفحوصةً كلها قبل أن يُكتب شيء — فلا رسالة نصف محفوظة. */
const readUploads = async (uploads) => {
    const files = await Promise.all(((await uploads) || []).map(async (upload) => await upload));
    for (const file of files) {
        const problem = attachmentProblem(file?.filename);
        if (problem) throw new ApolloError(problem, "INVALID_ATTACHMENT");
    }
    return files;
};

const LOGO_TYPES = ["JPEG", "JPG", "PNG"];
const readLogo = async (upload) => {
    const logo = await upload;
    if (!logo) return null;
    if (!LOGO_TYPES.includes(extensionOf(logo.filename))) throw new ApolloError("الشعار صورة PNG أو JPG", "INVALID_ATTACHMENT");
    return logo;
};

const writeUpload = async (file) => {
    const name = await savePrivateUpload(file);
    return { name, label: String(file.filename || "").slice(0, ATTACHMENT_LABEL_MAX) || null };
};

/** يكتب الملفات مرةً ويربطها بكل صفوف الإرسال. */
const attachFiles = async (rows, files, logo) => {
    const ids = rows.map((row) => row.id);
    if (logo) {
        const { name } = await writeUpload(logo);
        await Message.update({ logo: name }, { where: { id: ids } });
    }
    for (const file of files) {
        const { name, label } = await writeUpload(file);
        await Attachment.bulkCreate(ids.map((id_message) => ({ content: name, label, id_message })));
    }
};

/** المُرسِل كما يُعرف من حسابه، لا مما ترسله الواجهة. */
const senderOf = (caller) => caller.kind === "club"
    ? { id_club_sender: String(caller.idClub), id_team_sender: null }
    : { id_club_sender: null, id_team_sender: String(caller.idTeam) };

/** صندوق النادي لحساب النادي: ناديه وحده، أياً كان المعرّف المرسَل. */
const scopedClub = async (context, idClub) => {
    const caller = await messageCaller(context);
    if (caller.kind === "club") return caller.idClub;
    if (caller.kind === "admin") return idClub || null;
    return null;
};

const scopedTeam = async (context, idTeam) => {
    const caller = await messageCaller(context);
    if (caller.kind === "team") return caller.idTeam;
    if (caller.kind === "admin") return idTeam || null;
    return null;
};

const personName = (person) =>
    [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
        .map((part) => String(part ?? "").trim()).filter(Boolean).join(" ") || null;

const rethrow = (where, error, fallback) => {
    if (error instanceof ApolloError) throw error;
    logger.error(`Message.${where}: ${error?.message || error}`);
    throw new ApolloError(fallback || error?.message || "حدث خطأ");
};

const assertCommentAuthor = async (context, id) => {
    if (callerRole(context) === SUPER_ADMIN) return
    const comment = await Comment.findByPk(id)
    const mine = comment && (
        (comment.id_team && sameId(comment.id_team, await callerTeamId(context)))
        || (comment.id_club && callerRole(context) === CLUB && sameId(comment.id_club, await callerClubId(context))))
    if (!mine) forbid("هذا التعليق ليس لك")
}

export const resolvers = {
    Query: {
        message: async (obj, {id}, context, info) =>  {
            try {
                const message = await Message.findByPk(id)
                if (!message) return null
                // يراها مُرسِلها ومستقبِلها — والمسودة مُرسِلها وحده.
                const caller = await messageCaller(context)
                return canSeeMessage(message, caller, await audienceOf(context, message)) ? message : null
            } catch (error) {
                logger.error(`Message.message: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allMessage: async (obj, {idClub}, context, info) =>  {
            try {
                return await Message.findAll({
                    where: {
                        id_club: idClub
                    }
                })
            } catch (error) {
                logger.error(`Message.allMessage: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // صادر النادي، ومسوداته معه — تظهر تحت «مسودات».
        allMessageClubSender: async (obj, args, context, info) =>  {
            try {
                const idClub = await scopedClub(context, args.idClub)
                if (!idClub) return []
                return await Message.findAll({
                    where: {
                        id_club_sender: idClub
                    }
                })
            } catch (error) {
                logger.error(`Message.allMessageClubSender: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        allMessageClubReceiver: async (obj, args, context, info) =>  {
            try {
                const idClub = await scopedClub(context, args.idClub)
                if (!idClub) return []
                return await Message.findAll({
                    where: {
                        [Op.and]: [
                            {"$team.id_club$": idClub},
                            {id_team_receiver: null},
                            // مسودة الفريق لا تصل النادي.
                            {is_draft: false}
                        ]
                    },
                    include: {
                        model: Team,
                        as: "team",
                        right: true,
                        required: true,
                        on: {
                            id: {[Op.eq]: col("id_team_sender")}
                        }
                    }
                })
            } catch (error) {
                logger.error(`Message.allMessageClubReceiver: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allMessageTeamSender: async (obj, args, context, info) =>  {
            const idTeam = await scopedTeam(context, args.idTeam)
            if (!idTeam) return []   // team-scoped: no team → no rows (avoids the undefined-where crash)
            try {
                return await Message.findAll({
                    where: {
                        id_team_sender: idTeam
                    }
                })
            } catch (error) {
                logger.error(`Message.allMessageTeamSender: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        allMessageTeamReceiver: async (obj, args, context, info) =>  {
            const idTeam = await scopedTeam(context, args.idTeam)
            if (!idTeam) return []   // team-scoped: no team → no rows (avoids the undefined-where crash)
            try {
                const message = await Message.findAll({
                    where: {
                        [Op.and]: [
                            {is_draft: false},
                            {[Op.or]: [
                                {[Op.and]: [
                                    {"$club->team.id$": idTeam},
                                    {id_team_receiver: idTeam}
                                ]},
                                {[Op.and]: [
                                    {"$club->team.id$": idTeam},
                                    {id_team_receiver: null}
                                ]}
                            ]},
                        ]
                    },
                    include: {
                        model: Club,
                        as: "club",
                        right: true,
                        required: true,
                        on: {
                            id: {[Op.eq]: col("id_club_sender")}
                        },
                        include: {
                            model: Team,
                            as: "team",
                            right: true,
                            required: true
                        }
                    }
                })

                // وما أرسله إليه فريقٌ آخر. لوحة الفريق تعرض فرق ناديه للاختيار، لكن
                // الاستعلام أعلاه لا يرى إلا ما أرسله النادي — فكانت رسالة الفريق إلى
                // الفريق تُكتب ولا تصل إلى أي صندوق.
                const fromTeams = await Message.findAll({
                    where: {
                        id_team_receiver: idTeam,
                        id_team_sender: {[Op.ne]: null},
                        is_draft: false
                    }
                })

                const seen = new Set(message.map((item) => item.id))
                return [...message, ...fromTeams.filter((item) => !seen.has(item.id))]
                    .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
            } catch (error) {
                logger.error(`Message.allMessageTeamReceiver: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    },

    Message: {
        club_sender: async ({id_club_sender}, {id}, context, info) =>  {
            try {
                return await Club.findByPk(id_club_sender)
            } catch (error) {
                logger.error(`Message.club_sender: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        // ورسالة الفريق بلا فريقٍ مستقبِل تصل ناديه: هو مستقبِلها، يُعرض ويُبحث باسمه.
        club_receiver: async ({id_club_receiver, id_team_receiver, id_team_sender, id_club_sender}, {id}, context, info) =>  {
            try {
                if (id_club_receiver) return await Club.findByPk(id_club_receiver)
                if (!id_team_receiver && !id_club_sender && id_team_sender) {
                    const idClub = await clubOfTeamId(context, id_team_sender)
                    return idClub ? await Club.findByPk(idClub) : null
                }
                return null
            } catch (error) {
                logger.error(`Message.club_receiver: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        team_sender: async ({id_team_sender}, {id}, context, info) =>  {
            try {
                return await Team.findByPk(id_team_sender)
            } catch (error) {
                logger.error(`Message.team_sender: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        team_receiver: async ({id_team_receiver}, {id}, context, info) =>  {
            try {
                return await Team.findByPk(id_team_receiver)
            } catch (error) {
                logger.error(`Message.team_receiver: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        attachment: async ({id}, {}, context, info) =>  {
            try {
                return await Attachment.findAll({
                    where: {
                        id_message: id
                    }
                })
            } catch (error) {
                logger.error(`Message.attachment: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        comment: async ({id}, {}, context, info) =>  {
            try {
                return await Comment.findAll({
                    where: {
                        id_message: id
                    }
                })
            } catch (error) {
                logger.error(`Message.comment: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // ── نظام المراسلات (العميل، 2026-12-08) ──
        is_draft: (message) => Boolean(message.is_draft),
        sender_archived: (message) => Boolean(message.sender_archived_at),
        draft_receivers: (message) => (message.is_draft ? parseDraftReceivers(message.draft_receivers) : []),
        status: async (message, args, context) => {
            try {
                return effectiveStatus(message, await receiptFor(context, message))
            } catch (error) {
                logger.error(`Message.status: ${error?.message || error}`)
                return null
            }
        },
        read_at: async (message, args, context) => {
            try {
                return (await receiptFor(context, message))?.read_at || null
            } catch (error) {
                logger.error(`Message.read_at: ${error?.message || error}`)
                return null
            }
        },
        sender_name: async ({id_user_sender}, args, context) => {
            if (!id_user_sender) return null
            try {
                const user = await userLoader(context).load(id_user_sender)
                if (!user?.id_person) return null
                return personName(await context.loaders.person.load(user.id_person))
            } catch (error) {
                logger.error(`Message.sender_name: ${error?.message || error}`)
                return null
            }
        },
        // المعاملة كلها: الأصل ورُدوده مما يراه المستدعي — فريقٌ لا يرى ردّ فريقٍ آخر
        // على التعميم نفسه.
        thread: async (message, args, context) => {
            try {
                if (!message.reference) return [message]
                const rows = await Message.findAll({
                    where: { reference: message.reference, is_draft: false },
                    order: [["createdAt", "ASC"]],
                })
                const caller = await messageCaller(context)
                const visible = []
                for (const row of rows) {
                    if (canSeeMessage(row, caller, await audienceOf(context, row))) visible.push(row)
                }
                return visible
            } catch (error) {
                logger.error(`Message.thread: ${error?.message || error}`)
                return [message]
            }
        },
    },
    Comment: {
        // مستندات التعليق — «أريد أرفق مستندات في التعليق».
        attachment: async ({id}) => {
            try {
                return await Attachment.findAll({ where: { id_comment: id } })
            } catch (error) {
                logger.error(`Comment.attachment: ${error?.message || error}`)
                return []
            }
        },
        team: async ({id_team}, {id}, context, info) =>  {
            try {
                return await Team.findByPk(id_team)
            } catch (error) {
                logger.error(`Message.team: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        club: async ({id_club}, {id}, context, info) =>  {
            try {
                return await Club.findByPk(id_club)
            } catch (error) {
                logger.error(`Message.club: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    },


    Mutation: {
        // الإرسال، و«حفظ كمسودة»، والرد — من حساب نادٍ أو فريق بصلاحية الإضافة.
        createMessage: async (obj, {content, sign}, context, info) =>  {
            try {
                const caller = await messageCaller(context)
                const refused = composeProblem(caller)
                if (refused) throw refuse(refused)

                const draft = Boolean(content.is_draft)
                const invalid = sendableProblem(content, { draft })
                if (invalid) throw refuse(invalid)
                if (draft && sign) {
                    throw new ApolloError("المسودة لا تُوقَّع — الختم والتوقيع عند إرسالها", "MESSAGE_DRAFT")
                }

                // الرد يذهب إلى مُرسِل الرسالة الأصلية، ويحمل رقم معاملتها.
                let parent = null
                let sender = senderOf(caller)
                let receivers
                if (content.id_parent_message) {
                    parent = await Message.findByPk(content.id_parent_message)
                    const reply = replyTarget(parent, caller, await audienceOf(context, parent))
                    if (reply.problem) throw refuse(reply.problem)
                    const { id_team_receiver, ...from } = reply.target
                    sender = from
                    receivers = [id_team_receiver]
                } else {
                    // بلا فريقٍ مستقبِل تصل رسالة النادي إلى جميع فرقه، ورسالة الفريق إلى
                    // ناديه. وحين يختار النادي عدة فرق — «تحدد فريق… لو جيت تختار فريق آخر
                    // يلتغي» (العميل) — تُكتب لكل فريقٍ رسالته في صندوقه، ولا يُقبل منها إلا
                    // فريقٌ من فرق النادي المُرسِل.
                    const resolved = resolveReceivers(caller, {
                        picked: content.id_teams_receiver,
                        single: content.id_team_receiver || null,
                    }, { clubTeamIds: await clubTeamIdsOf(caller.idClub) })
                    if (resolved.problem) throw refuse(resolved.problem)
                    receivers = resolved.receivers
                }

                // معاملةٌ من قرار اجتماع: لمن يدير قراراته، والقرار نافذ.
                const decision = await linkableDecision(context, content.id_meeting_decision)

                // يُفحص كل ملف قبل أن يُكتب شيء — ورمز التوقيع كذلك.
                const [files, logo] = await Promise.all([readUploads(content.attachment), readLogo(content.logo)])
                const signer = sign ? await prepareSignOnSend(context, sign) : null

                const base = {
                    subject:            String(content.subject).trim(),
                    content:            content.content || "",
                    priority:           content.priority || null,
                    ...sender,
                    id_user_sender:     caller.idUser || null,
                    id_parent_message:  parent?.id || null,
                    id_meeting_decision: decision?.id || null,
                }

                let rows
                if (draft) {
                    // المسودة صفٌّ واحد لا رقم له، يحفظ اختيار المستقبِلين حتى تُرسل.
                    rows = [await Message.create({
                        ...base,
                        is_draft:          true,
                        id_team_receiver:  receivers.length === 1 ? receivers[0] : null,
                        draft_receivers:   receivers.length > 1 ? serializeDraftReceivers(receivers) : null,
                    })]
                } else {
                    // رقمٌ واحد للإرسال الواحد: صفوف الفرق كلها تحمله.
                    rows = await DB.transaction(async (transaction) => {
                        const reference = await referenceFor(parent, transaction)
                        const created = []
                        for (const id_team_receiver of receivers) {
                            created.push(await Message.create({ ...base, reference, id_team_receiver }, { transaction }))
                        }
                        if (signer) await applySignOnSend(context, signer, created, transaction)
                        return created
                    })
                }

                // الشعار والمرفقات تُرفع مرةً واحدة وتُربط بكل الرسائل.
                await attachFiles(rows, files, logo)
                if (!draft) void notifyNewMessage(rows, { reply: Boolean(parent) })

                return rows[0]
            } catch (error) {
                // Keep our own refusals (and their codes) readable by the client.
                rethrow("createMessage", error)
            }
        },

        // تعديل المسودة وحدها، من مُرسِلها — المرسلة لا تُعدَّل.
        updateMessage: async (obj, {id, content}, context, info) =>  {
            try {
                const message = await Message.findByPk(id)
                const caller = await messageCaller(context)
                const refused = draftProblem(message, caller)
                if (refused) throw refuse(refused)
                const invalid = sendableProblem(content, { draft: true })
                if (invalid) throw refuse(invalid)

                // مستقبِل الرد ثابت: مُرسِل الرسالة الأصلية.
                let receiverFields = {}
                if (!message.id_parent_message) {
                    const resolved = resolveReceivers(caller, {
                        picked: content.id_teams_receiver,
                        single: content.id_team_receiver || null,
                    }, { clubTeamIds: await clubTeamIdsOf(caller.idClub) })
                    if (resolved.problem) throw refuse(resolved.problem)
                    const receivers = resolved.receivers
                    receiverFields = {
                        id_team_receiver:  receivers.length === 1 ? receivers[0] : null,
                        draft_receivers:   receivers.length > 1 ? serializeDraftReceivers(receivers) : null,
                    }
                }

                const [files, logo] = await Promise.all([readUploads(content.attachment), readLogo(content.logo)])

                const result = await Message.update({
                    subject:            String(content.subject).trim(),
                    content:            content.content || "",
                    priority:           content.priority || null,
                    ...receiverFields,
                }, { where: { id } })

                const removed = (content.remove_attachments || []).filter(Boolean)
                if (removed.length) {
                    await Attachment.destroy({ where: { id: { [Op.in]: removed }, id_message: id } })
                }
                await attachFiles([message], files, logo)

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                rethrow("updateMessage", error)
            }
        },

        // يحذفها مُرسِلها: المسودة بصلاحية الإضافة، والمرسلة بصلاحية الحذف.
        deleteMessage: async (obj, {id}, context, info) =>  {
            try {
                const message = await Message.findByPk(id)
                const caller = await messageCaller(context)
                const refused = deleteProblem(message, caller)
                if (refused) throw refuse(refused)

                const deleted = await Message.destroy({ where: { id } })

                return {
                    status: deleted === 1
                }
            } catch (error) {
                rethrow("deleteMessage", error)
            }
        },

        // المسودة تُرسل: رقم المعاملة، وصفٌّ لكل مستقبِل بمرفقاتها، وإشعارهم.
        sendMessage: async (obj, {id, sign}, context) => {
            try {
                const draft = await Message.findByPk(id)
                const caller = await messageCaller(context)
                const refused = draftProblem(draft, caller)
                if (refused) throw refuse(refused)
                const invalid = sendableProblem(draft)
                if (invalid) throw refuse(invalid)

                let parent = null
                let sender = senderOf(caller)
                let receivers
                if (draft.id_parent_message) {
                    parent = await Message.findByPk(draft.id_parent_message)
                    const reply = replyTarget(parent, caller, await audienceOf(context, parent))
                    if (reply.problem) throw refuse(reply.problem)
                    const { id_team_receiver, ...from } = reply.target
                    sender = from
                    receivers = [id_team_receiver]
                } else {
                    const resolved = resolveReceivers(caller, {
                        picked: parseDraftReceivers(draft.draft_receivers),
                        single: draft.id_team_receiver || null,
                    }, { clubTeamIds: await clubTeamIdsOf(caller.idClub) })
                    if (resolved.problem) throw refuse(resolved.problem)
                    receivers = resolved.receivers
                }

                const signer = sign ? await prepareSignOnSend(context, sign) : null

                // صفوفٌ جديدة بتاريخ الإرسال، والمسودة تُزال بعد أن تنتقل مرفقاتها إليها.
                const rows = await DB.transaction(async (transaction) => {
                    const reference = await referenceFor(parent, transaction)
                    const created = []
                    for (const id_team_receiver of receivers) {
                        created.push(await Message.create({
                            subject:            draft.subject,
                            content:            draft.content || "",
                            priority:           draft.priority,
                            logo:               draft.logo,
                            ...sender,
                            id_user_sender:     caller.idUser || draft.id_user_sender || null,
                            id_parent_message:  draft.id_parent_message || null,
                            id_meeting_decision: draft.id_meeting_decision || null,
                            reference,
                            id_team_receiver,
                        }, { transaction }))
                    }

                    const files = await Attachment.findAll({ where: { id_message: draft.id }, transaction })
                    if (files.length) {
                        await Attachment.update({ id_message: created[0].id }, { where: { id_message: draft.id }, transaction })
                        if (created.length > 1) {
                            await Attachment.bulkCreate(created.slice(1).flatMap((row) => files.map((file) => ({
                                content: file.content, label: file.label, id_message: row.id,
                            }))), { transaction })
                        }
                    }
                    await Message.destroy({ where: { id: draft.id }, force: true, transaction })
                    if (signer) await applySignOnSend(context, signer, created, transaction)
                    return created
                })

                void notifyNewMessage(rows, { reply: Boolean(parent) })
                return rows[0]
            } catch (error) {
                rethrow("sendMessage", error, "تعذّر إرسال المسودة")
            }
        },

        // المستقبِل يغيّر حالة المعاملة عنده — وتغييرها قراءةٌ لها.
        setMessageStatus: async (obj, {id, status}, context) => {
            try {
                const message = await Message.findByPk(id)
                const caller = await messageCaller(context)
                const audience = await audienceOf(context, message)
                const refused = statusProblem(message, caller, status, audience)
                if (refused) throw refuse(refused)

                const key = receiptKeyFor(message, caller, audience)
                const existing = await receiptLoader(context).load(receiptKey(message.id, key))
                await writeReceipt(context, message, key, {
                    status,
                    read_at: existing?.read_at || new Date(),
                    id_user: caller.idUser || null,
                })
                return message
            } catch (error) {
                rethrow("setMessageStatus", error, "تعذّر تغيير حالة المعاملة")
            }
        },

        // المُرسِل يؤرشف نسخته من صادره (أو يعيدها). حالة المعاملة عند المستقبِل لا تتغيّر.
        archiveMessage: async (obj, {id, archived}, context) => {
            try {
                const message = await Message.findByPk(id)
                const caller = await messageCaller(context)
                const refused = archiveProblem(message, caller)
                if (refused) throw refuse(refused)

                await message.update({ sender_archived_at: archived ? new Date() : null })
                return message
            } catch (error) {
                rethrow("archiveMessage", error, "تعذّرت الأرشفة")
            }
        },

        // فتحها المستقبِل. لغيره لا شيء يتغيّر — الفتح من الصادر ليس قراءة.
        markMessageRead: async (obj, {id}, context) => {
            try {
                const message = await Message.findByPk(id)
                const caller = await messageCaller(context)
                const audience = await audienceOf(context, message)
                if (!message || !isMessageReceiver(message, caller, audience) || !hasMessagePermission(caller, "inbox", "open")) {
                    return { status: false }
                }
                const key = receiptKeyFor(message, caller, audience)
                const existing = await receiptLoader(context).load(receiptKey(message.id, key))
                if (existing?.read_at) return { status: true }
                await writeReceipt(context, message, key, { read_at: new Date() })
                return { status: true }
            } catch (error) {
                logger.error(`Message.markMessageRead: ${error?.message || error}`)
                return { status: false }
            }
        },


        createComment: async (obj, {content}, context, info) =>  {
            try {
                const problem = commentProblem(content)
                if (problem) return new ApolloError(problem, "INVALID_COMMENT")

                const message = await Message.findByPk(content.id_message)
                if (!message) return new ApolloError("الرسالة غير موجودة", "MESSAGE_NOT_FOUND")
                // يعلّق على الرسالة من يراها: مُرسِلها ومستقبِلها.
                if (!canSeeMessage(message, await messageCaller(context), await audienceOf(context, message))) {
                    return new ApolloError("هذه الرسالة لا تخصّك", "FORBIDDEN")
                }

                // من يعلّق يُعرف من حسابه، لا مما ترسله الواجهة.
                const [byTeam, byClubAccount] = await Promise.all([callerTeamId(context), callerClubId(context)])
                const byClub = byTeam ? null : byClubAccount
                const files = await Promise.all((await content.attachment || []).map(saveDocument))

                const comment = await Comment.create({
                    content: String(content.content).trim(),
                    note: content.note || null,
                    id_message: message.id,
                    id_team: byTeam || (byClub ? null : content.id_team || null),
                    id_club: byClub || (byTeam ? null : content.id_club || null),
                })
                if (files.length) {
                    await Attachment.bulkCreate(files.map((name) => ({ content: name, id_comment: comment.id })))
                }

                // الطرف الآخر يُخبَر — كي لا يبقى التعليق مخفياً خلف قائمة الخيارات.
                // ورسالة الفريق إلى ناديه لا تحمل معرّف النادي (تصله عبر فريقه): نادي
                // الفريق المعلِّق هو الطرف الآخر.
                const to = commentRecipient(message, { byClub, byTeam })
                    || (byTeam && byClubAccount ? { id_club: byClubAccount } : null)
                if (to) {
                    void CreateDirectNotification({
                        ...to,
                        body: commentNotice({ subject: message.subject, content: comment.content, files: files.length }),
                    })
                }
                return comment
            } catch (error) {
                if (error instanceof ApolloError) throw error
                logger.error(`Message.createComment: ${error?.message || error}`)
                throw new ApolloError("تعذّر حفظ التعليق")
            }
        },

        // لا شاشة تستعملهما: يعدّل التعليق ويحذفه كاتبه — نصّه وملاحظته وحدهما.
        updateComment: async (obj, {id, content}, context, info) =>  {
            await assertCommentAuthor(context, id)

            try {
                let result = await Comment.update({ content: content?.content, note: content?.note }, { where: { id } })

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                logger.error(`Message.updateComment: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deleteComment: async (obj, {id}, context, info) =>  {
            await assertCommentAuthor(context, id)

            try {
                const comment = await Comment.destroy({ where: { id } })

                return {
                    status: comment === 1
                }
            } catch (error) {
                logger.error(`Message.deleteComment: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    }
}
