import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";
import db from "../../Config/DBContact.mjs";

import {Club, Members, Person, Assembly, Attachment, User, Team, Players, TechnicalApparatus,} from '../../Models/index.mjs';
import { callerClubId, callerTeamId, clubOfTeam } from "../../Helpers/clubScope.mjs";
import {
    assemblyListProblem, attachToTeamProblem, clubBulkProblem, memberAccessProblem, memberCreateProblem,
    memberReadProblem, ownershipFieldsFor,
} from "../../Helpers/memberAccess.mjs";
import { flowFor, openFlow } from "../../Helpers/requestFlowRunner.mjs";
import { syncFlowForms } from "../../Helpers/eFormDocuments.mjs";
import { isDone } from "../../Helpers/requestFlow.mjs";
import { CreateDirectNotification } from "../../Helpers/index.mjs";
import {
    assemblyUpdateFields, documentsProblem, normalizeCardNumber, parseRequirements, registrationProblem,
    requirementsProblem, serializeRequirements, MAX_LABEL_LENGTH,
} from "../../Helpers/memberRegistration.mjs";
import { attachmentProblem } from "../../Helpers/messageComments.mjs";
import { saveUpload } from "../../Helpers/Upload.mjs";
import { nameFromSignedLink, savePrivateUpload } from "../../Helpers/privateFiles.mjs";
import { allocateMembershipNumbers, nextMembershipNumber } from "../../Helpers/membershipNumber.mjs";
import { toDateOnly } from "../../Helpers/memberSheet.mjs";
import { muscatDate } from "../../Helpers/omanTime.mjs";
import { cardNumberLookupValues } from "../../Helpers/PortalIdentity.mjs";
import { tooLongError, tooLongFromDatabase, tooLongProblem } from "../../Helpers/fieldLimits.mjs";
import { futureBirthProblem } from "../../Helpers/personDates.mjs";

const IMAGE_TYPES = ["JPEG", "JPG", "PNG"];

/**
 * يحفظ صورةً مرفوعة ويعيد اسمها — أو يرمي حين لا تكون صورة.
 * الصورة الشخصية (isPublic) تُعرض للزائر، وصورة البطاقة المدنية في المجلد الخاص.
 */
const saveImage = async (upload, { isPublic = false } = {}) => {
    if (!upload) return null;
    const { filename } = await upload;
    const ext = String(filename || "").split(".").pop().toUpperCase();
    if (!IMAGE_TYPES.includes(ext)) {
        const error = new Error("الملف المرفوع ليس صورة (JPG أو PNG)");
        error.code = "NOT_AN_IMAGE";
        throw error;
    }
    return (isPublic ? saveUpload : savePrivateUpload)(upload, { allowed: IMAGE_TYPES });
};

/** يحفظ مستنداً مرفوعاً (استمارة، PDF، Word، صورة) ويعيد اسمه — أو يرمي حين لا يُقبل نوعه. */
const saveDocument = async (upload) => {
    if (!upload) return null;
    const { filename } = await upload;
    const problem = attachmentProblem(filename);
    if (problem) throw new ApolloError(problem, "INVALID_ATTACHMENT");
    return savePrivateUpload(upload);
};

/** المستدعي كما تقيسه قواعد العضوية: دوره، وناديه، وفريقه. */
const callerOf = async (context) => {
    const [idClub, idTeam] = await Promise.all([callerClubId(context), callerTeamId(context)]);
    return { role: context?.user?.role ?? null, idClub, idTeam };
};

/** سجلّ العضو كما تقيسه قواعد العضوية — ومن سجّله فريقٌ بلا id_club فناديه نادي فريقه. */
const memberOf = async (id) => {
    const row = id ? await Assembly.findByPk(id, { attributes: ["id", "id_club", "id_team"] }) : null;
    if (!row) return null;
    return { id_club: row.id_club, id_team: row.id_team, teamClub: row.id_club ? null : await clubOfTeam(row.id_team) };
};

/** يردّ ما لا يجوز لهذا المستدعي في هذا العضو — أو null. */
const refuseMember = async (caller, id) => {
    const problem = memberAccessProblem(caller, await memberOf(id));
    return problem ? new ApolloError(problem.message, problem.code) : null;
};

/**
 * المرفقات الأخرى للعضو — في جدول المرفقات، كلٌّ باسمه (labels[i] للملف i).
 * ما لم يُسمَّ يُحفظ بلا اسم، فيُعرض «مرفق n» بترتيبه.
 */
/** ملفات المرفقات الإضافية على القرص، بأسمائها — قبل أي كتابة في القاعدة. */
const saveExtraFiles = async (uploads, labels = []) => {
    const pairs = ((await uploads) || [])
        .map((upload, index) => ({ upload, label: String(labels?.[index] ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LABEL_LENGTH) || null }))
        .filter(({ upload }) => Boolean(upload));
    const names = await Promise.all(pairs.map(({ upload }) => saveDocument(upload)));
    return names.map((content, index) => ({ content, label: pairs[index].label }));
};

const saveExtras = async (uploads, idAssembly, labels = []) => {
    const files = await saveExtraFiles(uploads, labels);
    if (files.length) await Attachment.bulkCreate(files.map((file) => ({ ...file, id_assembly: idAssembly })));
    return files.map((file) => file.content);
};

/** ما يُحذف من سجلّ العضو نفسه: صورتا البطاقة المدنية، ولم تعودا تُطلبان (2026-12-06). */
const REMOVABLE_MEMBER_FIELDS = ["nationalID", "nationalIDBack"];

/** المرفقات التي يطلبها نادي المستدعي — أو نادٍ يسمّيه السوبر أدمن. */
const requirementsClubId = async (context, idClub) =>
    String(context?.user?.role) === "1" ? idClub || null : callerClubId(context);


dotenv.config();


const {Op, col} = sequelize;


/** الفرق التي فيها صاحب هذا الرقم المدني الآن: لاعباً أو جهازاً فنياً أو إدارياً. */
const liveTeamsOf = async (cardNumber) => {
    const card = String(cardNumber || "").trim();
    if (!card) return [];
    const people = await Person.findAll({ where: { card_number: card }, attributes: ["id"] });
    const ids = people.map((p) => p.id);
    if (!ids.length) return [];
    const where = { id_person: { [Op.in]: ids } };
    const rows = (await Promise.all([
        Players.findAll({ where, attributes: ["id_team"] }),
        TechnicalApparatus.findAll({ where, attributes: ["id_team"] }),
        Members.findAll({ where, attributes: ["id_team"] }),
    ])).flat();
    const teamIds = [...new Set(rows.map((r) => r.id_team).filter(Boolean))];
    if (!teamIds.length) return [];
    const teams = await Team.findAll({ where: { id: { [Op.in]: teamIds } }, attributes: ["id", "name"] });
    return teams.map((t) => ({ id: t.id, name: t.name }));
};

/**
 * لماذا لا يُسجَّل صاحب هذا الرقم المدني من جديد — بحال طلبه لا بحاله القديمة (2026-12-27).
 * كانت الرسالة تقول «عدّله وأعد إرساله» لطلبٍ ملغى لا يُعاد إرساله.
 */
/**
 * من سجلّات هذا الرقم المدني يمنع تسجيله في هذا النادي — أو null (2026-12-27).
 * عضويةٌ حالية في أي نادٍ تمنع، وسجلٌّ سابق في النادي نفسه يمنع (لا سجلّ ثانٍ في النادي نفسه،
 * ويعود برقمه إن عاد بانتقالٍ دائم)، وسجلٌّ سابق في نادٍ آخر لا يمنع: لم يعد عضواً هناك.
 */
export const registrationHolder = async (records, idClub) => {
    const clubOf = async (row) => row.id_club || (row.id_team ? await clubOfTeam(row.id_team) : null);
    const rows = await Promise.all(records.map(async (row) => ({ row, club: await clubOf(row) })));
    const here = ({ club }) => Boolean(idClub) && String(club) === String(idClub);
    const found = rows.find((one) => !one.row.left_at && here(one))
        || rows.find((one) => !one.row.left_at)
        || rows.find((one) => one.row.left_at && here(one));
    return found ? { ...found, sameClub: here(found) } : null;
};

/** المسجّل في نادٍ آخر: لا يُسمّى ناديه — من يكتب رقماً مدنياً لا يعرف منه نادي صاحبه. */
export const OTHER_CLUB_MESSAGE = "هذا الرقم المدني مسجّل في نادٍ آخر. إن انتقل إليكم انتقالاً دائماً تُفتح عضويته عند اعتماد الانتقال";
export const FORMER_MEMBER_MESSAGE = "صاحب هذا الرقم المدني عضوٌ سابق في ناديكم انتقل إلى نادٍ آخر — تعود عضويته برقمه إن عاد إليكم بانتقالٍ دائم";

export const duplicateMemberMessage = async (existing, idTeam, { sameClub = true } = {}) => {
    if (!sameClub) return OTHER_CLUB_MESSAGE;
    if (existing.left_at) return FORMER_MEMBER_MESSAGE;
    if (existing.id_team !== idTeam) return "صاحب هذا الرقم المدني عضوٌ في فريقٍ آخر من ناديكم";
    const flow = await flowFor("assembly", existing.id, { withEvents: false });
    switch (flow?.stage) {
        case "rejected_initial":
            return "أعاد النادي طلب هذا العضو إليك للتعديل — عدّله وأعد إرساله من «الطلبات»";
        case "cancelled":
        case "rejected_final":
            return `طلب هذا العضو ${flow.stage === "cancelled" ? "ملغى" : "مرفوض نهائياً"} — لا يُسجَّل من جديد، واطلب من النادي «إعادة فتح الطلب»`;
        case "approved":
            return "صاحب هذا الرقم المدني عضوٌ معتمد في فريقك";
        default:
            return existing.status === "accepted"
                ? "صاحب هذا الرقم المدني عضوٌ معتمد في فريقك"
                : "صاحب هذا الرقم المدني سجّلته من قبل وطلبه بانتظار النادي — تابعه من «الطلبات»";
    }
};

export const resolvers = {
    Query: {
        // «إضافة عضو موجود»: البحث في جمعية النادي نفسها — لا في سجلّ الأشخاص
        // وحده، ففيه من لا فريق له ومن حُذف شخصه (2026-12-05). النادي يرى جمعيته،
        // والسوبر أدمن الكل، وغيرهما لا شيء.
        // ما يطلبه النادي من مرفقات عند «تسجيل عضو جديد» — للنادي وفرقه.
        memberAttachmentRequirements: async (obj, { idClub }, context) => {
            try {
                const id = await requirementsClubId(context, idClub);
                if (!id) return [];
                const club = await Club.findByPk(id, { attributes: ["id", "member_attachments"] });
                return parseRequirements(club?.member_attachments);
            } catch (error) {
                logger.error(`Assembly.memberAttachmentRequirements: ${error?.message || error}`);
                throw new ApolloError("تعذّر قراءة المرفقات المطلوبة");
            }
        },

        searchClubMembers: async (obj, { query }, context) => {
            try {
                const q = (query || "").trim();
                if (!q) return [];
                const caller = await callerOf(context);
                const role = String(caller.role ?? "");
                if (!["1", "2"].includes(role)) return [];
                const tokens = q.split(/\s+/).filter(Boolean);
                const nameField = (t) => ({ [Op.or]: [
                    { first_name:  { [Op.like]: `%${t}%` } },
                    { second_name: { [Op.like]: `%${t}%` } },
                    { third_name:  { [Op.like]: `%${t}%` } },
                    { tribe:       { [Op.like]: `%${t}%` } },
                ]});
                const match = { [Op.or]: [
                    { card_number: { [Op.like]: `%${q}%` } },
                    { membership_number: q },
                    { [Op.and]: tokens.map(nameField) },
                ]};
                let scope = {};
                if (role === "2") {
                    if (!caller.idClub) return [];
                    const teams = await Team.findAll({ where: { id_club: caller.idClub }, attributes: ["id"] });
                    scope = { [Op.or]: [
                        { id_club: caller.idClub },
                        { id_team: { [Op.in]: teams.map((t) => t.id) } },
                    ]};
                }
                return await Assembly.findAll({
                    // العضو السابق (انتقل انتقالاً دائماً) ليس في عضوية النادي ليُضاف أو يُضمّ.
                    where: { [Op.and]: [match, scope, { left_at: null }] },
                    limit: 25,
                    order: [["first_name", "ASC"]],
                });
            } catch (error) {
                logger.error(`Assembly.searchClubMembers: ${error?.message || error}`);
                throw new ApolloError("تعذّر البحث في العضوية", "SEARCH_FAILED");
            }
        },
        // سجلّ عضو واحد: لمن يملك العضو — مدير النظام، وناديه، وفريقه (memberReadProblem).
        assembly: async (obj, {id}, context, info) =>  {
            try {
                const member = await memberOf(id)
                if (!member) return null
                const problem = memberReadProblem(await callerOf(context), member)
                if (problem) return new ApolloError(problem.message, problem.code)
                return await Assembly.findByPk(id)
            } catch (error) {
                logger.error(`Assembly.assembly: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // عضوية النادي كاملةً: لمدير النظام وللنادي نفسه (assemblyListProblem).
        allAssemblyClub: async (obj, {idClub, former}, context, info) =>  {
            try {
                if (!idClub) return []
                const problem = assemblyListProblem(await callerOf(context), { idClub })
                if (problem) return new ApolloError(problem.message, problem.code)
                // الحاليون، أو السابقون وحدهم حين يُطلبون (انتقلوا انتقالاً دائماً، 2026-12-27).
                return await Assembly.findAll({
                    where: {
                        id_club: idClub,
                        left_at: former ? { [Op.ne]: null } : null,
                    }
                })
            } catch (error) {
                logger.error(`Assembly.allAssemblyClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // عضوية فريق: لمدير النظام، ولنادي الفريق، وللفريق نفسه (assemblyListProblem).
        allAssemblyTeam: async (obj, {idTeam, withClubMembers}, context, info) =>  {
            try {
                if (!idTeam) return []
                const problem = assemblyListProblem(await callerOf(context), { idTeam, teamClub: await clubOfTeam(idTeam) })
                if (problem) return new ApolloError(problem.message, problem.code)

                const order = [["first_name", "ASC"], ["second_name", "ASC"], ["third_name", "ASC"], ["tribe", "ASC"]]

                if (!withClubMembers) {
                    return await Assembly.findAll({ where: { id_team: idTeam, left_at: null }, order })
                }

                // Membership records added from the club app, the sheet import or
                // the bulk "add club people" action carry only id_club, never
                // id_team — so a plain id_team lookup comes back empty for them.
                // Link those records to the team through the civil ID numbers of
                // the team's players, technical staff and members.
                const team = await Team.findByPk(idTeam, { attributes: ["id", "id_club"] })
                if (!team) return []

                const ofTeam = {
                    where: { id_team: idTeam },
                    attributes: ["id"],
                    include: [{ model: Person, as: "person", required: true, attributes: ["card_number"] }],
                }
                const [players, technicals, members] = await Promise.all([
                    Players.findAll(ofTeam),
                    TechnicalApparatus.findAll(ofTeam),
                    Members.findAll(ofTeam),
                ])
                const cards = [...new Set(
                    [...players, ...technicals, ...members]
                        .map((row) => ("" + (row.person?.card_number ?? "")).trim())
                        .filter(Boolean)
                )]

                const matches = [{ id_team: idTeam }]
                if (team.id_club && cards.length) {
                    matches.push({ id_club: team.id_club, card_number: { [Op.in]: cards } })
                }

                const rows = await Assembly.findAll({ where: { [Op.and]: [{ [Op.or]: matches }, { left_at: null }] }, order })

                // The same person can be on file twice (team record + club record).
                const seen = new Set()
                return rows.filter((row) => {
                    const key = ("" + (row.card_number ?? "")).trim() || row.id
                    if (seen.has(key)) return false
                    seen.add(key)
                    return true
                })
            } catch (error) {
                logger.error(`Assembly.allAssemblyTeam: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

    },

    Assembly: {
        // «سابق — انتقل إلى نادي X»: اسم النادي وحده.
        leftToClubName: async ({ left_to_club }) => {
            if (!left_to_club) return null;
            const club = await Club.findByPk(left_to_club, { paranoid: false, attributes: ["id", "name"] });
            return club?.name || null;
        },
        club: async ({id_club}, {}, context, info) =>  {
            try {
                return await Club.findByPk(id_club)
            } catch (error) {
                logger.error(`Assembly.club: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        team: async ({id_team}, {}, context, info) =>  {
            try {
                return await Team.findByPk(id_team)
            } catch (error) {
                logger.error(`Assembly.team: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        affiliations: async ({card_number}, {}, context, info) =>  {
            const card = ("" + (card_number ?? "")).trim();
            if (!card || !context?.loaders?.affiliationsByCardNumber) return [];
            try {
                return await context.loaders.affiliationsByCardNumber.load(card);
            } catch (error) {
                logger.error(`Assembly.affiliations error: ${error?.message}`);
                return [];
            }
        },
    },

    Mutation: {
        // يضمّ عضو الجمعية العمومية الذي لا فريق له إلى فريق من فرق النادي، فيراه
        // الفريق في «العضوية» ويختار تصنيفه. من في فريقٍ آخر يُنقل بطلب انتقال.
        // النادي يكتب ما يطلبه من مرفقات: «خلي النادي هو يكتب ايش المرفقات» (العميل، 2026-12-06).
        setMemberAttachmentRequirements: async (obj, { items, idClub }, context) => {
            try {
                const role = String(context?.user?.role ?? "");
                if (role !== "1" && role !== "2") {
                    return new ApolloError("النادي وحده يحدّد المرفقات المطلوبة", "FORBIDDEN_ROLE");
                }
                const id = await requirementsClubId(context, idClub);
                if (!id) return new ApolloError("لم يُعرف النادي", "CLUB_NOT_FOUND");
                const problem = requirementsProblem(items);
                if (problem) return new ApolloError(problem, "INVALID_REQUIREMENTS");
                const club = await Club.findByPk(id, { attributes: ["id", "member_attachments"] });
                if (!club) return new ApolloError("لم يُعرف النادي", "CLUB_NOT_FOUND");
                await club.update({ member_attachments: serializeRequirements(items) });
                return parseRequirements(club.member_attachments);
            } catch (error) {
                logger.error(`Assembly.setMemberAttachmentRequirements: ${error?.message || error}`);
                throw new ApolloError("تعذّر حفظ المرفقات المطلوبة");
            }
        },

        attachMemberToTeam: async (obj, { idAssembly, idTeam }, context) => {
            const caller = await callerOf(context);
            const row = idAssembly ? await Assembly.findByPk(idAssembly) : null;
            const team = idTeam ? await Team.findByPk(idTeam, { attributes: ["id", "id_club", "name"] }) : null;
            const member = row ? {
                id_club: row.id_club, id_team: row.id_team, status: row.status, left: Boolean(row.left_at),
                teamClub: row.id_club ? null : await clubOfTeam(row.id_team),
            } : null;
            const problem = attachToTeamProblem(
                caller, member, team ? team.get({ plain: true }) : null,
                row ? await liveTeamsOf(row.card_number) : [],
            );
            if (problem) throw new ApolloError(problem.message, problem.code);
            try {
                const idClub = row.id_club || team.id_club;
                await db.transaction(async (transaction) => {
                    await row.update({
                        id_team: team.id, id_club: idClub,
                        membership_number: row.membership_number || await nextMembershipNumber(db, idClub, transaction),
                    }, { transaction });
                });
                return { status: true, message: `أُضيف إلى عضوية «${team.name}» — يختار الفريق تصنيفه من «العضوية»` };
            } catch (error) {
                logger.error(`Assembly.attachMemberToTeam: ${error?.message || error}`);
                throw new ApolloError("تعذّر ضمّ العضو إلى الفريق", "SAVE_FAILED");
            }
        },

        // «تسجيل عضو جديد» من الفريق: يدخل العضوية بانتظار النادي، ويُفتح له طلبه
        // على الطريق نفسه — قبولٌ ورسوم عضوية سنوية واعتماد. والتصنيف بعد ذلك.
        registerMember: async (obj, { content }, context) => {
            try {
                const idTeam = await callerTeamId(context);
                if (!idTeam) return new ApolloError("تسجيل العضو يكون من حساب الفريق", "FORBIDDEN_ROLE");
                const team = await Team.findByPk(idTeam, { attributes: ["id", "name", "id_club"] });
                if (!team?.id_club) return new ApolloError("الفريق غير مرتبط بنادٍ", "TEAM_WITHOUT_CLUB");

                const problem = registrationProblem(content);
                if (problem) return new ApolloError(problem, "INVALID_MEMBER");
                // قبل الملفات والطلب: اسمٌ أطول من عموده كان يُسقط المعاملة كلها برسالةٍ لا تقول السبب.
                const tooLong = tooLongProblem(Assembly, content);
                if (tooLong) return tooLongError(tooLong);
                // تاريخ ميلادٍ في المستقبل لا يُحفظ (2026-12-30).
                const futureBirth = futureBirthProblem(content.date_birth);
                if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");
                const attachments = (await content.attachments) || [];
                const club = await Club.findByPk(team.id_club, { attributes: ["id", "member_attachments", "member_eform"] });
                const missingDocuments = documentsProblem({
                    // النادي يقبل استمارة العضوية الإلكترونية بدل الورقة (2026-12-29).
                    eformAccepted: Boolean(club?.member_eform),
                    date_birth: content.date_birth,
                    membership_form: content.membership_form,
                    guardian_form: content.guardian_form,
                    attachments: attachments.filter(Boolean),
                    labels: (content.attachment_labels || []).filter((_, index) => Boolean(attachments[index])),
                    requirements: parseRequirements(club?.member_attachments),
                });
                if (missingDocuments) return new ApolloError(missingDocuments, "MISSING_DOCUMENTS");
                const card = normalizeCardNumber(content.card_number);

                const holder = await registrationHolder(
                    await Assembly.findAll({ where: { card_number: cardNumberLookupValues(card) } }), team.id_club);
                if (holder) {
                    return new ApolloError(
                        await duplicateMemberMessage(holder.row, idTeam, { sameClub: holder.sameClub }), "CARD_NUMBER_ALREADY_EXISTS");
                }

                // صور البطاقة المدنية لا تُطلب ولا تُحفظ من هذا الباب (العميل، 2026-12-06:
                // «مسؤولية قانونية، نلغيها») — وإن أرسلتها نسخةٌ قديمة من الواجهة.
                const [personal_picture, membership_form, guardian_form] = await Promise.all([
                    saveImage(content.personal_picture, { isPublic: true }),
                    saveDocument(content.membership_form), saveDocument(content.guardian_form),
                ]);

                // الملفات على القرص أولاً، ثم العضو ومرفقاته وطلبه في معاملةٍ واحدة (2026-12-29): كان العضو
                // يُكتب «بانتظار النادي» ثم مرفقاته ثم طلبه، فإن تعثّر ما بينهما (مرفقٌ لم يُحفظ، أو خادمٌ
                // أُعيد تشغيله وقت النشر) بقي العضو بلا طلب: يراه الفريق في العضوية ولا يراه النادي
                // في «مسار الطلبات» أبداً، ولا يُعاد تسجيله لأن رقمه المدني محجوز.
                const extras = await saveExtraFiles(attachments, content.attachment_labels);
                let member = null;
                let flow = null;
                try {
                    ({ member, flow } = await db.transaction(async (transaction) => {
                        const row = await Assembly.create({
                            first_name: content.first_name, second_name: content.second_name,
                            third_name: content.third_name || "", tribe: content.tribe,
                            date_birth: content.date_birth, card_number: card,
                            phone: normalizeCardNumber(content.phone), gender: content.gender || "male",
                            type: content.type || null,
                            personal_picture, membership_form, guardian_form,
                            status: "waiting_club",
                            id_team: idTeam, id_club: team.id_club,
                        }, { transaction });
                        if (extras.length) {
                            await Attachment.bulkCreate(extras.map((file) => ({ ...file, id_assembly: row.id })), { transaction });
                        }
                        const opened = await openFlow({
                            request_type: "member_registration", entity_type: "assembly", entity_id: row.id,
                            id_club: team.id_club, id_team: idTeam, actor: "team", id_user: context.user?.id || null, transaction,
                        });
                        if (!opened) throw new Error("FLOW_NOT_OPENED");
                        return { member: row, flow: opened };
                    }));
                } catch (error) {
                    logger.error(`Assembly.registerMember: ${error?.message || error}`);
                    const tooLongInDatabase = tooLongFromDatabase(error, { Assembly, Attachment });
                    if (tooLongInDatabase) return tooLongError(tooLongInDatabase);
                    return new ApolloError("تعذّر إرسال طلب التسجيل إلى النادي — لم يُسجَّل العضو، حاول مرة أخرى", "FLOW_FAILED");
                }
                // استمارات الطلب بعد الالتزام — ومعها استمارة العضوية (opening) — أفضل جهد لا يوقف شيئاً.
                void syncFlowForms(flow, { opening: true });
                const name = [content.first_name, content.second_name, content.tribe].filter(Boolean).join(" ");
                void CreateDirectNotification({
                    id_club: team.id_club,
                    body: `طلب تسجيل عضو جديد من ${team.name}: ${name} — بانتظار مراجعتك`,
                });
                return member;
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                if (error?.code === "NOT_AN_IMAGE") return new ApolloError(error.message, error.code);
                logger.error(`Assembly.registerMember: ${error?.message || error}`);
                throw new ApolloError("تعذّر تسجيل العضو");
            }
        },

        createAssembly: async (obj, {content}, context, info) =>  {
            try {
                const caller = await callerOf(context);
                const refused = memberCreateProblem(caller, {
                    id_club: content.id_club, id_team: content.id_team,
                    teamClub: content.id_team ? await clubOfTeam(content.id_team) : null,
                });
                if (refused) return new ApolloError(refused.message, refused.code);
                const tooLong = tooLongProblem(Assembly, content);
                if (tooLong) return tooLongError(tooLong);
                const futureBirth = futureBirthProblem(content.date_birth);
                if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");
                // النادي يسجّل في ناديه، والفريق في فريقه — حين لا يسمّي الطلب غيره.
                if (caller.role === "2" && !content.id_club && !content.id_team) content.id_club = caller.idClub;
                if (caller.role === "3" && !content.id_team) content.id_team = caller.idTeam;

                const nationalID = await content.nationalID
                const nationalIDBack = await content.nationalIDBack
                const personal_picture = await content.personal_picture

                const oldPersonalPicture = content.oldPersonalPicture
                // الواجهة تردّ ما أخذته من حقلٍ موقّع: يُقرأ منه اسم الملف.
                const oldNationalID = nameFromSignedLink(content.oldNationalID)
                const oldNationalIDBack = nameFromSignedLink(content.oldNationalIDBack)
             

                const targetClub = content.id_club || (content.id_team ? await clubOfTeam(content.id_team) : null)
                const holder = content.card_number
                    ? await registrationHolder(
                        await Assembly.findAll({ where: { card_number: cardNumberLookupValues(content.card_number) } }), targetClub)
                    : null
                if (holder) {
                    const message = !holder.sameClub ? OTHER_CLUB_MESSAGE
                        : holder.row.left_at ? FORMER_MEMBER_MESSAGE : "card number already exists"
                    return new ApolloError(message, "CARD_NUMBER_ALREADY_EXISTS")
                }

                let data = {...content}
                // الاستمارتان والمرفقات لـ«تسجيل عضو جديد» وحده؛ لا تُكتب هنا ملفاتٍ مرفوعة.
                delete data.membership_form
                delete data.guardian_form
                delete data.attachments
                // ومن سجّله فريقٌ يُربط بنادي فريقه: كان يبقى بلا نادٍ فلا يراه النادي في أعضائه.
                data.id_club = content.id_club || await clubOfTeam(content.id_team)

                if (nationalID) {
                    const { filename } = nationalID;
                    const listType = ["JPEG", "JPG", "PNG"]

                    const fileType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    if(!listType.includes(fileType)) { return new ApolloError("National ID is not image") }

                    const uniqName = await savePrivateUpload(nationalID, { allowed: listType });

                    data = {...data, nationalID: uniqName}
                } else {
                    data = {...data, nationalID: oldNationalID}
                }

                if (nationalIDBack) {
                    const { filename } = nationalIDBack;
                    const listType = ["JPEG", "JPG", "PNG"]

                    const fileType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    if(!listType.includes(fileType)) { return new ApolloError("National ID is not image") }

                    const uniqName = await savePrivateUpload(nationalIDBack, { allowed: listType });

                    data = {...data, nationalIDBack: uniqName}
                } else {
                    data = {...data, nationalIDBack: oldNationalIDBack}
                }

                if (personal_picture) {
                    const { filename } = personal_picture;
                    const listType = ["JPEG", "JPG", "PNG"]

                    const fileType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    if(!listType.includes(fileType)) { return new ApolloError("National ID is not image") }

                    const uniqName = await saveUpload(personal_picture, { allowed: listType });

                    data = {...data, personal_picture: uniqName}
                } else {
                    data = {...data, personal_picture: oldPersonalPicture}
                }

                // رقم العضوية يعطيه الخادم وحده — لا ما يُكتب في الطلب.
                return await db.transaction(async (transaction) => Assembly.create({
                    ...data, membership_number: await nextMembershipNumber(db, data.id_club, transaction),
                }, { transaction }))
            } catch (error) {
                logger.error(`Assembly.createAssembly: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        updateAssembly: async (obj, {id, content}, context, info) =>  {
            try {
                const caller = await callerOf(context);
                const refused = await refuseMember(caller, id);
                if (refused) return refused;
                const tooLong = tooLongProblem(Assembly, content);
                if (tooLong) return tooLongError(tooLong);
                // وسجلٌّ قديم أُرسل تاريخه كما هو لا يُسأل عنه.
                if (content.date_birth !== undefined) {
                    const stored = await Assembly.findByPk(id, { attributes: ["id", "date_birth"] });
                    const futureBirth = futureBirthProblem(content.date_birth, { stored: stored?.date_birth ?? null });
                    if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");
                }

                // الصورة تُستبدل بصورةٍ تُرفع، ولا تُمحى بغيابها — وكذلك الاستمارتان.
                const [nationalID, nationalIDBack, personal_picture, membership_form, guardian_form] = await Promise.all([
                    saveImage(content.nationalID), saveImage(content.nationalIDBack), saveImage(content.personal_picture, { isPublic: true }),
                    saveDocument(content.membership_form), saveDocument(content.guardian_form),
                ]);
                const files = Object.fromEntries(
                    Object.entries({ nationalID, nationalIDBack, personal_picture, membership_form, guardian_form })
                        .filter(([, name]) => Boolean(name))
                );
                const extras = await saveExtras(content.attachments, id, content.attachment_labels);

                const fields = ownershipFieldsFor(caller, assemblyUpdateFields(content));
                const count = await db.transaction(async (transaction) => {
                    // مدير النظام وحده ينقل عضواً إلى نادٍ آخر: رقمه في ناديه الأول لا يتبعه،
                    // ويأخذ التالي في الجديد.
                    const before = fields.id_club ? await Assembly.findByPk(id, {
                        attributes: ["id", "id_club", "membership_number"], transaction, lock: transaction.LOCK.UPDATE,
                    }) : null;
                    const moved = before?.membership_number && before.id_club !== fields.id_club;
                    const [updated] = await Assembly.update({
                        ...fields, ...files,
                        ...(moved ? { membership_number: await nextMembershipNumber(db, fields.id_club, transaction) } : {}),
                    }, { where: { id }, transaction });
                    return updated;
                });
                return {
                    status: count === 1 || extras.length > 0,
                };
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                if (error?.code === "NOT_AN_IMAGE") return new ApolloError(error.message, error.code);
                logger.error(`Assembly.updateAssembly: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // «واجدات مرفقات معه واريد امسح منهن بس ما يرضى يمتسح» (العميل، 2026-12-09):
        // كل «تعديل» يضيف ما يُرفع إلى ما قبله، ولم يكن للمكرّر حذف. يحذفه من يجوز له
        // تعديل العضو نفسه، ما دام طلبه لم يُعتمد نهائياً — بعدها المرفقات سجلّ.
        // والحذف ليّن (attachments paranoid): الصفّ والملف يبقيان لمن يحتاج الرجوع.
        deleteMemberAttachment: async (obj, {id}, context, info) =>  {
            try {
                const attachment = id ? await Attachment.findByPk(id) : null;
                if (!attachment?.id_assembly) {
                    return new ApolloError("المرفق غير موجود", "ATTACHMENT_NOT_FOUND");
                }
                const refused = await refuseMember(await callerOf(context), attachment.id_assembly);
                if (refused) return refused;

                const flow = await flowFor("assembly", attachment.id_assembly, { withEvents: false });
                if (flow && isDone(flow.stage)) {
                    return new ApolloError("اعتُمد طلب هذا العضو نهائياً — مرفقاته لا تُحذف", "REQUEST_DONE");
                }

                const count = await Attachment.destroy({ where: { id: attachment.id } });
                if (count === 1) {
                    logger.info(`Assembly.deleteMemberAttachment: ${attachment.id} of ${attachment.id_assembly} by ${context?.user?.id || "?"}`);
                }
                return { status: count === 1 };
            } catch (error) {
                logger.error(`Assembly.deleteMemberAttachment: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // صورتا البطاقة المدنية القديمتان تُحذفان من سجلّ العضو — بالشروط نفسها.
        // الملف يبقى في مكانه، واسمه في السجل لمن يحتاج الرجوع.
        removeMemberDocument: async (obj, {idAssembly, field}, context, info) =>  {
            try {
                if (!REMOVABLE_MEMBER_FIELDS.includes(field)) {
                    return new ApolloError("هذا المستند لا يُحذف من هنا", "FIELD_NOT_REMOVABLE");
                }
                const refused = await refuseMember(await callerOf(context), idAssembly);
                if (refused) return refused;

                const flow = await flowFor("assembly", idAssembly, { withEvents: false });
                if (flow && isDone(flow.stage)) {
                    return new ApolloError("اعتُمد طلب هذا العضو نهائياً — مستنداته لا تُحذف", "REQUEST_DONE");
                }

                const row = await Assembly.findByPk(idAssembly, { attributes: ["id", field] });
                if (!row?.[field]) return { status: false };
                const [count] = await Assembly.update({ [field]: null }, { where: { id: idAssembly } });
                if (count === 1) {
                    logger.info(`Assembly.removeMemberDocument: ${field}=${row[field]} of ${idAssembly} by ${context?.user?.id || "?"}`);
                }
                return { status: count === 1 };
            } catch (error) {
                logger.error(`Assembly.removeMemberDocument: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deleteAssembly: async (obj, {id}, context, info) =>  {
            try {
                const refused = await refuseMember(await callerOf(context), id);
                if (refused) return refused;

                const team = await Assembly.destroy({ where: { id } })

                return {
                    status: team === 1
                }
            } catch (error) {
                logger.error(`Assembly.deleteAssembly: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // Bulk-add the club's players, technical staff and board members to the
        // general assembly — the same record "إضافة عضو موجود" creates, done for
        // every existing person at once. Idempotent by card number.
        addClubPeopleToAssembly: async (obj, {idClub}, context, info) =>  {
            try {
                const refused = clubBulkProblem(await callerOf(context), idClub);
                if (refused) return new ApolloError(refused.message, refused.code);

                const withClub = (type) => ({
                    include: [
                        { model: Team, as: "team", required: true, where: { id_club: idClub } },
                        { model: Person, as: "person", required: true },
                    ],
                });

                const [players, technicals, members] = await Promise.all([
                    Players.findAll(withClub()),
                    TechnicalApparatus.findAll(withClub()),
                    Members.findAll(withClub()),
                ]);

                // من لم يُقبل في فريقه بعد، أو رُفض، ليس عضواً: رقم العضوية لا يُسترجع بعد أن يُعطى.
                const admitted = (rows) => rows.filter((row) => !["waiting", "waiting_club", "rejected"].includes(row.status));
                const groups = [
                    { rows: admitted(players), type: "لاعب" },
                    { rows: admitted(technicals), type: "جهاز فني" },
                    { rows: admitted(members), type: "عضو" },
                ];

                // Skip anyone already in the assembly (by card number).
                const existing = await Assembly.findAll({ where: { id_club: idClub }, attributes: ["card_number"] });
                const seen = new Set(existing.map((a) => ("" + (a.card_number ?? "")).trim()).filter(Boolean));

                const cap = (s) => ("" + (s ?? "")).slice(0, 20);
                const today = muscatDate();
                const toCreate = [];
                let skipped = 0, total = 0, withoutCard = 0;

                for (const g of groups) {
                    for (const row of g.rows) {
                        const p = row.person;
                        if (!p) continue;
                        total++;
                        const card = ("" + (p.card_number ?? "")).trim();
                        // بلا رقمٍ مدني لا يُعرف إن كان في السجلّ: كل ضغطةٍ كانت تضيفه ثانيةً.
                        if (!card) { withoutCard++; continue; }
                        if (seen.has(card)) { skipped++; continue; }
                        seen.add(card);
                        toCreate.push({
                            first_name: cap(p.first_name),
                            second_name: cap(p.second_name),
                            third_name: cap(p.third_name),
                            tribe: cap(p.tribe),
                            card_number: card,
                            phone: p.phone ? ("" + p.phone).slice(0, 20) : null,
                            // people.date_birth نصٌّ فيه قيمٌ ليست تواريخ، وواحدةٌ منها تُفشل الإضافة كلها.
                            date_birth: /^\d{4}-\d{2}-\d{2}$/.test(p.date_birth || "") ? toDateOnly(p.date_birth) : null,
                            personal_picture: p.personal_picture || null,
                            type: g.type,
                            membership_date: today,
                            id_club: idClub,
                        });
                    }
                }

                if (toCreate.length) {
                    await db.transaction(async (transaction) => {
                        const numbers = await allocateMembershipNumbers(db, idClub, toCreate.length, transaction);
                        await Assembly.bulkCreate(
                            toCreate.map((record, index) => ({ ...record, membership_number: numbers[index] })),
                            { validate: false, transaction },
                        );
                    });
                }

                return { added: toCreate.length, skipped, total, withoutCard };
            } catch (error) {
                logger.error(`addClubPeopleToAssembly error: ${error?.message}`);
                throw new ApolloError(error);
            }
        }
    }
}