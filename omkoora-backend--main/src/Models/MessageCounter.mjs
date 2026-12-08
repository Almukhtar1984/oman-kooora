// عدّاد أرقام المعاملات، سطرٌ لكل سنة (العميل، 2026-12-08: «إنشاء رقم معاملة
// تلقائي عند تسجيل أي مراسلة»).
//
// يُزاد بعبارة واحدة ذرّية (INSERT … ON DUPLICATE KEY UPDATE
// last_number = LAST_INSERT_ID(last_number + 1)) داخل معاملة قاعدة البيانات التي
// تكتب الرسائل — فإرسالان في اللحظة نفسها لا يأخذان الرقم نفسه، والإرسال الذي
// يفشل لا يترك رقماً ضائعاً. انظر allocateTransactionNumber في Resolvers/Message.mjs.
export default (db, types) => {
    return db.define('message_counter', {
        year: {
            type: types.INTEGER,
            allowNull: false,
            primaryKey: true
        },
        last_number: {
            type: types.INTEGER,
            allowNull: false,
            defaultValue: 0
        },
    },{
        timestamps: false,
    });
};
