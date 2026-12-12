// نسخةٌ معتمدة من المحضر كما اعتُمدت — يُضاف إليها ولا تُعدَّل ولا تُحذف.
export default (db, types) => {
    return db.define('meeting_minutes_version', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_minutes: { type: types.UUID, allowNull: false },
        id_meeting: { type: types.UUID, allowNull: false },
        version: { type: types.INTEGER, allowNull: false },
        snapshot: { type: types.TEXT('long'), allowNull: false },
        content_hash: { type: types.STRING(64), allowNull: false },
        change_reason: { type: types.STRING(500), allowNull: true },
        changes: { type: types.TEXT, allowNull: true },
        signer_ids: { type: types.TEXT, allowNull: true },
        id_user_approved: { type: types.UUID, allowNull: true },
        approver_name: { type: types.STRING(150), allowNull: true },
        approved_at: { type: types.DATE, allowNull: false },
    }, {
        tableName: 'meeting_minutes_versions',
        timestamps: true,
        createdAt: true,
        updatedAt: false
    });
};
