// إعدادات الدفع العامة للمنصة (2026-12-29): صفٌّ واحد (id = "default")، يغيّره السوبر أدمن وحده.
//
// مفتاحان مستقلان، مطفآن افتراضياً — وغياب الصفّ أو تعذّر قراءته مطفأ (Helpers/paymentAccounts.mjs):
//
// club_accounts_enabled  «ربط حسابات الأندية» — رسوم الأندية (request_payments). قرار صاحب المنصة (2026-12-29):
//                        «مبدئيا كلش في حساب الاستاذ الى ان نفعللهم ميزة ربط حسباتهم… ومبدءيا مطفية».
//                        مطفأ: كل الرسوم إلى حساب المنصة. مفعّل: من له حسابٌ مكتمل مفعّل تُدفع إليه رسومه،
//                        والبقية إلى حساب المنصة.
// team_accounts_enabled  «ربط حسابات الفرق» — تحصيلات الفرق (/pay/<token>). شرط العميل (2026-12-24): إلى حساب
//                        الفريق «دون مرور الأموال عبر حساب منصة الطموح» — فلا رجوع إلى حساب المنصة أبداً.
//                        مطفأ: لا ربط ولا روابط تحصيل جديدة، والرابط المفتوح لا يبدأ دفعاً. مفعّل: كما في
//                        2026-12-27 — يربط الفريق حسابه وتنزل فيه تحصيلاته.
export default (db, types) => {
    return db.define('paymentSetting', {
        id: { type: types.STRING(32), primaryKey: true, defaultValue: 'default' },
        club_accounts_enabled: { type: types.BOOLEAN, allowNull: false, defaultValue: false },
        team_accounts_enabled: { type: types.BOOLEAN, allowNull: false, defaultValue: false },
        id_updated_by: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'payment_settings',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
    });
};
