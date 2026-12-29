// حساب التاجر في بوابة الدفع: صفٌّ للوضع التجريبي وصفٌّ للحقيقي، والمفعّل منهما واحد.
//
// secret_key وhmac_secret وapi_key مشفّرة (Helpers/Secrets.mjs) ولا تُعاد إلى الواجهة.
//
// صاحب الحساب (owner_type، 2026-12-27):
//   platform  حسابا المنصة بمعرّفٍ ثابت (paymob-test، paymob-live). id_club فارغ: لكل
//             الأندية؛ ومكتوباً: لفرق ذلك النادي وحده — به يُحصر الوضع التجريبي في نادٍ
//             للتجربة. ومنذ 2026-12-29 تُدفع إليه رسوم الأندية بالمال الحقيقي حين يفعّل السوبر
//             أدمن وضعه الحقيقي (قرار صاحب المنصة). ولا تُدفع إليه تحصيلات الفرق أبداً.
//   club      حساب النادي نفسه (id_club)، يربطه مديره، وإليه تُدفع رسومه — حين يُفعَّل «ربط
//             حسابات الأندية» (payment_settings؛ Helpers/paymentAccounts.mjs).
//   team      حساب الفريق نفسه (id_team)، يربطه رئيسه، وإليه وحده تُدفع تحصيلاته (شرط العميل
//             2026-12-24) — حين يُفعَّل «ربط حسابات الفرق».
// ومعرّف حساب الجهة مشتقٌّ ثابتاً من (الجهة، الوضع): entityAccountId.
export default (db, types) => {
    return db.define('paymentGatewayAccount', {
        id: { type: types.STRING(36), primaryKey: true, allowNull: false },
        provider: { type: types.STRING(20), allowNull: false, defaultValue: 'paymob' },
        mode: { type: types.ENUM, values: ['test', 'live'], allowNull: false },
        owner_type: { type: types.ENUM, values: ['platform', 'club', 'team'], allowNull: false, defaultValue: 'platform' },
        id_club: { type: types.UUID, allowNull: true },
        id_team: { type: types.UUID, allowNull: true },
        secret_key: { type: types.TEXT, allowNull: true },
        public_key: { type: types.STRING(255), allowNull: true },
        hmac_secret: { type: types.TEXT, allowNull: true },
        api_key: { type: types.TEXT, allowNull: true },
        integration_card: { type: types.STRING(20), allowNull: true },
        integration_omannet: { type: types.STRING(20), allowNull: true },
        active: { type: types.BOOLEAN, allowNull: false, defaultValue: false },
        // مفتاح طوارئ السوبر أدمن: لا دفع به، ولا تعيد الجهة تفعيله حتى يُرفع.
        suspended: { type: types.BOOLEAN, allowNull: false, defaultValue: false },
        suspended_reason: { type: types.STRING(255), allowNull: true },
        suspended_at: { type: types.DATE, allowNull: true },
        id_suspended_by: { type: types.UUID, allowNull: true },
        keys_updated_at: { type: types.DATE, allowNull: true },
        last_tested_at: { type: types.DATE, allowNull: true },
        last_test_ok: { type: types.BOOLEAN, allowNull: true },
        id_updated_by: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'payment_gateway_accounts',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
    });
};
