// حساب التاجر في بوابة الدفع: صفٌّ للوضع التجريبي وصفٌّ للحقيقي، والمفعّل منهما واحد.
//
// secret_key وhmac_secret وapi_key مشفّرة (Helpers/Secrets.mjs) ولا تُعاد إلى الواجهة.
// id_club فارغ: الحساب لكل الأندية. ومكتوباً: لفرق ذلك النادي وحده — به يُحصر الوضع
// التجريبي في نادٍ للتجربة، وبه يكون لكل نادٍ حسابه لاحقاً (المرحلة الثانية).
export default (db, types) => {
    return db.define('paymentGatewayAccount', {
        // حسابا المنصة بمعرّفٍ ثابت (paymob-test، paymob-live) فلا يتكرران.
        id: { type: types.STRING(36), primaryKey: true, allowNull: false },
        provider: { type: types.STRING(20), allowNull: false, defaultValue: 'paymob' },
        mode: { type: types.ENUM, values: ['test', 'live'], allowNull: false },
        id_club: { type: types.UUID, allowNull: true },
        secret_key: { type: types.TEXT, allowNull: true },
        public_key: { type: types.STRING(255), allowNull: true },
        hmac_secret: { type: types.TEXT, allowNull: true },
        api_key: { type: types.TEXT, allowNull: true },
        integration_card: { type: types.STRING(20), allowNull: true },
        integration_omannet: { type: types.STRING(20), allowNull: true },
        active: { type: types.BOOLEAN, allowNull: false, defaultValue: false },
        id_updated_by: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'payment_gateway_accounts',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
    });
};
