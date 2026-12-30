// سجلّ استيراد ملفات Excel (2026-12-30): من رفع أيّ ملفٍ إلى أيّ نادٍ وفريق، ومتى، وكم أُضيف.
//
// خلل قراءة التاريخ في ملف اللاعبين (أغسطس–ديسمبر) أفسد آلاف التواريخ، ولم يبقَ الملف ولا ما
// يقول أيّ لاعبٍ جاء من أيّ ملف. فالملف الأصلي يُحفظ في المجلد الخاص (stored_file، برابطٍ
// موقّع للسوبر أدمن وللنادي وحده) ويُحذف بعد 12 شهراً (file_removed_at)، وكلّ ما كتبه
// الاستيراد في sheet_import_entries.
export default (db, types) => db.define('sheetImport', {
    id: { type: types.UUID, defaultValue: types.UUIDV4, allowNull: false, primaryKey: true },
    kind: { type: types.ENUM, values: ['players', 'members'], allowNull: false },
    id_club: { type: types.UUID, allowNull: true },
    id_team: { type: types.UUID, allowNull: true },
    id_user: { type: types.UUID, allowNull: true },
    file_name: { type: types.STRING(255), allowNull: true },
    stored_file: { type: types.STRING(100), allowNull: true },
    file_removed_at: { type: types.DATE, allowNull: true },
    // ترتيب التواريخ النصّية الذي اختاره المستخدم في المعاينة (dmy | mdy)، أو null.
    date_order: { type: types.STRING(3), allowNull: true },
    rows_total: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
    created: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
    updated: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
    duplicates: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
    rejected: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
    warnings: { type: types.INTEGER, allowNull: false, defaultValue: 0 },
}, {
    tableName: 'sheet_imports',
    timestamps: true,
});
