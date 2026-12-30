// قواعد ملفات Excel المستوردة — مشتركة بين ملف اللاعبين (playerImport.mjs) وملف الأعضاء
// (memberSheet.mjs). قرارات محضة، بلا قاعدة بيانات.
//
// لماذا (2026-12-30): خلل قراءة التاريخ في ملف اللاعبين أفسد آلاف التواريخ من أغسطس إلى ديسمبر
// ولم ينتبه أحد، ولم يبقَ الملف ولا سجلٌّ يقول أيّ لاعبٍ جاء من أيّ ملف. فما يُقرأ هنا يُعرض
// قبل الحفظ كما فهمه النظام (التاريخ باسم الشهر حتى يُرى المقلوب)، وما فيه شكٌّ يُقال بصفّه.
//
//   — الرقم المدني والهاتف من قيمة الخانة لا من عرضها، بأرقامٍ إنجليزية وبلا مسافاتٍ أو فواصل.
//     والمقارنة بالمخزَّن بعد التوحيد نفسه.
//   — رقمٌ مدني فيه حروف يُرفض صفّه. وطولٌ غير معتاد تنبيهٌ لا رفض: أرقام المقيمين ومواطني
//     دول الخليج أطول.
//   — تاريخ ميلادٍ في المستقبل، أو عمرٌ أقل من 3 أو أكثر من 100: لا يُحفظ التاريخ، ويُنبَّه.
//   — تواريخ نصّية في العمود تدلّ على ترتيب شهر/يوم: يُسأل المستخدم عن الترتيب، ولا يُخمَّن.
//   — أكثر من ورقةٍ فيها بيانات: تنبيه. وCSV بترميز windows-1256 يُقرأ صحيحاً.

import xlsx from "xlsx";
import { muscatDate } from "./omanTime.mjs";

export const toAsciiDigits = (text) => String(text ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

// علامات الاتجاه والمسافات التي لا تُرى: تلتصق بالأرقام المنسوخة من الويب أو من Word.
const INVISIBLE = /[\u00A0\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
// الفواصل بين مجموعات الأرقام: مسافة، فاصلة (لاتينية وعربية)، شرطة، نقطة، شرطة سفلية.
const SEPARATORS = /[\s,،.\-–—_]/g;

// ── الملف ────────────────────────────────────────────────────────────────

/** xlsx/xlsb/ods (zip) أو xls (OLE): ملفٌّ فيه قيم خانات. وما سواهما نصّ (CSV). */
export const isBinaryBook = (buffer) => Boolean(buffer && buffer.length >= 4) && (
    (buffer[0] === 0x50 && buffer[1] === 0x4b)
    || (buffer[0] === 0xd0 && buffer[1] === 0xcf && buffer[2] === 0x11 && buffer[3] === 0xe0)
);

const ARABIC_LETTER = /[\u0621-\u064A]/;
export const UNREADABLE_ENCODING = "تعذّر قراءة حروف الملف — احفظه من Excel بصيغة ‎.xlsx أو «CSV UTF-8» ثم ارفعه";
export const UNREADABLE_BOOK = "تعذّر قراءة الملف — ارفع ملف Excel بصيغة ‎.xlsx أو ‎.xls أو CSV";

/**
 * نصّ ملف CSV: UTF-8 (ومعه BOM أو بلا BOM)، وإلا windows-1256 — ترميز Excel العربي القديم.
 * وبلا حرفٍ عربي واحد بعد فكّه بهذا ولا ذاك: يُرفض برسالة، ولا يُقرأ رموزاً.
 */
export const csvText = (buffer) => {
    const bytes = Buffer.from(buffer);
    const utf8 = (() => {
        try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return null; }
    })();
    if (utf8 !== null) return { text: utf8.replace(/^\uFEFF/, ""), encoding: "utf-8" };
    const arabic = new TextDecoder("windows-1256").decode(bytes);
    if (ARABIC_LETTER.test(arabic)) return { text: arabic, encoding: "windows-1256" };
    throw new Error(UNREADABLE_ENCODING);
};

const sheetHasData = (sheet) => Boolean(sheet?.["!ref"]) && Object.keys(sheet)
    .some((key) => !key.startsWith("!") && String(sheet[key]?.v ?? "").trim() !== "");

/**
 * يفتح الملف: الورقة الأولى التي فيها بيانات، وأسماء الأوراق الأخرى التي فيها بيانات (تنبيه:
 * لا تُقرأ). يرمي Error برسالة عربية حين لا يُقرأ.
 */
export const openBook = (buffer) => {
    const binary = isBinaryBook(buffer);
    let workbook;
    let encoding = null;
    try {
        if (binary) workbook = xlsx.read(buffer, { type: "buffer", cellNF: true });
        else {
            const csv = csvText(buffer);
            encoding = csv.encoding;
            workbook = xlsx.read(csv.text, { type: "string", cellNF: true, raw: true });
        }
    } catch (error) {
        throw new Error(error?.message === UNREADABLE_ENCODING ? UNREADABLE_ENCODING : UNREADABLE_BOOK);
    }
    const names = workbook.SheetNames.filter((name) => sheetHasData(workbook.Sheets[name]));
    const sheetName = names[0] ?? workbook.SheetNames[0];
    return {
        workbook,
        binary,
        encoding,
        sheetName,
        sheet: workbook.Sheets[sheetName],
        otherSheets: names.filter((name) => name !== sheetName),
        date1904: Boolean(workbook.Workbook?.WBProps?.date1904),
    };
};

/** تنبيه الأوراق الأخرى، أو null. */
export const otherSheetsNotice = (sheetName, otherSheets = []) => (otherSheets.length
    ? `قُرئت الورقة «${sheetName}» وحدها، وفي الملف ${otherSheets.length === 1 ? "ورقةٌ أخرى" : `${otherSheets.length} أوراق أخرى`} فيها بيانات لم تُقرأ: ${otherSheets.map((name) => `«${name}»`).join("، ")} — انقل صفوفها إلى الورقة الأولى أو ارفعها في ملفٍ وحدها`
    : null);

/**
 * قيمة الخانة نصّاً كما كُتبت — لا عرضها: رقمٌ طويل يُعرض «9.7E+10»، وخانةٌ بتنسيقٍ مخصّص
 * تُعرض بمسافاتٍ أو أصفارٍ ليست فيه. الرقم الصحيح بأرقامه كلها، والكسر كما هو (فيُرفض).
 */
export const cellValueText = (cell) => {
    if (!cell || cell.t === "e" || cell.v === undefined || cell.v === null) return "";
    if (cell.t === "n") {
        const digits = Number.isSafeInteger(cell.v) ? String(cell.v)
            : Number.isInteger(cell.v) ? BigInt(cell.v).toString() : String(cell.v);
        // خانةٌ رقمية بتنسيق «00000000»: يعرضها Excel بأصفارها، وهكذا كتب صاحبها رقمه — فتُقرأ بها.
        const zeros = String(cell.z || "");
        return /^0+$/.test(zeros) && /^\d+$/.test(digits) && digits.length < zeros.length ? digits.padStart(zeros.length, "0") : digits;
    }
    return String(cell.v).trim();
};

// ── الرقم المدني والهاتف ──────────────────────────────────────────────────

// الرقم المدني العُماني بين 6 و9 أرقام؛ وما سواه يُنبَّه إليه ولا يُرفض.
export const USUAL_CIVIL = { min: 6, max: 9 };
const CIVIL_COLUMN = 50;     // people.card_number varchar(50)

/** الرقم كما يُقارَن ويُحفظ: أرقامٌ إنجليزية بلا مسافاتٍ ولا فواصل. */
export const civilKey = (value) => toAsciiDigits(value).replace(INVISIBLE, "").replace(SEPARATORS, "");

/**
 * الرقم كما يُقارَن وحده — بلا أصفار البداية (2026-12-30). في الإنتاج 461 شخصاً رقمهم يبدأ بصفر،
 * ولـ366 منهم شخصٌ آخر بالرقم نفسه بلاه: خانةٌ رقمية تُسقط الصفر، ونصٌّ يحفظه. فالمقارنة — بالقاعدة
 * وداخل الملف — بلا أصفار البداية في الاتجاهين، والحفظ كما كُتب، ولا يتغيّر المخزَّن.
 */
export const civilMatchKey = (value) => civilKey(value).replace(/^0+(?=\d)/, "");

/**
 * { key, reject, warning }: key الرقم موحَّداً (أو "" حين لا رقم)، reject سبب رفض الصف أو null،
 * warning تنبيهٌ لا يمنع الإضافة أو null.
 */
export const readCivil = (raw) => {
    const written = String(raw ?? "").trim();
    const key = civilKey(written);
    if (!key) return { key: "", reject: null, warning: null };
    if (!/^\d+$/.test(key)) {
        return { key, reject: `الرقم المدني «${written}» فيه حروف أو رموز — صحّحه في الملف ثم ارفعه`, warning: null };
    }
    if (key.length > CIVIL_COLUMN) {
        return { key, reject: `الرقم المدني ${key.length} رقماً، وخانته ${CIVIL_COLUMN} على الأكثر — صحّحه في الملف ثم ارفعه`, warning: null };
    }
    const warning = key.length < USUAL_CIVIL.min || key.length > USUAL_CIVIL.max
        ? `الرقم المدني ${key} من ${key.length} أرقام، والمعتاد ${USUAL_CIVIL.min}–${USUAL_CIVIL.max} — تأكّد منه (أرقام المقيمين ومواطني الخليج أطول)`
        : null;
    return { key, reject: null, warning };
};

/**
 * { value, warning }: الهاتف بأرقامٍ إنجليزية، ومعه «+» في أوله إن كُتب. نصٌّ بلا رقم («متوفي»)
 * لا هاتف ولا تنبيه؛ وما فيه أرقامٌ وحروف، أو أطول من خانته، لا يُحفظ ويُنبَّه إليه.
 */
export const readPhone = (raw, { max = 15 } = {}) => {
    const written = String(raw ?? "").trim();
    const ascii = toAsciiDigits(written).replace(INVISIBLE, "").replace(/[\s,،.\-–—_()]/g, "");
    if (!/\d/.test(ascii)) return { value: null, warning: null };
    if (!/^\+?\d+$/.test(ascii)) return { value: null, warning: `رقم الهاتف «${written}» لم يُقرأ — تُرك فارغاً` };
    if (ascii.length > max) return { value: null, warning: `رقم الهاتف ${ascii} أطول من ${max} رقماً — تُرك فارغاً` };
    return { value: ascii, warning: null };
};

// ── تاريخ الميلاد ─────────────────────────────────────────────────────────

export const ARABIC_MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** «2008-03-25» ← «25 مارس 2008»: الشهر باسمه، فيُرى اليوم والشهر المقلوبان. */
export const arabicDate = (iso) => {
    const m = String(iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${Number(m[3])} ${ARABIC_MONTHS[Number(m[2]) - 1]} ${m[1]}` : "";
};

export const MIN_AGE = 3;
export const MAX_AGE = 100;

/**
 * هل يُحفظ هذا التاريخ تاريخَ ميلاد؟ { birth, warning }: birth التاريخ أو null (لا يُحفظ)،
 * و warning السبب. today: YYYY-MM-DD بتوقيت مسقط.
 */
export const birthVerdict = (birth, { today = muscatDate() } = {}) => {
    if (!birth) return { birth: null, warning: null };
    const shown = arabicDate(birth);
    if (birth > today) return { birth: null, warning: `تاريخ الميلاد ${shown} في المستقبل — لم يُحفظ التاريخ` };
    const [y, m, d] = today.split("-").map(Number);
    const [by, bm, bd] = birth.split("-").map(Number);
    // بلا حدٍّ أدنى للسنة (قارئ birthDate.mjs يقف عند 1900): 1430 تُقال هجرية، لا «لا تُقرأ».
    const age = y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
    if (by >= 1300 && by <= 1500) return { birth: null, warning: `السنة ${by} تبدو هجرية — لم يُحفظ التاريخ، اكتبه بالميلادي` };
    if (age < MIN_AGE) return { birth: null, warning: `العمر من تاريخ الميلاد ${shown} أقل من ${MIN_AGE} سنوات — لم يُحفظ التاريخ` };
    if (age > MAX_AGE) return { birth: null, warning: `العمر من تاريخ الميلاد ${shown} أكثر من ${MAX_AGE} سنة — لم يُحفظ التاريخ` };
    return { birth, warning: null };
};

/** «1/2/2008» وأخواتها: [الأول، الثاني، السنة] أو null. */
const slashParts = (text) => {
    const m = toAsciiDigits(text).trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    return m ? [Number(m[1]), Number(m[2]), m[3]] : null;
};

export const DAY_FIRST = "dmy";
export const MONTH_FIRST = "mdy";
export const DATE_ORDERS = [DAY_FIRST, MONTH_FIRST];

/**
 * هل تدلّ التواريخ المكتوبة نصّاً في العمود على ترتيب شهر/يوم؟ («3/25/2008»: الثاني فوق 12.)
 * { needed, monthFirst: أمثلة، dayFirst: أمثلة }. needed حين يوجد ولو مثالٌ واحد على شهر/يوم:
 * لا يُخمَّن، يُسأل المستخدم.
 */
export const dateOrderEvidence = (texts = []) => {
    const monthFirst = [], dayFirst = [];
    for (const text of texts) {
        const parts = slashParts(text);
        if (!parts) continue;
        const [a, b] = parts;
        if (a <= 12 && b > 12 && b <= 31 && monthFirst.length < 3) monthFirst.push(String(text).trim());
        else if (a > 12 && a <= 31 && b <= 12 && dayFirst.length < 3) dayFirst.push(String(text).trim());
    }
    return { needed: monthFirst.length > 0, monthFirst, dayFirst };
};

/** نصّ «اختر الترتيب» لسؤال المعاينة، أو null. */
export const dateOrderQuestion = (evidence) => (evidence?.needed
    ? `في عمود تاريخ الميلاد تواريخ مكتوبة شهراً ثم يوماً (${evidence.monthFirst.map((text) => `«${text}»`).join("، ")})`
        + (evidence.dayFirst.length ? ` وأخرى يوماً ثم شهراً (${evidence.dayFirst.map((text) => `«${text}»`).join("، ")})` : "")
        + " — اختر كيف كُتبت تواريخ الملف"
    : null);

export const DATE_ORDER_MISSING = "في الملف تواريخ ميلاد مكتوبة شهراً ثم يوماً — اختر ترتيب التاريخ في المعاينة ثم أكّد";

/**
 * التاريخ المكتوب نصّاً بالترتيب الذي اختاره المستخدم: «3/25/2008» شهراً/يوماً تُقرأ
 * «25/3/2008». وما ليس على هذه الصيغة يبقى كما هو.
 */
export const orderedDateText = (text, order = DAY_FIRST) => {
    if (order !== MONTH_FIRST) return text;
    const parts = slashParts(text);
    return parts ? `${parts[1]}/${parts[0]}/${parts[2]}` : text;
};

/** سنةٌ وحدها («2008» أو «08»): تبقى أول يناير منها، ويُنبَّه. */
export const isYearOnly = (text) => /^(\d{2}|\d{4})$/.test(toAsciiDigits(text).replace(/[مهـ]/g, "").trim());

export const yearOnlyNotice = (birth) => `سنة الميلاد وحدها في الملف — حُفظت ${arabicDate(birth)}`;

// ── الأسماء ───────────────────────────────────────────────────────────────

/** الاسم كما يُقارَن صفّاً بصفّ: «أحمد» و«احمد» واحد، والتشكيل والتطويل لا يفرّقان. */
export const foldedName = (...parts) => parts.join(" ")
    .replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .replace(/\s+/g, " ").trim();
