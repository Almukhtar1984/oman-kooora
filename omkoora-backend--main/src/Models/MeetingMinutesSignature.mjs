// توقيع مشاركٍ على نسخةٍ معتمدة من المحضر. method «internal_pin»: داخل المنصة برمز
// التوقيع؛ وprovider_ref لخدمة توقيعٍ إلكتروني معتمدة حين تُربط (وثيقة العميل، القسم 11).
export default (db, types) => {
    return db.define('meeting_minutes_signature', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_version: { type: types.UUID, allowNull: false },
        id_participant: { type: types.UUID, allowNull: false },
        id_user: { type: types.UUID, allowNull: false },
        signer_name: { type: types.STRING(150), allowNull: true },
        signer_title: { type: types.STRING(100), allowNull: true },
        role: { type: types.STRING(20), allowNull: true },
        id_signature_asset: { type: types.UUID, allowNull: true },
        // ختم الجهة صاحبة الاجتماع بجانب توقيع معتمِد المحضر — مثبَّتٌ ساعة التوقيع (2026-12-20).
        id_stamp_asset: { type: types.UUID, allowNull: true },
        content_hash: { type: types.STRING(64), allowNull: false },
        method: { type: types.STRING(30), allowNull: false, defaultValue: 'internal_pin' },
        provider_ref: { type: types.STRING(255), allowNull: true },
        signed_at: { type: types.DATE, allowNull: false },
    }, {
        tableName: 'meeting_minutes_signatures',
        timestamps: true,
        createdAt: true,
        updatedAt: false
    });
};
