// صورة توقيعٍ أو ختمٍ رسمي لنادٍ أو فريق — أو توقيع حسابٍ بعينه.
//
// العميل (2026-12-08): «رفع صورة التوقيع وصورة الختم الرسمي، وتعديلها
// واستبدالها… وتحديد التوقيع والختم لكل حساب». الملف نفسه في الخزنة الخاصة
// (Helpers/signatureVault.mjs)، لا في /images العام.
//
// الاستبدال يحذف الصف القديم حذفاً ليّناً ولا يمحو ملفه: خطابٌ وُقّع قبل
// الاستبدال يبقى بتوقيعه يوم وُقّع.
export default (db, types) => {
    return db.define('signatureAsset', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        kind: {
            type: types.ENUM,
            values: ['signature', 'stamp'],
            allowNull: false
        },
        // اسم الملف في الخزنة: UUID.png
        file: {
            type: types.STRING(64),
            allowNull: false
        },
        id_club: { type: types.UUID, allowNull: true },
        id_team: { type: types.UUID, allowNull: true },
        // توقيع حسابٍ بعينه؛ NULL = توقيع الجهة أو ختمها.
        id_user: { type: types.UUID, allowNull: true },
        // صورة توقيعٍ فيها اسم الموقّع وصفته: لا يُكتبان تحتها في المستندات (العميل، 2026-12-31).
        // والمستند يحمل id_signature_asset، فتغييره يسري على ما وُقّع بالصورة نفسها قبله.
        name_in_image: { type: types.BOOLEAN, allowNull: false, defaultValue: false },
        id_uploader: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'signature_assets',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};
