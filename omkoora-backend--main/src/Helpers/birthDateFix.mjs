// قرارات إصلاح تواريخ الميلاد — دوالّ محضة يستعملها scripts/fix-birth-dates.mjs، وتُختبر بلا قاعدة.
//
//   (أ) المقلوب الصريح YYYY-DD-MM (الخانة الوسطى فوق 12) ← YYYY-MM-DD.
//   (ب) رقم يوم Excel ← YYYY-MM-DD.
//   (ج) «سليم الشكل» في دفعات الاستيراد المقلوبة: لا يُعرف من التاريخ وحده. يُقترح قلبه
//       لدفعةِ فريقٍ (يوم الإنشاء + الفريق) فقط حين تشهد الدفعة كلها أنها مقلوبة:
//       - لو كانت الدفعة كلها YYYY-DD-MM لكان المقلوب الصريح فيها نحو 61% (أيام 13–31
//         من كل شهر = 221 يوماً من 365)، وما بقي خانته الأخيرة شهرٌ (≤ 12) دائماً.
//       - فالشرط: عددٌ كافٍ، ونسبة المقلوب الصريح قريبة من 61%، ولا تاريخ «سليم» خانته
//         الأخيرة فوق 12 (هذا لا يكون في دفعة مقلوبة كلها).
//       - ولا يُقلب سجلٌّ عُدّل بعد الاستيراد (updatedAt بعد createdAt).
//   (د) ملء assemblies.date_birth الفارغ من people لمن تطابق رقمه المدني.

import { formatBirthDate, readBirthDate } from "./birthDate.mjs";

export const REASONS = {
    swapped: "swapped",
    excel: "excel",
    ambiguous: "ambiguous_batch",
    member: "member_from_person",
};

const pad = (n) => String(n).padStart(2, "0");
const ymd = ({ y, m, d }) => `${y}-${pad(m)}-${pad(d)}`;
const dayNumber = ({ y, m, d }) => y * 10000 + m * 100 + d;

/** اليوم {y, m, d} من Date بتقويمه المحلي. */
export const todayOf = (now = new Date()) => ({ y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() });

const notFuture = (date, today) => dayNumber(date) <= dayNumber(today);

/** نوع القيمة للعدّ، و«Invalid Date» وحدها لأنها أثر نموذجٍ حفظ تاريخاً فارغاً. */
export const kindForCount = (raw) => {
    if (String(raw ?? "").trim() === "Invalid Date") return "invalid_date_text";
    return readBirthDate(raw).kind;
};

/**
 * (أ) و(ب): ما يُصحَّح بلا تخمين.
 * rows: [{ id, date_birth }] → { fixes: [{ id, old, new, reason }], counts }
 */
export const planFormatFixes = (rows, today = todayOf()) => {
    const fixes = [];
    const counts = { checked: 0, swapped: 0, excel: 0, future: 0, byKind: {} };
    for (const row of rows || []) {
        counts.checked += 1;
        const kind = kindForCount(row.date_birth);
        counts.byKind[kind] = (counts.byKind[kind] || 0) + 1;
        if (kind !== "swapped" && kind !== "excel") continue;
        const { date } = readBirthDate(row.date_birth);
        if (!notFuture(date, today)) { counts.future += 1; continue; }
        fixes.push({ id: row.id, old: row.date_birth, new: ymd(date), reason: REASONS[kind] });
        counts[kind] += 1;
    }
    return { fixes, counts };
};

export const BATCH_DEFAULTS = {
    /** أقل عددٍ من التواريخ المقروءة بصيغة السنة أولاً في الدفعة. */
    minSize: 20,
    /** نطاق نسبة المقلوب الصريح حول 61%. */
    low: 0.5,
    high: 0.72,
    /** «سليمٌ» خانته الأخيرة فوق 12: لا يكون في دفعة مقلوبة كلها. */
    maxContradictions: 0,
    /** سجلٌّ عُدّل بعد إنشائه بأكثر من هذا لا يُقلب. */
    editSlackMs: 60 * 1000,
};

const time = (value) => (value instanceof Date ? value.getTime() : Date.parse(String(value ?? "").replace(" ", "T")));

/**
 * (ج) تحليل الدفعات.
 * rows: [{ id, date_birth, original?, flipped?, day, team, teamName, createdAt, updatedAt }]
 *   original: القيمة قبل إصلاح (أ) إن كان قد طُبّق (من جدول السجل) — فالدفعة تُقرأ كما استُوردت.
 *   flipped:  قُلب من قبل بـ(ج).
 * → [{ day, team, teamName, size, swapped, ambiguous, same, contradict, ratio, qualifies, why,
 *      candidates: [{ id, old, new, reason }], edited, alreadyFlipped, undecided: [id] }]
 *   undecided: كل «سليم الشكل» لم يُقلب في دفعةٍ مؤهلة — ومنه ما عُدّل بعد الاستيراد.
 */
export const analyseBatches = (rows, options = {}) => {
    const opts = { ...BATCH_DEFAULTS, ...options };
    const batches = new Map();
    for (const row of rows || []) {
        const key = `${row.day}|${row.team || ""}`;
        if (!batches.has(key)) {
            batches.set(key, {
                day: row.day, team: row.team || null, teamName: row.teamName || null,
                size: 0, swapped: 0, ambiguous: 0, same: 0, contradict: 0, rows: [],
            });
        }
        const batch = batches.get(key);
        const raw = row.original ?? row.date_birth;
        const { kind, date } = readBirthDate(raw);
        if (kind === "swapped") { batch.size += 1; batch.swapped += 1; continue; }
        if (kind !== "iso") continue;
        batch.size += 1;
        if (date.d > 12) { batch.contradict += 1; continue; }
        if (date.d === date.m) { batch.same += 1; continue; }
        batch.ambiguous += 1;
        batch.rows.push({ row, date });
    }

    return [...batches.values()].map((batch) => {
        const ratio = batch.size ? batch.swapped / batch.size : 0;
        let why = null;
        if (batch.size < opts.minSize) why = "small";
        else if (ratio < opts.low || ratio > opts.high) why = "ratio";
        else if (batch.contradict > opts.maxContradictions) why = "contradictions";
        const qualifies = !why;
        const candidates = [];
        const undecided = [];
        let edited = 0;
        let alreadyFlipped = 0;
        if (qualifies) {
            for (const { row, date } of batch.rows) {
                if (row.flipped) { alreadyFlipped += 1; continue; }
                undecided.push(row.id);
                const created = time(row.createdAt);
                const updated = time(row.updatedAt);
                if (!Number.isFinite(created) || !Number.isFinite(updated) || updated - created > opts.editSlackMs) {
                    edited += 1;
                    continue;
                }
                // المخزّن «YYYY-MM-DD» وهو في الحقيقة YYYY-DD-MM: اليوم في خانة الشهر.
                candidates.push({ id: row.id, old: row.date_birth, new: ymd({ y: date.y, m: date.d, d: date.m }), reason: REASONS.ambiguous });
            }
        }
        const { rows: _rows, ...summary } = batch;
        return { ...summary, ratio, qualifies, why, candidates, edited, alreadyFlipped, undecided };
    }).sort((a, b) => String(a.day).localeCompare(String(b.day)) || String(a.teamName || "").localeCompare(String(b.teamName || "")));
};

const cardKey = (value) => String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\s+/g, "")
    .trim();

/** الصيغ التي يُنقل منها التاريخ إلى سجل العضوية: ما لا تخمين فيه. */
const RELIABLE = new Set(["iso", "swapped", "excel", "dmy", "mdy", "date"]);

/**
 * (د) ملء تاريخ ميلاد العضو الفارغ من سجل الشخص برقمه المدني.
 * members: [{ id, card_number }] — من date_birth فارغ فيهم.
 * people:  [{ card_number, date_birth, blocked? }] — blocked: تاريخه «سليم الشكل» في دفعةٍ
 *          مقلوبة لم يُحسم بعد، فلا يُنقل.
 * → { fixes: [{ id, old: null, new, reason }], counts }
 */
export const planMemberFill = (members, people, today = todayOf()) => {
    const dates = new Map();
    const blockedCards = new Set();
    const knownCards = new Set();
    for (const person of people || []) {
        const card = cardKey(person.card_number);
        if (!card) continue;
        knownCards.add(card);
        if (person.blocked) { blockedCards.add(card); continue; }
        const { kind, date } = readBirthDate(person.date_birth);
        if (!RELIABLE.has(kind) || !notFuture(date, today)) continue;
        if (!dates.has(card)) dates.set(card, new Set());
        dates.get(card).add(ymd(date));
    }
    const fixes = [];
    const counts = { empty: 0, noCard: 0, noPerson: 0, noDate: 0, conflict: 0, blocked: 0, filled: 0 };
    for (const member of members || []) {
        counts.empty += 1;
        const card = cardKey(member.card_number);
        if (!card) { counts.noCard += 1; continue; }
        if (blockedCards.has(card) && !dates.has(card)) { counts.blocked += 1; continue; }
        const found = dates.get(card);
        if (!found) { counts[knownCards.has(card) ? "noDate" : "noPerson"] += 1; continue; }
        if (found.size > 1 || blockedCards.has(card)) { counts.conflict += 1; continue; }
        fixes.push({ id: member.id, old: null, new: [...found][0], reason: REASONS.member });
        counts.filled += 1;
    }
    return { fixes, counts };
};

/** للتقرير: القيمة الصحيحة كما يقرؤها الخادم. */
export { formatBirthDate };
