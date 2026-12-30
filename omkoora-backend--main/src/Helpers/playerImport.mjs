// ملف اللاعبين (uploadPlayersSheet): القراءة والخطة — والخطة نفسها للمعاينة وللكتابة
// (2026-12-30). كان الاستيراد يكتب صفّاً صفّاً بلا معاينة ولا معاملة، ويعدّ المكرّر والفاشل
// أعداداً بلا صفوفٍ ولا أسباب. القواعد المشتركة في sheetImport.mjs.
//
//   readPlayerFile(buffer)        → الصفوف كما قرأها النظام (بلا قاعدة بيانات)
//   planPlayerImport({ read, … }) → لكل صف: يُضاف، أو يُكمَل تاريخه، أو مكرّرٌ وأين، أو مرفوضٌ ولماذا
//
// والمستدعي يجمع ما تحتاجه الخطة من القاعدة (الأشخاص بالرقم المدني موحَّداً، وأين هم لاعبين،
// وأسماء لاعبي الفريق)، ويكتب الخطة في معاملةٍ واحدة بعد قفل الفريق.

import xlsx from "xlsx";
import { findHeaderCol, longNamePart, splitArabicName, toDateOnly } from "./memberSheet.mjs";
import { repairedBirth } from "./playerSheet.mjs";
import {
    DAY_FIRST, MONTH_FIRST, arabicDate, birthVerdict, cellValueText, civilKey, civilMatchKey, dateOrderEvidence, dateOrderQuestion,
    foldedName, isYearOnly, openBook, orderedDateText, otherSheetsNotice, readCivil, readPhone, yearOnlyNotice,
} from "./sheetImport.mjs";
import { muscatDate } from "./omanTime.mjs";

const NAME_HEADERS = ["الاسم", "اسم العضو", "الاسم الكامل", "الاسم الأول"];
const COLUMNS = {
    full:   ["الاسم", "اسم العضو", "الاسم الكامل"],
    first:  ["الاسم الأول"],
    second: ["الاسم الثاني"],
    third:  ["الاسم الثالث"],
    tribe:  ["القبيلة"],
    civil:  ["الرقم المدني"],
    birth:  ["تاريخ الميلاد"],
    phone:  ["رقم الهاتف", "الهاتف", "رقم الاتف", "الجوال", "رقم الجوال"],
};
const HEADER_SEARCH_ROWS = 15;
// أول الصفوف كما قرأها النظام — في المعاينة.
export const SAMPLE_ROWS = 10;

const squeeze = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

/**
 * يقرأ الملف صفوفاً: { sheetName, otherSheets, encoding, rows, birthTexts }.
 * rows: [{ line, first_name, second_name, third_name, tribe, civilRaw, phoneRaw, birthText, birthValue }]
 * — birthValue تاريخٌ من خانة تاريخٍ حقيقية (YYYY-MM-DD)، وإلا birthText نصّ الخانة.
 * يرمي Error برسالة عربية حين لا يُقرأ الملف أو لا عمود للاسم فيه.
 */
export const readPlayerFile = (buffer) => {
    const book = openBook(buffer);
    const { sheet, binary, date1904 } = book;
    if (!sheet?.["!ref"]) throw new Error("الملف فارغ");
    // الأسماء من نصّ العرض كما كانت. والرقم المدني والهاتف والتاريخ من قيم خاناتها، أدناه.
    const display = xlsx.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: "" });
    const start = xlsx.utils.decode_range(sheet["!ref"]).s;
    const cellAt = (i, col) => (col < 0 ? null : sheet[xlsx.utils.encode_cell({ r: start.r + i, c: start.c + col })]);

    let headerIdx = -1;
    for (let i = 0; i < Math.min(display.length, HEADER_SEARCH_ROWS); i++) {
        const cells = (display[i] || []).map(squeeze);
        if (NAME_HEADERS.some((name) => cells.includes(name))) { headerIdx = i; break; }
    }
    if (headerIdx === -1) throw new Error('لم يتم العثور على صف العناوين (يجب أن يحتوي عمود "الاسم").');
    const header = (display[headerIdx] || []).map(squeeze);
    const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, names]) => [key, findHeaderCol(header, names)]));
    if (at.full === -1 && at.first === -1) throw new Error('لم يتم العثور على عمود "الاسم" في الملف.');

    const text = (i, col) => (col >= 0 ? squeeze(display[i]?.[col]) : "");
    const rows = [];
    const birthTexts = [];
    for (let i = headerIdx + 1; i < display.length; i++) {
        let parts;
        if (at.first >= 0) parts = [text(i, at.first), text(i, at.second), text(i, at.third), text(i, at.tribe)];
        else parts = splitArabicName(text(i, at.full));
        const [first_name, second_name, third_name, tribe] = parts;

        const birthCell = cellAt(i, at.birth);
        let birthValue = null;
        let birthText = text(i, at.birth);
        if (binary && birthCell?.t === "n" && birthCell.z && xlsx.SSF.is_date(birthCell.z)) {
            const parsed = xlsx.SSF.parse_date_code(birthCell.v, { date1904 });
            birthValue = parsed ? toDateOnly(`${parsed.y}-${parsed.m}-${parsed.d}`) : null;
        } else if (birthText) birthTexts.push(birthText);

        const row = {
            line: start.r + i + 1,
            first_name, second_name, third_name, tribe,
            civilRaw: cellValueText(cellAt(i, at.civil)),
            phoneRaw: cellValueText(cellAt(i, at.phone)),
            birthText, birthValue,
        };
        if (!squeeze(parts.join(" ")) && !row.civilRaw && !row.birthText && !row.phoneRaw) continue;     // صفٌّ فارغ
        rows.push(row);
    }
    return {
        sheetName: book.sheetName, otherSheets: book.otherSheets, encoding: book.encoding,
        rows, birthTexts, dateOrder: dateOrderEvidence(birthTexts),
    };
};

/** تاريخ الصف: { birth, fromValue, unread, warning }. */
const rowBirth = (row, { dateOrder, today }) => {
    if (row.birthValue) {
        const verdict = birthVerdict(row.birthValue, { today });
        return { birth: verdict.birth, fromValue: Boolean(verdict.birth), unread: false, warning: verdict.warning };
    }
    if (!row.birthText) return { birth: null, fromValue: false, unread: false, warning: null };
    const read = toDateOnly(orderedDateText(row.birthText, dateOrder));
    if (!read) return { birth: null, fromValue: false, unread: true, warning: `تاريخ الميلاد «${row.birthText}» لم يُقرأ — تُرك فارغاً` };
    const verdict = birthVerdict(read, { today });
    if (!verdict.birth) return { birth: null, fromValue: false, unread: false, warning: verdict.warning };
    return { birth: verdict.birth, fromValue: false, unread: false, warning: isYearOnly(row.birthText) ? yearOnlyNotice(verdict.birth) : null };
};

/**
 * أين هذا الشخص لاعباً؟ { kind, message } — الأقرب أولاً: هذا الفريق، ففريقٌ آخر من النادي
 * باسمه، فنادٍ آخر (بلا اسمه)، فمحذوفٌ من فريق، فلا صفة له.
 */
const placeOf = (person, players, { teamId, clubId }) => {
    const live = players.filter((p) => !p.deleted);
    if (live.some((p) => p.id_team === teamId)) return { kind: "team", message: "مسجّل في هذا الفريق" };
    const ofClub = live.find((p) => clubId && p.id_club === clubId);
    if (ofClub) return { kind: "club", message: `مسجّل في فريق «${ofClub.team_name || "آخر"}» من النادي` };
    if (live.length) return { kind: "other", message: "مسجّل في نادٍ آخر" };
    const deleted = players.find((p) => p.deleted && (p.id_team === teamId || (clubId && p.id_club === clubId)));
    if (deleted) return { kind: "deleted", message: `لاعبٌ محذوف سابقاً من ${deleted.id_team === teamId ? "هذا الفريق" : `فريق «${deleted.team_name || "آخر"}»`} — لم يُضف من جديد` };
    if (players.length) return { kind: "deleted", message: "لاعبٌ محذوف سابقاً في نادٍ آخر — لم يُضف من جديد" };
    return { kind: "none", message: "الرقم المدني مسجّل في المنصة لشخصٍ ليس لاعباً في أي فريق — لم يُضف" };
};

/**
 * @param read      من readPlayerFile
 * @param people    الأشخاص الذين يطابق رقمهم المدني الموحَّد رقماً في الملف: [{ id, card_number, date_birth }]
 * @param players   سجلّات اللاعب لهؤلاء، ومعها المحذوفة: [{ id_person, id_team, id_club, team_name, deleted }]
 * @param teamNames لاعبو هذا الفريق الأحياء: [{ id, first_name, second_name, third_name, tribe, card_number, date_birth }]
 * @param dateOrder ترتيب التواريخ النصّية الذي اختاره المستخدم (dmy | mdy)
 * @returns الخطة — create وfill يُكتبان، وما سواهما يُعرض
 */
export const planPlayerImport = ({
    read, people = [], players = [], teamNames = [], teamId, clubId = null, dateOrder = null, today = muscatDate(),
}) => {
    const order = dateOrder === MONTH_FIRST ? MONTH_FIRST : DAY_FIRST;
    const playersOf = new Map();
    for (const player of players) playersOf.set(player.id_person, [...(playersOf.get(player.id_person) || []), player]);
    // الرقم الواحد لأكثر من شخص (مكرّرون قدامى): لاعب هذا الفريق أولاً، ثم من له سجلّ لاعبٍ حيّ.
    const rank = (person) => {
        const live = (playersOf.get(person.id) || []).filter((p) => !p.deleted);
        return live.some((p) => p.id_team === teamId) ? 0 : live.length ? 1 : 2;
    };
    // بلا أصفار البداية في الاتجاهين: «01234567» المخزَّن و1234567 في خانةٍ رقمية واحد (civilMatchKey).
    const byCivil = new Map();
    for (const person of people) {
        const key = civilMatchKey(person.card_number);
        if (!key) continue;
        const held = byCivil.get(key);
        if (!held || rank(person) < rank(held)) byCivil.set(key, person);
    }
    // لاعبو الفريق بأسمائهم: [{ id, card_number, date_birth }] لكل اسم.
    const teamByName = new Map();
    for (const person of teamNames) {
        const key = foldedName(person.first_name, person.second_name, person.third_name, person.tribe);
        if (key) teamByName.set(key, [...(teamByName.get(key) || []), person]);
    }
    // كم مرةً جاء كل اسمٍ في الملف: الاسم المكرّر لا يُكمَل به تاريخ أحد.
    const fileNames = new Map();
    for (const row of read.rows) {
        const key = foldedName(row.first_name, row.second_name, row.third_name, row.tribe);
        if (key) fileNames.set(key, (fileNames.get(key) || 0) + 1);
    }
    const isEmpty = (value) => String(value ?? "").trim() === "";

    const plan = {
        sheetName: read.sheetName,
        notices: [otherSheetsNotice(read.sheetName, read.otherSheets)].filter(Boolean),
        dateOrder: { needed: read.dateOrder.needed, question: dateOrderQuestion(read.dateOrder), chosen: dateOrder || null },
        total: 0, create: [], fill: [], duplicates: [], rejected: [], warnings: [], sample: [], birthUnread: 0, birthUpdated: 0, tooLong: 0, tooLongRows: [],
    };
    const civilLine = new Map(), nameLine = new Map();

    for (const row of read.rows) {
        plan.total++;
        const name = squeeze([row.first_name, row.second_name, row.third_name, row.tribe].join(" "));
        const issue = (list, message) => list.push({ line: row.line, name, message });
        const civil = readCivil(row.civilRaw);
        const phone = readPhone(row.phoneRaw);
        const birth = rowBirth(row, { dateOrder: order, today });
        if (birth.unread) plan.birthUnread++;
        if (plan.sample.length < SAMPLE_ROWS) {
            plan.sample.push({ line: row.line, name, civil: civil.key || null, birth: birth.birth ? arabicDate(birth.birth) : null, birthNote: birth.warning, phone: phone.value });
        }

        if (!name) { issue(plan.rejected, "لا اسم في الصف"); continue; }
        if (civil.reject) { issue(plan.rejected, civil.reject); continue; }
        const longName = longNamePart([row.first_name, row.second_name, row.third_name, row.tribe]);
        if (longName) {
            plan.tooLong++;
            if (plan.tooLongRows.length < 50) plan.tooLongRows.push(`الصف ${row.line}: ${longName.message} — لم يُضف`);
            issue(plan.rejected, `${longName.message} — صحّح الاسم في الملف ثم ارفعه`);
            continue;
        }

        const folded = foldedName(name);
        const match = civilMatchKey(civil.key);
        if (civil.key) {
            if (civilLine.has(match)) { issue(plan.duplicates, `الرقم المدني مكرّر في الملف مع الصف ${civilLine.get(match)}`); continue; }
            civilLine.set(match, row.line);
        } else if (nameLine.has(folded)) {
            issue(plan.duplicates, `الاسم نفسه في الصف ${nameLine.get(folded)}، ولا رقم مدني يميّزه`);
            continue;
        }
        if (!nameLine.has(folded)) nameLine.set(folded, row.line);

        const known = civil.key ? byCivil.get(match) : null;
        if (known) {
            const place = placeOf(known, playersOf.get(known.id) || [], { teamId, clubId });
            // إعادة رفع الملف تكمل تاريخ ميلاد لاعب هذا الفريق، وتصحّح المقلوب من خانة تاريخٍ حقيقية —
            // لاعبٍ في هذا الفريق وحده. وسجلّ عضويته في نادي الفريق بالشرط نفسه، ولو كان تاريخه هو صحيحاً.
            const stored = String(known.date_birth ?? "").trim();
            const fixed = place.kind === "team" ? repairedBirth(known.date_birth, birth.birth, { fromValue: birth.fromValue }) : null;
            if (place.kind === "team" && birth.birth && (fixed || stored) === birth.birth) {
                plan.fill.push({
                    line: row.line, name, personId: known.id, storedCard: known.card_number, civil: civil.key,
                    before: stored, after: fixed || null, birth: birth.birth, fromValue: birth.fromValue,
                });
            }
            if (fixed) plan.birthUpdated++;
            const birthNote = place.kind === "team" && birth.warning ? ` (${birth.warning})` : "";
            issue(plan.duplicates, fixed ? `${place.message} — يُكمَل تاريخ ميلاده ${arabicDate(fixed)}` : `${place.message}${birthNote}`);
            continue;
        }
        const namesakes = teamByName.get(folded) || [];
        if (!civil.key && namesakes.length) {
            // صفٌّ بلا رقم مدني ولاعبٌ في الفريق بالاسم نفسه (2026-12-30): إعادة رفع الملف تكمل تاريخه
            // الفارغ — حين يكون اللاعب وحده بهذا الاسم في الفريق، وبلا رقمٍ مدني، والاسم لا يتكرّر في
            // الملف. ويملأ الفارغ وحده: تاريخٌ موجود لا يُصحَّح بالاسم وحده، ولو كان مقلوباً.
            const [only] = namesakes;
            let message = "مسجّل في هذا الفريق بالاسم نفسه (لا رقم مدني في الصف)";
            if (birth.birth) {
                if ((fileNames.get(folded) || 0) > 1) {
                    message += " — والاسم مكرّر في الملف، فلم يُكمَل تاريخ ميلاده: اكتب الرقم المدني في الصف";
                } else if (namesakes.length > 1) {
                    message = `في هذا الفريق ${namesakes.length} لاعبين بالاسم نفسه — لم يُكمَل تاريخ الميلاد: اكتب الرقم المدني في الصف ليُعرف صاحبه`;
                } else if (!civilKey(only.card_number) && isEmpty(only.date_birth)) {
                    plan.fill.push({
                        line: row.line, name, personId: only.id, storedCard: null, civil: "", byName: true,
                        before: "", after: birth.birth, birth: birth.birth, fromValue: birth.fromValue,
                    });
                    plan.birthUpdated++;
                    message = `مسجّل في هذا الفريق بالاسم نفسه — يُكمَل تاريخ ميلاده ${arabicDate(birth.birth)}`;
                }
            }
            issue(plan.duplicates, birth.warning ? `${message} (${birth.warning})` : message);
            continue;
        }
        // رقمٌ مدني لا نعرفه، وفي الفريق لاعبٌ بالاسم نفسه بلا رقم: يُضاف، ويُنبَّه — ولا يُملأ رقم ذاك.
        if (civil.key && namesakes.some((person) => !civilKey(person.card_number))) {
            issue(plan.warnings, "في الفريق لاعب بالاسم نفسه بلا رقم مدني — قد يكون هو نفسه");
        }

        const notes = [civil.warning, phone.warning, birth.warning].filter(Boolean);
        notes.forEach((message) => issue(plan.warnings, message));
        plan.create.push({
            line: row.line,
            person: {
                first_name: row.first_name || "", second_name: row.second_name || "", third_name: row.third_name || "", tribe: row.tribe || "",
                card_number: civil.key || null,
                phone: phone.value || "",
                date_birth: birth.birth || "",
            },
        });
    }
    return plan;
};

/** الصفوف التي تُعرض — الأقدم صفّاً أولاً: مرفوض، مكرّر، تنبيه. */
export const planIssues = (plan) => [
    ...plan.rejected.map((one) => ({ ...one, kind: "rejected" })),
    ...plan.duplicates.map((one) => ({ ...one, kind: "duplicate" })),
    ...plan.warnings.map((one) => ({ ...one, kind: "warning" })),
].sort((a, b) => a.line - b.line);

// ما يُعرض من الصفوف ذات الملاحظات — وما بعدها يُذكر عدده (issuesTotal).
export const MAX_ISSUES = 300;

/**
 * نتيجة uploadPlayersSheet من الخطة: في المعاينة ما سيُكتب (toCreate)، وبعد الكتابة ما كُتب
 * (created). والحقول القديمة (numberOfPerson…، tooLongRows) باقية للوحاتٍ لم تُحدَّث بعد.
 */
export const playersSheetResult = (plan, { dryRun, importId = null, written = null }) => {
    const issues = planIssues(plan);
    const created = written ? written.created : 0;
    return {
        dryRun: Boolean(dryRun),
        importId,
        numberOfPersonCreated: created,
        numberOfPersonRefused: plan.duplicates.length + plan.rejected.length,
        created,
        toCreate: plan.create.length,
        duplicates: plan.duplicates.length,
        rejected: plan.rejected.length,
        failed: 0,
        warnings: plan.warnings.length,
        total: plan.total,
        birthUnread: plan.birthUnread,
        birthUpdated: written ? written.birthUpdated : plan.birthUpdated,
        membersBirthUpdated: written ? written.membersBirthUpdated : null,
        tooLong: plan.tooLong,
        tooLongRows: plan.tooLongRows,
        sheetName: plan.sheetName,
        notices: plan.notices,
        dateOrderNeeded: plan.dateOrder.needed,
        dateOrderQuestion: plan.dateOrder.question,
        dateOrder: plan.dateOrder.chosen,
        sample: plan.sample,
        issues: issues.slice(0, MAX_ISSUES),
        issuesTotal: issues.length,
    };
};
