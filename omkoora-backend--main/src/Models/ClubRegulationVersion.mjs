// كل ملفٍ رُفع للائحة: الأول وما استُبدل به بعده. لا يُمحى حين يُستبدل — ناديها يرى
// النسخ السابقة، والفريق يرى الأخيرة وحدها (club_regulations.file).
export default (db, types) => {
    return db.define('clubRegulationVersion', {
        id: {
            type: types.UUID,
            defaultValue: types.UUIDV4,
            allowNull: false,
            primaryKey: true
        },
        id_regulation: { type: types.UUID, allowNull: false },
        version: { type: types.INTEGER, allowNull: false },
        file: { type: types.STRING(255), allowNull: false },
        id_uploaded_by: { type: types.UUID, allowNull: true },
    }, {
        tableName: 'club_regulation_versions',
        timestamps: true,
        createdAt: true,
        updatedAt: true
    });
};
