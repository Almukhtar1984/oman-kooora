// رمز التوقيع لكل حساب: تجزئة bcrypt بملحها، وعدّاد المحاولات الخاطئة والقفل.
//
// العميل (2026-12-08): «يُخزَّن مشفّراً، ولا يستطيع أحد قراءته ولا حتى مدير
// النظام». التجزئة لا تُقرأ إلا بالنطاق withHash صراحةً — استعلامٌ عادي لا
// يحملها، فلا تتسرّب إلى أي ردّ.
export default (db, types) => {
    return db.define('signaturePin', {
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
        pin_hash: {
            type: types.STRING(100),
            allowNull: true
        },
        failed_count: {
            type: types.INTEGER,
            allowNull: false,
            defaultValue: 0
        },
        // كم مرةً قُفل: القفل الأول ربع ساعة، ثم ساعة، ثم يوم.
        lock_count: {
            type: types.INTEGER,
            allowNull: false,
            defaultValue: 0
        },
        locked_until: {
            type: types.DATE,
            allowNull: true
        },
        pin_changed_at: {
            type: types.DATE,
            allowNull: true
        },
    }, {
        tableName: 'signature_pins',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        defaultScope: { attributes: { exclude: ['pin_hash'] } },
        scopes: { withHash: { attributes: { include: ['pin_hash'] } } }
    });
};
