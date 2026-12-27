#!/usr/bin/env node
// إصلاح تواريخ الميلاد — تجربةٌ افتراضياً، ولا يكتب إلا بـ--apply.
//
//   node scripts/fix-birth-dates.mjs                    (أ)+(ب): المقلوب الصريح ورقم Excel
//   node scripts/fix-birth-dates.mjs --ambiguous        (ج): «سليم الشكل» في الدفعات المقلوبة، دفعةً دفعة
//   node scripts/fix-birth-dates.mjs --fill-members     (د): ملء assemblies.date_birth الفارغ من people
//   node scripts/fix-birth-dates.mjs --rollback=<run>   الرجوع عن تشغيلٍ بعينه
//   …وأيٌّ منها مع --apply يكتب، في معاملةٍ واحدة.
//
// كل ما يُكتب يُحفظ قبلها في birth_date_fixes (run_id، الجدول، id، القديم، الجديد، السبب)،
// والرجوع يعيد القديم لما لم يتغيّر بعد الإصلاح. الخرج أعدادٌ فقط: لا أسماء ولا أرقام مدنية.
// الترتيب: (أ)+(ب) أولاً، ثم (ج) لدفعاتٍ يوافق عليها المستخدم، ثم (د). تفاصيل القرار في
// src/Helpers/birthDateFix.mjs، والقارئ في src/Helpers/birthDate.mjs.
//
// خيارات (ج): --min-batch=20 --low=0.5 --high=0.72 --batch=<يوم>|<id الفريق> (تُكرَّر لقصر
// القلب على دفعاتٍ بعينها بعد مراجعة التقرير).
import sequelize from "sequelize";
import db from "../src/Config/DBContact.mjs";
import {
    analyseBatches, BATCH_DEFAULTS, planFormatFixes, planMemberFill, REASONS, todayOf,
} from "../src/Helpers/birthDateFix.mjs";

const { QueryTypes } = sequelize;
const LOG = "birth_date_fixes";
const CHUNK = 500;

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : fallback;
};
const options = (name) => args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));

const APPLY = flag("apply");
const n = (value) => Number(value || 0).toLocaleString("en-US");
const pct = (value) => `${(value * 100).toFixed(1)}%`;
const say = (...parts) => console.log(...parts);
const select = (sql, replacements = {}, transaction) => db.query(sql, { replacements, type: QueryTypes.SELECT, transaction });

const logExists = async () => (await select(
    "SELECT COUNT(*) AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t", { t: LOG },
))[0].c > 0;

// خارج المعاملة: CREATE TABLE يُنهي أي معاملةٍ مفتوحة في MySQL.
const ensureLog = () => db.query(`CREATE TABLE IF NOT EXISTS ${LOG} (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    run_id VARCHAR(40) NOT NULL,
    table_name VARCHAR(20) NOT NULL,
    row_id CHAR(36) NOT NULL,
    old_value VARCHAR(50) NULL,
    new_value VARCHAR(50) NULL,
    reason VARCHAR(30) NOT NULL,
    createdAt DATETIME NOT NULL,
    rolled_back_at DATETIME NULL,
    KEY birth_date_fixes_run (run_id),
    KEY birth_date_fixes_row (table_name, row_id)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

/** ما أصلحه تشغيلٌ سابق ولم يُرجع عنه: id ← { old, reason }. */
const previousFixes = async (table) => {
    if (!(await logExists())) return new Map();
    const rows = await select(
        `SELECT row_id, old_value, reason FROM ${LOG} WHERE table_name = :table AND rolled_back_at IS NULL ORDER BY id`, { table },
    );
    const map = new Map();
    rows.forEach((row) => { if (!map.has(row.row_id)) map.set(row.row_id, { old: row.old_value, reason: row.reason }); });
    return map;
};

/**
 * يكتب الإصلاحات في معاملة: يقفل الصفوف، ويتجاوز ما تغيّر منذ القراءة، ويحفظ القديم أولاً.
 * fixes: [{ id, old, new, reason }] على `table` (people أو assemblies).
 */
const write = async (table, fixes, runId) => {
    await ensureLog();
    let written = 0;
    let changedMeanwhile = 0;
    await db.transaction(async (transaction) => {
        for (let i = 0; i < fixes.length; i += CHUNK) {
            const chunk = fixes.slice(i, i + CHUNK);
            const current = await select(
                `SELECT id, CAST(date_birth AS CHAR) AS date_birth FROM ${table} WHERE id IN (:ids) FOR UPDATE`, { ids: chunk.map((f) => f.id) }, transaction,
            );
            const now = new Map(current.map((row) => [row.id, row.date_birth == null ? null : String(row.date_birth).slice(0, 50)]));
            const ready = chunk.filter((fix) => {
                const same = now.has(fix.id) && (now.get(fix.id) ?? null) === (fix.old == null ? null : String(fix.old));
                if (!same) changedMeanwhile += 1;
                return same;
            });
            if (!ready.length) continue;
            const stamp = new Date();
            await db.query(
                `INSERT INTO ${LOG} (run_id, table_name, row_id, old_value, new_value, reason, createdAt) VALUES ${ready.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ")}`,
                { replacements: ready.flatMap((f) => [runId, table, f.id, f.old == null ? null : String(f.old), f.new, f.reason, stamp]), transaction },
            );
            // updatedAt لا يُلمس: إصلاح بيانات، لا تعديلٌ من مستخدم.
            await db.query(
                `UPDATE ${table} SET date_birth = CASE id ${ready.map(() => "WHEN ? THEN ?").join(" ")} END WHERE id IN (?)`,
                { replacements: [...ready.flatMap((f) => [f.id, f.new]), ready.map((f) => f.id)], transaction },
            );
            written += ready.length;
        }
    });
    return { written, changedMeanwhile };
};

const runIdFor = (what) => `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-${what}`;

const footer = (result, runId) => {
    if (!APPLY) { say("\nتجربة: لم يُكتب شيء. للكتابة أضف --apply."); return; }
    say(`\nكُتب: ${n(result.written)}${result.changedMeanwhile ? ` — وتُجووز ${n(result.changedMeanwhile)} تغيّر منذ القراءة` : ""}`);
    say(`رقم التشغيل: ${runId}  (للرجوع: --rollback=${runId})`);
};

// ——— الأشخاص: القيم، ومن منهم لاعبٌ حيّ، ودفعات الاستيراد ———

const loadPeople = () => select("SELECT id, date_birth FROM people");

const loadPlayerPeople = () => select(`
    SELECT p.id, p.date_birth, p.card_number, p.createdAt, p.updatedAt,
           DATE_FORMAT(pl.createdAt, '%Y-%m-%d') AS day, pl.id_team AS team, t.name AS teamName
      FROM people p
      JOIN players pl ON pl.id_person = p.id AND pl.deletedAt IS NULL
      LEFT JOIN teams t ON t.id = pl.id_team
     WHERE p.deletedAt IS NULL
     ORDER BY pl.createdAt`);

/** لاعبٌ حيّ واحد لكل شخص (أول سجلّ لاعب له): الدفعة دفعة إنشائه. */
const firstPerPerson = (rows) => {
    const seen = new Map();
    rows.forEach((row) => { if (!seen.has(row.id)) seen.set(row.id, row); });
    return [...seen.values()];
};

const batchOptions = () => ({
    minSize: Number(option("min-batch", BATCH_DEFAULTS.minSize)),
    low: Number(option("low", BATCH_DEFAULTS.low)),
    high: Number(option("high", BATCH_DEFAULTS.high)),
});

/** الدفعات كما استُوردت: ما أصلحه (أ) يُقرأ بقيمته القديمة، وما قلبه (ج) معلَّم. */
const analyse = async () => {
    const players = firstPerPerson(await loadPlayerPeople());
    const fixed = await previousFixes("people");
    const rows = players.map((row) => {
        const prior = fixed.get(row.id);
        return {
            ...row,
            // ما أصلحه (أ) أو (ب) يُقرأ بقيمته كما استُوردت.
            original: prior && prior.reason !== REASONS.ambiguous ? prior.old : undefined,
            flipped: Boolean(prior && prior.reason === REASONS.ambiguous),
        };
    });
    return { players, rows, batches: analyseBatches(rows, batchOptions()) };
};

// ——— (أ) + (ب) ———

const fixFormats = async () => {
    const [people, players] = await Promise.all([loadPeople(), loadPlayerPeople()]);
    const live = new Set(players.map((row) => row.id));
    const { fixes, counts } = planFormatFixes(people, todayOf());
    const liveCount = (reason) => fixes.filter((f) => f.reason === reason && live.has(f.id)).length;

    say(`تواريخ الميلاد — (أ) المقلوب و(ب) رقم Excel${APPLY ? "" : " — تجربة"}`);
    say(`فُحص: ${n(counts.checked)} شخصاً (منهم ${n(live.size)} لاعباً حيّاً)`);
    say(`(أ) YYYY-DD-MM ← YYYY-MM-DD: ${n(counts.swapped)}  (لاعبون أحياء: ${n(liveCount(REASONS.swapped))})`);
    say(`(ب) رقم Excel ← YYYY-MM-DD: ${n(counts.excel)}  (لاعبون أحياء: ${n(liveCount(REASONS.excel))})`);
    if (counts.future) say(`لا يُصحَّح — يعطي تاريخاً في المستقبل: ${n(counts.future)}`);
    const k = counts.byKind;
    say(`للعلم، لا يُلمس: سليم ${n(k.iso)}، D/M/YYYY ${n((k.dmy || 0) + (k.mdy || 0))}، فارغ ${n(k.empty)}، «Invalid Date» ${n(k.invalid_date_text)}، لا يُقرأ ${n(k.invalid)}`);

    const runId = runIdFor("formats");
    footer(APPLY ? await write("people", fixes, runId) : null, runId);
};

// ——— (ج) ———

const fixAmbiguous = async () => {
    const { batches } = await analyse();
    const chosen = options("batch");
    const picked = (batch) => !chosen.length || chosen.includes(`${batch.day}|${batch.team}`);
    const opts = batchOptions();

    say(`تواريخ الميلاد — (ج) «سليم الشكل» في الدفعات المقلوبة${APPLY ? "" : " — تجربة"}`);
    say(`الشرط: ${n(opts.minSize)} تاريخاً فأكثر، ونسبة المقلوب الصريح بين ${pct(opts.low)} و${pct(opts.high)} (المتوقع لدفعةٍ مقلوبة كلها نحو 61%)، ولا «سليم» خانته الأخيرة فوق 12، ولم يُعدَّل السجل بعد إنشائه.`);
    say("الدفعات التي فيها مقلوبٌ صريح (اليوم | الفريق | التواريخ | المقلوب | النسبة | لا يُحسم | يناقض | الحكم | يُقلب | عُدّل بعد الاستيراد):");
    const WHY = { small: "عددٌ قليل", ratio: "النسبة بعيدة", contradictions: "فيها ما يناقض القلب" };
    let total = 0;
    const fixes = [];
    batches.filter((batch) => batch.swapped > 0).forEach((batch) => {
        const take = batch.qualifies && picked(batch);
        if (take) { fixes.push(...batch.candidates); total += batch.candidates.length; }
        say([
            batch.day, `${batch.teamName || "—"} (${batch.team || "—"})`, n(batch.size), n(batch.swapped), pct(batch.ratio),
            n(batch.ambiguous), n(batch.contradict),
            batch.qualifies ? (take ? "مؤهلة" : "مؤهلة — لم تُختر") : `لا: ${WHY[batch.why]}`,
            take ? n(batch.candidates.length) : "0", n(batch.edited),
        ].join(" | "));
    });
    say(`\nيُقلب في الدفعات ${chosen.length ? "المختارة" : "المؤهلة"}: ${n(total)}`);
    const runId = runIdFor("ambiguous");
    footer(APPLY ? await write("people", fixes, runId) : null, runId);
};

// ——— (د) ———

const fillMembers = async () => {
    const { batches } = await analyse();
    // «سليم الشكل» في دفعةٍ مؤهلة ولم يُقلب بعد (ومنه ما عُدّل بعد الاستيراد): لا يُنقل حتى يُحسم.
    const pending = new Set(batches.filter((b) => b.qualifies).flatMap((b) => b.undecided));
    const people = await select("SELECT id, card_number, date_birth FROM people WHERE deletedAt IS NULL AND card_number IS NOT NULL AND card_number <> ''");
    const members = await select("SELECT id, card_number FROM assemblies WHERE deletedAt IS NULL AND date_birth IS NULL");
    const { fixes, counts } = planMemberFill(members, people.map((p) => ({ ...p, blocked: pending.has(p.id) })), todayOf());

    say(`سجل العضوية — (د) ملء تاريخ الميلاد الفارغ من سجل الشخص برقمه المدني${APPLY ? "" : " — تجربة"}`);
    say(`أعضاء بلا تاريخ ميلاد: ${n(counts.empty)}`);
    say(`يُملأ: ${n(counts.filled)}`);
    say(`لا يُملأ: بلا رقم مدني ${n(counts.noCard)}، لا شخص برقمه ${n(counts.noPerson)}، شخصٌ بلا تاريخ يُقرأ ${n(counts.noDate)}، تواريخ متعارضة ${n(counts.conflict)}، ينتظر حسم (ج) ${n(counts.blocked)}`);
    const runId = runIdFor("members");
    footer(APPLY ? await write("assemblies", fixes, runId) : null, runId);
};

// ——— الرجوع ———

const rollback = async (runId) => {
    if (!(await logExists())) { say("لا سجل إصلاحات بعد."); return; }
    const rows = await select(`SELECT id, table_name, row_id, old_value, new_value FROM ${LOG} WHERE run_id = :runId AND rolled_back_at IS NULL ORDER BY id DESC`, { runId });
    say(`الرجوع عن ${runId}${APPLY ? "" : " — تجربة"}: ${n(rows.length)} قيمة في السجل`);
    if (!rows.length) return;
    let restored = 0;
    let changedSince = 0;
    const run = async (transaction) => {
        for (const row of rows) {
            if (!["people", "assemblies"].includes(row.table_name)) continue;
            const [current] = await select(`SELECT CAST(date_birth AS CHAR) AS date_birth FROM ${row.table_name} WHERE id = :id ${transaction ? "FOR UPDATE" : ""}`, { id: row.row_id }, transaction);
            const value = current?.date_birth == null ? null : String(current.date_birth).slice(0, 50);
            // ما عُدّل بعد الإصلاح يبقى كما هو.
            if (value !== row.new_value) { changedSince += 1; continue; }
            restored += 1;
            if (!transaction) continue;
            await db.query(`UPDATE ${row.table_name} SET date_birth = :old WHERE id = :id`, { replacements: { old: row.old_value, id: row.row_id }, transaction });
            await db.query(`UPDATE ${LOG} SET rolled_back_at = :now WHERE id = :id`, { replacements: { now: new Date(), id: row.id }, transaction });
        }
    };
    if (APPLY) await db.transaction(run); else await run(null);
    say(`${APPLY ? "أُعيد" : "يُعاد"}: ${n(restored)}${changedSince ? ` — وتُرك ${n(changedSince)} تغيّر بعد الإصلاح` : ""}`);
    if (!APPLY) say("\nتجربة: لم يُكتب شيء. للكتابة أضف --apply.");
};

try {
    const back = option("rollback", null);
    if (back) await rollback(back);
    else if (flag("ambiguous")) await fixAmbiguous();
    else if (flag("fill-members")) await fillMembers();
    else await fixFormats();
} catch (error) {
    console.error("تعذّر:", error?.message || error);
    process.exitCode = 1;
} finally {
    await db.close();
}
