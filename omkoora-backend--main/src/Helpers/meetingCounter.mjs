// رقم الاجتماع التلقائي — بلا تكرار ولو أُنشئ اجتماعان في اللحظة نفسها.
//
// على نسق أرقام المعاملات (Resolvers/Message.mjs): عبارةٌ واحدة تزيد عدّاد (النوع،
// صاحب الاجتماع، السنة) وتحفظ الرقم في LAST_INSERT_ID، والقفل على السطر يبقى حتى
// تنتهي معاملة قاعدة البيانات التي تكتب الاجتماع — فلا يأخذ إنشاءٌ آخر الرقم نفسه،
// والإنشاء الذي يفشل يُرجع العدّاد (لا رقم ضائع). LAST_INSERT_ID يُقرأ على الاتصال
// نفسه: المعاملة تثبّت الاتصال. والفهرس الفريد (scope_key, reference) حارسٌ ثانٍ.
//
// kind: «meeting» اليوم؛ «minutes» و«decision» للمرحلتين الثانية والثالثة؛ و«certificate»
// لأرقام شهادات الانتساب AFF-2027-0001 (scopeKey = النادي، year = سنة الشهادة).

import sequelize from "sequelize";

export const COUNTER_KINDS = ["meeting", "minutes", "decision", "certificate", "eform"];

/**
 * @param {import("sequelize").Sequelize} db
 * @param {{ kind?: string, scopeKey: string, year: number }} key
 * @param {import("sequelize").Transaction} transaction  مطلوبة: بها يثبت الاتصال
 * @returns {Promise<number>} التسلسل الجديد (1، 2، 3…)
 */
export const allocateSerial = async (db, { kind = "meeting", scopeKey, year }, transaction) => {
    if (!COUNTER_KINDS.includes(kind)) throw new Error(`unknown counter kind: ${kind}`);
    if (!scopeKey) throw new Error("scopeKey is required");
    if (!Number.isInteger(year)) throw new Error("year is required");
    if (!transaction) throw new Error("allocateSerial must run inside a transaction");
    await db.query(
        "INSERT INTO meeting_counters (kind, scope_key, year, last_number) VALUES (?, ?, ?, LAST_INSERT_ID(1)) " +
        "ON DUPLICATE KEY UPDATE last_number = LAST_INSERT_ID(last_number + 1)",
        { replacements: [kind, scopeKey, year], transaction },
    );
    const [row] = await db.query("SELECT LAST_INSERT_ID() AS serial", { type: sequelize.QueryTypes.SELECT, transaction });
    const serial = Number(row?.serial);
    if (!Number.isInteger(serial) || serial < 1) throw new Error("meeting counter returned no serial");
    return serial;
};
