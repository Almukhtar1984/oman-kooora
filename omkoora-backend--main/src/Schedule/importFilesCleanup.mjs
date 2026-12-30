// الملفات الأصلية لاستيرادات Excel تُحذف بعد 12 شهراً (2026-12-30) — كل يومٍ في 03:40 بتوقيت مسقط
// (Schedule/index.mjs). يُحذف الملف وحده، ويبقى سجلّ الاستيراد وأعداده وما كتبه. ولا يُحذف إلا ملفٌّ
// يعرفه جدول sheet_imports (Helpers/importLog.purgeOldImportFiles) — لا مسحٌ للمجلد.

import logger from "../Config/logger.mjs";
import { SheetImport } from "../Models/index.mjs";
import { IMPORT_FILE_MONTHS, purgeOldImportFiles } from "../Helpers/importLog.mjs";

export const cleanUp = async ({ now = new Date() } = {}) => {
    try {
        const removed = await purgeOldImportFiles(SheetImport, { now });
        if (removed) logger.info(`importFilesCleanup: removed ${removed} import file(s) older than ${IMPORT_FILE_MONTHS} months`);
        return removed;
    } catch (error) {
        logger.error(`importFilesCleanup: ${error?.message || error}`);
        return 0;
    }
};
