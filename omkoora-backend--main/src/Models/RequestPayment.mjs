// دفعة واحدة مقابل طلب واحد — حتى لا يختلط ما دفعه الفريق على عدة طلبات.
export default (db, types) => {
    return db.define('requestPayment', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        fee_type: {
            type: types.ENUM,
            values: [
                "player_registration", "player_registration_under18",
                "transfer", "transfer_external", "loan", "loan_external",
                "team_registration", "player_release", "competition_registration",
                "member_registration", "fine", "member_registration_under18",
            ],
            allowNull: false
        },
        amount: {
            type: types.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0
        },
        // What is being paid for: the kind of record and its id.
        entity_type: {
            type: types.STRING(32),
            allowNull: true
        },
        entity_id: {
            type: types.UUID,
            allowNull: true
        },
        status: {
            type: types.ENUM,
            values: ["waiting", "submitted", "accepted", "rejected"],
            defaultValue: "waiting"
        },
        // رقم التحويل الذي يقتبسه الفريق، والإيصال المرفوع صورةً.
        reference_number: {
            type: types.STRING(64),
            allowNull: true
        },
        receipt: {
            type: types.STRING(100),
            allowNull: true
        },
        // بيان الطلب الذي كتبه النادي عند المطالبة.
        note: {
            type: types.STRING(255),
            allowNull: true
        },
        // سبب قرار النادي على الإيصال. حقل منفصل عن البيان: لو كُتب الرفض
        // فوقه لضاع ما تدفع عنه الدفعة، وهو عين الخربطة التي نعالجها.
        decision_note: {
            type: types.STRING(255),
            allowNull: true
        },
        paid_at: {
            type: types.DATE,
            allowNull: true
        },
        // online: دُفعت عبر البوابة، ورقم عمليتها. online_test: دفعةٌ تجريبية بلا مال.
        // وفارغٌ لما سُدّد بإيصالٍ مرفوع.
        payment_method: {
            type: types.STRING(16),
            allowNull: true
        },
        gateway_txn_id: {
            type: types.STRING(40),
            allowNull: true
        },
        decided_at: {
            type: types.DATE,
            allowNull: true
        },
        id_requested_by: {
            type: types.UUID,
            allowNull: true
        },
        id_decided_by: {
            type: types.UUID,
            allowNull: true
        },
        // سنة الانتساب التي تسدّدها مطالبة «انتساب فريق للنادي» (العميل، 2026-12-20).
        // المطالبات القديمة بلا سنة: تُقرأ من بيانها (yearFromNote في clubFees.mjs).
        year: {
            type: types.INTEGER,
            allowNull: true
        },
        // تجديد الانتساب بمهلة (العميل، 2026-12-31 — Helpers/teamRenewal.mjs): آخر يومٍ للتجديد بتوقيت
        // مسقط، وهل تُقفل لوحة الفريق بعده، وما أُرسل من إشعاراته («sent,7,1,locked»).
        // والمطالبة بلا موعد — كل المطالبات القديمة — لا تقفل شيئاً.
        due_date: {
            type: types.DATEONLY,
            allowNull: true
        },
        lock_after_due: {
            type: types.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        due_notices: {
            type: types.STRING(40),
            allowNull: true
        },
    }, {
        tableName: 'request_payments',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};
