// شهادة انتساب الفريق للنادي (العميل، 2026-12-20).
//
// تُنشأ «بانتظار التوقيع» عند اعتماد إيصال الانتساب أو عند الاعتماد النهائي على
// المسار، ولا يراها الفريق حتى تُوقَّع. وعند التوقيع تُثبَّت فيها لقطة ما يُطبع:
// تعديل بيانات النادي بعدها لا يغيّر شهادةً صدرت. وإلغاؤها لا يحذفها: يبقى صفّها
// بسببه. Helpers/teamCertificate.mjs و Helpers/certificateIssuer.mjs.
export default (db, types) => {
    return db.define('teamCertificate', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        id_club: { type: types.UUID, allowNull: false },
        id_team: { type: types.UUID, allowNull: false },
        year: { type: types.INTEGER, allowNull: false },
        status: {
            type: types.ENUM,
            values: ["pending", "issued", "cancelled"],
            allowNull: false,
            defaultValue: "pending"
        },
        serial: { type: types.STRING(20), allowNull: true },
        source: {
            type: types.ENUM,
            values: ["payment", "road"],
            allowNull: false
        },
        id_payment: { type: types.UUID, allowNull: true },
        id_flow: { type: types.UUID, allowNull: true },
        fee_waived: {
            type: types.BOOLEAN,
            allowNull: false,
            defaultValue: false
        },
        id_created_by: { type: types.UUID, allowNull: true },
        // اللقطة ساعة التوقيع.
        club_name: { type: types.STRING(255), allowNull: true },
        club_name_en: { type: types.STRING(255), allowNull: true },
        club_logo: { type: types.STRING(255), allowNull: true },
        team_name: { type: types.STRING(255), allowNull: true },
        decree_text: { type: types.STRING(60), allowNull: true },
        directorate_ar: { type: types.STRING(255), allowNull: true },
        directorate_en: { type: types.STRING(255), allowNull: true },
        signer_name: { type: types.STRING(150), allowNull: true },
        signer_title: { type: types.STRING(255), allowNull: true },
        issued_at: { type: types.DATE, allowNull: true },
        issued_on: { type: types.DATEONLY, allowNull: true },
        cancelled_at: { type: types.DATE, allowNull: true },
        cancel_reason: { type: types.STRING(255), allowNull: true },
        id_cancelled_by: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'team_certificates',
        timestamps: true,
        createdAt: true,
        updatedAt: true
    });
};
