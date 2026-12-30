// ملف Excel لأعضاء النادي: يضيف الجدد ويحدّث الموجودين (العميل، 2026-12-13:
// «إمكانية رفع ملف Excel لإضافة الأعضاء وتحديث بياناتهم»). كان الاستيراد يتخطّى
// من وُجد رقمه ولا يحدّث شيئاً.
//
// قرارات محضة، بلا قاعدة بيانات: readMemberSheet تقرأ الملف صفوفاً، وplanMemberSheet
// تقول لكل صف: عضوٌ جديد، أم تحديث، أم بلا تغيير، أم صفٌّ لا يُطبَّق ولماذا.
// والمعاينة والتنفيذ يأخذان الخطة نفسها، فما رآه النادي هو ما يُكتب.
//
// قواعد التحديث:
//   — العضو يُعرف برقمه المدني، ثم برقم عضويته ومعه اسمه. رقم العضوية وحده لا يكفي:
//     ملفٌّ بترقيمٍ آخر يكتب بيانات شخصٍ فوق بيانات غيره.
//   — الخانة الفارغة لا تمحو شيئاً، والعمود الغائب كذلك.
//   — رقم العضوية لا يتغيّر أبداً، والرقم المدني المسجَّل لا يُستبدل من ملف.

//
// وعلى قواعد ملف اللاعبين (sheetImport.mjs، 2026-12-30): الرقم المدني بأرقامٍ إنجليزية بلا فواصل،
// وفيه حروف يُتخطّى صفّه؛ والهاتف موحَّداً؛ وتاريخ ميلادٍ في المستقبل أو بعمرٍ غير معقول لا يُكتب؛
// وتواريخ نصّية شهراً/يوماً يُسأل عن ترتيبها؛ وأوراقٌ أخرى فيها بيانات يُنبَّه إليها؛ وCSV بترميز
// windows-1256 يُقرأ صحيحاً.

import xlsx from "xlsx";
import { earnsNumber, parseMembershipNumber } from "./membershipNumber.mjs";
import { FIELD_LABELS as COLUMN_LABELS, charCount, letters } from "./fieldLimits.mjs";
import {
    DAY_FIRST, MONTH_FIRST, UNREADABLE_ENCODING, arabicDate, birthVerdict, cellValueText, civilKey, civilMatchKey, dateOrderEvidence, dateOrderQuestion,
    isYearOnly, openBook, orderedDateText, otherSheetsNotice, readCivil, readPhone, yearOnlyNotice,
} from "./sheetImport.mjs";
import { muscatDate } from "./omanTime.mjs";

const toAsciiDigits = (text) => String(text ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));

const squeeze = (text) => String(text ?? "").replace(/\s+/g, " ").trim();

// ── قراءة القيم (مشتركة مع استيراد اللاعبين في Club.mjs) ─────────────────

const NAME_TITLES = new Set(["الشيخ", "السيد", "الدكتور", "الاستاذ", "الأستاذ", "المهندس", "الحاج", "المكرم", "معالي", "سعادة", "د", "م", "أ"]);
// كلمةٌ لا تقوم وحدها اسماً: «عبد الله» اسمٌ واحد لا اسمان، و«آل سعيد» قبيلة واحدة.
const NAME_PREFIXES = new Set(["عبد", "أبو", "ابو", "أم", "ام", "آل", "ال", "بن", "ابن", "بنت", "بني"]);
// أعمدة الاسم في people وassemblies: varchar(20).
export const PART_LENGTH = 20;
const NAME_PARTS = ["first_name", "second_name", "third_name", "tribe"];

/**
 * أول جزءٍ من الاسم أطول من عموده: { field, label, length, message } أو null. كان الجزء يُقصّ
 * إلى 20 حرفاً بصمت، فيُحفظ اسمٌ مبتور لا يعرف أحدٌ أنه بُتر (2026-12-30).
 */
export const longNamePart = (parts) => {
    for (const [index, part] of parts.entries()) {
        const length = charCount(part);
        if (length <= PART_LENGTH) continue;
        const field = NAME_PARTS[index];
        const label = COLUMN_LABELS[field];
        return { field, label, length, message: `«${label}» في الملف ${letters(length)}، وخانته ${letters(PART_LENGTH)} على الأكثر` };
    }
    return null;
};

const nameTokens = (raw) => {
    const tokens = squeeze(String(raw ?? "").replace(/[/.]/g, " ")).split(" ").filter(Boolean);
    while (tokens.length && NAME_TITLES.has(tokens[0])) tokens.shift();
    return tokens;
};

/** الاسم الكامل إلى [الأول، الثاني، الثالث، القبيلة] — كاملةً: ما زاد على عموده يقوله longNamePart. */
export const splitArabicName = (raw) => {
    const units = [];
    let pending = [];
    for (const token of nameTokens(raw)) {
        pending.push(token);
        if (NAME_PREFIXES.has(token)) continue;
        units.push(pending.join(" "));
        pending = [];
    }
    if (pending.length) units.push(pending.join(" "));
    if (!units.length) return ["", "", "", ""];
    const [first] = units;
    const tribe = units.length > 1 ? units[units.length - 1] : "";
    const [second = "", third = ""] = units.slice(1, -1);
    return [first, second, third, tribe];
};

const validDate = (y, m, d) => {
    const [yi, mi, di] = [y, m, d].map((part) => parseInt(part, 10));
    if (!(yi >= 1300 && yi <= 2100) || !(mi >= 1 && mi <= 12) || !(di >= 1 && di <= 31)) return null;
    const date = new Date(Date.UTC(yi, mi - 1, di));
    // 31 فبراير ليس تاريخاً، وقاعدة البيانات ترفضه فتُفشل الملف كله.
    if (date.getUTCMonth() !== mi - 1 || date.getUTCDate() !== di) return null;
    const pad = (n) => String(n).padStart(2, "0");
    return `${yi}-${pad(mi)}-${pad(di)}`;
};

const century = (yy) => (parseInt(yy, 10) < 30 ? `20${yy}` : `19${yy}`);

/** تاريخٌ تقبله قاعدة البيانات أو null. السنة وحدها تصير أول يناير منها. */
export const toDateOnly = (raw) => {
    const s = toAsciiDigits(raw).replace(/[مهـ]/g, "").trim();
    if (!s) return null;
    const parts = s.split(/[/-]/).map((x) => x.trim()).filter(Boolean);
    if (parts.length >= 3) {
        let [d, m, y] = parts;
        if (parts[0].length === 4) [y, m, d] = parts;
        if (/^\d{2}$/.test(y)) y = century(y);
        return /^\d{4}$/.test(y) ? validDate(y, m, d) : null;
    }
    if (/^\d{4}$/.test(s)) return validDate(s, 1, 1);
    if (/^\d{2}$/.test(s)) return validDate(century(s), 1, 1);
    return null;
};

const MEMBER_TYPES = { "منتنسب": "منتسب", "نتسب": "منتسب", "انتساب": "منتسب" };
export const normMemberType = (value) => {
    const s = squeeze(value);
    return s && s.length <= 50 ? MEMBER_TYPES[s] || s : null;
};

export const cleanPhone = (value) => {
    const s = squeeze(value);
    return /\d/.test(s) ? s.slice(0, 20) : null;        // «متوفي» ليس هاتفاً
};

const GENDERS = { "ذكر": "male", male: "male", "أنثى": "female", "انثى": "female", "أنثي": "female", "انثي": "female", female: "female" };

/** رقم العمود من عنوانه — أول عنوانٍ من القائمة يوجد في الصف، أو -1. */
export const findHeaderCol = (headerRow, names) => {
    for (const name of names) {
        const index = headerRow.findIndex((h) => squeeze(h) === name);
        if (index >= 0) return index;
    }
    return -1;
};

// ── قراءة الملف ──────────────────────────────────────────────────────────

const COLUMNS = {
    name:         ["الاسم", "اسم العضو", "الاسم الكامل"],
    number:       ["رقم العضوية", "رقم العضويه", "رقم العضو"],
    card:         ["الرقم المدني", "رقم البطاقة المدنية", "رقم البطاقة"],
    birth:        ["تاريخ الميلاد"],
    phone:        ["رقم الهاتف", "الهاتف", "رقم الاتف", "الجوال", "رقم الجوال"],
    type:         ["نوع العضوية"],
    joined:       ["تاريخ الانتساب", "تاريخ العضوية"],
    subscribed:   ["تاريخ الاشتراك"],
    gender:       ["الجنس"],
};

const HEADER_SEARCH_ROWS = 15;

/**
 * نصّ الخلية كما قصده كاتبها. عرض Excel يخدع: خانة تاريخٍ تُعرض «1/15/90» فتُقرأ
 * يوماً وشهراً معكوسين، ورقم هاتف طويل يُعرض «9.7E+10». فالتاريخ من قيمته، والرقم كاملاً.
 */
const cellText = (cell, date1904) => {
    if (!cell || cell.t === "e" || cell.v === undefined || cell.v === null) return "";
    if (cell.t === "n" && cell.z && xlsx.SSF.is_date(cell.z)) {
        const parsed = xlsx.SSF.parse_date_code(cell.v, { date1904 });
        return parsed ? `${parsed.y}-${parsed.m}-${parsed.d}` : "";
    }
    // الرقم كاملاً، وبأصفار بدايته إن كانت خانته بتنسيق «00000000» (sheetImport.cellValueText).
    if (cell.t === "n") return cellValueText(cell);
    const text = squeeze(cell.v);
    return /^[-–—_]+$/.test(text) ? "" : text;          // «-» في ملفّنا المصدَّر تعني: لا شيء
};

/**
 * صفوف الملف: [{ line, name, number, card, birth, phone, type, joined, subscribed, gender }]
 * نصوصاً كما كُتبت، وline رقم الصف كما يراه المستخدم في Excel.
 * يرمي Error برسالة عربية حين لا يُقرأ الملف.
 */
export const readMemberFile = (buffer) => {
    let book;
    try {
        book = openBook(buffer);
    } catch (error) {
        throw new Error(error?.message === UNREADABLE_ENCODING ? UNREADABLE_ENCODING : "تعذّر قراءة الملف — ارفع ملف Excel بصيغة ‎.xlsx أو ‎.xls");
    }
    const { sheet, date1904 } = book;
    if (!sheet?.["!ref"]) throw new Error("الملف فارغ");
    const range = xlsx.utils.decode_range(sheet["!ref"]);

    const textRow = (r) => {
        const cells = [];
        for (let c = range.s.c; c <= range.e.c; c++) cells.push(cellText(sheet[xlsx.utils.encode_cell({ r, c })], date1904));
        return cells;
    };

    let headerRow = -1;
    let header = [];
    for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + HEADER_SEARCH_ROWS); r++) {
        header = textRow(r);
        if (findHeaderCol(header, COLUMNS.name) !== -1) { headerRow = r; break; }
    }
    if (headerRow === -1) throw new Error("لم يُعثر على صفّ العناوين — يجب أن يكون في الملف عمود «الاسم»");

    const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, names]) => [key, findHeaderCol(header, names)]));
    const rows = [];
    for (let r = headerRow + 1; r <= range.e.r; r++) {
        const cells = textRow(r);
        const row = Object.fromEntries(Object.entries(at).map(([key, index]) => [key, index >= 0 ? cells[index] : ""]));
        if (row.name || row.number || row.card) rows.push({ line: r + 1, ...row });
    }
    return { rows, sheetName: book.sheetName, otherSheets: book.otherSheets, encoding: book.encoding };
};

/** صفوف الملف وحدها (readMemberFile). */
export const readMemberSheet = (buffer) => readMemberFile(buffer).rows;

/**
 * هل تدلّ التواريخ المكتوبة نصّاً في الملف على شهر/يوم؟ خانة التاريخ الحقيقية تُقرأ «سنة-شهر-يوم»
 * (cellText) فلا تدخل في الحساب؛ والنصّ «3/25/2008» يدخل.
 */
export const memberDateEvidence = (rows = []) =>
    dateOrderEvidence(rows.flatMap((row) => [row.birth, row.joined, row.subscribed]).filter(Boolean));

// ── الخطة ────────────────────────────────────────────────────────────────

// أول الصفوف كما قرأها النظام — في المعاينة.
const SAMPLE_ROWS = 10;

const PARTS = ["first_name", "second_name", "third_name", "tribe"];
const FIELD_LABELS = {
    name: "الاسم", card_number: "الرقم المدني", phone: "رقم الهاتف", date_birth: "تاريخ الميلاد",
    type: "نوع العضوية", membership_date: "تاريخ الانتساب", subscription_date: "تاريخ الاشتراك", gender: "الجنس",
};

// الرقم المدني كما يُحفظ (sheetImport.civilKey): أرقامٌ إنجليزية بلا مسافاتٍ ولا فواصل. وكما يُقارَن —
// بالمخزَّن وداخل الملف — بلا أصفار البداية أيضاً (civilMatchKey)، فيُعرف العضو المخزَّن رقمه بأرقامٍ
// عربية أو بمسافات أو بصفرٍ في أوله أُسقط من خانةٍ رقمية.
const cardKey = (value) => civilKey(value);
const cardMatch = (value) => civilMatchKey(value);

const fullName = (member) => squeeze(PARTS.map((part) => member[part] || "").join(" "));
/** الاسم كما يُقارَن شخصاً بشخص: «أحمد» و«احمد» واحد، و«بن» لا تفرّق. */
const foldedTokens = (name) => nameTokens(name)
    .map((token) => token.replace(/[ً-ْـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه"))
    .filter((token) => !["بن", "ابن", "بنت"].includes(token));
const nameKey = (name) => foldedTokens(name).join(" ");

/** الاسم الأول نفسه ومعه اسمٌ آخر مشترك: تصحيحٌ لاسمه، لا شخصٌ آخر. */
export const looksSamePerson = (one, other) => {
    const [a, b] = [foldedTokens(one), foldedTokens(other)];
    if (!a.length || !b.length || a[0] !== b[0]) return false;
    const rest = new Set(b.slice(1));
    return a.slice(1).some((token) => rest.has(token)) || (a.length === 1 && b.length === 1);
};

/** أجزاء الاسم الجديد — بتقسيم العضو الحالي إن بقي عدد كلماته، فلا يُعاد تقسيم اسمٍ صُحّح حرفٌ فيه. */
const nameParts = (name, member) => {
    const tokens = nameTokens(name);
    const sizes = member ? PARTS.map((part) => nameTokens(member[part]).length) : [];
    if (member && sizes.reduce((sum, n) => sum + n, 0) === tokens.length) {
        let from = 0;
        const parts = sizes.map((size) => tokens.slice(from, (from += size)).join(" "));
        if (parts.every((part) => part.length <= PART_LENGTH)) return parts;
    }
    return splitArabicName(name);
};

const YEAR_ONLY = /^(\d{2}|\d{4})$/;

/** ما في الصف من حقول، مقروءةً — وما لم يُقرأ منها، وما يُنبَّه إليه. */
const readFields = (row, { order = DAY_FIRST, today = muscatDate() } = {}) => {
    const unread = [];
    const notes = [];
    const date = (raw, label) => {
        if (!raw) return null;
        const value = toDateOnly(orderedDateText(raw, order));
        if (!value) unread.push(label);
        return value;
    };
    const gender = row.gender ? GENDERS[squeeze(row.gender).toLowerCase()] || null : null;
    if (row.gender && !gender) unread.push(FIELD_LABELS.gender);
    // تاريخ ميلادٍ في المستقبل أو بعمرٍ غير معقول لا يُكتب (2026-12-30).
    const verdict = birthVerdict(date(row.birth, FIELD_LABELS.date_birth), { today });
    if (verdict.warning) notes.push(verdict.warning);
    const phone = readPhone(row.phone, { max: 20 });
    if (phone.warning) notes.push(phone.warning);
    return {
        notes,
        fields: {
            phone: phone.value,
            date_birth: verdict.birth,
            type: normMemberType(row.type),
            membership_date: date(row.joined, FIELD_LABELS.membership_date),
            subscription_date: date(row.subscribed, FIELD_LABELS.subscription_date),
            gender,
        },
        // سنةٌ وحدها في الملف لا تستبدل تاريخاً كاملاً من السنة نفسها.
        yearOnly: {
            date_birth: YEAR_ONLY.test(toAsciiDigits(row.birth)),
            membership_date: YEAR_ONLY.test(toAsciiDigits(row.joined)),
            subscription_date: YEAR_ONLY.test(toAsciiDigits(row.subscribed)),
        },
        unread,
    };
};

const changesFor = (member, row, { fields, yearOnly }) => {
    const changes = {};
    const labels = [];
    let longName = null;
    if (row.name && squeeze(nameTokens(row.name).join(" ")) !== squeeze(nameTokens(fullName(member)).join(" "))) {
        const parts = nameParts(row.name, member);
        longName = longNamePart(parts);
        if (!longName && squeeze(parts.join(" ")) !== fullName(member)) {
            PARTS.forEach((part, index) => { changes[part] = parts[index]; });
            labels.push("name");
        }
    }
    Object.entries(fields).forEach(([key, value]) => {
        if (!value) return;
        const current = String(member[key] ?? "").trim();
        if (current === String(value)) return;
        if (yearOnly[key] && current.slice(0, 4) === value.slice(0, 4)) return;
        changes[key] = value;
        labels.push(key);
    });
    return { changes, labels, longName };
};

/**
 * @param {object[]} rows     من readMemberSheet
 * @param {object[]} members  أعضاء النادي جميعاً، ومنهم المحذوفون (deleted: true)
 * @param {Set<string>} [former] أرقامٌ كانت لأعضاء قبل إعادة ترقيم النادي (scripts/renumber-members.mjs)
 *                       ولا يحملها أحدٌ الآن: ملفٌّ قديم يحملها لا يُنشئ بها عضواً ولا يرفع العدّاد.
 * @param {Set<string>} [held]   أعضاءٌ أُخرجوا من الدفتر بلا رقم حتى يعطيه النادي: لا يُرقَّمون تلقائياً.
 * @returns {{
 *   create: { line:number, number:string|null, fields:object }[],
 *   update: { id:string, line:number, changes:object, number?:string|null, assignNumber:boolean }[],
 *   unchanged: number,
 *   changedFields: { label:string, count:number }[],
 *   issues: { line:number, name:string, message:string, skipped:boolean }[],
 * }}
 */
export const planMemberSheet = ({
    rows = [], members = [], former = new Set(), held = new Set(), dateOrder = null, today = muscatDate(), sheet = null,
} = {}) => {
    const order = dateOrder === MONTH_FIRST ? MONTH_FIRST : DAY_FIRST;
    const evidence = memberDateEvidence(rows);
    const byCard = new Map(), byNumber = new Map(), byName = new Map();
    // الحيّ يسبق المحذوف: من حُذف ثم أُعيد تسجيله يُحدَّث سجلّه الحيّ.
    [...members].sort((a, b) => Number(Boolean(a.deleted)) - Number(Boolean(b.deleted))).forEach((member) => {
        const card = cardMatch(member.card_number);
        const number = parseMembershipNumber(member.membership_number);
        if (card && !byCard.has(card)) byCard.set(card, member);
        if (number && !byNumber.has(number)) byNumber.set(number, member);
        const name = nameKey(fullName(member));
        if (!member.deleted && !member.left && name) byName.set(name, [...(byName.get(name) || []), member]);
    });

    const plan = {
        create: [], update: [], unchanged: 0, issues: [], sample: [],
        sheetName: sheet?.sheetName ?? null,
        notices: [otherSheetsNotice(sheet?.sheetName, sheet?.otherSheets)].filter(Boolean),
        dateOrder: { needed: evidence.needed, question: dateOrderQuestion(evidence), chosen: dateOrder || null },
    };
    const counts = new Map();
    const cardLine = new Map(), numberLine = new Map(), memberLine = new Map();

    rows.forEach((row) => {
        const name = squeeze(row.name);
        const note = (message) => plan.issues.push({ line: row.line, name, message, skipped: false });
        const skip = (message) => plan.issues.push({ line: row.line, name, message, skipped: true });

        // الرقم المدني فيه حروف: الصف لا يُطبَّق (كان يُطبَّق بلا رقمه). وطولٌ غير معتاد تنبيه.
        const civil = readCivil(row.card);
        const card = civil.key;
        const read = readFields(row, { order, today });
        if (plan.sample.length < SAMPLE_ROWS) {
            plan.sample.push({
                line: row.line, name, civil: card || null, phone: read.fields.phone,
                birth: read.fields.date_birth ? arabicDate(read.fields.date_birth) : null,
                birthNote: read.notes.find((text) => /الميلاد|هجرية|العمر/.test(text)) || null,
            });
        }
        if (civil.reject) return skip(civil.reject);
        if (civil.warning) note(civil.warning);
        let number = parseMembershipNumber(row.number);
        if (number === false) { note("رقم العضوية غير صالح (أرقامٌ، ستّ خانات على الأكثر) — لم يُؤخذ به"); number = null; }
        if (number && former.has(number) && !byNumber.has(number)) {
            note(`رقم العضوية ${number} رقمٌ قديم من قبل إعادة ترقيم النادي — لم يُؤخذ به`);
            number = null;
        }

        const match = cardMatch(card);
        const before = (match && cardLine.get(match)) || (number && numberLine.get(number));
        if (before) return skip(`مكرّر في الملف مع الصف ${before}`);
        if (match) cardLine.set(match, row.line);
        if (number) numberLine.set(number, row.line);

        const ofCard = match ? byCard.get(match) : null;
        const ofNumber = number ? byNumber.get(number) : null;
        if (ofCard && ofNumber && ofCard.id !== ofNumber.id && !ofNumber.deleted && !ofCard.deleted) {
            return skip(`الرقم المدني لعضو ورقم العضوية ${number} لعضوٍ آخر — صحّح أحدهما`);
        }

        let member = ofCard;
        if (!member && ofNumber) {
            if (ofNumber.deleted) return skip(`رقم العضوية ${number} لعضوٍ محذوف، ولا يُعاد استخدامه — اترك الخانة فارغة ليأخذ رقماً جديداً`);
            if (card && cardKey(ofNumber.card_number)) return skip(`رقم العضوية ${number} مسجَّل لعضوٍ برقم مدني آخر`);
            if (name && !looksSamePerson(name, fullName(ofNumber))) return skip(`رقم العضوية ${number} مسجَّل لعضوٍ باسمٍ آخر`);
            member = ofNumber;
        }

        if (read.unread.length) note(`لم يُقرأ: ${read.unread.join("، ")} — ${member ? "بقي كما هو" : "تُرك فارغاً"}`);
        read.notes.forEach((text) => note(text));
        if (!member && read.fields.date_birth && isYearOnly(row.birth)) note(yearOnlyNotice(read.fields.date_birth));

        if (member) {
            if (member.deleted) return skip("عضوٌ محذوف من العضوية — أضفه من «إضافة عضو» إن أردت إعادته");
            // سجلّه باقٍ ورقمه له، ولا سجلّ ثانٍ له في النادي (2026-12-27).
            if (member.left) return skip("عضوٌ سابق انتقل إلى نادٍ آخر — تعود عضويته برقمه إن عاد بانتقالٍ دائم");
            if (!earnsNumber(member.status)) return skip("له طلب تسجيل لم يُعتمد بعد — يُقرَّر من «الطلبات»");
            if (memberLine.has(member.id)) return skip(`مكرّر في الملف مع الصف ${memberLine.get(member.id)}`);
            memberLine.set(member.id, row.line);

            const { changes, labels, longName } = changesFor(member, row, read);
            if (longName) note(`${longName.message} — بقي الاسم كما هو`);
            if (card && !cardKey(member.card_number)) { changes.card_number = card; labels.push("card_number"); }
            const current = parseMembershipNumber(member.membership_number) || member.membership_number || null;
            if (current && number && current !== number) note(`رقم عضويته ${current} ولا يتغيّر — لم يُؤخذ بالرقم ${number}`);
            // عضوٌ أُخرج من الدفتر بلا رقم: يأخذ رقماً حرّاً كتبه النادي في الملف، ولا يُرقَّم تلقائياً.
            const waits = !current && held.has(member.id) && !(number && !byNumber.has(number));
            if (waits) note("بلا رقم عضوية حتى يعطيه النادي — اكتب رقمه في الملف ليأخذه");
            const assignNumber = !current && !waits;

            if (!labels.length && !assignNumber) { plan.unchanged++; return null; }
            labels.forEach((key) => counts.set(key, (counts.get(key) || 0) + 1));
            return plan.update.push({
                id: member.id, line: row.line, changes, assignNumber,
                number: assignNumber && number && !byNumber.has(number) ? number : null,
            });
        }

        if (!name) return skip("لا اسم في الصف");
        // بلا رقمٍ يُعرف به، أو برقمٍ مدني لا نعرفه، والاسم نفسه مسجَّل: الأرجح أنه هو.
        const namesakes = (byName.get(nameKey(name)) || []).filter((m) => !card || !cardKey(m.card_number));
        if (!number && namesakes.length) {
            const known = namesakes[0].membership_number;
            return skip(`عضوٌ بالاسم نفسه مسجَّل${known ? ` (رقم عضويته ${known})` : ""} — اكتب رقم عضويته في الصف ليُحدَّث`);
        }

        const [first_name, second_name, third_name, tribe] = nameParts(name, null);
        const longName = longNamePart([first_name, second_name, third_name, tribe]);
        if (longName) return skip(`${longName.message} — صحّح الاسم في الملف ثم ارفعه`);
        const { fields } = read;
        return plan.create.push({
            line: row.line,
            number,
            fields: {
                first_name, second_name, third_name, tribe,
                card_number: card || null,
                phone: fields.phone, date_birth: fields.date_birth, type: fields.type,
                membership_date: fields.membership_date,
                // عضوٌ بلا عمود اشتراك: اشتراكه من يوم انتسابه، كما كان الاستيراد يفعل.
                subscription_date: fields.subscription_date || fields.membership_date,
                gender: fields.gender || "male",
            },
        });
    });

    plan.changedFields = [...counts].map(([key, count]) => ({ label: FIELD_LABELS[key], count }));
    return plan;
};
