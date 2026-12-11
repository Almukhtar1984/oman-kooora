// سجل عمليات الاجتماعات (القسم 18): من فعل ماذا ومتى. لا يُعدَّل ولا يُحذف.
export default (db, types) => {
    return db.define('meeting_audit_log', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_meeting: { type: types.UUID, allowNull: true },
        scope_key: { type: types.STRING(45), allowNull: true },
        entity_type: { type: types.STRING(30), allowNull: false },
        entity_id: { type: types.UUID, allowNull: true },
        action: { type: types.STRING(40), allowNull: false },
        summary: { type: types.STRING(255), allowNull: true },
        details: { type: types.TEXT, allowNull: true },
        id_user: { type: types.UUID, allowNull: true },
        user_name: { type: types.STRING(150), allowNull: true },
    }, {
        timestamps: true,
        createdAt: true,
        updatedAt: false,
    });
};
