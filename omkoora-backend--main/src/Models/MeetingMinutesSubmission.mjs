// نسخةٌ معتمدة من محضر فريقٍ أُرسلت إلى ناديه، وما فعله النادي بها (Helpers/teamMinutes.mjs).
export default (db, types) => {
    return db.define('meeting_minutes_submission', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_minutes: { type: types.UUID, allowNull: false },
        id_version: { type: types.UUID, allowNull: false },
        id_meeting: { type: types.UUID, allowNull: false },
        id_team: { type: types.UUID, allowNull: false },
        id_club: { type: types.UUID, allowNull: false },
        version: { type: types.INTEGER, allowNull: false },
        reference: { type: types.STRING(20), allowNull: false },
        team_name: { type: types.STRING(255), allowNull: true },
        subject: { type: types.STRING(255), allowNull: true },
        type_name: { type: types.STRING(150), allowNull: true },
        meeting_date: { type: types.DATEONLY, allowNull: true },
        status: {
            type: types.ENUM('sent', 'received', 'reviewed', 'approved', 'returned', 'superseded'), allowNull: false, defaultValue: 'sent',
        },
        sent_at: { type: types.DATE, allowNull: false },
        sender_name: { type: types.STRING(150), allowNull: true },
        id_user_sent: { type: types.UUID, allowNull: true },
        received_at: { type: types.DATE, allowNull: true },
        receiver_name: { type: types.STRING(150), allowNull: true },
        id_user_received: { type: types.UUID, allowNull: true },
        reviewed_at: { type: types.DATE, allowNull: true },
        reviewer_name: { type: types.STRING(150), allowNull: true },
        id_user_reviewed: { type: types.UUID, allowNull: true },
        decided_at: { type: types.DATE, allowNull: true },
        decider_name: { type: types.STRING(150), allowNull: true },
        id_user_decided: { type: types.UUID, allowNull: true },
        return_note: { type: types.TEXT, allowNull: true },
    }, {
        tableName: 'meeting_minutes_submissions',
        timestamps: true,
        createdAt: true,
        updatedAt: true
    });
};
