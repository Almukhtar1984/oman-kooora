// من يوقّع ومن يختم — تخويلٌ لكل حساب يضعه مدير الحساب.
//
// العميل (2026-12-08): «تحديد التوقيع والختم لكل حساب حسب الصلاحيات».
export default (db, types) => {
    return db.define('signatureGrant', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        id_user: {
            type: types.UUID,
            allowNull: false,
            unique: true
        },
        id_club: { type: types.UUID, allowNull: true },
        id_team: { type: types.UUID, allowNull: true },
        can_sign: {
            type: types.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        can_stamp: {
            type: types.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        id_granted_by: { type: types.UUID, allowNull: true },
        // «الصفة في التوقيع»: «رئيس النادي»، «أمين السر»… تُطبع تحت الاسم في شهادة
        // الانتساب (العميل، 2026-12-20). فارغة: الصفة من دور الحساب (signerTitle).
        signer_title: { type: types.STRING(100), allowNull: true },
    }, {
        tableName: 'signature_grants',
        timestamps: true,
        createdAt: true,
        updatedAt: true
    });
};
