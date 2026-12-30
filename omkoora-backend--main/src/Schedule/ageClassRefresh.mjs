import { Players, Person } from "../Models/index.mjs";
import { ageClassFromBirth, todayInOman } from "../Helpers/ageClass.mjs";
import { ageClassSchema, AGE_CLASS_SNAPSHOT_TABLE } from "../Helpers/ageClassSchema.mjs";
import logger from "../Config/logger.mjs";

// كل ليلة (00:10 بتوقيت مسقط، Schedule/index.mjs): عمر كل لاعب من تاريخ ميلاده، وفئته
// العمرية منه (العميل، 2026-11-22). يوم يكمل اللاعب سنته ينتقل إلى الفئة التالية دون أن
// يلمسه أحد. من لا يُفهم تاريخ ميلاده لا تُلمس فئته.
//
// أول ليلةٍ بعد نشر الـAPI تنقل كل من تغيّرت فئته دفعةً واحدة، ولو لم يُشغَّل
// scripts/refresh-age-classes.mjs. ولا تكتب شيئاً قبل أن يكتمل الترحيل ونسخة الرجوع
// (Helpers/ageClassSchema.mjs).

const CHUNK = 500;

/** يعيد حساب الفئات، ويكتب ما تغيّر وحده. dryRun: يحسب ولا يكتب. */
export async function refreshAgeClasses({ today = todayInOman(), dryRun = false } = {}) {
    const schema = await ageClassSchema(Players.sequelize, { fresh: true });
    if (!dryRun && !(schema.enum && schema.snapshot)) {
        return {
            skipped: true,
            reason: !schema.snapshot
                ? `لا نسخة رجوع (${AGE_CLASS_SNAPSHOT_TABLE}): شغّل ترحيل 2026-12-30_age_classes.sql أولاً`
                : "players.class لا يقبل الفئات الست: شغّل ترحيل 2026-12-30_age_classes.sql أولاً",
        };
    }
    const players = await Players.findAll({ attributes: ["id", "class", "id_person"], raw: true });
    const personIds = [...new Set(players.map((p) => p.id_person).filter(Boolean))];

    const births = new Map();
    for (let i = 0; i < personIds.length; i += CHUNK) {
        const people = await Person.findAll({
            where: { id: personIds.slice(i, i + CHUNK) },
            attributes: ["id", "date_birth"], paranoid: false, raw: true,
        });
        people.forEach((p) => births.set(p.id, p.date_birth));
    }

    const moves = new Map(); // الفئة الجديدة ← معرّفات اللاعبين
    let unknown = 0;
    for (const p of players) {
        const derived = ageClassFromBirth(births.get(p.id_person), today);
        if (!derived) { unknown++; continue; }
        if (derived === p.class) continue;
        if (!moves.has(derived)) moves.set(derived, []);
        moves.get(derived).push(p.id);
    }

    const changed = Object.fromEntries([...moves].map(([cls, ids]) => [cls, ids.length]));
    if (!dryRun) {
        for (const [cls, ids] of moves) {
            for (let i = 0; i < ids.length; i += CHUNK) {
                // تغيّر عمره لا يعدّل اللاعب نفسه: silent يترك updatedAt كما هو.
                await Players.update({ class: cls }, { where: { id: ids.slice(i, i + CHUNK) }, hooks: false, silent: true });
            }
        }
    }
    return {
        checked: players.length,
        changed: Object.values(changed).reduce((a, b) => a + b, 0),
        byClass: changed,
        unknownBirth: unknown,
    };
}

export async function cleanUp() {
    try {
        const result = await refreshAgeClasses();
        if (result.skipped) logger.warn(`ageClassRefresh: ${result.reason}`);
        else if (result.changed) logger.info(`ageClassRefresh: ${JSON.stringify(result)}`);
        return result;
    } catch (error) {
        logger.error(`ageClassRefresh: ${error?.message || error}`);
        return null;
    }
}
