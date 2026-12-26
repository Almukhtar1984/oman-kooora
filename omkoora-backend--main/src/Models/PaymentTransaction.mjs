// محاولة دفعٍ إلكتروني لمطالبةٍ واحدة. كل ضغطة «ادفع إلكترونياً» صفٌّ برقمه الفريد.
//
// purpose: claim — مطالبة رسوم (id_payment في request_payments)، أو collection — تحصيل فريق
// (id_payment دافعٌ في team_collection_payers، 2026-12-27).
export default (db, types) => {
    return db.define('paymentTransaction', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        purpose: { type: types.STRING(20), allowNull: false, defaultValue: 'claim' },
        id_payment: { type: types.UUID, allowNull: false },
        id_team: { type: types.UUID, allowNull: false },
        id_club: { type: types.UUID, allowNull: true },
        id_user: { type: types.UUID, allowNull: true },
        id_account: { type: types.STRING(36), allowNull: false },
        provider: { type: types.STRING(20), allowNull: false, defaultValue: 'paymob' },
        mode: { type: types.ENUM, values: ['test', 'live'], allowNull: false },
        // المبلغ بالريال كما في المطالبة، وبالبيسة كما أُرسل إلى البوابة.
        amount: { type: types.DECIMAL(10, 3), allowNull: false },
        amount_minor: { type: types.INTEGER, allowNull: false },
        currency: { type: types.STRING(3), allowNull: false },
        special_reference: { type: types.STRING(64), allowNull: false },
        intention_id: { type: types.STRING(100), allowNull: true },
        gateway_order_id: { type: types.STRING(40), allowNull: true },
        gateway_txn_id: { type: types.STRING(40), allowNull: true },
        status: { type: types.ENUM, values: ['pending', 'paid', 'failed'], allowNull: false, defaultValue: 'pending' },
        failure_reason: { type: types.STRING(255), allowNull: true },
        // ما يحتاج نظر إنسان: مالٌ وصل ولم يُحتسب على مطالبته، أو عمليةٌ لم تطابق.
        attention: { type: types.STRING(40), allowNull: true },
        paid_at: { type: types.DATE, allowNull: true },
        inquired_at: { type: types.DATE, allowNull: true },
    }, {
        tableName: 'payment_transactions',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
    });
};
