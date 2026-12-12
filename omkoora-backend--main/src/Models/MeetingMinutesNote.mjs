// ملاحظةٌ على المحضر في المراجعة، أو سبب إعادته للمقرر، أو سبب إعادة فتحه.
export default (db, types) => {
    return db.define('meeting_minutes_note', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_minutes: { type: types.UUID, allowNull: false },
        version: { type: types.INTEGER, allowNull: false },
        kind: { type: types.ENUM('comment', 'return', 'reopen'), allowNull: false, defaultValue: 'comment' },
        body: { type: types.TEXT, allowNull: false },
        id_user: { type: types.UUID, allowNull: true },
        user_name: { type: types.STRING(150), allowNull: true },
    }, {
        tableName: 'meeting_minutes_notes',
        timestamps: true,
        createdAt: true,
        updatedAt: false
    });
};
