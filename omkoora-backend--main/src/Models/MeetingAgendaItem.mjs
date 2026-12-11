// بندٌ من جدول أعمال الاجتماع: عنوانه، وشرحه، ومناقشاته — مرتّباً.
export default (db, types) => {
    return db.define('meeting_agenda_item', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_meeting: { type: types.UUID, allowNull: false },
        sort_order: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
        title: { type: types.STRING(255), allowNull: false },
        description: { type: types.TEXT, allowNull: true },
        discussion: { type: types.TEXT, allowNull: true },
        id_user_created: { type: types.UUID, allowNull: true },
        id_user_updated: { type: types.UUID, allowNull: true },
    }, {
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};
