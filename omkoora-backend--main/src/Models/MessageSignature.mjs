// توقيعٌ وُضع على رسالة: من وقّع، ومتى، وبأي صورة، ومع الختم أم بدونه.
//
// جدولٌ مستقل عن messages عمداً: جلسةٌ أخرى تضيف أعمدة المعاملة إلى الرسالة
// (2026-12-09_message_transactions.sql)، فلا يتزاحم الفرعان على جدولٍ واحد.
//
// content_hash: بصمة الموضوع والنص ساعة التوقيع — رسالةٌ عُدّلت بعده لا يظهر
// عليها التوقيع.
export default (db, types) => {
    return db.define('messageSignature', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        id_message: {
            type: types.UUID,
            allowNull: false,
            unique: true
        },
        id_user: { type: types.UUID, allowNull: false },
        // الاسم والصفة كما كانا يوم التوقيع.
        signer_name: { type: types.STRING(150), allowNull: true },
        signer_title: { type: types.STRING(100), allowNull: true },
        id_signature_asset: { type: types.UUID, allowNull: false },
        id_stamp_asset: { type: types.UUID, allowNull: true },
        with_stamp: {
            type: types.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        content_hash: { type: types.STRING(64), allowNull: false },
        id_club: { type: types.UUID, allowNull: true },
        id_team: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'message_signatures',
        timestamps: true,
        createdAt: true,
        updatedAt: true
    });
};
