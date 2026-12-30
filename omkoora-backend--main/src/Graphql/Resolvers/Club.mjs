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
    TechnicalApparatus, ParticipatingPlayers, ScorerMatch,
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
import { addPlayerRefusal, openFlow } from "../../Helpers/requestFlowRunner.mjs";
import { assertTeamInCallerClub, callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import { CLUB, SUPER_ADMIN, TEAM, assertRole, forbid } from "../../Helpers/accessScope.mjs";
import { clubBulkProblem } from "../../Helpers/memberAccess.mjs";
import { allocateMembershipNumbers, lockCounter, renumberGuards } from "../../Helpers/membershipNumber.mjs";
import { readPlayerSheet, repairedBirth } from "../../Helpers/playerSheet.mjs";
import {
    cleanPhone, findHeaderCol, longNamePart, planMemberSheet, readMemberSheet, splitArabicName,
} from "../../Helpers/memberSheet.mjs";
import { APPROVED, openingStage } from "../../Helpers/requestFlow.mjs";
import {__dirname} from "../../app.mjs";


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

uploadPlayersSheet: async (obj, { file, teamId }, context, info) => {
  // الملف يُدخل لاعبين بأرقامهم المدنية: لأصحاب الفرق وحدهم. وأيّ فريقٍ لمن، أدناه.
  const importer = assertRole(context, [SUPER_ADMIN, CLUB, TEAM], "استيراد اللاعبين ليس من صلاحيات حسابك");
  if (importer !== SUPER_ADMIN && !(await callerClubId(context))) forbid("حسابك غير مرتبط بنادٍ أو فريق");

  try {
    const { user, isAuth } = context;
    if (!isAuth || !user) throw new ApolloError("Authentication required", "UNAUTHENTICATED");
    if (!file) throw new ApolloError("لم يتم رفع أي ملف", "NO_FILE");
    if (!teamId) throw new ApolloError("لم يتم اختيار الفريق", "NO_TEAM");

    const { createReadStream } = await file;
    const stream = createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);

    // خانة تاريخ الميلاد من قيمتها: عرض Excel القصير «3/25/08» كان يُقرأ يوماً/شهراً
    // فيُحفظ فارغاً أو مقلوباً (Helpers/playerSheet.mjs). وما سواها كما كان.
    const { rows, birthAt, lineAt } = readPlayerSheet(buffer);

    // Locate the header row (must contain a name column of some kind).
    let headerIdx = -1;
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const r = (rows[i] || []).map((c) => ("" + (c ?? "")).trim());
      if (r.includes("الاسم") || r.includes("اسم العضو") || r.includes("الاسم الكامل") || r.includes("الاسم الأول")) { headerIdx = i; break; }
    }
    if (headerIdx === -1) throw new ApolloError('لم يتم العثور على صف العناوين (يجب أن يحتوي عمود "الاسم").', "NO_HEADER");
    const header = (rows[headerIdx] || []).map((c) => ("" + (c ?? "")).trim());

    const idxFull   = findHeaderCol(header, ["الاسم", "اسم العضو", "الاسم الكامل"]);
    const idxFirst  = findHeaderCol(header, ["الاسم الأول"]);
    const idxSecond = findHeaderCol(header, ["الاسم الثاني"]);
    const idxThird  = findHeaderCol(header, ["الاسم الثالث"]);
    const idxTribe  = findHeaderCol(header, ["القبيلة"]);
    const idxCivil  = findHeaderCol(header, ["الرقم المدني"]);
    const idxBirth  = findHeaderCol(header, ["تاريخ الميلاد"]);
    const idxPhone  = findHeaderCol(header, ["رقم الهاتف", "الهاتف", "رقم الاتف", "الجوال", "رقم الجوال"]);
    if (idxFull === -1 && idxFirst === -1) throw new ApolloError('لم يتم العثور على عمود "الاسم" في الملف.', "NO_NAME_COL");

    const cap = (v, n) => ("" + (v ?? "")).trim().slice(0, n);
    const val = (row, idx) => (idx >= 0 && row[idx] !== undefined && row[idx] !== null ? ("" + row[idx]).trim() : "");

    // Rows with no civil id can't be deduped by card_number, so match them on the
    // full name of the players already in this team — otherwise re-importing the
    // same file creates a fresh copy of every id-less row.
    const nameKey = (a, b, c, d) =>
      [a, b, c, d].map((x) => ("" + (x ?? "")).replace(/\s+/g, " ").trim()).join("|");
    const teamPlayers = await Players.findAll({
      where: { id_team: teamId },
      include: { model: Person, required: true },
    });
    const existingNames = new Set(
      teamPlayers
        .filter((p) => !p.person?.card_number)
        .map((p) => nameKey(p.person?.first_name, p.person?.second_name, p.person?.third_name, p.person?.tribe))
    );

    // من يستورد يقرّر الطريق:
    // - النادي (أو السوبر أدمن) يرفع لاعبين مسجّلين عنده أصلاً — أنديةٌ تنضمّ
    //   ولاعبوها مقبولون منذ سنين. فهم مقبولون مباشرة، معفَون من الرسوم، بلا طلبٍ
    //   يعود إلى النادي نفسه: «إذا رفعنا بالأكسل يكون تم القبول» (العميل،
    //   2026-12-04). والخطّ يُكتب معتمداً، فيُعرف من أين جاء اللاعب.
    // - الفريق يستورد طلباتٍ على الطريق كغيرها، والنادي يقرّر.
    const byClub = user.role === "2";
    const byOwner = user.role === "1";
    const acceptsDirectly = byClub || byOwner;

    // الملف يدخل فريقاً من فرق نادي المستورِد — والفريق يستورد إلى نفسه وحده —
    // ومن الباب نفسه الذي تُغلقه إضافة اللاعبين: فريقٌ لم يُعتمد تسجيله لا يُملأ
    // بملف ما دام لا يُملأ لاعباً لاعباً.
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
    const refusal = await addPlayerRefusal(team);
    if (refusal) throw new ApolloError(refusal, "ADD_PLAYER_DISABLED");

    // Skip civil ids already present so re-runs don't duplicate people.
    let created = 0, duplicates = 0, failed = 0, total = 0;
    // صفٌّ فيه جزءٌ من الاسم أطول من عموده لا يُضاف، ويُقال رقمه وسببه: كان يُقصّ بصمت (2026-12-30).
    let tooLong = 0;
    const tooLongRows = [];
    // birthUnread: خانة ميلاد مكتوبة لا تُقرأ (تُحفظ فارغة). birthUpdated: لاعبٌ في هذا
    // الفريق أصلح الملفُ تاريخه (كان فارغاً أو مقلوب اليوم والشهر).
    let birthUnread = 0, birthUpdated = 0, membersBirthUpdated = 0;

    for (let i = headerIdx + 1; i < rows.length; i++) {
      const row = rows[i] || [];
      // Resolve name parts: prefer explicit split columns, else split the full name.
      let first_name, second_name, third_name, tribe;
      if (idxFirst >= 0) {
        first_name = val(row, idxFirst); second_name = val(row, idxSecond);
        third_name = val(row, idxThird); tribe = val(row, idxTribe);
      } else {
        [first_name, second_name, third_name, tribe] = splitArabicName(val(row, idxFull));
      }
      const civil = cap(val(row, idxCivil), 50) || null;
      if (!first_name && !civil) continue; // empty row
      total++;
      const { text: birthText, birth, fromValue } = birthAt(i, idxBirth);
      if (birthText && !birth) birthUnread++;

      if (civil) {
        const exists = await Person.findOne({ where: { card_number: civil } });
        if (exists) {
          duplicates++;
          // إعادة رفع الملف تصلح تاريخاً أفسده الخلل — للاعبٍ في هذا الفريق وحده، وسجلّ
          // عضويته في نادي الفريق بالشرط نفسه. لاعبٌ في فريقٍ آخر لا يُلمس.
          const inTeam = birth && await Players.findOne({ where: { id_person: exists.id, id_team: teamId } });
          if (inTeam) {
            // المقلوب يُصحَّح من خانة تاريخٍ حقيقية وحدها؛ والنصّ يملأ الفارغ فقط.
            const fixed = repairedBirth(exists.date_birth, birth, { fromValue });
            if (fixed) { await exists.update({ date_birth: fixed }); birthUpdated++; }
            if ((fixed || String(exists.date_birth ?? "").trim()) === birth && team?.id_club) {
              const members = await Assembly.findAll({ where: { card_number: civil, id_club: team.id_club } });
              for (const member of members) {
                const memberFixed = repairedBirth(member.date_birth, birth, { fromValue });
                if (memberFixed) { await member.update({ date_birth: memberFixed }); membersBirthUpdated++; }
              }
            }
          }
          continue;
        }
      } else if (existingNames.has(nameKey(first_name, second_name, third_name, tribe))) {
        duplicates++; continue;
      }
      const longName = longNamePart([first_name, second_name, third_name, tribe]);
      if (longName) {
        tooLong++;
        if (tooLongRows.length < 50) tooLongRows.push(`الصف ${lineAt(i)}: ${longName.message} — لم يُضف`);
        continue;
      }

      try {
        const person = await Person.create({
          first_name: first_name || "", second_name: second_name || "", third_name: third_name || "", tribe: tribe || "",
          card_number: civil,
          phone: cap(cleanPhone(val(row, idxPhone)) || "", 15),
          date_birth: birth || "",
        });
        const player = await Players.create({
          id_person: person.id, id_team: teamId, activity: "", player_center: "", job: "", type: "internal",
          status: acceptsDirectly ? "accepted" : "waiting",
        });
        if (team?.id_club) {
          await openFlow({
            request_type: "player_registration",
            entity_type: "player",
            entity_id: player.id,
            id_club: team.id_club,
            id_team: teamId,
            stage: acceptsDirectly ? APPROVED : openingStage({ byClub: false }),
            actor: byClub ? "club" : byOwner ? "system" : "team",
            id_user: user.id || null,
            note: acceptsDirectly ? "مستورد من ملف Excel — مقبول مباشرة، معفى من الرسوم" : "مستورد من ملف Excel",
            fee_waived: acceptsDirectly,
            quiet: acceptsDirectly,
          });
        }
        created++;
      } catch (rowErr) {
        logger.error(`uploadPlayersSheet row failed: ${rowErr.message}`);
        failed++;
      }
    }

    logger.info(`uploadPlayersSheet: created ${created}, duplicates ${duplicates}, failed ${failed}, tooLong ${tooLong}, total ${total}, birthUnread ${birthUnread}, birthUpdated ${birthUpdated}, membersBirthUpdated ${membersBirthUpdated}`);
    return {
      numberOfPersonCreated: created,
      numberOfPersonRefused: duplicates + failed + tooLong,
      created, duplicates, failed, total, birthUnread, birthUpdated, tooLong, tooLongRows,
    };
  } catch (error) {
    logger.error(`uploadPlayersSheet error: ${error?.message}`);
    throw new ApolloError(error?.message || "خطأ أثناء معالجة الملف", "PLAYERS_SHEET_FAILED");
  }
}


,
        // ملف أعضاء النادي: يضيف الجدد بأرقام عضوية، ويحدّث الموجودين. dryRun يعيد
        // الخطة نفسها ولا يكتب شيئاً. والكتابة معاملةٌ واحدة: الملف كله أو لا شيء.
        uploadAssemblySheet: async (obj, { file, idClub, dryRun }, context, info) => {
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

                const { createReadStream } = await file;
                const chunks = [];
                for await (const chunk of createReadStream()) chunks.push(chunk);
                const rows = readMemberSheet(Buffer.concat(chunks));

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
                    return planMemberSheet({ rows, former, held, members: members.map((m) => ({ ...m, deleted: Boolean(m.deletedAt), left: Boolean(m.left_at) })) });
                };

                const plan = dryRun
                    ? await planFor()
                    // READ COMMITTED: ما يُقرأ بعد قفل العدّاد هو آخر ما كُتب، لا لقطةٌ سبقته.
                    : await db.transaction({ isolationLevel: sequelize.Transaction.ISOLATION_LEVELS.READ_COMMITTED }, async (transaction) => {
                        await lockCounter(db, targetClubId, transaction);
                        const ready = await planFor(transaction);

                        // أرقام الملف أولاً، ثم تبدأ التلقائية بعد أعلاها.
                        const writes = [...ready.create, ...ready.update.filter((u) => u.assignNumber)];
                        await lockCounter(db, targetClubId, transaction, Math.max(0, ...writes.map((w) => Number(w.number) || 0)));
                        const unnumbered = writes.filter((w) => !w.number);
                        const numbers = await allocateMembershipNumbers(db, targetClubId, unnumbered.length, transaction);
                        unnumbered.forEach((write, index) => { write.number = numbers[index]; });

                        for (const { id, changes, number, assignNumber } of ready.update) {
                            await Assembly.update(
                                assignNumber ? { ...changes, membership_number: number } : changes,
                                { where: { id }, transaction },
                            );
                        }
                        const CHUNK = 500;
                        for (let i = 0; i < ready.create.length; i += CHUNK) {
                            await Assembly.bulkCreate(
                                ready.create.slice(i, i + CHUNK).map(({ fields, number }) => ({
                                    ...fields, membership_number: number, id_club: targetClubId,
                                })),
                                { validate: false, transaction },
                            );
                        }
                        return ready;
                    });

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
                    message: dryRun
                        ? `سيُضاف ${created} ويُحدَّث ${updated}`
                        : `أُضيف ${created} عضو وحُدّث ${updated}` + (skipped ? ` — لم يُطبَّق ${skipped} صفاً` : ""),
                };
            } catch (error) {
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
                    await stream.pipe( createWriteStream(pathName) );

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
                    await stream.pipe( createWriteStream(pathName) );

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
