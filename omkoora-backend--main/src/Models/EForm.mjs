// الاستمارة الإلكترونية المحفوظة — تُولَّد من طلب المسار وتُوقَّع إلكترونياً (العميل، 2026-12-20).
//
// اللقطة (snapshot) تتبع الطلب حتى أول توقيع، ثم تُجمَّد. والتوقيعات في document_signatures
// (doc_type = 'e_form'). القرارات في Helpers/eForms.mjs، واليدان في Helpers/eFormDocuments.mjs.
export default (db, types) => {
    return db.define('eForm', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        id_flow: { type: types.UUID, allowNull: false },
        form_type: {
            type: types.ENUM,
            // membership: «استمارة طلب العضوية» (2026-12-29) — والإصدار يُعدّ لكل نوعٍ في الطلب
            // (uq_e_forms_type_version).
            values: ["transfer", "loan", "resignation", "guardian", "membership"],
            allowNull: false
        },
        template: { type: types.STRING(16), allowNull: false, defaultValue: "v1" },
        serial: { type: types.STRING(24), allowNull: false },
        version: { type: types.INTEGER, allowNull: false, defaultValue: 1 },
        status: {
            type: types.ENUM,
            values: ["active", "cancelled"],
            allowNull: false,
            defaultValue: "active"
        },
        snapshot: { type: types.TEXT("medium"), allowNull: false },
        id_team_from: { type: types.UUID, allowNull: true },
        id_team_to: { type: types.UUID, allowNull: true },
        id_club_from: { type: types.UUID, allowNull: true },
        id_club: { type: types.UUID, allowNull: true },
        notified: { type: types.STRING(255), allowNull: true },
        frozen_at: { type: types.DATE, allowNull: true },
        id_previous: { type: types.UUID, allowNull: true },
        cancelled_at: { type: types.DATE, allowNull: true },
        cancel_reason: { type: types.STRING(255), allowNull: true },
    }, {
        tableName: 'e_forms',
        timestamps: true,
        createdAt: true,
        updatedAt: true
    });
};
