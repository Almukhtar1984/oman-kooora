// نوع الاجتماع: خمسة افتراضية للمنصة (id_club = NULL، ولها code ثابت)، وما يضيفه النادي.
export default (db, types) => {
    return db.define('meeting_type', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_club: { type: types.UUID, allowNull: true },
        code: { type: types.STRING(30), allowNull: true },
        name: { type: types.STRING(100), allowNull: false },
        sort_order: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
        is_active: { type: types.BOOLEAN, allowNull: false, defaultValue: true },
    }, {
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};
