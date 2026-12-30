// ما كتبه استيرادٌ واحد، صفّاً صفّاً (2026-12-30): لاعبٌ أو عضوٌ أُضيف، أو شخصٌ أو عضوٌ
// حُدّث ومعه ما كان قبله (changes: {"date_birth": ["", "2008-03-25"]}) — فيُعرف من أين جاء
// كلّ سجلّ، ويُرجَع ما كتبه ملفٌّ خاطئ.
export default (db, types) => db.define('sheetImportEntry', {
    id: { type: types.INTEGER, autoIncrement: true, allowNull: false, primaryKey: true },
    id_import: { type: types.UUID, allowNull: false },
    entity_type: { type: types.ENUM, values: ['player', 'person', 'member'], allowNull: false },
    entity_id: { type: types.UUID, allowNull: false },
    action: { type: types.ENUM, values: ['created', 'updated'], allowNull: false },
    line: { type: types.INTEGER, allowNull: true },
    changes: { type: types.TEXT, allowNull: true },
}, {
    tableName: 'sheet_import_entries',
    timestamps: true,
    updatedAt: false,
});
