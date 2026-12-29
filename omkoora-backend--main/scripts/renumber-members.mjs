#!/usr/bin/env node
// إعادة ترقيم أعضاء نادٍ من عضوٍ بعينه حتى يتبع دفتره الورقي — يعرض ولا يكتب إلا بـ--apply.
//
//   node scripts/renumber-members.mjs --club=<id> --from=<id العضو> --start=10022 [--mode=hold|range --range-first=900001]
//   node scripts/renumber-members.mjs --club=<id> --from-card=<الرقم المدني> --start=10022   (يُطبع المعرّف وحده)
//   …--pin=<id العضو أو بدايته>:<رقم> (يُكرَّر) أرقامٌ مثبّتة من إيصالات النادي تسبق الترتيب التلقائي
//   …--release=<id أو بدايته> (يُكرَّر) قبول إخراج عضوٍ اعتمده النادي على المسار من الدفتر، باسمه
//   …--players-since=2026-10-25   قصر «لاعبون معتمدون بلا سجلّ عضوية» على من أُضيف بعد يوم
//   node scripts/renumber-members.mjs --rollback=<run>
//   …وأيٌّ منها مع --apply يكتب، في معاملةٍ واحدة تقفل عدّاد النادي.
//
// list:      من رقمه ≥ رقم العضو الأول يأخذون start، start+1، … بترتيب اعتمادهم النهائي
//            (أول حدث approved لطلب تسجيلهم في request_flow_events؛ ومن لا حدث له بتاريخ تسجيله).
// displaced: من رقمه ≥ --displace-from (افتراضاً start) وليس في list — من رقّمته المنصة ولا
//            يعرفه النادي — يُخرَج من الدفتر:
//              hold  — بلا رقم حتى يعطيه النادي (membership_number_holds: لا يرقّمه الخادم حين
//                      يقوم، ولا ملف Excel إلا برقمٍ مكتوب).
//              range — إلى نطاقٍ بعيد يبدأ من --range-first.
// counter:   آخر رقمٍ في الدفتر الجديد، فالعضو التالي يأخذ ما يليه.
// كل رقمٍ قديم يُحفظ في membership_renumber_log، و--rollback يعيده لما لم يتغيّر بعد التشغيل.
// الخرج معرّفاتٌ وأرقام وأعداد: لا أسماء ولا أرقام مدنية. القرار في src/Helpers/memberRenumber.mjs.
import sequelize from "sequelize";
import db from "../src/Config/DBContact.mjs";
import { planRenumber } from "../src/Helpers/memberRenumber.mjs";
import { HOLDS_TABLE, lockCounter, RENUMBER_LOG } from "../src/Helpers/membershipNumber.mjs";

const { QueryTypes } = sequelize;
const CHUNK = 500;
const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
    const hit = args.find((a) => a.startsWith(`--${name}=`));
    return hit ? hit.slice(name.length + 3) : fallback;
};
const APPLY = flag("apply");
const n = (value) => Number(value || 0).toLocaleString("en-US");
const say = (...parts) => console.log(...parts);
const select = (sql, replacements = {}, transaction) => db.query(sql, { replacements, type: QueryTypes.SELECT, transaction });
// القراءة على الموقع لا تطول: MySQL يقطع الاستعلام بعد 30 ثانية (وMariaDB يتجاهل التلميح).
const QUICK = "/*+ MAX_EXECUTION_TIME(30000) */";
const options = (name) => args.filter((a) => a.startsWith(`--${name}=`)).map((a) => a.slice(name.length + 3));

const exists = async (table) => (await select(
    "SELECT COUNT(*) AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t", { t: table },
))[0].c > 0;

// خارج المعاملة: CREATE TABLE يُنهي أي معاملةٍ مفتوحة في MySQL.
const ensureTables = async () => {
    await db.query(`CREATE TABLE IF NOT EXISTS ${RENUMBER_LOG} (
        id BIGINT AUTO_INCREMENT PRIMARY KEY,
        run_id VARCHAR(40) NOT NULL,
        id_club CHAR(36) NOT NULL,
        id_assembly CHAR(36) NULL,
        old_number VARCHAR(50) NULL,
        new_number VARCHAR(50) NULL,
        reason VARCHAR(20) NOT NULL,
        createdAt DATETIME NOT NULL,
        rolled_back_at DATETIME NULL,
        KEY membership_renumber_run (run_id),
        KEY membership_renumber_club (id_club)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    await db.query(`CREATE TABLE IF NOT EXISTS ${HOLDS_TABLE} (
        id_assembly CHAR(36) NOT NULL PRIMARY KEY,
        id_club CHAR(36) NOT NULL,
        run_id VARCHAR(40) NOT NULL,
        old_number VARCHAR(50) NULL,
        createdAt DATETIME NOT NULL,
        KEY membership_number_holds_club (id_club)
    ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
};

const loadMembers = (club, transaction) => select(
    `SELECT ${transaction ? "" : QUICK} id, membership_number, createdAt, deletedAt, left_at, status, id_team,
            (card_number IS NOT NULL AND TRIM(card_number) <> '') AS has_card
       FROM assemblies WHERE id_club = :club ${transaction ? "FOR UPDATE" : ""}`, { club }, transaction);

const loadApprovals = async (club, transaction) => {
    const rows = await select(
        `SELECT ${transaction ? "" : QUICK} f.entity_id AS id, MIN(e.createdAt) AS approved
           FROM request_flows f
           JOIN request_flow_events e ON e.id_flow = f.id AND e.stage = 'approved'
           JOIN assemblies a ON a.id = f.entity_id AND a.id_club = :club
          WHERE f.entity_type = 'assembly'
          GROUP BY f.entity_id`, { club }, transaction);
    return new Map(rows.map((row) => [row.id, row.approved]));
};

const loadOrigins = async () => {
    if (!(await exists("membership_number_backfill"))) return new Map();
    const rows = await select(`SELECT ${QUICK} id_assembly, action FROM membership_number_backfill`);
    return new Map(rows.map((row) => [row.id_assembly, row.action]));
};

/**
 * لاعبون معتمدون في فرق النادي بلا سجلّ عضوية فيه (مطابقة بالرقم المدني). القوائم تُجلب منفصلةً
 * وتُطابَق هنا: المطابقة باستعلامٍ فرعي مترابط بين people وassemblies تجاوزت 90 ثانية على الموقع.
 */
const unregisteredPlayers = async (club) => {
    const since = option("players-since", null);
    const teams = await select(`SELECT ${QUICK} id, name FROM teams WHERE id_club = :club AND deletedAt IS NULL`, { club });
    if (!teams.length) return { since, rows: [], withoutCard: 0 };
    const teamName = new Map(teams.map((t) => [t.id, t.name]));
    const players = await select(
        `SELECT ${QUICK} id, id_person, id_team, status, createdAt FROM players
          WHERE id_team IN (:teams) AND status IN ('accepted', 'suspended') AND deletedAt IS NULL ${since ? "AND createdAt >= :since" : ""}`,
        { teams: teams.map((t) => t.id), since });
    const personIds = [...new Set(players.map((p) => p.id_person).filter(Boolean))];
    const cardOf = new Map();
    for (let i = 0; i < personIds.length; i += CHUNK) {
        const rows = await select(`SELECT ${QUICK} id, card_number FROM people WHERE id IN (:ids)`, { ids: personIds.slice(i, i + CHUNK) });
        rows.forEach((row) => cardOf.set(row.id, String(row.card_number ?? "").trim()));
    }
    const registered = new Set((await select(
        `SELECT ${QUICK} card_number FROM assemblies WHERE id_club = :club AND deletedAt IS NULL AND card_number IS NOT NULL`, { club },
    )).map((row) => String(row.card_number).trim()).filter(Boolean));
    const withoutCard = players.filter((p) => !cardOf.get(p.id_person)).length;
    const missing = players.filter((p) => cardOf.get(p.id_person) && !registered.has(cardOf.get(p.id_person)));
    const approvedAt = new Map();
    for (let i = 0; i < missing.length; i += CHUNK) {
        const rows = await select(
            `SELECT ${QUICK} f.entity_id AS id, MIN(e.createdAt) AS approved FROM request_flows f
               JOIN request_flow_events e ON e.id_flow = f.id AND e.stage = 'approved'
              WHERE f.entity_type = 'player' AND f.entity_id IN (:ids) GROUP BY f.entity_id`,
            { ids: missing.slice(i, i + CHUNK).map((p) => p.id) });
        rows.forEach((row) => approvedAt.set(row.id, row.approved));
    }
    const rows = missing
        .map((p) => ({ person: p.id_person, player: p.id, team: p.id_team, teamName: teamName.get(p.id_team), status: p.status, createdAt: p.createdAt, approved: approvedAt.get(p.id) }))
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    return { since, rows, withoutCard };
};

const counterOf = async (club, transaction) =>
    Number((await select("SELECT last_number FROM membership_counters WHERE id_club = :club", { club }, transaction))[0]?.last_number || 0);

const day = (value) => (value ? `${new Date(value).toISOString().replace("T", " ").slice(0, 16)} UTC` : "—");
const runIdFor = () => `${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}-renumber`;

/** معرّف عضوٍ في النادي من معرّفه أو بدايته (8 خانات فأكثر، وتطابق عضواً واحداً). */
const resolveMember = (members, given, label) => {
    const text = String(given || "").trim();
    const exact = members.find((row) => row.id === text);
    if (exact) return exact.id;
    const found = text.length >= 8 ? members.filter((row) => row.id.startsWith(text)) : [];
    if (found.length === 1) return found[0].id;
    throw new Error(`${label}: ${found.length ? `${found.length} أعضاء يبدؤون بـ${text}` : `لا عضو في سجلّ عضوية النادي بالمعرّف ${text}`}`);
};

const inputs = async () => {
    const club = option("club", null);
    if (!club) throw new Error("--club مطلوب");
    const members = await loadMembers(club);
    let startId = option("from", null);
    const card = option("from-card", null);
    if (!startId && card) {
        const found = await select("SELECT id FROM assemblies WHERE id_club = :club AND TRIM(card_number) = :card AND deletedAt IS NULL", { club, card: card.trim() });
        if (found.length !== 1) throw new Error(`--from-card: ${found.length} عضواً بهذا الرقم في النادي — حدّد العضو بـ--from`);
        startId = found[0].id;
    }
    if (!startId) throw new Error("--from أو --from-card مطلوب");
    startId = resolveMember(members, startId, "--from");
    // --pin=<id أو بدايته>:<رقم> — شخصٌ بلا سجلّ عضوية لا يُثبَّت: يحتاج سجلاً أولاً.
    const pins = [];
    for (const raw of options("pin")) {
        const cut = raw.lastIndexOf(":");
        if (cut < 1) throw new Error(`--pin=${raw}: الصيغة <المعرّف>:<الرقم>`);
        const given = raw.slice(0, cut);
        let id;
        try {
            id = resolveMember(members, given, "--pin");
        } catch (error) {
            const people = await select(`SELECT ${QUICK} id FROM people WHERE id = :given OR id LIKE :prefix LIMIT 2`, { given, prefix: `${given}%` });
            if (people.length === 1) throw new Error(`--pin: ${people[0].id} شخصٌ بلا سجلّ عضوية في النادي — يحتاج سجلاً أولاً (انظر «لاعبون معتمدون بلا سجلّ عضوية»)`);
            throw error;
        }
        pins.push({ id, number: Number(raw.slice(cut + 1)) });
    }
    const startNumber = Number(option("start", NaN));
    const displaceFrom = Number(option("displace-from", startNumber));
    const mode = option("mode", "hold");
    const rangeFirst = Number(option("range-first", NaN));
    // من اعتمده النادي على المسار لا يُخرَج إلا باسمه.
    const release = options("release").map((given) => resolveMember(members, given, "--release"));
    return { club, startId, startNumber, displaceFrom, mode, rangeFirst, pins, release };
};

const report = async (input, plan, members, approvals) => {
    const origins = await loadOrigins();
    const byId = new Map(members.map((row) => [row.id, row]));
    say(`إعادة ترقيم أعضاء النادي ${input.club}${APPLY ? "" : " — تجربة"}`);
    say(`العضو الأول: ${input.startId} (رقمه الآن ${byId.get(input.startId)?.membership_number ?? "—"}) ← ${input.startNumber}`);
    say(`العدّاد: ${plan.counter.old} ← ${plan.counter.new} (العضو التالي يأخذ ${plan.counter.new + 1})`);
    plan.problems.forEach((p) => say(`✗ ${p}`));
    plan.notes.forEach((p) => say(`• ${p}`));

    say(`\nيُعاد ترقيمهم: ${n(plan.list.length)}، منهم ${n(plan.list.filter((i) => i.how === "pinned").length)} برقمٍ مثبّت (معرّف | الرقم القديم ← الجديد | كيف | وقت الاعتماد النهائي)`);
    plan.list.forEach((item) => say(`  ${item.id} | ${item.old ?? "بلا رقم"} ← ${item.new} | ${item.how === "pinned" ? "مثبّت" : "بالترتيب"} | ${day(approvals.get(item.id))}${item.deleted ? " | محذوف" : ""}${item.left ? " | عضو سابق" : ""}`));

    const count = (test) => plan.displaced.filter(test).length;
    const origin = (item) => origins.get(item.id) || (approvals.has(item.id) ? "approved" : "other");
    say(`\nيُخرَجون من الدفتر (${input.mode === "range" ? `إلى ${input.rangeFirst}…` : "بلا رقم حتى يعطيه النادي"}): ${n(plan.displaced.length)}`);
    const by = {};
    plan.displaced.forEach((item) => { const key = origin(item); by[key] = (by[key] || 0) + 1; });
    say(`  من أين جاء رقمهم: ${Object.entries(by).map(([key, value]) => `${({ numbered: "ترحيل 2026-12-15", linked: "ربط الترحيل", same_person: "السجلّ الثاني للشخص", approved: "اعتماد على المسار", other: "غير ذلك" })[key] || key} ${n(value)}`).join("، ")}`);
    say(`  بلا رقم مدني ${n(count((i) => !Number(byId.get(i.id)?.has_card)))}، في فريق ${n(count((i) => byId.get(i.id)?.id_team))}، محذوفون ${n(count((i) => i.deleted))}، أعضاء سابقون ${n(count((i) => i.left))}`);
    const approvedOut = plan.displaced.filter((item) => approvals.has(item.id));
    if (approvedOut.length) {
        say(`  منهم من اعتمده النادي على المسار (يُثبَّت رقمه بـ--pin، أو يُقبل إخراجه بـ--release): ${n(approvedOut.length)}`);
        approvedOut.forEach((item) => say(`    ${item.id} | رقمه ${item.old} | اعتُمد ${day(approvals.get(item.id))} | ${(input.release || []).includes(item.id) ? "قُبل إخراجه" : "يوقف الخطة"}`));
    }
    if (flag("show-displaced")) plan.displaced.forEach((item) => say(`  ${item.id} | ${item.old} ← ${item.new ?? "بلا رقم"} | ${origin(item)}`));

    const missing = await unregisteredPlayers(input.club);
    say(`\nلاعبون معتمدون في فرق النادي بلا سجلّ عضوية فيه (مطابقة بالرقم المدني)${missing.since ? ` منذ ${missing.since}` : ""}: ${n(missing.rows.length)}`);
    say("  لا رقم عضوية لهم، ولا يُثبَّتون حتى يكون لهم سجلّ (people.id | players.id | الفريق | الحالة | أُضيف | اعتُمد لاعباً)");
    missing.rows.forEach((row) => say(`  ${row.person} | ${row.player} | ${row.teamName || row.team} | ${row.status === "suspended" ? "موقوف" : "معتمد"} | ${day(row.createdAt)} | ${day(row.approved)}`));
    if (missing.withoutCard) say(`  ولاعبون معتمدون بلا رقم مدني لا يُطابَقون: ${n(missing.withoutCard)}`);

    // صاحب الرقم الذي قبل البداية: النادي يقول إنه أعطاه بيده.
    const previous = String(input.displaceFrom - 1);
    const holders = members.filter((row) => String(row.membership_number ?? "").trim() === previous);
    say(`\nصاحب الرقم ${previous} (يبقى له): ${holders.length ? holders.map((row) => `${row.id} — ${origin(row)}، ${Number(row.has_card) ? "له رقم مدني" : "بلا رقم مدني"}، ${row.id_team ? "في فريق" : "بلا فريق"}، سُجّل ${day(row.createdAt)}${row.deletedAt ? "، محذوف" : ""}`).join("؛ ") : "لا أحد"}`);
    if (holders.length && holders.every((row) => origin(row) === "numbered")) {
        say(`  ⚠ رقّمه ترحيل 2026-12-15 لا النادي: إن كان النادي أعطى ${previous} بيده لغيره، فأخرجه أيضاً بـ--displace-from=${previous}.`);
    }
};

const apply = async (input) => {
    await ensureTables();
    const runId = runIdFor();
    const done = await db.transaction(async (transaction) => {
        await lockCounter(db, input.club, transaction);
        const members = await loadMembers(input.club, transaction);
        const approvals = await loadApprovals(input.club, transaction);
        const plan = planRenumber({ ...input, members, approvals, counter: await counterOf(input.club, transaction) });
        if (!plan.ok) throw new Error(plan.problems.join("؛ "));
        const moving = [...plan.list, ...plan.displaced];
        const stamp = new Date();
        const log = [
            ...plan.list.map((item) => [runId, input.club, item.id, item.old, item.new, "renumber", stamp]),
            ...plan.displaced.map((item) => [runId, input.club, item.id, item.old, item.new, input.mode === "range" ? "displaced" : "held", stamp]),
            [runId, input.club, null, String(plan.counter.old), String(plan.counter.new), "counter", stamp],
        ];
        for (let i = 0; i < log.length; i += CHUNK) {
            const chunk = log.slice(i, i + CHUNK);
            await db.query(`INSERT INTO ${RENUMBER_LOG} (run_id, id_club, id_assembly, old_number, new_number, reason, createdAt) VALUES ${chunk.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ")}`,
                { replacements: chunk.flat(), transaction });
        }
        // أولاً بلا رقم، ثم الأرقام الجديدة: الفهرس الفريد (id_club, membership_number) لا يرى تكراراً بينهما.
        for (let i = 0; i < moving.length; i += CHUNK) {
            await db.query("UPDATE assemblies SET membership_number = NULL WHERE id IN (:ids)", { replacements: { ids: moving.slice(i, i + CHUNK).map((m) => m.id) }, transaction });
        }
        const numbered = moving.filter((m) => m.new !== null);
        for (let i = 0; i < numbered.length; i += CHUNK) {
            const chunk = numbered.slice(i, i + CHUNK);
            await db.query(`UPDATE assemblies SET membership_number = CASE id ${chunk.map(() => "WHEN ? THEN ?").join(" ")} END WHERE id IN (?)`,
                { replacements: [...chunk.flatMap((m) => [m.id, m.new]), chunk.map((m) => m.id)], transaction });
        }
        const held = plan.displaced.filter((m) => m.new === null);
        for (let i = 0; i < held.length; i += CHUNK) {
            const chunk = held.slice(i, i + CHUNK);
            await db.query(`INSERT INTO ${HOLDS_TABLE} (id_assembly, id_club, run_id, old_number, createdAt) VALUES ${chunk.map(() => "(?, ?, ?, ?, ?)").join(", ")}
                ON DUPLICATE KEY UPDATE run_id = VALUES(run_id), old_number = VALUES(old_number)`,
                { replacements: chunk.flatMap((m) => [m.id, input.club, runId, m.old, stamp]), transaction });
        }
        // العدّاد لا ينقص في المنصة أبداً — إلا هنا: يتبع الدفتر بقرار.
        await db.query("UPDATE membership_counters SET last_number = :value WHERE id_club = :club",
            { replacements: { value: plan.counter.new, club: input.club }, transaction });
        return plan;
    });
    say(`\nكُتب: أُعيد ترقيم ${n(done.list.length)}، وأُخرج ${n(done.displaced.length)}، والعدّاد ${done.counter.new}.`);
    say(`رقم التشغيل: ${runId}  (للرجوع: --rollback=${runId})`);
};

const rollback = async (runId) => {
    if (!(await exists(RENUMBER_LOG))) { say("لا سجلّ إعادة ترقيم بعد."); return; }
    const rows = await select(`SELECT * FROM ${RENUMBER_LOG} WHERE run_id = :runId AND rolled_back_at IS NULL ORDER BY id`, { runId });
    say(`الرجوع عن ${runId}${APPLY ? "" : " — تجربة"}: ${n(rows.length)} سطراً في السجل`);
    if (!rows.length) return;
    const club = rows[0].id_club;
    const result = { restored: 0, changedSince: 0, taken: 0 };
    const run = async (transaction) => {
        if (transaction) await lockCounter(db, club, transaction);
        const members = await select(`SELECT id, membership_number FROM assemblies WHERE id_club = :club ${transaction ? "FOR UPDATE" : ""}`, { club }, transaction);
        const now = new Map(members.map((row) => [row.id, row.membership_number == null ? null : String(row.membership_number)]));
        const memberRows = rows.filter((row) => row.id_assembly);
        // ما تغيّر بعد التشغيل يبقى، وما رقمه القديم صار لعضوٍ آخر يبقى.
        const unchanged = memberRows.filter((row) => (now.get(row.id_assembly) ?? null) === (row.new_number ?? null));
        result.changedSince = memberRows.length - unchanged.length;
        const restoring = new Set(unchanged.map((row) => row.id_assembly));
        const holders = new Map(members.filter((row) => !restoring.has(row.id) && row.membership_number).map((row) => [String(row.membership_number), row.id]));
        const ready = unchanged.filter((row) => !(row.old_number && holders.has(String(row.old_number))));
        result.taken = unchanged.length - ready.length;
        result.restored = ready.length;
        if (!transaction) return;
        const ids = ready.map((row) => row.id_assembly);
        for (let i = 0; i < ids.length; i += CHUNK) {
            await db.query("UPDATE assemblies SET membership_number = NULL WHERE id IN (:ids)", { replacements: { ids: ids.slice(i, i + CHUNK) }, transaction });
        }
        const withOld = ready.filter((row) => row.old_number);
        for (let i = 0; i < withOld.length; i += CHUNK) {
            const chunk = withOld.slice(i, i + CHUNK);
            await db.query(`UPDATE assemblies SET membership_number = CASE id ${chunk.map(() => "WHEN ? THEN ?").join(" ")} END WHERE id IN (?)`,
                { replacements: [...chunk.flatMap((r) => [r.id_assembly, r.old_number]), chunk.map((r) => r.id_assembly)], transaction });
        }
        // يُرفع الإمساك عمّن عاد رقمه وحده: من صار رقمه القديم لغيره يبقى بلا رقم ممسوكاً، فلا يرقّمه الخادم.
        if (await exists(HOLDS_TABLE)) {
            for (let i = 0; i < ids.length; i += CHUNK) {
                await db.query(`DELETE FROM ${HOLDS_TABLE} WHERE run_id = :runId AND id_assembly IN (:ids)`,
                    { replacements: { runId, ids: ids.slice(i, i + CHUNK) }, transaction });
            }
        }
        // العدّاد يعود إلى ما كان — ولا ينزل تحت ما أعطاه بعد التشغيل.
        const counter = rows.find((row) => row.reason === "counter");
        if (counter) {
            await db.query("UPDATE membership_counters SET last_number = GREATEST(last_number, :old) WHERE id_club = :club",
                { replacements: { old: Number(counter.old_number), club }, transaction });
        }
        const stamp = new Date();
        const back = [...ready.map((row) => row.id), ...(counter ? [counter.id] : [])];
        for (let i = 0; i < back.length; i += CHUNK) {
            await db.query(`UPDATE ${RENUMBER_LOG} SET rolled_back_at = :stamp WHERE id IN (:ids)`, { replacements: { stamp, ids: back.slice(i, i + CHUNK) }, transaction });
        }
    };
    if (APPLY) await db.transaction(run); else await run(null);
    say(`${APPLY ? "أُعيد" : "يُعاد"}: ${n(result.restored)}${result.changedSince ? ` — وتُرك ${n(result.changedSince)} تغيّر رقمه بعد التشغيل` : ""}${result.taken ? ` — و${n(result.taken)} رقمه القديم صار لعضوٍ آخر` : ""}`);
    if (!APPLY) say("\nتجربة: لم يُكتب شيء. للكتابة أضف --apply.");
};

try {
    const back = option("rollback", null);
    if (back) {
        await rollback(back);
    } else {
        const input = await inputs();
        const members = await loadMembers(input.club);
        const approvals = await loadApprovals(input.club);
        const plan = planRenumber({ ...input, members, approvals, counter: await counterOf(input.club) });
        await report(input, plan, members, approvals);
        if (!APPLY) say("\nتجربة: لم يُكتب شيء. للكتابة أضف --apply.");
        else if (!plan.ok) { say("\nلم يُكتب شيء: صحّح ما سبق أولاً."); process.exitCode = 1; }
        else await apply(input);
    }
} catch (error) {
    console.error("تعذّر:", error?.message || error);
    process.exitCode = 1;
} finally {
    await db.close();
}
