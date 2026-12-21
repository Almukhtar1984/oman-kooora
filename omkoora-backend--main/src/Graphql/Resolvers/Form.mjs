import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'

import logger from "../../Config/logger.mjs";

import {Club, Team, Form} from '../../Models/index.mjs';
import { savePrivateUpload } from "../../Helpers/privateFiles.mjs";
import { assertClubScope, clubForNewRecord } from "../../Helpers/accessScope.mjs";

dotenv.config();

const {Op, col} = sequelize;

export const resolvers = {
    Query: {
        form: async (obj, {id}, context, info) =>  {
            try {
                return await Form.findByPk(id)
            } catch (error) {
                logger.error(`Form.form: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allForms: async (obj, {idClub}, context, info) =>  {
            try {
                return await Form.findAll({
                    where: {
                        id_club: idClub
                    }
                })
            } catch (error) {
                logger.error(`Form.allForms: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    },

    Form: {
        club: async ({id_club}, {}, context, info) =>  {
            try {
                return await Club.findByPk(id_club)
            } catch (error) {
                logger.error(`Form.club: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    },


    Mutation: {
        // استمارات النادي: يضيفها ناديها ويعدّلها ويحذفها.
        createForm: async (obj, {content}, context, info) =>  {
            content.id_club = await clubForNewRecord(context, content.id_club);

            try {
                const file = await content.file;

                let form = await Form.create({...content, file: ""})

                if (form && file) {
                    const listType = ["JPEG", "JPG", "PNG", "MP4", "PDF", "DOC", "DOCX", "XLS", "XLSX", "PPT", "PPTX", "CSV", "ZIP"]

                    const { filename } = await file;

                    const imgType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    const isImage = listType.indexOf(imgType) !== -1

                    if(!isImage) { return new ApolloError("This file is not image") }

                    const imgUniqName = await savePrivateUpload(file, { allowed: listType });

                    await Form.update({file: imgUniqName}, {where: {id: form.id}})
                }

                return form
            } catch (error) {
                console.log(error)
                // logger.error(`Form.createForm: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        updateForm: async (obj, {id, content}, context, info) =>  {
            await assertClubScope(context, (await Form.findByPk(id))?.id_club);
            if ("id_club" in content) await assertClubScope(context, content.id_club);

            try {
                const file = await content.file;
                delete content.file

                let result = await Form.update({...content}, { where: { id } })

                if (file) {
                    const listType = ["JPEG", "JPG", "PNG", "MP4", "PDF", "DOC", "DOCX", "XLS", "XLSX", "PPT", "PPTX", "CSV", "ZIP"]

                    const { filename } = await file;

                    const imgType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    const isImage = listType.indexOf(imgType) !== -1

                    if(!isImage) { return new ApolloError("This file is not image") }

                    const imgUniqName = await savePrivateUpload(file, { allowed: listType });

                    await Form.update({file: imgUniqName}, {where: {id}})
                }

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                logger.error(`Form.updateForm: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deleteForm: async (obj, {id}, context, info) =>  {
            await assertClubScope(context, (await Form.findByPk(id))?.id_club);

            try {
                const meeting = await Form.destroy({ where: { id } })

                return {
                    status: meeting === 1
                }
            } catch (error) {
                logger.error(`Form.deleteForm: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    }
}
