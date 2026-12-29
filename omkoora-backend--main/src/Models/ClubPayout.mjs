// تحويلٌ من حساب المنصة في Paymob إلى نادٍ — يسجّله السوبر أدمن بعد أن يحوّل (2026-12-25).
//
// المبلغ المحوَّل، وما خُصم معه (عمولة البوابة أو رسوم البنك)، وتاريخ التحويل ورقم
// الحوالة وصورتها. لا يُحذف: التحويل المسجَّل خطأً يُلغى بسببه ويبقى في السجلّ.
// mode: تحويلات الوضع التجريبي تُقيَّد على معاملاته وحدها، فلا تختلط بالمال الحقيقي.
export default (db, types) => {
    return db.define('clubPayout', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_club: { type: types.UUID, allowNull: false },
        mode: { type: types.ENUM, values: ['test', 'live'], allowNull: false, defaultValue: 'live' },
        amount: { type: types.DECIMAL(10, 3), allowNull: false },
        fees: { type: types.DECIMAL(10, 3), allowNull: false, defaultValue: 0 },
        transferred_at: { type: types.DATEONLY, allowNull: false },
        bank_reference: { type: types.STRING(64), allowNull: true },
        note: { type: types.STRING(255), allowNull: true },
        // صورة الحوالة أو ملفها — في المجلد الخاص، برابطٍ موقّع.
        attachment: { type: types.STRING(100), allowNull: true },
        status: { type: types.ENUM, values: ['recorded', 'cancelled'], allowNull: false, defaultValue: 'recorded' },
        cancel_reason: { type: types.STRING(255), allowNull: true },
        cancelled_at: { type: types.DATE, allowNull: true },
        id_cancelled_by: { type: types.UUID, allowNull: true },
        id_created_by: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'club_payouts',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
    });
};
