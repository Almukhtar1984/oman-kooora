import { ApolloError } from 'apollo-server-express';
import sequelize from 'sequelize';

import logger from "../../Config/logger.mjs";
import db from "../../Config/DBContact.mjs";
import { callerClubId } from "../../Helpers/clubScope.mjs";
import {
    kindLabel, membershipCounts, membershipOrder, normalizeMembershipFilters, searchPatterns,
} from "../../Helpers/membership.mjs";
import { transferGaps } from "../../Helpers/transferMembership.mjs";
import { counterRaiseProblem, lastMembershipNumber, lockCounter } from "../../Helpers/membershipNumber.mjs";

const { QueryTypes } = sequelize;

// The four registers, read as one. Each branch produces the same columns so the
// union stays readable; the assembly branch is the one that carries membership
// numbers and dates, which only it has.
const TEAM_BRANCH = (kind, table) => `
    SELECT '${kind}' AS kind, r.id AS id, r.status AS status,
           COALESCE(NULLIF(TRIM(p.card_number), ''), CONCAT('${kind}:', r.id)) AS identity,
           NULL AS membership_number, NULL AS membership_date, NULL AS subscription_date, NULL AS type,
           CONCAT_WS(' ', p.first_name, p.second_name, p.third_name, p.tribe) AS full_name,
           p.card_number AS card_number, p.phone AS phone, p.personal_picture AS personal_picture,
           p.date_birth AS date_birth,
           t.id AS team_id, t.name AS team_name, r.createdAt AS createdAt
    FROM ${table} r
    JOIN people p ON p.id = r.id_person
    JOIN teams  t ON t.id = r.id_team AND t.deletedAt IS NULL
    WHERE r.deletedAt IS NULL AND t.id_club = :club
`;

const UNION_SQL = `
    ${TEAM_BRANCH("player", "players")}
    UNION ALL
    ${TEAM_BRANCH("technical", "technical_apparatus")}
    UNION ALL
    ${TEAM_BRANCH("board", "members")}
    UNION ALL
    SELECT 'assembly', a.id, COALESCE(a.status, 'accepted'),
           COALESCE(NULLIF(TRIM(a.card_number), ''), CONCAT('assembly:', a.id)),
           a.membership_number, DATE_FORMAT(a.membership_date, '%Y-%m-%d'), DATE_FORMAT(a.subscription_date, '%Y-%m-%d'), a.type,
           CONCAT_WS(' ', a.first_name, a.second_name, a.third_name, a.tribe),
           a.card_number, a.phone, a.personal_picture, DATE_FORMAT(a.date_birth, '%Y-%m-%d'),
           t.id, t.name, a.createdAt
    FROM assemblies a
    LEFT JOIN teams t ON t.id = a.id_team AND t.deletedAt IS NULL
    WHERE a.deletedAt IS NULL AND a.id_club = :club AND a.left_at IS NULL
`;

// ما في سجلّ العضوية يسبق ما في بطاقة اللاعب: هو ما يعدّله النادي ويستورده، ولولا
// هذا لحدّث النادي الاسم من ملفه ثم قرأ في القائمة الاسم القديم.
const REGISTER_FIRST = (column) =>
    `COALESCE(MAX(CASE WHEN membership.kind = 'assembly' THEN NULLIF(membership.${column}, '') END), MAX(NULLIF(membership.${column}, '')))`;

// One row per person, not per record: a player who is also an assembly member
// is one member of this club carrying two classifications, and the owner was
// explicit — «بس ما يكون متكرر». The civil number is the identity; a row without
// one stands alone rather than merging with a stranger.
//
// والمرشّحات على الشخص لا على سجلّه: من بُحث عنه برقم عضويته يظهر بفريقه وتصنيفاته
// كلها، ومن فُلتر بحالةٍ فهي الحالة التي تظهر بجانب اسمه.
const personsSql = (patterns) => `
    WITH membership AS (${UNION_SQL}),
    person AS (
        SELECT membership.identity AS identity,
               MAX(membership.id) AS id,
               GROUP_CONCAT(DISTINCT membership.kind ORDER BY membership.kind SEPARATOR ',') AS kinds,
               CASE WHEN SUM(membership.status IN ('waiting', 'waiting_club')) > 0 THEN 'waiting'
                    WHEN SUM(membership.status = 'accepted') > 0 THEN 'accepted'
                    WHEN SUM(membership.status = 'suspended') > 0 THEN 'suspended'
                    ELSE 'rejected' END AS status,
               ${REGISTER_FIRST("full_name")} AS full_name,
               MAX(membership.card_number) AS card_number,
               ${REGISTER_FIRST("phone")} AS phone,
               ${REGISTER_FIRST("personal_picture")} AS personal_picture,
               ${REGISTER_FIRST("date_birth")} AS date_birth,
               MAX(membership.type) AS type,
               MAX(membership.membership_number) AS membership_number,
               MAX(membership.membership_date) AS membership_date,
               MAX(membership.subscription_date) AS subscription_date,
               CASE WHEN MAX(membership.subscription_date) IS NULL THEN 'none'
                    WHEN LEFT(MAX(membership.subscription_date), 4) >= YEAR(CURDATE()) THEN 'active'
                    ELSE 'expired' END AS subscription,
               MAX(membership.kind = 'assembly') AS registered,
               MAX(membership.team_id) AS team_id,
               MAX(membership.team_name) AS team_name,
               MIN(membership.createdAt) AS createdAt,
               MAX(CASE WHEN :search IS NULL
                          OR membership.card_number LIKE :like
                          OR membership.membership_number LIKE :like
                          ${patterns.length ? `OR (${patterns.map((_, i) => `membership.full_name LIKE :word${i}`).join(" AND ")})` : ""}
                        THEN 1 ELSE 0 END) AS found
        FROM membership
        GROUP BY membership.identity
    )
`;

const PERSON_FILTERS = `
    person.found = 1
    AND (:status IS NULL OR person.status = :status)
    AND (:subscription IS NULL OR (person.registered = 1 AND person.subscription = :subscription))
`;
const OUTSIDE_REGISTER = "person.registered = 0 AND person.status IN ('accepted', 'suspended')";
const KIND_FILTER = "AND (:kind IS NULL OR FIND_IN_SET(:kind, person.kinds))";

const bindingsFor = (idClub, filters) => {
    const patterns = searchPatterns(filters.search);
    return {
        patterns,
        bind: {
            club: idClub, kind: filters.kind, status: filters.status, subscription: filters.subscription,
            search: filters.search,
            // رقمٌ مدني أو رقم عضوية: النصّ كله، لا كلماته.
            like: filters.search ? `%${filters.search.replace(/[\\%_]/g, "\\$&")}%` : null,
            ...Object.fromEntries(patterns.map((pattern, index) => [`word${index}`, pattern])),
        },
    };
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const toRow = (person) => {
    const kinds = String(person.kinds || "").split(",").filter(Boolean);
    return {
        ...person,
        kind: kinds[0] || null,
        // «لاعب · عضو أساسي» — the person, and everything they are.
        label: kinds.map(kindLabel).filter(Boolean).join(" · "),
        registered: Boolean(Number(person.registered)),
        subscription: Number(person.registered) ? person.subscription : null,
        // تاريخ ميلاد اللاعب نصٌّ حرّ في سجلّ الأشخاص، وفيه ما ليس تاريخاً.
        date_birth: ISO_DATE.test(person.date_birth || "") ? person.date_birth : null,
    };
};

// عضوية النادي كاملةً بأرقامها المدنية للنادي وحده: حساب الفريق يرى فريقه من
// allAssemblyTeam، لا أعضاء النادي كلهم.
const listingClub = async (context) =>
    (String(context?.user?.role) === "2" ? callerClubId(context) : null);

export const resolvers = {
    Mutation: {
        // «الرقم التالي» يتبع دفتر النادي: النادي يرفعه (رقمٌ أعطاه بيده)، ولا يُنزله.
        raiseMembershipCounter: async (obj, { next }, context) => {
            const idClub = await listingClub(context);
            if (!idClub) throw new ApolloError("رقم العضوية التالي من صلاحية النادي", "FORBIDDEN");
            return db.transaction(async (transaction) => {
                const last = await lockCounter(db, idClub, transaction);
                const taken = (await db.query(
                    "SELECT membership_number AS n FROM assemblies WHERE id_club = :club AND membership_number REGEXP '^[0-9]{1,9}$'",
                    { replacements: { club: idClub }, type: QueryTypes.SELECT, transaction },
                )).map((row) => Number(row.n));
                const problem = counterRaiseProblem({ last, next, taken });
                if (problem) throw new ApolloError(problem, "COUNTER_NOT_RAISED");
                await lockCounter(db, idClub, transaction, next - 1);
                logger.info(`Membership.raiseMembershipCounter: club ${idClub} by ${context?.user?.id}: next ${last + 1} → ${next}`);
                return { last: next - 1, next };
            });
        },
    },
    Query: {
        clubMembership: async (obj, args, context) => {
            try {
                const idClub = await listingClub(context);
                const filters = normalizeMembershipFilters(args);

                if (!idClub) {
                    return { total: 0, unregistered: 0, unregisteredWithoutCard: 0, page: filters.page, limit: filters.limit, counts: membershipCounts([]), rows: [] };
                }

                const { bind, patterns } = bindingsFor(idClub, filters);
                const persons = personsSql(patterns);
                const select = (sql) => db.query(`${persons} ${sql}`, { replacements: bind, type: QueryTypes.SELECT });

                const [rows, totals, counts] = await Promise.all([
                    select(`SELECT person.* FROM person WHERE ${PERSON_FILTERS} ${KIND_FILTER}
                            ORDER BY ${membershipOrder(filters)} LIMIT ${filters.limit} OFFSET ${filters.offset}`),
                    // unregistered: معتمدون في فرق النادي وليسوا في سجلّ عضويته، فلا رقم
                    // عضوية لهم — يعدّهم على النادي كله، أياً كانت المرشّحات.
                    select(`SELECT SUM(${PERSON_FILTERS} ${KIND_FILTER}) AS total,
                                   SUM(${OUTSIDE_REGISTER} AND NULLIF(TRIM(person.card_number), '') IS NOT NULL) AS unregistered,
                                   SUM(${OUTSIDE_REGISTER} AND NULLIF(TRIM(person.card_number), '') IS NULL) AS unregisteredWithoutCard
                            FROM person`),
                    // The chips count people per classification and ignore the
                    // chosen one — otherwise picking a filter would hide where
                    // else this club's people are.
                    select(`SELECT membership.kind AS kind, COUNT(DISTINCT membership.identity) AS count
                            FROM membership JOIN person ON person.identity = membership.identity
                            WHERE ${PERSON_FILTERS}
                            GROUP BY membership.kind`),
                ]);

                // «عضويته غير مكتملة» لمن انتقل إلى النادي انتقالاً دائماً (2026-12-27). شارةٌ لا تمنع
                // شيئاً، وتعذّرها لا يُسقط الصفحة.
                const gaps = await transferGaps(idClub, rows).catch((error) => {
                    logger.error(`Membership.transferGaps: ${error?.message || error}`);
                    return new Map();
                });

                return {
                    total: Number(totals?.[0]?.total) || 0,
                    unregistered: Number(totals?.[0]?.unregistered) || 0,
                    unregisteredWithoutCard: Number(totals?.[0]?.unregisteredWithoutCard) || 0,
                    page: filters.page,
                    limit: filters.limit,
                    counts: membershipCounts(counts),
                    rows: rows.map((row) => ({
                        ...toRow(row),
                        transfer_gap: gaps.get(row.identity)?.gap || null,
                        transfer_in: gaps.get(row.identity)?.transfer || null,
                    })),
                };
            } catch (error) {
                logger.error(`Membership.clubMembership: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        membershipCounter: async (obj, args, context) => {
            const idClub = await listingClub(context);
            if (!idClub) return null;
            const last = await lastMembershipNumber(db, idClub);
            return { last, next: last + 1 };
        },

        // القائمة نفسها بمرشّحاتها وترتيبها، كاملةً بلا صفحات — لملف Excel.
        clubMembershipExport: async (obj, args, context) => {
            try {
                const idClub = await listingClub(context);
                if (!idClub) return [];
                const filters = normalizeMembershipFilters(args);
                const { bind, patterns } = bindingsFor(idClub, filters);
                const rows = await db.query(
                    `${personsSql(patterns)} SELECT person.* FROM person WHERE ${PERSON_FILTERS} ${KIND_FILTER}
                     ORDER BY ${membershipOrder(filters)}`,
                    { replacements: bind, type: QueryTypes.SELECT },
                );
                return rows.map(toRow);
            } catch (error) {
                logger.error(`Membership.clubMembershipExport: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },
    },
};
