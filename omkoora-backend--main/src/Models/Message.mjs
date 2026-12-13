export default (db, types) => {
    return db.define('message', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        subject: {
            type: types.STRING(255),
            allowNull: false
        },
        // MEDIUMTEXT: المحرّر يكتب HTML، والخطاب العادي تجاوز 500 حرف فرُفضت
        // الرسالة (اجتماع 2026-11-16).
        content: {
            type: types.TEXT('medium'),
            allowNull: false
        },
        priority: {
            type: types.ENUM,
            values: ["normal", "urgent", "very_urgent"],
            allowNull: true
        },
        logo: {
            type: types.STRING(50),
            allowNull: true
        },
        // status: {
        //     type: types.ENUM,
        //     values: ["accepted", "rejected", "waiting", "done"],
        //     defaultValue: "waiting"
        // }

        // ── نظام المراسلات (العميل، 2026-12-08) — أعمدة مضافة فقط ──

        // رقم المعاملة (العميل، 2026-12-08: «إنشاء رقم معاملة تلقائي عند تسجيل أي
        // مراسلة»): MSG-2026-000123. ليس فريداً في الجدول عمداً — صفوف الإرسال
        // الواحد لعدة فرق ورُدودها تحمل الرقم نفسه. يُعطى عند الإرسال: المسودة بلا
        // رقم، وما سبق النظام بلا رقم.
        reference: {
            type: types.STRING(20),
            allowNull: true
        },
        // المسودة (العميل: «حفظ كمسودة») — لا يراها المستقبِل، ولا حالة لها.
        is_draft: {
            type: types.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        // فرق المسودة حين يختار النادي عدة فرق (JSON) — تُكتب صفوفها عند الإرسال.
        draft_receivers: {
            type: types.TEXT,
            allowNull: true
        },
        // الرسالة التي يُرَدّ عليها — الرد يحمل رقم معاملتها.
        id_parent_message: {
            type: types.UUID,
            allowNull: true
        },
        // من كتبها من حساب النادي أو الفريق — يُعرض اسمه ويُبحث به.
        id_user_sender: {
            type: types.UUID,
            allowNull: true
        },
        // المُرسِل أرشف نسخته من صادره. حالة المعاملة نفسها عند المستقبِل
        // (message_receipts).
        sender_archived_at: {
            type: types.DATE,
            allowNull: true
        },
        // القرار الذي حُوِّل إلى هذه المعاملة (نظام الاجتماعات، وثيقة العميل، القسم 17).
        id_meeting_decision: {
            type: types.UUID,
            allowNull: true
        },
    },{
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};