// ملف اللاعبين — ما يحتاجه من القاعدة وما يكتبه فيها (2026-12-30). القرار في playerImport.mjs.
//
// المعاينة والكتابة تمرّان بالدالة نفسها (planPlayerImport) على ما تجمعه gatherPlayerContext.
// والكتابة معاملةٌ واحدة بعد قفل صفّ الفريق: الملف كله أو لا شيء، واستيرادان للفريق نفسه
// لا يجريان معاً — الثاني ينتظر الأول ثم يرى ما كتبه (فلا تكرّر ضغطتان على «تأكيد» الاستيراد).

import sequelize from "sequelize";
import { Assembly, Person, Players, SheetImportEntry, Team } from "../Models/index.mjs";
import { openFlow } from "./requestFlowRunner.mjs";
import { APPROVED, openingStage } from "./requestFlow.mjs";
import { repairedBirth } from "./playerSheet.mjs";
import { civilKey, civilMatchKey } from "./sheetImport.mjs";

const { Op } = sequelize;

/**
 * ما تحتاجه الخطة: الأشخاص الذين يطابق رقمهم المدني الموحَّد رقماً في الملف (والمخزَّن بغير
 * أرقامٍ إنجليزية أو بمسافات يُوحَّد مثله)، وأين هم لاعبين، وأسماء لاعبي الفريق.
 */
export const gatherPlayerContext = async ({ read, teamId, transaction = null }) => {
    const inside = transaction ? { transaction } : {};
    const keys = [...new Set(read.rows.map((row) => civilKey(row.civilRaw)).filter((key) => /^\d+$/.test(key)))];
    // بلا أصفار البداية في الاتجاهين: الرقم كما في الملف وبلا أصفاره، والمخزَّن الذي يبدأ بصفر أو فيه
    // غير الأرقام يُقرأ كله ويُوحَّد (REGEXP على people: ~22 ملّي ثانية على الإنتاج).
    const matches = new Set(keys.map(civilMatchKey));

    let people = [];
    if (keys.length) {
        const found = await Person.findAll({
            where: { [Op.or]: [{ card_number: { [Op.in]: [...new Set([...keys, ...matches])] } }, { card_number: { [Op.regexp]: "^0|[^0-9]" } }] },
            attributes: ["id", "card_number", "date_birth"],
            ...inside,
        });
        people = found.filter((person) => matches.has(civilMatchKey(person.card_number)));
    }

    const players = people.length
        ? await Players.findAll({
            where: { id_person: { [Op.in]: people.map((person) => person.id) } },
            attributes: ["id", "id_person", "id_team", "deletedAt"],
            paranoid: false,
            ...inside,
        })
        : [];
    const teamIds = [...new Set(players.map((player) => player.id_team).filter(Boolean))];
    const teams = teamIds.length
        ? await Team.findAll({ where: { id: { [Op.in]: teamIds } }, attributes: ["id", "name", "id_club"], paranoid: false, ...inside })
        : [];
    const teamOf = new Map(teams.map((team) => [team.id, team]));

    const roster = await Players.findAll({ where: { id_team: teamId }, attributes: ["id", "id_person"], ...inside });
    const teamNames = roster.length
        ? await Person.findAll({
            where: { id: { [Op.in]: roster.map((player) => player.id_person) } },
            attributes: ["id", "first_name", "second_name", "third_name", "tribe", "card_number", "date_birth"],
            ...inside,
        })
        : [];

    return {
        people: people.map((person) => ({ id: person.id, card_number: person.card_number, date_birth: person.date_birth })),
        players: players.map((player) => ({
            id_person: player.id_person,
            id_team: player.id_team,
            id_club: teamOf.get(player.id_team)?.id_club ?? null,
            team_name: teamOf.get(player.id_team)?.name ?? null,
            deleted: Boolean(player.deletedAt),
        })),
        teamNames: teamNames.map((person) => ({
            id: person.id, first_name: person.first_name, second_name: person.second_name, third_name: person.third_name, tribe: person.tribe,
            card_number: person.card_number, date_birth: person.date_birth,
        })),
    };
};

/** يقفل صفّ الفريق حتى تنتهي المعاملة: استيرادٌ ثانٍ للفريق ينتظر هنا. */
export const lockTeam = (teamId, transaction) =>
    Team.findByPk(teamId, { attributes: ["id"], transaction, lock: transaction.LOCK.UPDATE });

/**
 * يكتب الخطة في المعاملة: اللاعبون الجدد وطلباتهم، وتواريخ الميلاد التي تُكمَل، وسجلّ كلّ ذلك
 * في sheet_import_entries. يعيد { created, birthUpdated, membersBirthUpdated, flows }.
 * اللاعب يُنشأ بـ create (لا bulkCreate) فتجري hooks النموذج كما في الإضافة واحداً واحداً.
 */
export const writePlayerPlan = async ({ plan, importId, team, user, transaction }) => {
    const byClub = String(user?.role) === "2";
    const byOwner = String(user?.role) === "1";
    const acceptsDirectly = byClub || byOwner;
    const entries = [];
    const flows = [];

    for (const { line, person } of plan.create) {
        const created = await Person.create(person, { transaction });
        const player = await Players.create({
            id_person: created.id, id_team: team.id, activity: "", player_center: "", job: "", type: "internal",
            status: acceptsDirectly ? "accepted" : "waiting",
        }, { transaction });
        if (team.id_club) {
            const flow = await openFlow({
                request_type: "player_registration",
                entity_type: "player",
                entity_id: player.id,
                id_club: team.id_club,
                id_team: team.id,
                stage: acceptsDirectly ? APPROVED : openingStage({ byClub: false }),
                actor: byClub ? "club" : byOwner ? "system" : "team",
                id_user: user?.id || null,
                note: acceptsDirectly ? "مستورد من ملف Excel — مقبول مباشرة، معفى من الرسوم" : "مستورد من ملف Excel",
                fee_waived: acceptsDirectly,
                quiet: acceptsDirectly,
                transaction,
            });
            if (flow) flows.push(flow);
        }
        entries.push({ id_import: importId, entity_type: "player", entity_id: player.id, action: "created", line });
    }

    let birthUpdated = 0, membersBirthUpdated = 0;
    for (const fill of plan.fill) {
        if (fill.after) {
            await Person.update({ date_birth: fill.after }, { where: { id: fill.personId }, transaction });
            entries.push({
                id_import: importId, entity_type: "person", entity_id: fill.personId, action: "updated", line: fill.line,
                changes: JSON.stringify({ date_birth: [fill.before, fill.after] }),
            });
            birthUpdated++;
        }
        // سجلّ العضوية يُعرف بالرقم المدني وحده (لا id_person في assemblies): ما أُكمل بالاسم لا يُلمس
        // سجلّ عضويته — لا رابط مؤكّداً بينهما غير الاسم.
        if (!team.id_club || fill.byName) continue;
        const cards = [...new Set([fill.storedCard, fill.civil, civilMatchKey(fill.civil)].filter(Boolean))];
        const members = await Assembly.findAll({
            where: { card_number: { [Op.in]: cards }, id_club: team.id_club },
            attributes: ["id", "date_birth"],
            transaction,
        });
        for (const member of members) {
            const fixed = repairedBirth(member.date_birth, fill.birth, { fromValue: fill.fromValue });
            if (!fixed) continue;
            const before = member.date_birth instanceof Date ? member.date_birth.toISOString().slice(0, 10) : String(member.date_birth ?? "");
            await Assembly.update({ date_birth: fixed }, { where: { id: member.id }, transaction });
            entries.push({
                id_import: importId, entity_type: "member", entity_id: member.id, action: "updated", line: fill.line,
                changes: JSON.stringify({ date_birth: [before, fixed] }),
            });
            membersBirthUpdated++;
        }
    }

    const CHUNK = 500;
    for (let i = 0; i < entries.length; i += CHUNK) {
        await SheetImportEntry.bulkCreate(entries.slice(i, i + CHUNK), { transaction });
    }
    return { created: plan.create.length, birthUpdated, membersBirthUpdated, flows };
};
