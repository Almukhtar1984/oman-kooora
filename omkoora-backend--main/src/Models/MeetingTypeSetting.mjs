// إعدادات النادي لنوع اجتماع: من يوقّع محضره (وثيقة العميل، القسم 11: «قابلة للتخصيص
// حسب نوع الاجتماع وإعدادات النادي»). وتسري على فرق النادي كذلك.
export default (db, types) => {
    return db.define('meeting_type_setting', {
        id_club: { type: types.UUID, allowNull: false, primaryKey: true },
        id_meeting_type: { type: types.UUID, allowNull: false, primaryKey: true },
        minutes_signers: { type: types.STRING(60), allowNull: false, defaultValue: 'chair,secretary' },
        id_user_updated: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'meeting_type_settings',
        timestamps: true,
        createdAt: true,
        updatedAt: true
    });
};
