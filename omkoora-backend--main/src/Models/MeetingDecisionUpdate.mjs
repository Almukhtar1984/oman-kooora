// ما جرى في تنفيذ القرار، سطراً سطراً — يُضاف ولا يُعدَّل. ومستنداته في meeting_files.
export default (db, types) => {
    return db.define('meeting_decision_update', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_decision: { type: types.UUID, allowNull: false },
        kind: { type: types.ENUM('progress', 'done', 'assign', 'close', 'return', 'cancel', 'reactivate'), allowNull: false },
        // الحالة والنسبة بعد هذا التحديث.
        status: { type: types.ENUM('new', 'in_progress', 'completed', 'cancelled'), allowNull: false },
        progress: { type: types.INTEGER, allowNull: true },
        note: { type: types.TEXT, allowNull: true },
        id_user: { type: types.UUID, allowNull: true },
        user_name: { type: types.STRING(150), allowNull: true },
    }, {
        tableName: 'meeting_decision_updates',
        timestamps: true,
        createdAt: true,
        updatedAt: false
    });
};
