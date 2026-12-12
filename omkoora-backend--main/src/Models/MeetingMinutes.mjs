// محضر الاجتماع — نسخة العمل وحالتها (Helpers/meetingMinutes.mjs). النسخ المعتمدة في
// meeting_minutes_versions كما اعتُمدت، ولا تتغيّر بتعديل هذه.
export default (db, types) => {
    return db.define('meeting_minutes', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_meeting: { type: types.UUID, allowNull: false },
        scope_key: { type: types.STRING(45), allowNull: false },
        reference: { type: types.STRING(20), allowNull: false },
        serial: { type: types.INTEGER, allowNull: false },
        status: { type: types.ENUM('draft', 'review', 'approval', 'approved'), allowNull: false, defaultValue: 'draft' },
        version: { type: types.INTEGER, allowNull: false, defaultValue: 1 },
        revision: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
        body_html: { type: types.TEXT('medium'), allowNull: true },
        closing_notes: { type: types.TEXT, allowNull: true },
        ended_at: { type: types.TIME, allowNull: true },
        id_user_author: { type: types.UUID, allowNull: true },
        author_name: { type: types.STRING(150), allowNull: true },
        submitted_at: { type: types.DATE, allowNull: true },
        submitter_name: { type: types.STRING(150), allowNull: true },
        reviewed_at: { type: types.DATE, allowNull: true },
        reviewer_name: { type: types.STRING(150), allowNull: true },
        id_user_reviewed: { type: types.UUID, allowNull: true },
        approved_at: { type: types.DATE, allowNull: true },
        approver_name: { type: types.STRING(150), allowNull: true },
        id_user_approved: { type: types.UUID, allowNull: true },
        reopen_reason: { type: types.STRING(500), allowNull: true },
        id_user_updated: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'meeting_minutes',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};
