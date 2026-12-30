#!/usr/bin/env node
/**
 * يحذف الملفات الأصلية لاستيرادات Excel التي مرّ عليها 12 شهراً (2026-12-30)، ويبقى سجلّ
 * الاستيراد وما كتبه (sheet_imports وsheet_import_entries). وهو نفسه ما يجري بعد كل استيرادٍ
 * جديد — والسكربت لمن يريد تشغيله يدوياً أو من cron.
 *
 *   NODE_ENV=production node scripts/purge-import-files.mjs            # يحذف ويقول كم
 *   NODE_ENV=production node scripts/purge-import-files.mjs --dry-run  # يعدّ ولا يحذف
 *
 * Idempotent: ما حُذف ملفّه يُكتب وقت حذفه (file_removed_at)، فلا يُرى في المرّة التالية.
 */

import sequelize from "sequelize";
import DB from "../src/Config/DBContact.mjs";
import { SheetImport } from "../src/Models/index.mjs";
import { IMPORT_FILE_MONTHS, importFileCutoff, purgeOldImportFiles } from "../src/Helpers/importLog.mjs";

const { Op } = sequelize;
const dryRun = process.argv.includes("--dry-run");

try {
    if (dryRun) {
        const count = await SheetImport.count({
            where: { stored_file: { [Op.ne]: null }, file_removed_at: null, createdAt: { [Op.lt]: importFileCutoff() } },
        });
        console.log(`ملفات استيراد مرّ عليها ${IMPORT_FILE_MONTHS} شهراً: ${count} (لم يُحذف شيء)`);
    } else {
        const removed = await purgeOldImportFiles(SheetImport);
        console.log(`حُذف ${removed} ملف استيراد مرّ عليه ${IMPORT_FILE_MONTHS} شهراً`);
    }
} finally {
    await DB.close();
}
