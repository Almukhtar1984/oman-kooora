// قرارات إصلاح تواريخ الميلاد — دوالّ محضة يستعملها scripts/fix-birth-dates.mjs، وتُختبر بلا قاعدة.
//
//   (أ) المقلوب الصريح YYYY-DD-MM (الخانة الوسطى فوق 12) ← YYYY-MM-DD.
//   (ب) رقم يوم Excel ← YYYY-MM-DD.
//   (ج) «سليم الشكل» في دفعات الاستيراد القديمة المقلوبة (حتى 2026-05): لا يُعرف من التاريخ
//       وحده، فيُحكم على دفعةِ فريقٍ (يوم الإنشاء + الفريق) كلها:
//       - الدليل الأقوى غياب التناقض: «سليمٌ» خانته الأخيرة فوق 12 لا يكون في دفعةٍ مقلوبة
//         كلها (الخانة الأخيرة فيها شهر). ودفعةٌ سليمة من 20 تاريخاً يغيب عنها يومٌ فوق 12
//         باحتمال 0.39^20 (أقل من واحد في مئة مليون).
//       - مع حدٍّ أدنى للمقلوب الصريح (30% افتراضاً؛ المتوقع لدفعةٍ مقلوبة كلها نحو 61%).
//       - ولا يُقلب سجلٌّ عُدّل بعد إنشائه (updatedAt بعد createdAt)، ويومٌ فوق 12 فيه لا يُحسب
//         تناقضاً (صحّحه صاحبه بيده بعد الاستيراد) — في (ج) و(هـ) كليهما.
//   (هـ) خلل الاستيراد (2026-08-26 حتى إصلاحه): خانة التاريخ بتنسيق m/d/yy قُرئت يوماً/شهراً،
//       فما يومه 12 أو أقل حُفظ مقلوباً، وما يومه فوق 12 حُفظ فارغاً. فالدفعة: لا مقلوب صريح،
//       ولا يومٌ فوق 12، ونسبةٌ كبيرة من الفارغ. والفارغ لا يُخمَّن: يستعيده إعادة رفع الملف.
//       صفٌّ منفرد في الدفعة (لا صفّ غيره قريبٌ منه في الوقت) إضافةٌ يدوية لا من الملف.
//   وكل قلبٍ في people يقلب معه assemblies.date_birth لمن يحمل الرقم المدني نفسه حين تكون
//   قيمته القديمة بعينها.
//   (د) ملء assemblies.date_birth الفارغ من people لمن تطابق رقمه المدني.

import { formatBirthDate, readBirthDate } from "./birthDate.mjs";

export const REASONS = {
    swapped: "swapped",
    excel: "excel",
    ambiguous: "ambiguous_batch",
    importBug: "import_bug",
    member: "member_from_person",
};

/** سبب سطر سجل العضوية الذي يتبع قلباً في people. */
export const followReason = (reason) => `${reason}_member`;

/** الأسباب التي هي قلبُ «سليم الشكل»: ما قُلب منها لا يُقلب ثانية. */
const FLIPS = new Set([REASONS.ambiguous, REASONS.importBug]);
export const isFlip = (reason) => FLIPS.has(reason);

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

const time = (value) => (value instanceof Date ? value.getTime() : Date.parse(String(value ?? "").replace(" ", "T")));

const editedAfterCreation = (row, slackMs) => {
    const created = time(row.createdAt);
    const updated = time(row.updatedAt);
    return !Number.isFinite(created) || !Number.isFinite(updated) || updated - created > slackMs;
};

/** «2008-05-11» المخزّن وهو في الحقيقة YYYY-DD-MM ← «2008-11-05». */
const flipped = (date) => ymd({ y: date.y, m: date.d, d: date.m });

/** يجمع الصفوف دفعاتٍ: يوم الإنشاء + الفريق. */
const groupBatches = (rows, make) => {
    const batches = new Map();
    for (const row of rows || []) {
        const key = `${row.day}|${row.team || ""}`;
        if (!batches.has(key)) batches.set(key, make(row));
        batches.get(key).members.push(row);
    }
    return [...batches.values()];
};

const byDayThenTeam = (a, b) => String(a.day).localeCompare(String(b.day)) || String(a.teamName || "").localeCompare(String(b.teamName || ""));

/**
 * يقرّر لكل «سليم الشكل» في دفعةٍ مؤهلة: يُقلب، أو عُدّل بعد إنشائه، أو قُلب من قبل.
 * entries: [{ row, date }] — تواريخ YYYY-MM-DD خانتاها 12 أو أقل وغير متساويتين.
 */
const decide = (entries, reason, slackMs) => {
    const candidates = [];
    const undecided = [];
    let edited = 0;
    let alreadyFlipped = 0;
    for (const { row, date } of entries) {
        if (row.flipped) { alreadyFlipped += 1; continue; }
        undecided.push(row.id);
        if (editedAfterCreation(row, slackMs)) { edited += 1; continue; }
        candidates.push({ id: row.id, old: row.date_birth, new: flipped(date), reason });
    }
    return { candidates, undecided, edited, alreadyFlipped };
};

export const BATCH_DEFAULTS = {
    /** أقل عددٍ من التواريخ المقروءة بصيغة السنة أولاً في الدفعة. */
    minSize: 20,
    /** أقل نسبةٍ للمقلوب الصريح. */
    low: 0.3,
    /** لا حدّ أعلى افتراضاً. */
    high: 1,
    /** «سليمٌ» خانته الأخيرة فوق 12: لا يكون في دفعة مقلوبة كلها. */
    maxContradictions: 0,
    /** سجلٌّ عُدّل بعد إنشائه بأكثر من هذا لا يُقلب. */
    editSlackMs: 60 * 1000,
};

/**
 * (ج) تحليل الدفعات القديمة المقلوبة.
 * rows: [{ id, date_birth, original?, flipped?, day, team, teamName, createdAt, updatedAt }]
 *   original: القيمة قبل إصلاح (أ)/(ب) إن طُبّق (من سجل الإصلاحات) — فالدفعة تُقرأ كما استُوردت.
 *   flipped:  قُلب من قبل.
 * → [{ day, team, teamName, size, swapped, ambiguous, same, contradict, ratio, fails, qualifies,
 *      candidates, undecided, edited, alreadyFlipped }]
 *   fails: { small, contradictions, ratio } — كل شرطٍ على حدة.
 *   editedContradict: يومٌ فوق 12 في سجلٍّ عُدّل بعد إنشائه — صحّحه صاحبه بيده، فلا يُحسب تناقضاً.
 *   undecided: كل «سليم الشكل» لم يُقلب في دفعةٍ مؤهلة — ومنه ما عُدّل بعد إنشائه.
 */
export const analyseBatches = (rows, options = {}) => {
    const opts = { ...BATCH_DEFAULTS, ...options };
    return groupBatches(rows, (row) => ({ day: row.day, team: row.team || null, teamName: row.teamName || null, clubName: row.clubName || null, members: [] }))
        .map((batch) => {
            let size = 0, swapped = 0, same = 0, contradict = 0, editedContradict = 0;
            const entries = [];
            for (const row of batch.members) {
                const { kind, date } = readBirthDate(row.original ?? row.date_birth);
                if (kind === "swapped") { size += 1; swapped += 1; continue; }
                if (kind !== "iso") continue;
                size += 1;
                if (date.d > 12) {
                    // تاريخٌ صحّحه صاحبه بيده بعد الاستيراد: ليس شاهداً على الملف.
                    if (editedAfterCreation(row, opts.editSlackMs)) editedContradict += 1; else contradict += 1;
                    continue;
                }
                if (date.d === date.m) { same += 1; continue; }
                entries.push({ row, date });
            }
            const ratio = size ? swapped / size : 0;
            const fails = {
                small: size < opts.minSize,
                contradictions: contradict > opts.maxContradictions,
                ratio: ratio < opts.low || ratio > opts.high,
            };
            const qualifies = !fails.small && !fails.contradictions && !fails.ratio;
            const decided = qualifies ? decide(entries, REASONS.ambiguous, opts.editSlackMs)
                : { candidates: [], undecided: [], edited: 0, alreadyFlipped: 0 };
            const { members: _members, ...summary } = batch;
            return { ...summary, size, swapped, ambiguous: entries.length, same, contradict, editedContradict, ratio, fails, qualifies, ...decided };
        })
        .sort(byDayThenTeam);
};

export const IMPORT_BUG_DEFAULTS = {
    /** أول يومٍ للخلل في الإنتاج. */
    since: "2026-08-26",
    /** أقل عددٍ من التواريخ المحفوظة في الدفعة. */
    minDated: 5,
    /** أقل نسبةٍ للفارغ بين المحفوظ والفارغ (المتوقع نحو 61%: أيام 13–31). */
    minEmptyShare: 0.3,
    /** صفٌّ لا صفّ غيره في دفعته على هذا القرب منه في الوقت: إضافةٌ يدوية. */
    isolationMs: 5 * 60 * 1000,
    editSlackMs: 60 * 1000,
};

const isEmpty = (raw) => raw === null || raw === undefined || String(raw).trim() === "";

/**
 * (هـ) دفعات خلل الاستيراد.
 * rows: [{ id, date_birth, original?, flipped?, day, team, teamName, clubName, at, createdAt, updatedAt }]
 *   at: وقت إنشاء اللاعب (لمعرفة الصفّ المنفرد).
 * → [{ day, team, teamName, clubName, isolated, dated, empty, same, swapped, contradict, editedContradict, other,
 *      emptyShare, fails, qualifies, candidates, undecided, edited, alreadyFlipped }]
 */
export const analyseImportBug = (rows, options = {}) => {
    const opts = { ...IMPORT_BUG_DEFAULTS, ...options };
    const inRange = (rows || []).filter((row) => String(row.day) >= opts.since);
    return groupBatches(inRange, (row) => ({ day: row.day, team: row.team || null, teamName: row.teamName || null, clubName: row.clubName || null, members: [] }))
        .map((batch) => {
            const times = batch.members.map((row) => time(row.at));
            const lonely = (index) => !times.some((other, j) => j !== index && Number.isFinite(other)
                && Number.isFinite(times[index]) && Math.abs(other - times[index]) <= opts.isolationMs);
            let isolated = 0, dated = 0, empty = 0, same = 0, swapped = 0, contradict = 0, editedContradict = 0, other = 0;
            const entries = [];
            batch.members.forEach((row, index) => {
                if (batch.members.length > 1 && lonely(index)) { isolated += 1; return; }
                const raw = row.original ?? row.date_birth;
                if (isEmpty(raw)) { empty += 1; return; }
                const { kind, date } = readBirthDate(raw);
                if (kind === "swapped") { swapped += 1; return; }
                if (kind !== "iso") { other += 1; return; }
                dated += 1;
                if (date.d > 12) {
                    // يومٌ فوق 12 صحّحه صاحبه بيده بعد الاستيراد: لا يُسقط الدفعة.
                    if (editedAfterCreation(row, opts.editSlackMs)) editedContradict += 1; else contradict += 1;
                    return;
                }
                if (date.d === date.m) { same += 1; return; }
                entries.push({ row, date });
            });
            const emptyShare = empty + dated ? empty / (empty + dated) : 0;
            const fails = {
                swapped: swapped > 0,
                contradictions: contradict > 0,
                small: dated < opts.minDated,
                empty: emptyShare < opts.minEmptyShare,
            };
            const qualifies = !fails.swapped && !fails.contradictions && !fails.small && !fails.empty;
            const decided = qualifies ? decide(entries, REASONS.importBug, opts.editSlackMs)
                : { candidates: [], undecided: [], edited: 0, alreadyFlipped: 0 };
            const { members: _members, ...summary } = batch;
            return { ...summary, isolated, dated, empty, same, swapped, contradict, editedContradict, other, emptyShare, fails, qualifies, ...decided };
        })
        .sort(byDayThenTeam);
};

const cardKey = (value) => String(value ?? "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/\s+/g, "")
    .trim();

const dayText = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? "").trim());

/**
 * قلبٌ في people يتبعه سجل العضوية: لمن يحمل الرقم المدني نفسه وقيمته هي القديمة بعينها.
 * fixes: إصلاحات people، cardOf: id الشخص ← رقمه المدني، members: [{ id, card_number, date_birth }].
 * → إصلاحات assemblies بسببٍ مستقل (followReason)، ومع كلٍّ source: الشخص الذي تتبعه.
 */
export const planMemberFollow = (fixes, cardOf, members) => {
    const byCard = new Map();
    for (const member of members || []) {
        const card = cardKey(member.card_number);
        if (!card) continue;
        if (!byCard.has(card)) byCard.set(card, []);
        byCard.get(card).push(member);
    }
    const follow = [];
    const seen = new Set();
    for (const fix of fixes || []) {
        const card = cardKey(cardOf.get(fix.id));
        if (!card) continue;
        for (const member of byCard.get(card) || []) {
            if (dayText(member.date_birth) !== String(fix.old) || seen.has(member.id)) continue;
            seen.add(member.id);
            follow.push({ id: member.id, old: dayText(member.date_birth), new: fix.new, reason: followReason(fix.reason), source: fix.id });
        }
    }
    return follow;
};

/** الصيغ التي يُنقل منها التاريخ إلى سجل العضوية: ما لا تخمين فيه. */
const RELIABLE = new Set(["iso", "swapped", "excel", "dmy", "mdy", "date"]);

/**
 * (د) ملء تاريخ ميلاد العضو الفارغ من سجل الشخص برقمه المدني.
 * members: [{ id, card_number }] — من date_birth فارغ فيهم.
 * people:  [{ card_number, date_birth, blocked? }] — blocked: تاريخه «سليم الشكل» في دفعةٍ
 *          مؤهلة لم تُحسم بعد، فلا يُنقل.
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
