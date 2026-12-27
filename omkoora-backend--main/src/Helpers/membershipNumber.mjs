// رقم العضوية التلقائي (العميل، 2026-12-13): «تسلسلي تلقائي لكل عضو، لا يتكرر
// نهائياً داخل النادي، ولا يتغيّر عند تعديل بياناته، ولا يُعاد استخدامه لعضو آخر».
//
// لكل نادٍ عدّادٌ واحد (membership_counters) يحمل آخر رقمٍ أُعطي، ويُزاد داخل معاملة
// قاعدة البيانات التي تكتب العضو: القفل على سطره يبقى حتى تنتهي، فلا يأخذ تسجيلٌ آخر
// الرقم نفسه، والتسجيل الذي يفشل يُرجعه. والعدّاد لا ينقص أبداً، فرقم المحذوف لا يعود.
// والفهرس الفريد (id_club, membership_number) حارسٌ ثانٍ، ويشمل المحذوفين حذفاً ليّناً.
//
// من ينتظر اعتماد النادي لا رقم له: يأخذه يوم اعتماده (requestOutcomes.admitMember)،
// فلا يستهلك طلبٌ مرفوض رقماً.

import sequelize from "sequelize";

const { QueryTypes } = sequelize;

/** ستّ خانات تسع مليون عضو — وتردّ رقماً مدنياً أو هاتفاً كُتب في خانة رقم العضوية. */
export const MAX_NUMBER_DIGITS = 6;

const toAsciiDigits = (text) => String(text ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

/**
 * رقم العضوية كما يُكتب في ملف: null لخانة فارغة، وfalse لما ليس رقم عضوية.
 * «٠٠٧» و«7» رقمٌ واحد، فيُخزَّن بلا أصفار بادئة.
 */
export const parseMembershipNumber = (value) => {
    const text = toAsciiDigits(value).trim();
    if (!text || /^[-–—_.]+$/.test(text)) return null;
    if (!/^\d+$/.test(text)) return false;
    const number = text.replace(/^0+/, "");
    if (!number || number.length > MAX_NUMBER_DIGITS) return false;
    return number;
};

/** هل لصاحب هذه الحالة رقم عضوية؟ بلا حالة = عضوٌ سُجّل قبل الاعتماد، فهو معتمد. */
export const earnsNumber = (status) => status === null || status === undefined || status === "accepted";

const inTransaction = (transaction) => {
    if (!transaction) throw new Error("membership numbers must be allocated inside a transaction");
};

/** أعلى رقمٍ في النادي الآن. */
const highestNumber = async (db, idClub, transaction) => {
    const [row] = await db.query(
        `SELECT COALESCE(MAX(CAST(membership_number AS UNSIGNED)), 0) AS top
         FROM assemblies WHERE id_club = :club AND membership_number REGEXP '^[0-9]{1,9}$'`,
        { replacements: { club: idClub }, type: QueryTypes.SELECT, transaction },
    );
    return Number(row?.top) || 0;
};

/**
 * يقفل عدّاد النادي حتى نهاية المعاملة، ويعيد آخر رقمٍ أُعطي.
 * atLeast: رقمٌ حمله ملف النادي — فلا يُعطى تلقائياً بعده ما هو دونه أو يساويه.
 *
 * القفل أولاً، قبل أي قراءة: قراءةٌ تسبقه تثبّت لقطةً قديمة للمعاملة، فيرى
 * المنتظِر عدّاداً زاده غيره. والعبارة نفسها تنشئ عدّاد نادٍ جديد.
 */
export const lockCounter = async (db, idClub, transaction, atLeast = 0) => {
    inTransaction(transaction);
    if (!idClub) throw new Error("idClub is required");
    const raise = (floor) => db.query(
        "INSERT INTO membership_counters (id_club, last_number) VALUES (:club, :floor) " +
        "ON DUPLICATE KEY UPDATE last_number = GREATEST(last_number, :floor)",
        { replacements: { club: idClub, floor }, transaction },
    );
    const read = async () => {
        const [row] = await db.query("SELECT last_number FROM membership_counters WHERE id_club = :club FOR UPDATE", {
            replacements: { club: idClub }, type: QueryTypes.SELECT, transaction,
        });
        return Number(row.last_number);
    };
    await raise(Number(atLeast) || 0);
    const last = await read();
    if (last > 0) return last;
    // عدّادٌ لم يُعطِ رقماً بعد: يبدأ من أعلى رقمٍ في النادي، إن كان فيه أرقام.
    const top = await highestNumber(db, idClub, transaction);
    if (!top) return 0;
    await raise(top);
    return read();
};

/** الأرقام التالية في النادي: count منها متتاليةً، نصوصاً كما تُخزَّن. */
export const allocateMembershipNumbers = async (db, idClub, count, transaction) => {
    inTransaction(transaction);
    if (!Number.isInteger(count) || count < 0) throw new Error("count must be a whole number");
    if (count === 0) return [];
    const last = await lockCounter(db, idClub, transaction);
    await db.query("UPDATE membership_counters SET last_number = :next WHERE id_club = :club", {
        replacements: { club: idClub, next: last + count }, transaction,
    });
    return Array.from({ length: count }, (_, index) => String(last + index + 1));
};

/** الرقم التالي لعضوٍ واحد — أو null لمن لا نادي له. */
export const nextMembershipNumber = async (db, idClub, transaction) =>
    (idClub ? (await allocateMembershipNumbers(db, idClub, 1, transaction))[0] : null);

/**
 * يرقّم كل عضوٍ معتمد بلا رقم. يُشغَّل مرةً حين يقوم الخادم: بين الترحيل وتشغيل النسخة
 * الجديدة دقائق تكتب فيها النسخة القديمة أعضاءً بلا أرقام، ولا يبقى منهم أحد.
 * @returns {Promise<number>} كم رُقّم
 */
export const numberUnnumberedMembers = async (db) => db.transaction({
    isolationLevel: sequelize.Transaction.ISOLATION_LEVELS.READ_COMMITTED,
}, async (transaction) => {
    const rows = await db.query(
        `SELECT id, id_club FROM assemblies
         WHERE deletedAt IS NULL AND id_club IS NOT NULL AND membership_number IS NULL
           AND (status IS NULL OR status = 'accepted') AND left_at IS NULL
         ORDER BY COALESCE(membership_date, DATE(createdAt)), createdAt, id`,
        { type: QueryTypes.SELECT, transaction },
    );
    const byClub = new Map();
    rows.forEach(({ id, id_club }) => {
        if (!byClub.has(id_club)) byClub.set(id_club, []);
        byClub.get(id_club).push(id);
    });
    for (const [idClub, ids] of byClub) {
        const numbers = await allocateMembershipNumbers(db, idClub, ids.length, transaction);
        for (const [index, id] of ids.entries()) {
            await db.query(
                "UPDATE assemblies SET membership_number = :number WHERE id = :id AND membership_number IS NULL",
                { replacements: { id, number: numbers[index] }, transaction },
            );
        }
    }
    return rows.length;
});
