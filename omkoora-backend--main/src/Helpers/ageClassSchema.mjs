// هل اكتمل ترحيل الفئات العمرية (deploy/sql/2026-12-30_age_classes.sql) في هذه القاعدة؟
//
//   enum      players.class يقبل الفئات الست. قبله يرفض MySQL (STRICT) القيمة الجديدة،
//             فيسقط إنشاء اللاعب نفسه لو كتبت الـhooks «buds».
//   snapshot  نسخة الرجوع players_class_before_age_2026_12_30 موجودة: فئة كل لاعب قبل
//             أن يعيد النظام حسابها (docs/age-classes.md).
//
// الـhooks تكتب الفئة حين يقبلها الـENUM، والمهمة الليلية لا تكتب شيئاً بلا النسخة.
// فلو نُشر الكود قبل الترحيل لا يتغيّر شيء، ولا تتغيّر فئةٌ قبل أن تُحفظ نسختها.
// push.sh يشغّل الترحيل قبل الكود، وهذا حارسٌ لمن ينشر بغيره.

import sequelize from "sequelize";

const { QueryTypes } = sequelize;

export const AGE_CLASS_SNAPSHOT_TABLE = "players_class_before_age_2026_12_30";

// ما لم يكتمل يُعاد سؤاله بعد هذه المدة، لا في كل إنشاء لاعب.
const RECHECK_MS = 10 * 60 * 1000;

const state = new WeakMap(); // db ← { ready, checkedAt, pending }

const read = async (db, transaction) => {
    const [row] = await db.query(
        `SELECT
            (SELECT COUNT(*) FROM information_schema.COLUMNS
              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'players'
                AND COLUMN_NAME = 'class' AND COLUMN_TYPE LIKE '%''olympic''%') AS enum_ready,
            (SELECT COUNT(*) FROM information_schema.TABLES
              WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :snapshot) AS snapshot_ready`,
        { replacements: { snapshot: AGE_CLASS_SNAPSHOT_TABLE }, type: QueryTypes.SELECT, ...(transaction ? { transaction } : {}) },
    );
    return { enum: Number(row?.enum_ready) > 0, snapshot: Number(row?.snapshot_ready) > 0 };
};

/**
 * @returns {Promise<{enum: boolean, snapshot: boolean}>}
 * ما اكتمل يبقى مكتملاً ما دام الخادم يعمل؛ وما لم يكتمل يُسأل عنه كل عشر دقائق،
 * أو الآن مع fresh.
 * transaction: يُسأل باتصال المعاملة الجارية نفسه (استيراد Excel، إضافة لاعب)، فلا يحتاج
 * الـhook اتصالاً ثانياً من المجمّع وهو داخل معاملةٍ تقفل صفّ الفريق.
 */
export const ageClassSchema = async (db, { fresh = false, transaction = null } = {}) => {
    let s = state.get(db);
    if (!s) { s = { ready: { enum: false, snapshot: false }, checkedAt: 0, pending: null }; state.set(db, s); }
    const complete = s.ready.enum && s.ready.snapshot;
    if (complete) return s.ready;
    if (!fresh && s.checkedAt && Date.now() - s.checkedAt < RECHECK_MS) return s.ready;
    if (!s.pending) {
        s.pending = read(db, transaction)
            .then((ready) => { s.ready = ready; return ready; })
            .catch(() => s.ready)
            .finally(() => { s.checkedAt = Date.now(); s.pending = null; });
    }
    return s.pending;
};

/** للاختبارات: ينسى ما عرفه عن القاعدة. */
export const forgetAgeClassSchema = (db) => { state.delete(db); };
