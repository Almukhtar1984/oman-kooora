// سجل استخدام التوقيع والختم — كل توقيع، وكل رمزٍ خاطئ، وكل قفل، وكل تغيير
// للرمز أو الصور أو التخويل.
//
// العميل (2026-12-08): «تسجيل كل استخدام للتوقيع أو الختم». يُضاف إليه ولا
// يُعدَّل ولا يُحذف. ولا يحمل الرمز ولا كلمة المرور أبداً.
export default (db, types) => {
    return db.define('signatureAuditLog', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        action: { type: types.STRING(32), allowNull: false },
        id_user: { type: types.UUID, allowNull: true },
        id_target_user: { type: types.UUID, allowNull: true },
        id_message: { type: types.UUID, allowNull: true },
        id_club: { type: types.UUID, allowNull: true },
        id_team: { type: types.UUID, allowNull: true },
        with_stamp: { type: types.BOOLEAN, allowNull: true },
        detail: { type: types.STRING(255), allowNull: true },
        ip: { type: types.STRING(64), allowNull: true },
        user_agent: { type: types.STRING(255), allowNull: true },
        createdAt: { type: types.DATE(3), allowNull: false },
    }, {
        tableName: 'signature_audit_logs',
        timestamps: true,
        createdAt: true,
        updatedAt: false
    });
};
