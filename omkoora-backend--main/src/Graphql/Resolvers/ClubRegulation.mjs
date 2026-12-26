// اللوائح والأنظمة (العميل، 2026-12-24): القراءة والإضافة والتعديل والنشر والحذف.
//
// القرارات في Helpers/clubRegulations.mjs. الكتابة للنادي في ناديه وللسوبر أدمن في كل
// نادٍ (accessScope.mjs)، والفريق يقرأ ما نشره ناديه وحده. وحارس الأقسام يُغلق الكتابة
// لنادٍ أُطفئ قسم «الاستمارات» عنده (clubModules.mjs).
//
// الحرّاس قبل try: الـ catch يلفّ الخطأ فيُسقط رمزه.

import { ApolloError } from "apollo-server-express";

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { Club, ClubRegulation, ClubRegulationVersion } from "../../Models/index.mjs";
import {
    CLUB, SUPER_ADMIN, assertClubScope, assertRole, clubForNewRecord, forbid, mayManageClub, sameId,
} from "../../Helpers/accessScope.mjs";
import {
    REGULATION_DRAFT, REGULATION_PUBLISHED, cleanDescription, cleanStatus, cleanTitle, newestFirst,
    notifyClubTeams, regulationNotice, regulationsReader, saveRegulationPdf,
} from "../../Helpers/clubRegulations.mjs";
import { removeFile } from "../../Helpers/privateFiles.mjs";

const WRITERS = [SUPER_ADMIN, CLUB];

/** اللائحة التي يكتب فيها المستدعي — من ناديه، أو أي لائحة للسوبر أدمن. */
const regulationInScope = async (context, id) => {
    assertRole(context, WRITERS, "اللوائح والأنظمة يكتبها النادي — والفريق يطّلع عليها ويحمّلها");
    const row = await ClubRegulation.findByPk(id);
    if (!row) forbid("اللائحة غير موجودة — حدّث الصفحة", "NOT_FOUND");
    await assertClubScope(context, row.id_club, "هذه اللائحة ليست لناديك");
    return row;
};

/** هل يكتب المستدعي في لوائح هذا النادي؟ — مرةً لكل نادٍ في الطلب، لا لكل صفّ. */
const editable = (context, idClub) => {
    const cache = (context.__regulationEditable ||= new Map());
    const key = String(idClub ?? "");
    if (!cache.has(key)) cache.set(key, mayManageClub(context, idClub));
    return cache.get(key);
};

/** إشعار فرق النادي بعد الكتابة — تعذّره لا يُسقط ما كُتب. */
const announce = async (row, kind) => {
    try {
        await notifyClubTeams(row.id_club, regulationNotice(kind, row));
    } catch (error) {
        logger.error(`ClubRegulation.announce: ${error?.message || error}`);
    }
};

/** خطأٌ غير متوقّع يُسجَّل ويُلفّ — وما رفضه حارسٌ أو فحصٌ يمضي برمزه. */
const unexpected = (where, error) => {
    if (error instanceof ApolloError) return error;
    logger.error(`ClubRegulation.${where}: ${error?.message || error}`);
    return new ApolloError("تعذّر حفظ اللائحة — حاول مرة أخرى");
};

export const resolvers = {
    Query: {
        clubRegulations: async (obj, { idClub }, context) => {
            const reader = await regulationsReader(context, idClub);
            try {
                const where = { id_club: reader.idClub };
                if (reader.publishedOnly) where.status = REGULATION_PUBLISHED;
                return newestFirst(await ClubRegulation.findAll({ where, order: [["createdAt", "DESC"]] }));
            } catch (error) {
                throw unexpected("clubRegulations", error);
            }
        },
    },

    ClubRegulation: {
        club: ({ id_club }) => Club.findByPk(id_club),
        canEdit: ({ id_club }, args, context) => editable(context, id_club),
        // النسخ لناديها: الفريق يرى الأخيرة في file وحدها.
        versions: async ({ id, id_club }, args, context) => {
            if (!(await editable(context, id_club))) return [];
            const rows = await ClubRegulationVersion.findAll({ where: { id_regulation: id }, order: [["version", "DESC"]] });
            return [...rows].sort((a, b) => (b.version || 0) - (a.version || 0));
        },
    },

    Mutation: {
        createClubRegulation: async (obj, { content = {} }, context) => {
            const idClub = await clubForNewRecord(context, content.id_club);
            if (!idClub) forbid("اختر النادي", "CLUB_REQUIRED");
            if (!(await Club.findByPk(idClub))) forbid("النادي غير موجود", "NOT_FOUND");
            const title = cleanTitle(content.title);
            const description = cleanDescription(content.description);
            const file = await saveRegulationPdf(content.file);

            const publish = content.publish === true;
            const by = context.user?.id ?? null;
            let row;
            try {
                row = await DB.transaction(async (transaction) => {
                    const created = await ClubRegulation.create({
                        id_club: idClub, title, description, file, version: 1,
                        status: publish ? REGULATION_PUBLISHED : REGULATION_DRAFT,
                        published_at: publish ? new Date() : null,
                        id_created_by: by, id_updated_by: by,
                    }, { transaction });
                    await ClubRegulationVersion.create({ id_regulation: created.id, version: 1, file, id_uploaded_by: by }, { transaction });
                    return created;
                });
            } catch (error) {
                await removeFile(file).catch(() => {});
                throw unexpected("createClubRegulation", error);
            }
            if (publish) await announce(row, "published");
            return row;
        },

        updateClubRegulation: async (obj, { id, content = {} }, context) => {
            const row = await regulationInScope(context, id);
            if (content.id_club && !sameId(content.id_club, row.id_club)) forbid("لا تُنقل اللائحة إلى نادٍ آخر");

            const patch = {};
            if (content.title !== undefined) patch.title = cleanTitle(content.title);
            if (content.description !== undefined) patch.description = cleanDescription(content.description);
            // الملف يُكتب قبل المعاملة: رفعٌ يطول لا يُمسك صفّ اللائحة.
            const upload = await content.file;
            const file = upload ? await saveRegulationPdf(upload) : null;
            const publishing = content.publish === true && row.status !== REGULATION_PUBLISHED;
            if (publishing) patch.status = REGULATION_PUBLISHED;
            // ما يصل الفرق: نشرُ مسودة، أو إصدارٌ جديد للائحةٍ منشورة. تعديل العنوان أو
            // الوصف وحده لا يُشعر أحداً: تصحيح حرفٍ لا يستحق إشعاراً لكل فريق.
            const kind = publishing ? "published" : file && row.status === REGULATION_PUBLISHED ? "updated" : null;
            if (kind) patch.published_at = new Date();
            if (!file && !Object.keys(patch).length) return row;

            const by = context.user?.id ?? null;
            try {
                await DB.transaction(async (transaction) => {
                    if (file) {
                        // رقم الإصدار من الصفّ مقفولاً: استبدالان معاً لا يأخذان الرقم نفسه.
                        const locked = await ClubRegulation.findByPk(row.id, { transaction, lock: transaction.LOCK.UPDATE });
                        patch.file = file;
                        patch.version = (Number(locked?.version) || 1) + 1;
                        await ClubRegulationVersion.create({
                            id_regulation: row.id, version: patch.version, file, id_uploaded_by: by,
                        }, { transaction });
                    }
                    await ClubRegulation.update({ ...patch, id_updated_by: by }, { where: { id: row.id }, transaction });
                });
            } catch (error) {
                if (file) await removeFile(file).catch(() => {});
                throw unexpected("updateClubRegulation", error);
            }
            const fresh = await ClubRegulation.findByPk(row.id);
            if (kind) await announce(fresh, kind);
            return fresh;
        },

        setClubRegulationStatus: async (obj, { id, status }, context) => {
            const wanted = cleanStatus(status);
            const row = await regulationInScope(context, id);
            if (row.status === wanted) return row;
            try {
                await ClubRegulation.update({
                    status: wanted,
                    id_updated_by: context.user?.id ?? null,
                    ...(wanted === REGULATION_PUBLISHED ? { published_at: new Date() } : {}),
                }, { where: { id: row.id } });
            } catch (error) {
                throw unexpected("setClubRegulationStatus", error);
            }
            const fresh = await ClubRegulation.findByPk(row.id);
            if (wanted === REGULATION_PUBLISHED) await announce(fresh, "published");
            return fresh;
        },

        // حذفٌ ليّن: الصفّ ونسخ ملفه تبقى، ولا تراها الفرق بعده.
        deleteClubRegulation: async (obj, { id }, context) => {
            const row = await regulationInScope(context, id);
            try {
                const count = await ClubRegulation.destroy({ where: { id: row.id } });
                return { status: count === 1 };
            } catch (error) {
                throw unexpected("deleteClubRegulation", error);
            }
        },
    },
};
