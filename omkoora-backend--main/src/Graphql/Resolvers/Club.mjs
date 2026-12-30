import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';
import dotenv from 'dotenv'
import path from "path";
import { v4 as UUID } from 'uuid';
import fs from 'fs';
import logger from "../../Config/logger.mjs";
import db from "../../Config/DBContact.mjs";
import {
    Club, ClubManagement, Members, Person, Team, User, Players, Assembly,
    TechnicalApparatus, ParticipatingPlayers, ScorerMatch, SheetImport, SheetImportEntry,
} from '../../Models/index.mjs';
import {createWriteStream} from "fs";
import {
    MODULE_PRESETS, modulesView, parseDisabled, presetOf, requirementProblem, serializeDisabled, unknownModules,
} from "../../Helpers/clubModules.mjs";

const SUPER_ADMIN_ROLE = "1";

// إنشاء النادي وتعديله وحذفه من لوحة السوبر أدمن وحدها، و @auth(requires: user) يكتفي
// بأي حسابٍ مسجّل الدخول — فالدور يُفحص هنا. يُستدعى قبل try: الـ catch يُسقط الرمز.
const assertSuperAdmin = (context, message) => {
    if (context?.user?.role !== SUPER_ADMIN_ROLE) throw new ApolloError(message, "FORBIDDEN");
};

// نادٍ جُلب بأعمدة مختارة (include بـ attributes) لا يحمل الأقسام — فتُقرأ له.
const storedModules = async (club) => {
    if (!club) return null;
    if (club.disabled_modules !== undefined) return club.disabled_modules;
    if (!club.id) return null;
    const row = await Club.findByPk(club.id, { attributes: ["id", "disabled_modules"] });
    return row?.disabled_modules ?? null;
};
import {pickHeadCoach} from "../../Helpers/staffRoles.mjs";
import { addPlayerRefusal } from "../../Helpers/requestFlowRunner.mjs";
import { assertTeamInCallerClub, callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import { CLUB, SUPER_ADMIN, TEAM, assertRole, forbid } from "../../Helpers/accessScope.mjs";
import { clubBulkProblem } from "../../Helpers/memberAccess.mjs";
import { allocateMembershipNumbers, lockCounter, renumberGuards } from "../../Helpers/membershipNumber.mjs";
import { memberDateEvidence, planMemberSheet, readMemberFile } from "../../Helpers/memberSheet.mjs";
import { planPlayerImport, playersSheetResult, readPlayerFile } from "../../Helpers/playerImport.mjs";
import { gatherPlayerContext, lockTeam, writePlayerPlan } from "../../Helpers/playerImportRun.mjs";
import { DATE_ORDERS, DATE_ORDER_MISSING } from "../../Helpers/sheetImport.mjs";
import { dropImportFile, purgeOldImportFiles, storeImportFile } from "../../Helpers/importLog.mjs";
import { syncFlowForms } from "../../Helpers/eFormDocuments.mjs";
import {__dirname} from "../../app.mjs";
import { readUploadBuffer, writeUpload } from "../../Helpers/uploadLimits.mjs";


dotenv.config();

// ---- helpers for the mobile club page ----
const STAR_PLAYERS_LIMIT = 5;
// ملاحظات ملف الأعضاء المعروضة: ما بعدها يُذكر عدده، ويُصلَح الملف ثم يُعاد رفعه.
const MAX_SHEET_ISSUES = 300;

const fullName = (person) =>
    person
        ? [person.first_name, person.second_name, person.third_name, person.tribe]
              .filter(Boolean).join(" ").trim() || null
        : null;

/** playerId -> goals, counted over every match the players took part in. */
const clubGoalsByPlayer = async (playerIds) => {
    const goals = new Map();
    if (!playerIds.length) return goals;

    const participations = await ParticipatingPlayers.findAll({
        where: { id_player: { [Op.in]: playerIds } },
        attributes: ["id", "id_player"],
    });
    if (!participations.length) return goals;

    const playerByParticipation = new Map(participations.map((p) => [p.id, p.id_player]));
    const scorers = await ScorerMatch.findAll({
        where: { id_participating_player: { [Op.in]: [...playerByParticipation.keys()] } },
        attributes: ["id_participating_player"],
    });
    for (const s of scorers) {
        const playerId = playerByParticipation.get(s.id_participating_player);
        if (playerId) goals.set(playerId, (goals.get(playerId) || 0) + 1);
    }
    return goals;
};

function normalizeDate(raw) {
  if (!raw) return "";
  let [d, m, y] = (raw + "").split(/[\/\-]/).map(s => s.trim());
  if (!d || !m || !y) return raw;
  if (y.length === 2) {
    const yNum = parseInt(y, 10);
    y = yNum < 30 ? "20" + y : "19" + y; // 00-29 => 2000+, else 1900+
  }
  // Pad month and day
  if (d.length === 1) d = "0" + d;
  if (m.length === 1) m = "0" + m;
  return `${y}-${m}-${d}`;
}

const {Op, col} = sequelize;

export const resolvers = {
    Query: {
        clubModulePresets: () => MODULE_PRESETS,

        // سجلّ استيراد ملفات Excel وملفاتها الأصلية (2026-12-30): للسوبر أدمن، وللنادي في ناديه وحده.
        // الملف برابطٍ موقّع (@privateFile)، ويُحذف بعد 12 شهراً ويبقى السجلّ.
        sheetImports: async (obj, { idClub, idTeam, kind, limit }, context) => {
            const role = assertRole(context, [SUPER_ADMIN, CLUB], "سجلّ الاستيراد للنادي والسوبر أدمن");
            const where = {};
            if (role === CLUB) {
                const own = await callerClubId(context);
                if (!own) forbid("حسابك غير مرتبط بنادٍ");
                if (idClub && String(idClub) !== String(own)) forbid("سجلّ الاستيراد لناديك وحده");
                where.id_club = own;
            } else if (idClub) where.id_club = idClub;
            if (idTeam) where.id_team = idTeam;
            if (kind) where.kind = kind;
            const rows = await SheetImport.findAll({
                where, order: [["createdAt", "DESC"]], limit: Math.min(Math.max(Number(limit) || 20, 1), 100),
            });
            const teamIds = [...new Set(rows.map((row) => row.id_team).filter(Boolean))];
            const userIds = [...new Set(rows.map((row) => row.id_user).filter(Boolean))];
            const [teams, users] = await Promise.all([
                teamIds.length ? Team.findAll({ where: { id: { [Op.in]: teamIds } }, attributes: ["id", "name"], paranoid: false }) : [],
                userIds.length ? User.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ["id", "id_person"] }) : [],
            ]);
            const personIds = users.map((u) => u.id_person).filter(Boolean);
            const people = personIds.length
                ? await Person.findAll({ where: { id: { [Op.in]: personIds } }, attributes: ["id", "first_name", "second_name", "third_name", "tribe"], paranoid: false })
                : [];
            const teamName = new Map(teams.map((team) => [team.id, team.name]));
            const personOf = new Map(people.map((person) => [person.id, person]));
            const userName = new Map(users.map((u) => [u.id, fullName(personOf.get(u.id_person))]));
            return rows.map((row) => ({
                ...row.get({ plain: true }),
                file: row.stored_file,
                team_name: teamName.get(row.id_team) || null,
                uploaded_by: userName.get(row.id_user) || null,
            }));
        },

        club: async (obj, {id}, context, info) =>  {
            try {
                return await Club.findByPk(id)
            } catch (error) {
                logger.error(`Club.club: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allClub: async (obj, {}, context, info) =>  {
            try {
                return await Club.findAll()
            } catch (error) {
                logger.error(`Club.allClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    },

    Club: {
        disabled_modules: async (club) => parseDisabled(await storedModules(club)),
        modules:          async (club) => modulesView(await storedModules(club)),
        modules_preset:   async (club) => presetOf(await storedModules(club)),

        admin: async ({id}, {}, context, info) =>  {
            try {
                return await User.findOne({
                    include: {
                        model: Person,
                        as: "person",
                        required: true,
                        right: true,
                        include: {
                            model: ClubManagement,
                            as: "club_management",
                            required: true,
                            right: true,
                            where: {
                                id_club: id
                            }
                        }
                    }
                })
            } catch (error) {
                logger.error(`Club.admin: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        teams: async ({id}, {}, context, info) =>  {
            try {
                return await Team.findAll({
                    where: {
                        id_club: id
                    }
                })
            } catch (error) {
                logger.error(`Club.teams: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // ---- mobile club page (derived — nothing new is stored) ----

        // There is no "رئيس النادي" role: club_managements.role is 1 = مدير
        // and 2 = مشرف, so the club manager is reported as the president.
        president_name: async ({ id }) => {
            try {
                const row = await ClubManagement.findOne({
                    where: { id_club: id, role: "1" },
                    include: [{ model: Person, as: "person" }],
                    order: [["createdAt", "ASC"]],
                });
                return fullName(row?.person);
            } catch (error) { logger.error(`president_name: ${error?.message}`); return null; }
        },

        // The first-team head coach; any coach counts when none is marked أول.
        head_coach_name: async ({ id }) => {
            try {
                const teams = await Team.findAll({ where: { id_club: id }, attributes: ["id"] });
                if (!teams.length) return null;
                const teamIds = teams.map((t) => t.id);
                const staff = await TechnicalApparatus.findAll({
                    where: {
                        id_team: { [Op.in]: teamIds },
                        // The role lives in `classification` (الصفة); `occupation`
                        // is the member's day job (موظف/طالب…) and only older rows
                        // carry the role there.
                        [Op.or]: [
                            { classification: { [Op.like]: "%مدرب%" } },
                            { occupation: { [Op.like]: "%مدرب%" } },
                        ],
                    },
                    include: [{ model: Person, as: "person" }],
                    order: [["createdAt", "ASC"]],
                });

                return fullName(pickHeadCoach(staff)?.person);
            } catch (error) { logger.error(`head_coach_name: ${error?.message}`); return null; }
        },

        // The club's main team: الدرجة الأولى (category 1) if it has one,
        // otherwise its oldest team.
        affiliated_team_label: async ({ id }) => {
            try {
                const teams = await Team.findAll({ where: { id_club: id }, order: [["createdAt", "ASC"]] });
                if (!teams.length) return null;
                const main = teams.find((t) => Number(t.category) === 1) || teams[0];
                return main?.name || null;
            } catch (error) { logger.error(`affiliated_team_label: ${error?.message}`); return null; }
        },

        // Top scorers of the club. With no goals recorded yet the newest
        // approved players are returned so the section is never empty.
        star_players: async ({ id }) => {
            try {
                const teams = await Team.findAll({ where: { id_club: id }, attributes: ["id"] });
                if (!teams.length) return [];
                const teamIds = teams.map((t) => t.id);

                const players = await Players.findAll({
                    where: { id_team: { [Op.in]: teamIds }, status: "accepted" },
                    include: [{ model: Person, as: "person" }],
                    order: [["createdAt", "DESC"]],
                });
                if (!players.length) return [];

                const goalsByPlayer = await clubGoalsByPlayer(players.map((p) => p.id));
                const shaped = players.map((p) => ({
                    id: p.id,
                    name: fullName(p.person),
                    position_label: p.player_center || null,
                    number: p.number || null,
                    goals: goalsByPlayer.get(p.id) || 0,
                }));

                const scorers = shaped.filter((p) => p.goals > 0).sort((a, b) => b.goals - a.goals);
                return (scorers.length ? scorers : shaped).slice(0, STAR_PLAYERS_LIMIT);
            } catch (error) { logger.error(`star_players: ${error?.message}`); return []; }
        },
    },

    Mutation: {
        // أقسام النادي: قرارٌ تجاري بين المالك والنادي، فهو للسوبر أدمن وحده.
        setClubModules: async (obj, { idClub, disabled }, context) => {
            if (context?.user?.role !== SUPER_ADMIN_ROLE) {
                throw new ApolloError("أقسام النادي يحدّدها السوبر أدمن وحده", "FORBIDDEN");
            }
            const unknown = unknownModules(disabled);
            if (unknown.length) {
                throw new ApolloError(`أقسام غير معروفة: ${unknown.join("، ")}`, "UNKNOWN_MODULE");
            }
            const problem = requirementProblem(disabled);
            if (problem) throw new ApolloError(problem, "MODULE_REQUIRES");
            const club = await Club.findByPk(idClub);
            if (!club) throw new ApolloError("النادي غير موجود", "CLUB_NOT_FOUND");
            try {
                await club.update({ disabled_modules: serializeDisabled(disabled) });
                return club;
            } catch (error) {
                logger.error(`Club.setClubModules: ${error?.message || error}`);
                throw new ApolloError("تعذّر حفظ أقسام النادي", "SAVE_FAILED");
            }
        },

uploadPlayersSheet: async (obj, { file, teamId, dryRun, dateOrder }, context, info) => {
  // الملف يُدخل لاعبين بأرقامهم المدنية: لأصحاب الفرق وحدهم. وأيّ فريقٍ لمن، أدناه.
  const importer = assertRole(context, [SUPER_ADMIN, CLUB, TEAM], "استيراد اللاعبين ليس من صلاحيات حسابك");
  if (importer !== SUPER_ADMIN && !(await callerClubId(context))) forbid("حسابك غير مرتبط بنادٍ أو فريق");

  let storedFile = null;
  try {
    const { user, isAuth } = context;
    if (!isAuth || !user) throw new ApolloError("Authentication required", "UNAUTHENTICATED");
    if (!file) throw new ApolloError("لم يتم رفع أي ملف", "NO_FILE");
    if (!teamId) throw new ApolloError("لم يتم اختيار الفريق", "NO_TEAM");
    if (dateOrder && !DATE_ORDERS.includes(dateOrder)) throw new ApolloError("ترتيب التاريخ غير معروف", "BAD_DATE_ORDER");

    // الملف يدخل فريقاً من فرق نادي المستورِد — والفريق يستورد إلى نفسه وحده —
    // ومن الباب نفسه الذي تُغلقه إضافة اللاعبين: فريقٌ لم يُعتمد تسجيله لا يُملأ
    // بملف ما دام لا يُملأ لاعباً لاعباً. (قبل قراءة الملف: المعاينة لا تكشف لغير صاحبه شيئاً.)
    try {
      await assertTeamInCallerClub(context, teamId);
    } catch (e) {
      if (e?.code === "TEAM_NOT_IN_CLUB") throw new ApolloError(e.message, e.code);
      throw e;
    }
    if (user.role === "3" && (await callerTeamId(context)) !== teamId) {
      throw new ApolloError("يستورد الفريق اللاعبين إلى فريقه هو", "TEAM_NOT_YOURS");
    }
    const team = await Team.findByPk(teamId, { attributes: ["id", "id_club", "enableAddPlayer"] });
    if (!team) throw new ApolloError("الفريق غير موجود", "NO_TEAM");
    const refusal = await addPlayerRefusal(team);
    if (refusal) throw new ApolloError(refusal, "ADD_PLAYER_DISABLED");

    const { createReadStream, filename } = await file;
    const buffer = await readUploadBuffer(createReadStream(), { name: filename });
    let read;
    try {
      // خانة تاريخ الميلاد من قيمتها، والرقم المدني والهاتف من قيمتيهما (Helpers/playerImport.mjs).
      read = readPlayerFile(buffer);
    } catch (readError) {
      throw new ApolloError(readError?.message || "تعذّر قراءة الملف", "PLAYERS_SHEET_UNREADABLE");
    }
    // تواريخ نصّية مكتوبة شهراً ثم يوماً: لا يُخمَّن الترتيب، يختاره المستخدم في المعاينة.
    if (!dryRun && read.dateOrder.needed && !dateOrder) throw new ApolloError(DATE_ORDER_MISSING, "DATE_ORDER_REQUIRED");

    const planFor = async (transaction) => planPlayerImport({
      read, teamId, clubId: team.id_club, dateOrder,
      ...(await gatherPlayerContext({ read, teamId, transaction })),
    });

    if (dryRun) return playersSheetResult(await planFor(), { dryRun: true });

    // الملف الأصلي يُحفظ قبل المعاملة، ويُمحى إن أُلغيت.
    storedFile = await storeImportFile(buffer, filename);
    // READ COMMITTED: ما يُقرأ بعد قفل الفريق هو آخر ما كُتب — استيرادٌ سبقه يُرى مكرّراً.
    const { plan, written, importRow } = await db.transaction(
      { isolationLevel: sequelize.Transaction.ISOLATION_LEVELS.READ_COMMITTED },
      async (transaction) => {
        await lockTeam(teamId, transaction);
        const plan = await planFor(transaction);
        const importRow = await SheetImport.create({
          kind: "players", id_club: team.id_club || null, id_team: teamId, id_user: user.id || null,
          file_name: String(filename || "").slice(0, 255), stored_file: storedFile, date_order: dateOrder || null,
          rows_total: plan.total, created: plan.create.length, updated: plan.birthUpdated,
          duplicates: plan.duplicates.length, rejected: plan.rejected.length, warnings: plan.warnings.length,
        }, { transaction });
        const written = await writePlayerPlan({ plan, importId: importRow.id, team, user, transaction });
        return { plan, written, importRow };
      },
    );
    storedFile = null;
    // استمارات الطلبات تُولَّد بعد الالتزام، واحداً بعد واحد — أفضل جهد لا يوقف شيئاً.
    void (async () => { for (const flow of written.flows) await syncFlowForms(flow, { opening: true }); })();
    void purgeOldImportFiles(SheetImport).catch((purgeError) => logger.error(`purgeOldImportFiles: ${purgeError?.message || purgeError}`));

    logger.info(`uploadPlayersSheet: import ${importRow.id} team ${teamId} by ${user.id}: created ${written.created}, duplicates ${plan.duplicates.length}, rejected ${plan.rejected.length}, warnings ${plan.warnings.length}, total ${plan.total}, birthUpdated ${written.birthUpdated}, membersBirthUpdated ${written.membersBirthUpdated}`);
    return playersSheetResult(plan, { dryRun: false, importId: importRow.id, written });
  } catch (error) {
    if (storedFile) await dropImportFile(storedFile);
    logger.error(`uploadPlayersSheet error: ${error?.message}`);
    if (error instanceof ApolloError) throw error;
    // خطأ قاعدة البيانات لا يعني للنادي شيئاً — والمهمّ أن شيئاً لم يُكتب.
    const message = error instanceof sequelize.BaseError
      ? "تعذّر حفظ الملف — لم يُضف أي لاعب، حاول مرة أخرى"
      : error?.message || "خطأ أثناء معالجة الملف";
    throw new ApolloError(message, "PLAYERS_SHEET_FAILED");
  }
}

,
        // ملف أعضاء النادي: يضيف الجدد بأرقام عضوية، ويحدّث الموجودين. dryRun يعيد
        // الخطة نفسها ولا يكتب شيئاً. والكتابة معاملةٌ واحدة: الملف كله أو لا شيء.
        uploadAssemblySheet: async (obj, { file, idClub, dryRun, dateOrder }, context, info) => {
            let storedFile = null;
            try {
                const { user, isAuth } = context;
                if (!isAuth || !user) throw new ApolloError("Authentication required", "UNAUTHENTICATED");
                if (!file) throw new ApolloError("لم يتم رفع أي ملف", "NO_FILE");

                // النادي يرفع لناديه وحده، والسوبر أدمن يسمّي النادي. وحساب الفريق لا يرفع.
                const ownClub = await callerClubId(context);
                const targetClubId = String(user.role) === "2" ? ownClub : idClub;
                const refused = clubBulkProblem({ role: user.role, idClub: ownClub }, targetClubId);
                if (refused) throw new ApolloError(refused.message, refused.code);
                if (!targetClubId) throw new ApolloError("لم يتم تحديد النادي", "NO_CLUB");

                if (dateOrder && !DATE_ORDERS.includes(dateOrder)) throw new ApolloError("ترتيب التاريخ غير معروف", "BAD_DATE_ORDER");
                const { createReadStream, filename } = await file;
                const buffer = await readUploadBuffer(createReadStream(), { name: filename });
                const sheet = readMemberFile(buffer);
                const { rows } = sheet;
                // تواريخ نصّية شهراً/يوماً: لا يُخمَّن الترتيب، يُختار في المعاينة (2026-12-30).
                if (!dryRun && memberDateEvidence(rows).needed && !dateOrder) throw new ApolloError(DATE_ORDER_MISSING, "DATE_ORDER_REQUIRED");
                // ما كان عليه كل عضوٍ قبل الكتابة — لسجلّ الاستيراد.
                let beforeOf = new Map();

                const planFor = async (transaction) => {
                    const members = await Assembly.findAll({
                        where: { id_club: targetClubId },
                        attributes: [
                            "id", "first_name", "second_name", "third_name", "tribe", "card_number", "membership_number", "phone",
                            "date_birth", "type", "membership_date", "subscription_date", "gender", "status", "deletedAt", "left_at",
                        ],
                        paranoid: false, raw: true, transaction,
                    });
                    // بعد إعادة ترقيم النادي: ملفٌّ قديم بأرقامٍ قديمة لا يُنشئ أعضاءً ولا يرفع العدّاد.
                    const { former, held } = await renumberGuards(db, targetClubId, transaction);
                    beforeOf = new Map(members.map((m) => [m.id, m]));
                    return planMemberSheet({
                        rows, former, held, dateOrder, sheet,
                        members: members.map((m) => ({ ...m, deleted: Boolean(m.deletedAt), left: Boolean(m.left_at) })),
                    });
                };

                // الملف الأصلي يُحفظ قبل المعاملة، ويُمحى إن أُلغيت.
                if (!dryRun) storedFile = await storeImportFile(buffer, filename);
                let importId = null;
                const plan = dryRun
                    ? await planFor()
                    // READ COMMITTED: ما يُقرأ بعد قفل العدّاد هو آخر ما كُتب، لا لقطةٌ سبقته.
                    : await db.transaction({ isolationLevel: sequelize.Transaction.ISOLATION_LEVELS.READ_COMMITTED }, async (transaction) => {
                        await lockCounter(db, targetClubId, transaction);
                        const ready = await planFor(transaction);
                        const importRow = await SheetImport.create({
                            kind: "members", id_club: targetClubId, id_team: null, id_user: user.id || null,
                            file_name: String(filename || "").slice(0, 255), stored_file: storedFile, date_order: dateOrder || null,
                            rows_total: rows.length, created: ready.create.length, updated: ready.update.length,
                            duplicates: ready.unchanged, rejected: ready.issues.filter((issue) => issue.skipped).length,
                            warnings: ready.issues.filter((issue) => !issue.skipped).length,
                        }, { transaction });
                        importId = importRow.id;
                        const entries = [];

                        // أرقام الملف أولاً، ثم تبدأ التلقائية بعد أعلاها.
                        const writes = [...ready.create, ...ready.update.filter((u) => u.assignNumber)];
                        await lockCounter(db, targetClubId, transaction, Math.max(0, ...writes.map((w) => Number(w.number) || 0)));
                        const unnumbered = writes.filter((w) => !w.number);
                        const numbers = await allocateMembershipNumbers(db, targetClubId, unnumbered.length, transaction);
                        unnumbered.forEach((write, index) => { write.number = numbers[index]; });

                        for (const { id, line, changes, number, assignNumber } of ready.update) {
                            const patch = assignNumber ? { ...changes, membership_number: number } : changes;
                            await Assembly.update(patch, { where: { id }, transaction });
                            const was = beforeOf.get(id) || {};
                            const asText = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : value ?? null);
                            entries.push({
                                id_import: importId, entity_type: "member", entity_id: id, action: "updated", line,
                                changes: JSON.stringify(Object.fromEntries(Object.entries(patch).map(([key, value]) => [key, [asText(was[key]), value]]))),
                            });
                        }
                        const CHUNK = 500;
                        for (let i = 0; i < ready.create.length; i += CHUNK) {
                            const slice = ready.create.slice(i, i + CHUNK);
                            const created = await Assembly.bulkCreate(
                                slice.map(({ fields, number }) => ({
                                    ...fields, membership_number: number, id_club: targetClubId,
                                })),
                                { validate: false, transaction },
                            );
                            created.forEach((member, index) => entries.push({
                                id_import: importId, entity_type: "member", entity_id: member.id, action: "created", line: slice[index].line,
                            }));
                        }
                        for (let i = 0; i < entries.length; i += CHUNK) {
                            await SheetImportEntry.bulkCreate(entries.slice(i, i + CHUNK), { transaction });
                        }
                        return ready;
                    });
                storedFile = null;
                if (!dryRun) void purgeOldImportFiles(SheetImport).catch((purgeError) => logger.error(`purgeOldImportFiles: ${purgeError?.message || purgeError}`));

                const created = plan.create.length;
                const updated = plan.update.length;
                const skipped = plan.issues.filter((issue) => issue.skipped).length;
                if (!dryRun) {
                    logger.info(`uploadAssemblySheet: club ${targetClubId} by ${user.id}: created ${created}, updated ${updated}, unchanged ${plan.unchanged}, skipped ${skipped}, rows ${rows.length}`);
                }
                return {
                    dryRun: Boolean(dryRun),
                    created, updated, skipped,
                    unchanged: plan.unchanged,
                    duplicates: plan.unchanged,
                    totalRows: rows.length,
                    changedFields: plan.changedFields,
                    issues: plan.issues.slice(0, MAX_SHEET_ISSUES),
                    issuesTotal: plan.issues.length,
                    sheetName: plan.sheetName,
                    notices: plan.notices,
                    sample: plan.sample,
                    dateOrderNeeded: plan.dateOrder.needed,
                    dateOrderQuestion: plan.dateOrder.question,
                    dateOrder: plan.dateOrder.chosen,
                    importId,
                    message: dryRun
                        ? `سيُضاف ${created} ويُحدَّث ${updated}`
                        : `أُضيف ${created} عضو وحُدّث ${updated}` + (skipped ? ` — لم يُطبَّق ${skipped} صفاً` : ""),
                };
            } catch (error) {
                if (storedFile) await dropImportFile(storedFile);
                logger.error(`uploadAssemblySheet error: ${error?.message}`);
                if (error instanceof ApolloError) throw error;
                // خطأ الملف يُقال كما هو؛ وخطأ قاعدة البيانات لا يعني للنادي شيئاً.
                const message = error instanceof sequelize.BaseError
                    ? "تعذّر حفظ الملف — لم يتغيّر شيء، حاول مرة أخرى"
                    : error?.message || "خطأ أثناء معالجة الملف";
                throw new ApolloError(message, "ASSEMBLY_SHEET_FAILED");
            }
        },
        createClub: async (obj, {content}, context, info) =>  {
            assertSuperAdmin(context, "إنشاء النادي من صلاحية السوبر أدمن وحده");
            try {
                let club = await Club.create({
                    name:           content.name,
                    governorate:    content.governorate,
                    phone:          content.phone
                })
                let imgUniqName = "";

                if (club && content.logo) {
                    const listType = ["JPEG", "JPG", "PNG"]

                    const { createReadStream, filename, mimetype, encoding } = await content.logo;

                    const imgType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    const isImage = listType.indexOf(imgType) !== -1

                    if(!isImage) { return new ApolloError("This file is not image") }

                    imgUniqName = `${UUID()}.${imgType}`;
                    const pathName = path.join(__dirname,   `./../uploads/${imgUniqName}`);

                    const stream = createReadStream();
                    await writeUpload(stream, pathName, { name: filename });

                    await Club.update({logo: imgUniqName}, { where: { id: club.id } })
                }

                return {
                    ...club.dataValues,
                    logo: imgUniqName
                }
            } catch (error) {
                logger.error(`Club.createClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        updateClub: async (obj, {id, content}, context, info) =>  {
            assertSuperAdmin(context, "تعديل بيانات النادي من صلاحية السوبر أدمن وحده");
            try {
                let result = null;

                if (content.account_status !== null && content.account_status !== undefined) {
                    result = await Club.update({
                        name:           content.name,
                        governorate:    content.governorate,
                        phone:          content.phone,
                        account_status: content.account_status
                    }, { where: { id } })
                } else {
                    result = await Club.update({
                        name:           content.name,
                        governorate:    content.governorate,
                        phone:          content.phone
                    }, { where: { id } })
                }

                if (content && "logo" in content && content.logo) {
                    const listType = ["JPEG", "JPG", "PNG"]

                    const { createReadStream, filename, mimetype, encoding } = await content.logo;

                    const imgType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                    const isImage = listType.indexOf(imgType) !== -1

                    if(!isImage) { return new ApolloError("This file is not image") }

                    const imgUniqName = `${UUID()}.${imgType}`;
                    const pathName = path.join(__dirname,   `./../uploads/${imgUniqName}`);

                    const stream = createReadStream();
                    await writeUpload(stream, pathName, { name: filename });

                    await Club.update({logo: imgUniqName}, { where: { id } })
                }

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                console.log(error)
                logger.error(`Club.updateClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deleteClub: async (obj, {id}, context, info) =>  {
            assertSuperAdmin(context, "حذف النادي من صلاحية السوبر أدمن وحده");
            try {
                const club = await Club.destroy({ where: { id } })

                return {
                    status: club === 1
                }
            } catch (error) {
                logger.error(`Club.deleteClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    }
}
