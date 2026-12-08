// إيصال المستقبِل: هل قرأ الرسالة، ومتى، وما حالة المعاملة عنده.
//
// العميل (2026-12-08): حالة المعاملة «مكتملة / قيد الانتظار / مؤرشفة / الإجراءات
// اللازمة» يغيّرها المستقبِل، والرسائل غير المقروءة تظهر في «الطلبات».
//
// لماذا جدولٌ لا عمودان على الرسالة: «جميع الفرق» صفٌّ واحد يصل كل فرق النادي،
// فقراءة فريقٍ واحدٍ له لا تجعله مقروءاً عند الخمسة والأربعين. لكل مستقبِلٍ إيصاله.
// ولا يُكتب الإيصال إلا حين يفتح المستقبِل الرسالة أو يغيّر حالتها: غيابه يعني
// «لم تُقرأ، قيد الانتظار».
export default (db, types) => {
    return db.define('message_receipt', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        id_message: {
            type: types.UUID,
            allowNull: false
        },
        // المستقبِل: فريق، أو نادٍ (رسالة الفريق إلى ناديه).
        receiver_type: {
            type: types.ENUM,
            values: ["team", "club"],
            allowNull: false
        },
        receiver_id: {
            type: types.UUID,
            allowNull: false
        },
        status: {
            type: types.ENUM,
            values: ["pending", "action_required", "completed", "archived"],
            allowNull: false,
            defaultValue: "pending"
        },
        read_at: {
            type: types.DATE,
            allowNull: true
        },
        // من غيّر الحالة آخر مرة.
        id_user: {
            type: types.UUID,
            allowNull: true
        },
    },{
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        indexes: [
            { unique: true, fields: ["id_message", "receiver_type", "receiver_id"], name: "uq_message_receipt_receiver" },
            { fields: ["receiver_type", "receiver_id"], name: "idx_message_receipts_receiver" },
        ],
    });
};
