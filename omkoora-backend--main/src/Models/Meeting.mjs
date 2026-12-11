// الاجتماع. الأعمدة الثلاثة الأولى من النظام القديم (موضوع، أسماء الحاضرين نصّاً، وصف)
// باقية كما هي: السجلات السابقة تُقرأ منها. وما بعدها نظام الاجتماعات والمحاضر
// (وثيقة العميل 2026-12-10)، مضافٌ بالترحيل 2026-12-11_meetings_phase1.sql.
export default (db, types) => {
    return db.define('meeting', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        // عنوان الاجتماع.
        subject: {
            type: types.STRING(255),
            allowNull: false
        },
        // القديم: أسماء الحاضرين نصّاً. والجديد يكتب فيه أسماء المدعوّين (255 حرفاً)
        // لشاشاتٍ ما زالت تقرؤه؛ والمرجع meeting_participants.
        names_attending: {
            type: types.STRING(255),
            allowNull: false
        },
        description: {
            type: types.STRING(500),
            allowNull: true
        },

        // ── نظام الاجتماعات ──
        reference: { type: types.STRING(20), allowNull: true },
        serial: { type: types.INTEGER, allowNull: true },
        // «club:<id>» أو «team:<id>» — NULL للسجل القديم.
        scope_key: { type: types.STRING(45), allowNull: true },
        id_meeting_type: { type: types.UUID, allowNull: true },
        id_committee: { type: types.UUID, allowNull: true },
        // بتوقيت مسقط، نصّاً: «2026-12-15» و«18:30:00».
        meeting_date: { type: types.DATEONLY, allowNull: true },
        start_time: { type: types.TIME, allowNull: true },
        end_time: { type: types.TIME, allowNull: true },
        location: { type: types.STRING(255), allowNull: true },
        mode: { type: types.ENUM, values: ["in_person", "remote", "hybrid"], allowNull: true },
        remote_link: { type: types.STRING(500), allowNull: true },
        notes: { type: types.TEXT, allowNull: true },
        status: { type: types.ENUM, values: ["scheduled", "held", "postponed", "cancelled"], allowNull: true },
        status_reason: { type: types.STRING(255), allowNull: true },
        invitations_sent_at: { type: types.DATE, allowNull: true },
        reminder_sent_at: { type: types.DATE, allowNull: true },
        id_user_created: { type: types.UUID, allowNull: true },
        id_user_updated: { type: types.UUID, allowNull: true },
    },{
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};
