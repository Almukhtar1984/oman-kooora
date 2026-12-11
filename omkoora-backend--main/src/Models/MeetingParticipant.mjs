// مشاركٌ في اجتماع: الرئيس، والمقرر، والأعضاء المدعوّون، والضيوف — ودعوته وردّه وحضوره.
//
// يأتي من سجلات المنصة (source + source_id)، والاسم والصفة لقطةٌ يوم الدعوة: المحضر
// يبقى صحيحاً وإن تغيّر السجل بعده. id_person وid_user للإشعار والرد بالحساب نفسه.
export default (db, types) => {
    return db.define('meeting_participant', {
        id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
        id_meeting: { type: types.UUID, allowNull: false },
        role: { type: types.ENUM, values: ["chair", "secretary", "member", "guest"], allowNull: false, defaultValue: "member" },
        source: { type: types.STRING(30), allowNull: false },
        source_id: { type: types.UUID, allowNull: true },
        id_person: { type: types.UUID, allowNull: true },
        id_user: { type: types.UUID, allowNull: true },
        name: { type: types.STRING(150), allowNull: false },
        title: { type: types.STRING(100), allowNull: true },
        sort_order: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
        invited_at: { type: types.DATE, allowNull: true },
        response: { type: types.ENUM, values: ["pending", "accepted", "declined"], allowNull: false, defaultValue: "pending" },
        response_note: { type: types.STRING(255), allowNull: true },
        responded_at: { type: types.DATE, allowNull: true },
        id_user_responded: { type: types.UUID, allowNull: true },
        attendance: { type: types.ENUM, values: ["present", "absent", "excused"], allowNull: true },
        check_in: { type: types.TIME, allowNull: true },
        check_out: { type: types.TIME, allowNull: true },
        attendance_note: { type: types.STRING(255), allowNull: true },
        attendance_at: { type: types.DATE, allowNull: true },
        id_user_attendance: { type: types.UUID, allowNull: true },
    }, {
        timestamps: true,
        createdAt: true,
        updatedAt: true,
    });
};
