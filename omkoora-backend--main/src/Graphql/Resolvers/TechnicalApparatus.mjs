import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";
import { futureBirthProblem, membershipStartProblem, personCreateDates, personPatchDates } from "../../Helpers/personDates.mjs";
import db from "../../Config/DBContact.mjs";
import { firstTooLong, tooLongError } from "../../Helpers/fieldLimits.mjs";

import {Members, Person, Players, Team, TechnicalApparatus, AttachmentPerson} from '../../Models/index.mjs';
import {
    assertMayRegisterInto, assertRecordScope, assertRecordsScope, assertStatusByCaller, keepTeam,
} from "../../Helpers/accessScope.mjs";
import { removeFile, savePrivateUpload } from "../../Helpers/privateFiles.mjs";

dotenv.config();

const {Op, col} = sequelize;



export const resolvers = {
    Query: {
        technicalApparatus: async (obj, {id}, context, info) =>  {
            try {
                return await TechnicalApparatus.findByPk(id)
            } catch (error) {
                logger.error(`TechnicalApparatus.technicalApparatus: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allTechnicalApparatus: async (obj, {idTeam}, context, info) =>  {
            // Returns staff PII: require a team. For a global list use the
            // dedicated allTechnicalStaff query. (undefined id_team also threw.)
            if (!idTeam) return []
            try {
                return await TechnicalApparatus.findAll({
                    where: { id_team: idTeam }
                })
            } catch (error) {
                logger.error(`allTechnicalApparatus: ${error?.message}`)
                throw new ApolloError(error)
            }
        },

        allTechnicalApparatusClub: async (obj, {idClub}, context, info) =>  {
            try {
                return await TechnicalApparatus.findAll({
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
                logger.error(`TechnicalApparatus.allTechnicalApparatusClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    },

    TechnicalApparatus: {
        person: async ({id_person}, {}, context, info) =>  {
            if (!id_person) return null;
            try {
                if (context?.loaders?.person) {
                    return await context.loaders.person.load(id_person);
                }
                return await Person.findByPk(id_person)
            } catch (error) {
                logger.error(`TechnicalApparatus.person: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        team: async ({id_team}, {}, context, info) =>  {
            if (!id_team) return null;
            try {
                if (context?.loaders?.team) {
                    return await context.loaders.team.load(id_team);
                }
                return await Team.findByPk(id_team)
            } catch (error) {
                logger.error(`TechnicalApparatus.team: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        attachmentsTechnical: async (parent, {}, context, info) => {
            if (parent?.attachmentsTechnical) return parent.attachmentsTechnical;
            if (!parent?.id) return [];
            try {
                return await AttachmentPerson.findAll({
                    where: { id_technical_apparatus: parent.id }
                });
            } catch (error) {
                logger.error(`attachmentsTechnical error: ${error?.message}`);
                throw new ApolloError(error);
            }
        }
    },

    Mutation: {
        // عامّ: نموذج التسجيل في الموقع، وإضافة عضو جهازٍ فني من اللوحتين.
        createTechnicalApparatus: async (obj, {content}, context, info) =>  {
            await assertMayRegisterInto(context, content?.id_team);
            // تاريخ بداية العضوية (العمود NOT NULL): يُرفض قبل أي كتابة، لا بعد حفظ الشخص.
            const startProblem = membershipStartProblem(content, { creating: true });
            if (startProblem) return new ApolloError(startProblem, "MEMBERSHIP_DATE_REQUIRED");
            const tooLong = firstTooLong([Person, content?.person], [TechnicalApparatus, content]);
            if (tooLong) return tooLongError(tooLong);
            // تاريخ ميلادٍ في المستقبل لا يُحفظ (2026-12-30).
            const futureBirth = futureBirthProblem(content?.person?.date_birth);
            if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");

            try {
                // الرقم المدني وحده يعرّف الشخص: كان البحث بالرقم والهاتف معاً، فرقمٌ مسجَّلٌ بهاتفٍ آخر
                // يُنشئ شخصاً ثانياً بالرقم نفسه (2026-12-30). والهاتف المشترك (أبٌ وابنه) لا يمنع.
                const onePerson = content.person?.card_number
                    ? await Person.findOne({ where: { card_number: content.person.card_number } })
                    : null
                if (onePerson) {
                    return new ApolloError("card number already exists", "CARD_NUMBER_ALREADY_EXISTS")
                }

                // نوع الشهادة قبل أي كتابة، والملف قبل المعاملة: كان ملفٌّ ليس PDF يُرفض بعد حفظ الشخص،
                // وفشل حفظ الجهاز الفني يتركه — شخصاً بلا أي دور.
                let uniqName = "";
                if (content.testimony_experience) {
                    const { filename } = await content.testimony_experience;
                    const fileType = filename.split(".")[filename.split(".").length-1].toUpperCase()
                    if(fileType !== "PDF") { return new ApolloError("This file is not pdf") }
                    uniqName = await savePrivateUpload(content.testimony_experience, { allowed: ["PDF"] });
                }

                try {
                    return await db.transaction(async (transaction) => {
                        const person = await Person.create(personCreateDates(content.person), { transaction })
                        return TechnicalApparatus.create({
                            ...content,
                            testimony_experience: uniqName,
                            id_person: person.id
                        }, { transaction })
                    })
                } catch (writeError) {
                    if (uniqName) await removeFile(uniqName).catch(() => {})
                    throw writeError
                }
            } catch (error) {
                // الرسالة وحدها: الخطأ كاملاً يحمل قيم الصفّ (الاسم والهاتف والرقم المدني) إلى السجلّ.
                logger.error(`TechnicalApparatus.createTechnicalApparatus: ${error?.message || error}`)
                throw new ApolloError(error?.message || "تعذّر حفظ عضو الجهاز الفني")
            }
        },

        updateTechnicalApparatus: async (obj, {id, idPerson: asked, content}, context, info) =>  {
            const row = await TechnicalApparatus.findByPk(id);
            await assertRecordScope(context, row);
            // تاريخ بداية العضوية (العمود NOT NULL): يُرفض قبل أي كتابة، لا بعد حفظ الشخص.
            const startProblem = membershipStartProblem(content, { creating: false });
            if (startProblem) return new ApolloError(startProblem, "MEMBERSHIP_DATE_REQUIRED");
            const tooLong = firstTooLong([Person, content?.person], [TechnicalApparatus, content]);
            if (tooLong) return tooLongError(tooLong);
            keepTeam(context, content, row);
            const idPerson = row ? row.id_person : asked;
            // تاريخ ميلادٍ في المستقبل لا يُحفظ — وسجلٌّ قديم أُرسل تاريخه كما هو لا يُسأل عنه.
            if (content?.person?.date_birth !== undefined) {
                const stored = await Person.findByPk(idPerson, { attributes: ["id", "date_birth"] });
                const futureBirth = futureBirthProblem(content.person.date_birth, { stored: stored?.date_birth ?? null });
                if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");
            }

            try {

                let person = null
                if (content.person) {
                    const personPatch = personPatchDates({...content.person});
                    if (!personPatch.personal_picture) delete personPatch.personal_picture;
                    person = await Person.update(personPatch, { where: { id: idPerson } })
                }

                // الشهادة تُستبدل بملفٍ يُرفع، ولا تُمحى بغيابه: كان كل تعديلٍ بلا ملف يمحوها.
                const { testimony_experience, ...fields } = content
                const testimonyExperience = await testimony_experience
                if (testimonyExperience) {
                    const { filename } = testimonyExperience;

                    const fileType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    if(fileType !== "PDF") { return new ApolloError("This file is not pdf") }

                    fields.testimony_experience = await savePrivateUpload(testimonyExperience, { allowed: ["PDF"] });
                }

                let result = await TechnicalApparatus.update(fields, { where: { id } })

                return {
                    status: result[0] === 1 || person[0] === 1
                }
            } catch (error) {
                if (error instanceof ApolloError) throw error
                logger.error(`TechnicalApparatus.updateTechnicalApparatus: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        changeStatusTechnicalApparatus: async (obj, {id, status, note}, context, info) =>  {
            await assertRecordScope(context, await TechnicalApparatus.findByPk(id));
            assertStatusByCaller(context, status);

            try {

                let result = await TechnicalApparatus.update({status, note}, { where: { id } })

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                logger.error(`TechnicalApparatus.changeStatusTechnicalApparatus: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        changeStatusTechnicalApparatusBulk: async (obj, {ids, status, note}, context, info) =>  {
            assertStatusByCaller(context, status)
            await assertRecordsScope(context, await TechnicalApparatus.findAll({ where: { id: { [Op.in]: ids || [] } } }))

            try {
                if (!ids || ids.length === 0) {
                    return { success: 0, total: 0 }
                }

                const patch = note !== undefined && note !== null ? {status, note} : {status}
                const [affected] = await TechnicalApparatus.update(patch, { where: { id: { [Op.in]: ids } } })

                return { success: affected, total: ids.length }
            } catch (error) {
                logger.error(`changeStatusTechnicalApparatusBulk error: ${error.message}`)
                throw new ApolloError(error)
            }
        },

        // Bulk-assign the same classification (الصفة/الدور) to many rows.
        changeClassificationTechnicalApparatusBulk: async (obj, {ids, classification}, context, info) =>  {
            // الصفة تنظيمٌ لا اعتماد: تُغيَّر بعد الاعتماد أيضاً، في النطاق.
            await assertRecordsScope(context, await TechnicalApparatus.findAll({ where: { id: { [Op.in]: ids || [] } } }), { lock: false })

            try {
                if (!ids || ids.length === 0) {
                    return { success: 0, total: 0 }
                }
                if (!classification || !classification.trim()) {
                    throw new ApolloError("التصنيف مطلوب")
                }

                const [affected] = await TechnicalApparatus.update(
                    { classification: classification.trim() },
                    { where: { id: { [Op.in]: ids } } }
                )

                return { success: affected, total: ids.length }
            } catch (error) {
                logger.error(`changeClassificationTechnicalApparatusBulk error: ${error.message}`)
                throw new ApolloError(error)
            }
        },

        deleteTechnicalApparatus: async (obj, {id}, context, info) =>  {
            const technicalApparatus = await TechnicalApparatus.findByPk(id)
            await assertRecordScope(context, technicalApparatus)

            try {
                const result = await TechnicalApparatus.destroy({ where: { id } })

                if (result === 1) {
                    await Person.destroy({ where: { id: technicalApparatus.id_person } })
                }
                return {
                    status: result === 1
                }
            } catch (error) {
                if (error instanceof ApolloError) throw error
                logger.error(`TechnicalApparatus.deleteTechnicalApparatus: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // Attachments for a technical-staff member — same storage + safe upload
        // as player attachments, keyed by id_technical_apparatus.
        addAttachmentTechnical: async (obj, {idTechnical, attachments}, context, info) => {
            if (idTechnical) await assertRecordScope(context, await TechnicalApparatus.findByPk(idTechnical), { lock: false });

            try {
                if (!idTechnical) throw new ApolloError("معرف عضو الجهاز الفني مطلوب", "TECHNICAL_REQUIRED");

                const uploads = attachments || [];
                const allResult = [];

                // Await each file to disk in order (graphql-upload requirement)
                // before creating the DB row.
                for (const upload of uploads) {
                    const storedName = await savePrivateUpload(upload);
                    const result = await AttachmentPerson.create({ id_technical_apparatus: idTechnical, content: storedName });
                    allResult.push(result);
                }

                return allResult;
            } catch (error) {
                if (error instanceof ApolloError) throw error;
                logger.error(`addAttachmentTechnical failed: ${error?.message}`);
                throw new ApolloError(error?.message || "فشل إضافة المرفقات", "ATTACHMENT_UPLOAD_FAILED");
            }
        },

        deleteAttachmentTechnical: async (obj, {id}, context, info) => {
            const attachment = await AttachmentPerson.findByPk(id);
            await assertRecordScope(context, attachment?.id_technical_apparatus
                ? await TechnicalApparatus.findByPk(attachment.id_technical_apparatus, { paranoid: false }) : null, { lock: false });

            try {
                const result = await AttachmentPerson.destroy({ where: { id } });

                if (result === 1 && attachment?.content) {
                    await removeFile(attachment.content).catch((err) =>
                        logger.warn(`deleteAttachmentTechnical: could not remove ${attachment.content}: ${err?.message}`));
                }

                return { status: result === 1 };
            } catch (error) {
                throw new ApolloError(error);
            }
        },
    }
}