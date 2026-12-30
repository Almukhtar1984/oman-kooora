#!/usr/bin/env node
/**
 * عدٌّ للقراءة فقط (2026-12-30): ما تركته أبواب الإدخال القديمة في البيانات — لا يكتب شيئاً، ولا
 * يطبع اسماً ولا رقماً مدنياً ولا هاتفاً، أعداداً فقط (وأمثلةً بمعرّفاتها حين يُطلب --ids).
 *
 *   NODE_ENV=production node scripts/audit-entry-data.mjs          # الأعداد
 *   NODE_ENV=production node scripts/audit-entry-data.mjs --ids    # ومعها أول 20 معرّفاً لكل بند
 *
 * البنود — والقرار في كلٍّ منها لصاحب المنصة، لا لهذا السكربت:
 *   1) أشخاصٌ بلا أي دور (لا لاعب ولا عضو فريق ولا جهاز فني ولا إدارة نادٍ ولا حساب)، بشهر إنشائهم.
 *   2) أرقامٌ مدنية فيها غير الأرقام الإنجليزية، وكم منها يطابق بعد التوحيد رقمَ شخصٍ آخر (مكرّرٌ خفيّ).
 *   3) رقمٌ مدني واحد لأكثر من شخصٍ حيّ (مكرّرون ظاهرون).
 *   4) لاعبون مكرّرون بالاسم في الفريق نفسه بلا رقمٍ مدني (استيراد الملف نفسه مرتين).
 *   5) تواريخ ميلادٍ في المستقبل (أشخاص وأعضاء جمعية).
 *   6) لاعبٌ له أكثر من طلب انتقالٍ أو إعارة مفتوح.
 */

import sequelize from "sequelize";
import DB from "../src/Config/DBContact.mjs";
import { civilKey, foldedName } from "../src/Helpers/sheetImport.mjs";
import { formatBirthDate } from "../src/Helpers/birthDate.mjs";
import { muscatDate } from "../src/Helpers/omanTime.mjs";

const { QueryTypes } = sequelize;
const showIds = process.argv.includes("--ids");
const select = (sql, replacements = {}) => DB.query(sql, { type: QueryTypes.SELECT, replacements });
const ids = (rows, key = "id") => (showIds ? rows.slice(0, 20).map((row) => row[key]) : undefined);
const report = {};

try {
    // 1) بلا دور
    const orphans = await select(`
        SELECT p.id, DATE_FORMAT(p.createdAt, '%Y-%m') AS month FROM people p
        WHERE p.deletedAt IS NULL
          AND NOT EXISTS (SELECT 1 FROM players x WHERE x.id_person = p.id AND x.deletedAt IS NULL)
          AND NOT EXISTS (SELECT 1 FROM members x WHERE x.id_person = p.id AND x.deletedAt IS NULL)
          AND NOT EXISTS (SELECT 1 FROM technical_apparatus x WHERE x.id_person = p.id AND x.deletedAt IS NULL)
          AND NOT EXISTS (SELECT 1 FROM club_managements x WHERE x.id_person = p.id AND x.deletedAt IS NULL)
          AND NOT EXISTS (SELECT 1 FROM users x WHERE x.id_person = p.id)`);
    const byMonth = {};
    for (const row of orphans) byMonth[row.month] = (byMonth[row.month] || 0) + 1;
    const deletedOnly = await select(`
        SELECT COUNT(DISTINCT p.id) AS n FROM people p JOIN players x ON x.id_person = p.id AND x.deletedAt IS NOT NULL
        WHERE p.deletedAt IS NULL AND p.id IN (:list)`, { list: orphans.length ? orphans.map((row) => row.id) : ["∅"] });
    report["1_people_without_role"] = { count: orphans.length, by_month: byMonth, of_them_deleted_players: deletedOnly[0]?.n ?? 0, ids: ids(orphans) };

    // 2) أرقامٌ بغير الأرقام الإنجليزية
    const odd = await select("SELECT id, card_number FROM people WHERE deletedAt IS NULL AND card_number REGEXP '[^0-9]'");
    const kinds = { arabic_digits_or_spaces: 0, letters_or_symbols: 0 };
    const normalized = new Map();
    for (const row of odd) {
        const key = civilKey(row.card_number);
        if (/^\d+$/.test(key)) { kinds.arabic_digits_or_spaces++; normalized.set(row.id, key); } else kinds.letters_or_symbols++;
    }
    let hidden = [];
    const keys = [...new Set(normalized.values())];
    for (let i = 0; i < keys.length; i += 500) {
        const found = await select("SELECT card_number FROM people WHERE deletedAt IS NULL AND card_number IN (:keys)", { keys: keys.slice(i, i + 500) });
        const taken = new Set(found.map((row) => row.card_number));
        hidden = hidden.concat([...normalized].filter(([, key]) => taken.has(key)).map(([id]) => ({ id })));
    }
    report["2_civil_not_ascii_digits"] = { count: odd.length, ...kinds, same_as_another_person_after_normalizing: hidden.length, ids: ids(hidden) };

    // 3) رقمٌ واحد لأكثر من شخص
    const dupCards = await select(`
        SELECT card_number, COUNT(*) AS n FROM people WHERE deletedAt IS NULL AND card_number IS NOT NULL AND card_number <> ''
        GROUP BY card_number HAVING COUNT(*) > 1`);
    report["3_same_civil_several_people"] = { groups: dupCards.length, extra_people: dupCards.reduce((sum, row) => sum + Number(row.n) - 1, 0) };

    // 4) لاعبون بالاسم نفسه في الفريق نفسه بلا رقم
    const unnamed = await select(`
        SELECT x.id, x.id_team, p.first_name, p.second_name, p.third_name, p.tribe FROM players x JOIN people p ON p.id = x.id_person
        WHERE x.deletedAt IS NULL AND p.deletedAt IS NULL AND (p.card_number IS NULL OR p.card_number = '')`);
    const groups = new Map();
    for (const row of unnamed) {
        const key = `${row.id_team}|${foldedName(row.first_name, row.second_name, row.third_name, row.tribe)}`;
        groups.set(key, [...(groups.get(key) || []), row.id]);
    }
    const repeated = [...groups.values()].filter((list) => list.length > 1);
    report["4_same_name_same_team_no_civil"] = { groups: repeated.length, extra_players: repeated.reduce((sum, list) => sum + list.length - 1, 0), ids: ids(repeated.map((list) => ({ id: list.slice(1).join(",") }))) };

    // 5) تواريخ في المستقبل
    const today = muscatDate();
    const future = async (table) => {
        const rows = await select(`SELECT id, date_birth FROM ${table} WHERE deletedAt IS NULL AND date_birth IS NOT NULL AND date_birth <> ''`);
        return rows.filter((row) => (formatBirthDate(row.date_birth) || "") > today);
    };
    const futurePeople = await future("people");
    const futureMembers = await future("assemblies");
    report["5_birth_in_future"] = { people: futurePeople.length, assemblies: futureMembers.length, ids: ids(futurePeople) };

    // 6) أكثر من طلب انتقال أو إعارة مفتوح للاعبٍ واحد
    const open = await select(`
        SELECT id_player, COUNT(*) AS n FROM transfers
        WHERE deletedAt IS NULL AND id_player IS NOT NULL AND transition_type IN ('transition','loan')
          AND status IN ('waiting','waiting_club_from','waiting_club_to','waiting_payment')
        GROUP BY id_player HAVING COUNT(*) > 1`);
    report["6_players_with_several_open_transfers"] = { players: open.length, ids: ids(open, "id_player") };

    console.log(JSON.stringify(report, null, 2));
} finally {
    await DB.close();
}
