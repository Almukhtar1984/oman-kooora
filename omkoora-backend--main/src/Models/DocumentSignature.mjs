// التوقيع على وثيقة: من وقّع، وبأي صفة، وبأي صورةٍ وختم، ومتى، وعلى أي نص.
//
// جدولٌ عام (doc_type, doc_id): شهادات الانتساب اليوم (team_certificate)، والمحاضر
// والاستمارات الإلكترونية لاحقاً. وتوقيع الرسائل باقٍ في message_signatures.
//
// content_hash: بصمة ما وُقّع عليه — وثيقةٌ عُدّلت بعده لا يظهر عليها التوقيع.
export default (db, types) => {
    return db.define('documentSignature', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        doc_type: { type: types.STRING(32), allowNull: false },
        doc_id: { type: types.UUID, allowNull: false },
        id_user: { type: types.UUID, allowNull: false },
        signer_name: { type: types.STRING(150), allowNull: true },
        signer_title: { type: types.STRING(255), allowNull: true },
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
        signed_at: { type: types.DATE, allowNull: false },
    }, {
        tableName: 'document_signatures',
        timestamps: true,
        createdAt: true,
        updatedAt: true
    });
};
