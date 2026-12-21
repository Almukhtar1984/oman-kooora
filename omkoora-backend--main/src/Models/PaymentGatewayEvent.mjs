// كل ما وصل من البوابة كما وصل، صحّ توقيعه أو لم يصحّ. يُضاف إليه ولا يُعدَّل ولا يُحذف.
export default (db, types) => {
    return db.define('paymentGatewayEvent', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        provider: { type: types.STRING(20), allowNull: false, defaultValue: 'paymob' },
        // webhook: إشعارٌ وصلنا. inquiry: ردّ استعلامٍ سألناه.
        source: { type: types.ENUM, values: ['webhook', 'inquiry'], allowNull: false },
        event_type: { type: types.STRING(40), allowNull: true },
        verified: { type: types.BOOLEAN, allowNull: false },
        gateway_txn_id: { type: types.STRING(40), allowNull: true },
        gateway_order_id: { type: types.STRING(40), allowNull: true },
        special_reference: { type: types.STRING(64), allowNull: true },
        ip: { type: types.STRING(64), allowNull: true },
        payload: { type: types.TEXT('medium'), allowNull: false },
        createdAt: { type: types.DATE(3), allowNull: false },
    }, {
        tableName: 'payment_gateway_events',
        timestamps: true,
        createdAt: true,
        updatedAt: false,
    });
};
