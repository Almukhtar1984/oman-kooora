// دافعٌ في مطالبة تحصيل، ورابطه العام الفريد (token، 256 بت). member: عضوٌ مسجّل في الفريق
// (id_person)، guest: شخصٌ غير مسجّل، public: داعمٌ جاء من الرابط المفتوح. الهاتف للفريق
// وحده ولا يظهر في الصفحة العامة.
export default (db, types) => {
    return db.define('teamCollectionPayer', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_collection: { type: types.UUID, allowNull: false },
        id_team: { type: types.UUID, allowNull: false },
        kind: { type: types.ENUM, values: ['member', 'guest', 'public'], allowNull: false },
        id_person: { type: types.UUID, allowNull: true },
        name: { type: types.STRING(150), allowNull: false },
        phone: { type: types.STRING(20), allowNull: true },
        token: { type: types.STRING(64), allowNull: false },
        amount: { type: types.DECIMAL(10, 3), allowNull: true },
        // reversed: استُرجعت من لوحة Paymob. وpaid مع test: دفعةٌ تجريبية بلا مال — لا تُحسب.
        status: { type: types.ENUM, values: ['unpaid', 'paid', 'reversed'], allowNull: false, defaultValue: 'unpaid' },
        paid_amount: { type: types.DECIMAL(10, 3), allowNull: true },
        paid_at: { type: types.DATE, allowNull: true },
        gateway_txn_id: { type: types.STRING(40), allowNull: true },
        receipt_no: { type: types.STRING(32), allowNull: true },
        id_transaction: { type: types.UUID, allowNull: true },
        test: { type: types.BOOLEAN, allowNull: false, defaultValue: false },
    }, {
        tableName: 'team_collection_payers',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
    });
};
