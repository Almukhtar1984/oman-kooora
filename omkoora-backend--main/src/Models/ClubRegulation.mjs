// اللوائح والأنظمة (العميل، 2026-12-24) — مرجع النادي الموحّد لفرقه.
//
// يضيفها النادي مسودةً (draft) لا يراها غيره، وينشرها (published) فتظهر لكل فرقه.
// file آخر ملف PDF رُفع لها وversion رقمه؛ والنسخ كلها في ClubRegulationVersion.
// Helpers/clubRegulations.mjs وResolvers/ClubRegulation.mjs.
export default (db, types) => {
    return db.define('clubRegulation', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        id_club: { type: types.UUID, allowNull: false },
        title: { type: types.STRING(255), allowNull: false },
        description: { type: types.TEXT, allowNull: true },
        file: { type: types.STRING(255), allowNull: false },
        version: { type: types.INTEGER, allowNull: false, defaultValue: 1 },
        status: {
            type: types.ENUM,
            values: ["draft", "published"],
            allowNull: false,
            defaultValue: "draft"
        },
        published_at: { type: types.DATE, allowNull: true },
        id_created_by: { type: types.UUID, allowNull: true },
        id_updated_by: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'club_regulations',
        timestamps: true,
        createdAt: true,
        updatedAt: true,
        deletedAt: true,
        paranoid: true
    });
};
