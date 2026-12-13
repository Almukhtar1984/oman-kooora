// مرفقٌ محميّ للاجتماع أو لبندٍ منه — في المجلد الخاص (Helpers/meetingFiles.mjs)، لا في /images.
export default (db, types) => {
    return db.define('meeting_file', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_meeting: { type: types.UUID, allowNull: false },
        id_agenda_item: { type: types.UUID, allowNull: true },
        // مرفقُ قرار؛ ومع id_decision_update مستندُ إنجازٍ أُرفق بذلك التحديث.
        id_decision: { type: types.UUID, allowNull: true },
        id_decision_update: { type: types.UUID, allowNull: true },
        file_name: { type: types.STRING(60), allowNull: false },
        label: { type: types.STRING(150), allowNull: true },
        mime: { type: types.STRING(100), allowNull: true },
        size_bytes: { type: types.INTEGER, allowNull: true },
        id_user: { type: types.UUID, allowNull: true },
    }, {
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};
