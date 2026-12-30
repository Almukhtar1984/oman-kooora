// ملف اللاعبين (uploadPlayersSheet): خانة تاريخ الميلاد من قيمتها لا من عرضها.
//
// الخلل (2026-08-26 حتى إصلاحه): الملف يُقرأ بـ sheet_to_json(raw:false)، فخانة التاريخ
// بتنسيق Excel القصير (m/d/yy) تصل نصّاً «3/25/08»، ثم يقرؤها toDateOnly يوماً/شهراً:
// ما يومه فوق 12 يُحفظ فارغاً، وما يومه 12 أو أقل يُقلب. ملف الأعضاء أُصلح منه في
// memberSheet.cellText؛ وهذا الإصلاح نفسه لملف اللاعبين.
//
// ما سوى خانة التاريخ يبقى كما كان: الرقم المدني والهاتف نصّاهما المعروضان (raw:false).
// وملف CSV نصٌّ كتبه صاحبه: تاريخه يُقرأ يوماً/شهراً كما كان.

import xlsx from "xlsx";
import { toDateOnly } from "./memberSheet.mjs";

/** xlsx/xlsb/ods (zip) أو xls (OLE): ملفٌّ فيه قيم خانات. وما سواهما نصّ (CSV). */
const isBinaryBook = (buffer) => Boolean(buffer && buffer.length >= 4) && (
    (buffer[0] === 0x50 && buffer[1] === 0x4b)
    || (buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0)
);

/**
 * يقرأ الملف: rows كما كانت تُقرأ (نصوص العرض)، و birthAt(i, col) لتاريخ الميلاد في
 * الصف i (رقمه في rows) والعمود col.
 */
export const readPlayerSheet = (buffer) => {
    const workbook = xlsx.read(buffer, { type: "buffer", cellNF: true });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: false });
    const binary = isBinaryBook(buffer);
    const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
    const start = sheet?.["!ref"] ? xlsx.utils.decode_range(sheet["!ref"]).s : { r: 0, c: 0 };

    /**
     * { text: ما كُتب في الخانة، birth: YYYY-MM-DD أو null، fromValue: من خانة تاريخٍ حقيقية }.
     * fromValue وحده يُوثق به لتصحيح تاريخٍ مخزَّن: النصّ قد يكون مكتوباً بالصيغة الأمريكية.
     */
    const birthAt = (i, col) => {
        if (col < 0) return { text: "", birth: null, fromValue: false };
        const text = String(rows[i]?.[col] ?? "").trim();
        const cell = sheet?.[xlsx.utils.encode_cell({ r: start.r + i, c: start.c + col })];
        if (binary && cell?.t === "n" && cell.z && xlsx.SSF.is_date(cell.z)) {
            const parsed = xlsx.SSF.parse_date_code(cell.v, { date1904 });
            const birth = parsed ? toDateOnly(`${parsed.y}-${parsed.m}-${parsed.d}`) : null;
            return { text, birth, fromValue: Boolean(birth) };
        }
        return { text, birth: toDateOnly(text), fromValue: false };
    };

    /** رقم الصف i كما يراه المستخدم في Excel. */
    const lineAt = (i) => start.r + i + 1;

    return { rows, birthAt, lineAt };
};

const pad = (n) => String(n).padStart(2, "0");

/** «2008-03-05» ← «2008-05-03»: اليوم والشهر مقلوبان، أو null حين لا يختلفان. */
export const swappedBirth = (birth) => {
    const m = String(birth ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m || m[2] === m[3] || Number(m[3]) > 12) return null;
    return `${m[1]}-${m[3]}-${m[2]}`;
};

const asText = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "").trim());

/**
 * إعادة رفع الملف تصلح ما أفسده الخلل:
 * - المخزَّن الفارغ يُملأ من تاريخ الملف، أيّاً كان مصدره.
 * - والمخزَّن الذي هو تاريخ الملف مقلوب اليوم والشهر يُصحَّح — حين يأتي تاريخ الملف من خانة
 *   تاريخٍ حقيقية وحدها (fromValue). النصّ («3/5/2008» في CSV أو في خانةٍ نصّية) يُقرأ
 *   يوماً/شهراً، فإن كُتب بالصيغة الأمريكية قُرئ مقلوباً، وحلّ محلّ تاريخٍ صحيح.
 * وما سوى ذلك لا يُلمس (null).
 */
export const repairedBirth = (stored, fileBirth, { fromValue = false } = {}) => {
    if (!fileBirth) return null;
    const current = asText(stored);
    if (!current) return fileBirth;
    return fromValue && current === swappedBirth(fileBirth) ? fileBirth : null;
};
