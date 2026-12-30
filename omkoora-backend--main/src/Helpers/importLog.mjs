// سجلّ الاستيراد وملفّه الأصلي (2026-12-30) — لماذا: Models/SheetImport.mjs.
//
// الملف الأصلي يُكتب في المجلد الخاص قبل المعاملة، ويُمحى إن أُلغيت. ويُحذف بعد 12 شهراً:
// عند كل استيرادٍ جديد (purgeOldImportFiles) وبالسكربت scripts/purge-import-files.mjs.

import crypto from "crypto";
import { promises as fs } from "fs";
import path from "path";
import sequelize from "sequelize";

import logger from "../Config/logger.mjs";
import { resolvePrivateFilesDir } from "./privateFiles.mjs";

const { Op } = sequelize;

export const IMPORT_FILE_MONTHS = 12;

const EXTENSIONS = new Set([".xlsx", ".xls", ".csv", ".xlsb", ".ods"]);

/** امتداد الملف كما رُفع (إن كان من صيغ الجداول)، وإلا ‎.bin. */
const extensionOf = (fileName) => {
    const ext = path.extname(String(fileName ?? "")).toLowerCase();
    return EXTENSIONS.has(ext) ? ext : ".bin";
};

/** يكتب الملف الأصلي في المجلد الخاص، ويعيد اسمه هناك. */
export const storeImportFile = async (buffer, fileName, { dir = resolvePrivateFilesDir() } = {}) => {
    const name = `import-${crypto.randomUUID()}${extensionOf(fileName)}`;
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await fs.writeFile(path.join(dir, name), buffer, { mode: 0o600, flag: "wx" });
    return name;
};

/** يمحو ملفاً كتبه storeImportFile — أفضل جهد. */
export const dropImportFile = async (name, { dir = resolvePrivateFilesDir() } = {}) => {
    if (!name || !/^import-[0-9a-f-]{36}\.[a-z]+$/.test(name)) return false;
    try {
        await fs.unlink(path.join(dir, name));
        return true;
    } catch (error) {
        if (error?.code !== "ENOENT") logger.error(`importLog.dropImportFile: ${error?.message || error}`);
        return false;
    }
};

/** آخر يومٍ يُحفظ فيه ملفٌّ رُفع في `createdAt`: بعد 12 شهراً منه. */
export const importFileCutoff = (now = new Date()) => {
    const cutoff = new Date(now);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - IMPORT_FILE_MONTHS);
    return cutoff;
};

/**
 * يحذف الملفات الأصلية التي مرّ عليها 12 شهراً، ويبقى سجلّ الاستيراد وما كتبه. يعيد عددها.
 * SheetImport يُمرَّر: هذا الملف لا يستورد النماذج (السكربت والاختبار يمرّران ما عندهما).
 */
export const purgeOldImportFiles = async (SheetImport, { now = new Date(), dir = resolvePrivateFilesDir() } = {}) => {
    const old = await SheetImport.findAll({
        where: { stored_file: { [Op.ne]: null }, file_removed_at: null, createdAt: { [Op.lt]: importFileCutoff(now) } },
        attributes: ["id", "stored_file"],
    });
    let removed = 0;
    for (const row of old) {
        await dropImportFile(row.stored_file, { dir });
        await row.update({ stored_file: null, file_removed_at: now });
        removed++;
    }
    return removed;
};
