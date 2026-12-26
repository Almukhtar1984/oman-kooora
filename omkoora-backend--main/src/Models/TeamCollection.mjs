// مطالبة تحصيلٍ يُصدرها الفريق (2026-12-27) — اشتراكات، مساهمات، دعم، أخرى. المال إلى حساب
// الفريق في Paymob. amount فارغ: مبلغٌ مفتوح يختاره الداعم. public_token: رابطٌ عام مفتوح
// لأي داعم. والإلغاء يعطّل روابطها كلها.
export default (db, types) => {
    return db.define('teamCollection', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_team: { type: types.UUID, allowNull: false },
        id_club: { type: types.UUID, allowNull: true },
        title: { type: types.STRING(150), allowNull: false },
        reason: { type: types.ENUM, values: ['subscriptions', 'contributions', 'support', 'other'], allowNull: false },
        note: { type: types.STRING(255), allowNull: true },
        amount: { type: types.DECIMAL(10, 3), allowNull: true },
        due_date: { type: types.DATEONLY, allowNull: true },
        public_token: { type: types.STRING(64), allowNull: true },
        status: { type: types.ENUM, values: ['open', 'cancelled'], allowNull: false, defaultValue: 'open' },
        cancelled_at: { type: types.DATE, allowNull: true },
        id_created_by: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'team_collections',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
    });
};
