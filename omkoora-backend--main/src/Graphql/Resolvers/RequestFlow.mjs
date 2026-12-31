import { ApolloError } from 'apollo-server-express';

import logger from "../../Config/logger.mjs";
import {
    Assembly, Attachment, AttachmentPerson, Club, ClubFee, Person, PlayerRelease, Players, RequestFlow, RequestFlowEvent, RequestPayment,
    Team, Transfer,
} from '../../Models/index.mjs';
import sequelize from 'sequelize';

import { callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import { actingClubId } from "../../Helpers/accessScope.mjs";
import { advanceFlow, flowFor, openTransferMembership, suggestedFeeFor } from "../../Helpers/requestFlowRunner.mjs";
import { movedPerson, permanentMove } from "../../Helpers/transferMembership.mjs";
import {
    STAGES, stageInfo, flowLabelFor, eventLabelFor, isDone, requestTypeLabel, availableActions, requestTypeInfo, suggestedFee,
    SUBMITTED, CLUB_PROCESSING, CANCELLED,
} from "../../Helpers/requestFlow.mjs";
import { pendingApprover } from "../../Helpers/transferFlow.mjs";
import { normalizeCardNumber } from "../../Helpers/memberRegistration.mjs";
import { feeLabel, feeTypeFor, isPaidOnline, priceLabel } from "../../Helpers/clubFees.mjs";
import { memberFile, playerFile, releaseFile, teamFile, transferFile } from "../../Helpers/requestFile.mjs";
import { teamPresidentName } from "../../Helpers/teamPresident.mjs";
import { parseRequirements } from "../../Helpers/memberRegistration.mjs";

const { Op } = sequelize;

// من هو المستدعي في هذا المسار؟
//
// صاحبُه الفريق الذي يسدّد، أو النادي الذي يستكمل ويعتمد — ولهما الإجراء. وللانتقال
// طرفٌ ثانٍ: الفريق الذي يُخرج اللاعب وناديه. هؤلاء يَرون الخط، فالطلب طلبهم
// أيضاً — بل الفريق المُعير هو من قدّمه. ويملك النادي منهم قراره في سلسلة
// الناديين حين يحين دوره فيها ("chain")، وإلا فهو مراقب يرى ولا يحرّك.
//
// والنادي هنا حساب النادي وحده: فريقٌ من فرقه ليس هو، ولا يبتّ باسمه في طلب فريقٍ آخر.
const callerOf = async (context) => {
    const [idClub, idTeam] = await Promise.all([actingClubId(context), callerTeamId(context)]);
    return { idClub, idTeam };
};

const sideOf = async ({ idClub, idTeam }, flow, transfer = undefined) => {
    if (idTeam && flow.id_team === idTeam) return "team";

    if (flow.entity_type === "transfer") {
        const row = transfer === undefined ? await Transfer.findByPk(flow.entity_id) : transfer;
        // دور الناديين في المراجعة المبدئية: سلسلتهما لا أزرار المسار.
        if (idClub && row && flow.stage === SUBMITTED) {
            const turn = pendingApprover(row.status);
            const approver = turn === "from" ? row.id_club_from : turn === "to" ? row.id_club_to : null;
            if (approver && approver === idClub) return "chain";
        }
        if (idClub && flow.id_club === idClub) return "club";
        const counterpart = (idTeam && row?.id_team_from === idTeam)
            || (idClub && row?.id_club_from === idClub);
        if (counterpart) return "observer";
        return null;
    }

    if (idClub && flow.id_club === idClub) return "club";
    return null;
};

// قرار النادي في سلسلة الناديين يُتّخذ بزرّي السلسلة نفسها (updateTransfer):
// القبول يختار الفريق المستقبِل حين يكون النادي هو المستقبِل ولم يُسمَّ فريقه.
const chainActions = (transfer, idClub, sendingFee = null) => {
    const receiving = transfer?.id_club_to && transfer.id_club_to === idClub;
    // النادي المُرسِل في انتقالٍ إلى نادٍ آخر يأخذ رسومه إن شاء — «بعض الأحيان بدون رسوم».
    const sending = !receiving && transfer?.id_club_from === idClub && transfer?.id_club_to !== idClub;
    return [
        {
            to: null, kind: "transfer_accept", label: "موافقة النادي",
            needsReason: false, needsAmount: false,
            // الفريق سمّاه النادي المُرسِل (العميل، 2026-12-09) — فالموافقة بضغطة.
            needsTeam: Boolean(receiving) && !transfer?.id_team_to,
            feeOptional: Boolean(sending),
            suggestedAmount: sending ? sendingFee : null,
        },
        {
            to: null, kind: "transfer_reject", label: "رفض (مع السبب)",
            needsReason: true, needsAmount: false, needsTeam: false, feeOptional: false,
        },
    ];
};

// اسم اللاعب الذي عن الطلب.
//
// بغيره يفتح الفريق خطّه فيجد ثلاثين سطراً نصّها واحد: «تسجيل لاعب جديد» —
// فلا يعرف أيّها لاعبه. ويُجلب للقائمة كلها في ثلاثة استعلامات لا في اثنين
// لكل سطر: نادٍ له خمسة وأربعون فريقاً يفتح هذه الصفحة في كل حال.
const PERSON = {
    model: Person, as: "person",
    attributes: ["first_name", "second_name", "third_name", "tribe"],
};

const fullName = (person) =>
    [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
        .filter(Boolean).join(" ").trim() || null;

const subjectsFor = async (flows) => {
    const names = new Map();
    const ids = { player: [], transfer: [], player_release: [], team: [], assembly: [] };
    flows.forEach((flow) => ids[flow.entity_type]?.push(flow.entity_id));

    const inList = (list) => ({ id: list });
    const [players, transfers, releases, teams, members] = await Promise.all([
        ids.player.length
            ? Players.findAll({ where: inList(ids.player), include: [PERSON] }) : [],
        ids.transfer.length
            ? Transfer.findAll({
                where: inList(ids.transfer),
                include: [{ model: Players, as: "player", include: [PERSON] }],
            }) : [],
        ids.player_release.length
            ? PlayerRelease.findAll({
                where: inList(ids.player_release),
                include: [{ model: Players, as: "player", include: [PERSON] }],
            }) : [],
        ids.team.length ? Team.findAll({ where: inList(ids.team), attributes: ["id", "name"] }) : [],
        // عضوٌ سُجّل من «تسجيل عضو جديد»: اسمه في سجلّ العضوية نفسه.
        ids.assembly.length
            ? Assembly.findAll({
                where: inList(ids.assembly), paranoid: false,
                attributes: ["id", "first_name", "second_name", "third_name", "tribe"],
            }) : [],
    ]);

    players.forEach((row) => names.set(`player:${row.id}`, fullName(row.person)));
    transfers.forEach((row) => names.set(`transfer:${row.id}`, fullName(row.player?.person)));
    releases.forEach((row) => names.set(`player_release:${row.id}`, fullName(row.player?.person)));
    teams.forEach((row) => names.set(`team:${row.id}`, row.name || null));
    members.forEach((row) => names.set(`assembly:${row.id}`, fullName(row)));
    return names;
};

const subjectOf = (flow, names) => names.get(`${flow.entity_type}:${flow.entity_id}`) || null;

/** مطالبات الرسوم لمجموعة مسارات — استعلام واحد لا استعلام لكل سطر. */
const paymentsFor = async (flows) => {
    const ids = flows.map((flow) => flow.id_payment).filter(Boolean);
    if (!ids.length) return new Map();
    const rows = await RequestPayment.findAll({ where: { id: ids } });
    return new Map(rows.map((row) => [row.id, row.get({ plain: true })]));
};

/** كل مطالبات الطلبات — للطرف الآخر رسومه على الطلب نفسه أحياناً. */
const otherPaymentsFor = async (flows) => {
    const keys = flows.map((flow) => flow.entity_id);
    if (!keys.length) return new Map();
    const rows = await RequestPayment.findAll({ where: { entity_id: keys } });
    const map = new Map();
    rows.forEach((row) => {
        const key = `${row.entity_type}:${row.entity_id}`;
        map.set(key, [...(map.get(key) || []), row.get({ plain: true })]);
    });
    return map;
};

/** سجلّات الانتقال لمجموعة مسارات — استعلام واحد. */
const transfersFor = async (flows) => {
    const ids = flows.filter((flow) => flow.entity_type === "transfer").map((flow) => flow.entity_id);
    if (!ids.length) return new Map();
    const rows = await Transfer.findAll({ where: { id: ids } });
    return new Map(rows.map((row) => [row.id, row]));
};

/**
 * المسار كما تقرأه الواجهة: مسمّياته، واسم لاعبه، ومطالبته، وما يجوز فيه لهذا
 * المستدعي — والمبلغ المقترح حين يكون الدور على النادي أن يطالب.
 *
 * يُجلب ما يحتاجه السطر الواحد والقائمة كلها بالعدد نفسه من الاستعلامات.
 */
const enrich = async (flows, context) => {
    // من المستدعي يُسأل مرة للقائمة كلها، لا مرتين لكل سطر.
    const [names, payments, transfers, caller, others] = await Promise.all([
        subjectsFor(flows), paymentsFor(flows), transfersFor(flows), callerOf(context), otherPaymentsFor(flows),
    ]);
    const { idClub } = caller;
    const myFees = idClub ? await ClubFee.findAll({ where: { id_club: idClub } }) : [];
    return Promise.all(flows.map(async (flow) => {
        const plain = flow.get ? flow.get({ plain: true }) : flow;
        const transfer = plain.entity_type === "transfer" ? transfers.get(plain.entity_id) || null : undefined;
        const side = await sideOf(caller, plain, transfer);
        // المبلغ المقترح حين يطالب النادي — وحين يقبل مبدئياً أيضاً: قبوله يطالب تلقائياً
        // بسعره (2026-12-27)، فيقول الزرّ المبلغ ويُجمع في القبول الجماعي.
        const fees = String(plain.id_club) === String(idClub) ? myFees : null;
        const suggestion = side === "club" && plain.stage === CLUB_PROCESSING
            ? await suggestedFeeFor(plain, { transfer, fees })
            : side === "club" && plain.stage === SUBMITTED && plain.entity_type !== "transfer" && !plain.fee_waived
                ? await suggestedFeeFor(plain, { transfer, fees })
                : null;
        const suggestedAmount = suggestion?.amount ?? null;
        // سعر النادي المُرسِل لهذا النوع — يقترح رسومه حين يوافق في السلسلة.
        const sendingFee = side === "chain"
            ? suggestedFee({
                type: plain.request_type,
                // والسلسلة لا تكون إلا بين ناديين: سعره الخارجي.
                fee: myFees.find((fee) => fee.fee_type === feeTypeFor(plain.request_type, { external: true })),
            })
            : null;
        return withLabels({
            ...plain,
            subject: subjectOf(plain, names),
            payment: plain.payment || (plain.id_payment ? payments.get(plain.id_payment) || null : null),
            // رسوم الطرف الآخر على الطلب نفسه (النادي المُرسِل في الانتقال بين ناديين).
            otherPayments: (others.get(`${plain.entity_type}:${plain.entity_id}`) || [])
                .filter((payment) => payment.id !== plain.id_payment)
                .map((payment) => ({ ...payment, label: feeLabel(payment.fee_type) })),
            // الخط من الأقدم إلى الأحدث — وهو ترتيبه الذي يُقرأ به.
            events: [...(plain.events || [])].sort(
                (a, b) => new Date(a.createdAt) - new Date(b.createdAt)),
        }, { side, transfer, idClub, suggestedAmount, sendingFee, suggestion });
    }));
};

const withLabels = (flow, { side = null, transfer = null, idClub = null, suggestedAmount = null, sendingFee = null, suggestion = null } = {}) => {
    const plain = flow.get ? flow.get({ plain: true }) : flow;
    const info = stageInfo(plain.stage) || {};
    return {
        ...plain,
        side,
        suggestedAmount,
        // نوع رسوم الطلب بالاسم الذي في «أسعار الرسوم»، وما أُخذ سعره بدلاً منه إن لم يُسعَّر.
        suggestedFeeLabel: suggestion?.feeType ? priceLabel(suggestion.feeType) || null : null,
        suggestedFallback: suggestion?.fallback ? priceLabel(suggestion.fallback) || null : null,
        request_label: requestTypeLabel(plain.request_type),
        label: flowLabelFor(plain),
        also: info.also || null,
        actor: info.actor || null,
        done: isDone(plain.stage),
        fee_waived: Boolean(plain.fee_waived),
        events: (plain.events || []).map((event) => ({
            ...event,
            label: eventLabelFor(event, plain),
        })),
        payment: plain.payment
            ? { ...plain.payment, label: feeLabel(plain.payment.fee_type) }
            : null,
        // ما يجوز لهذا الطرف الآن — تُبنى منه الأزرار، فلا يُعرض زر يُرفض ضغطه.
        // ولا أزرار للمراقب: يرى الخط ولا يحرّكه.
        actions: actionsFor(plain, side, transfer, idClub, sendingFee)
            .map((action) => (action.to === CLUB_PROCESSING && plain.stage === SUBMITTED && suggestedAmount > 0
                ? { ...action, label: `قبول مبدئي ومطالبة بـ ${suggestedAmount} ر.ع` }
                : action)),
    };
};

const actionsFor = (flow, side, transfer, idClub, sendingFee = null) => {
    if (side === "chain") return chainActions(transfer, idClub, sendingFee);
    if (side !== "team" && side !== "club") return [];
    const list = availableActions(flow, side)
        // ما دُفع إلكترونياً لا إيصال فيه يُردّ (requestFlowRunner يرفضه أيضاً).
        .filter((action) => !(action.kind === "return_receipt" && isPaidOnline(flow.payment)))
        .map((action) => ({ ...action, needsTeam: false, feeOptional: false }));
    // الانتقال في مراجعته المبدئية يمضي بسلسلة الناديين، لا بزرّ «قبول مبدئي»
    // يتخطّاها — يبقى منه الإلغاء وحده.
    if (flow.entity_type === "transfer" && flow.stage === SUBMITTED) {
        return list.filter((action) => action.to === CANCELLED);
    }
    return list;
};

// ملف الطلب — ما يُبنى منه في requestFile.mjs.
//
// الشخص كاملاً هنا (صورته ورقمه وتاريخ ميلاده)، لا اسمه وحده كما في القائمة.
const PERSON_FILE = {
    model: Person, as: "person",
    attributes: ["first_name", "second_name", "third_name", "tribe", "card_number", "date_birth", "phone",
        "personal_picture", "card_image"],
};
const TEAM_NAME = { model: Team, attributes: ["id", "name"], required: false };

const namesOf = async (Model, ids) => {
    const list = ids.filter(Boolean);
    if (!list.length) return {};
    const rows = await Model.findAll({ where: { id: list }, attributes: ["id", "name"], paranoid: false });
    return Object.fromEntries(rows.map((row) => [row.id, row.name]));
};

/** ملفات «المرفقات» في بطاقة اللاعب، بترتيب رفعها. */
const playerExtras = async (idPlayer) => {
    if (!idPlayer) return [];
    const rows = await AttachmentPerson.findAll({
        where: { id_player: idPlayer }, attributes: ["content"], order: [["createdAt", "ASC"]],
    });
    return rows.map((item) => item.content);
};

const fileOf = async ({ entity_type, entity_id }) => {
    if (entity_type === "assembly") {
        const row = await Assembly.findByPk(entity_id, { paranoid: false, include: [TEAM_NAME] });
        if (!row) return null;
        const [extras, club] = await Promise.all([
            Attachment.findAll({
                where: { id_assembly: row.id }, attributes: ["id", "content", "label"], order: [["createdAt", "ASC"]],
            }),
            row.id_club ? Club.findByPk(row.id_club, { attributes: ["id", "member_attachments", "member_eform"] }) : null,
        ]);
        return memberFile(row.get({ plain: true }), {
            extras: extras.map((item) => ({ id: item.id, content: item.content, label: item.label })),
            requirements: parseRequirements(club?.member_attachments),
            eformAccepted: Boolean(club?.member_eform),
        });
    }
    if (entity_type === "player") {
        const row = await Players.findByPk(entity_id, { include: [PERSON_FILE, TEAM_NAME] });
        if (!row) return null;
        const extras = await AttachmentPerson.findAll({ where: { id_player: row.id }, attributes: ["content"] });
        return playerFile(row.get({ plain: true }), { extras: extras.map((item) => item.content) });
    }
    if (entity_type === "transfer") {
        const row = await Transfer.findByPk(entity_id, {
            include: [{ model: Players, as: "player", include: [PERSON_FILE] }],
        });
        if (!row) return null;
        const [teams, clubs] = await Promise.all([
            namesOf(Team, [row.id_team_from, row.id_team_to]),
            namesOf(Club, [row.id_club_from, row.id_club_to]),
        ]);
        return transferFile(row.get({ plain: true }), { teams, clubs, extras: await playerExtras(row.player?.id) });
    }
    if (entity_type === "player_release") {
        const row = await PlayerRelease.findByPk(entity_id, {
            include: [{ model: Players, as: "player", include: [PERSON_FILE] }, TEAM_NAME],
        });
        return row ? releaseFile(row.get({ plain: true }), { extras: await playerExtras(row.player?.id) }) : null;
    }
    if (entity_type === "team") {
        const row = await Team.findByPk(entity_id);
        return row ? teamFile({ ...row.get({ plain: true }), president_name: await teamPresidentName(row) }) : null;
    }
    return null;
};

const FLOW_INCLUDE = [
    { model: RequestFlowEvent, as: "events", required: false },
    { model: Team, required: false },
    { model: Club, required: false },
];

// ما يُقال للنادي المستقبِل عن عضوية من انتقل إليه انتقالاً دائماً (2026-12-27).
const membershipNote = (membership) => {
    if (!membership) return "";
    if (membership.ok) {
        return membership.reactivated
            ? " — وعاد إلى عضويته برقمه: فُتح طلب عضويته، يُكمل الفريق مستنداته"
            : " — وفُتح له طلب عضوية في ناديك، يُكمل الفريق مستنداته";
    }
    if (membership.code === "ALREADY_MEMBER" || membership.code === "NOT_PERMANENT_MOVE") return "";
    return ` — ولم يُفتح طلب عضويته: ${membership.message}`;
};

export const resolvers = {
    RequestFlow: {
        // لا يصل هنا إلا مسارٌ أجاز requestFlow أو myRequestFlows أن يراه المستدعي.
        // وتعذُّر الملف لا يُسقط الدرج: يبقى الخط والأزرار.
        file: async (flow) => {
            try {
                return await fileOf(flow);
            } catch (error) {
                logger.error(`RequestFlow.file: ${error?.message || error}`);
                return null;
            }
        },
    },

    Query: {
        requestFlowStages: async () => STAGES.map((stage) => ({
            stage: stage.stage,
            label: stage.label,
            also: stage.also,
            actor: stage.actor,
            done: Boolean(stage.done),
        })),

        requestFlow: async (obj, { entity_type, entity_id }, context) => {
            try {
                const flow = await flowFor(entity_type, entity_id);
                if (!flow) return null;

                const side = await sideOf(await callerOf(context), flow);
                if (!side) return null;        // ليس طلبه، فلا يراه

                const [enriched] = await enrich([flow], context);
                return enriched;
            } catch (error) {
                logger.error(`RequestFlow.requestFlow: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },

        // البحث بالرقم المدني (2026-12-27): لحساب النادي وحده، في طلبات ناديه كما يراها في
        // «مسار الطلبات» — طلباته، وانتقالاتٌ يخرج منها لاعبه. يعود بالمعرّفات وحدها.
        requestFlowsByCard: async (obj, { card }, context) => {
            try {
                const idClub = await actingClubId(context);
                const digits = normalizeCardNumber(card);
                if (!idClub || !/^\d{4,}$/.test(digits)) return [];

                const [assemblies, people] = await Promise.all([
                    Assembly.findAll({ where: { card_number: digits }, attributes: ["id"], paranoid: false }),
                    Person.findAll({ where: { card_number: digits }, attributes: ["id"] }),
                ]);
                const players = people.length
                    ? await Players.findAll({ where: { id_person: people.map((p) => p.id) }, attributes: ["id"], paranoid: false })
                    : [];
                const playerIds = players.map((p) => p.id);
                const [transfers, releases] = playerIds.length
                    ? await Promise.all([
                        Transfer.findAll({ where: { id_player: playerIds }, attributes: ["id"], paranoid: false }),
                        PlayerRelease.findAll({ where: { id_player: playerIds }, attributes: ["id"] }),
                    ])
                    : [[], []];
                const subjects = [
                    assemblies.length && { entity_type: "assembly", entity_id: assemblies.map((a) => a.id) },
                    playerIds.length && { entity_type: "player", entity_id: playerIds },
                    transfers.length && { entity_type: "transfer", entity_id: transfers.map((t) => t.id) },
                    releases.length && { entity_type: "player_release", entity_id: releases.map((r) => r.id) },
                ].filter(Boolean);
                if (!subjects.length) return [];

                const outgoing = await Transfer.findAll({ where: { id_club_from: idClub }, attributes: ["id"] });
                const scope = outgoing.length
                    ? { [Op.or]: [{ id_club: idClub }, { entity_type: "transfer", entity_id: outgoing.map((row) => row.id) }] }
                    : { id_club: idClub };
                const flows = await RequestFlow.findAll({ where: { [Op.and]: [{ [Op.or]: subjects }, scope] }, attributes: ["id"] });
                return flows.map((flow) => flow.id);
            } catch (error) {
                logger.error(`RequestFlow.requestFlowsByCard: ${error?.message || error}`);
                throw new ApolloError("تعذّر البحث بالرقم المدني");
            }
        },

        myRequestFlows: async (obj, { stage, request_type }, context) => {
            try {
                const [idClub, idTeam] = await Promise.all([
                    callerClubId(context), callerTeamId(context),
                ]);

                if (!idTeam && !idClub) return [];

                // طلبات الطرف نفسه، وطلبات الانتقال التي هو طرفها الثاني: الفريق
                // المُعير قدّم الإعارة، والنادي المُرسِل يبتّ فيها أولاً — فكلاهما
                // يجب أن يجد خطّها في صفحته، لا عند الطرف الآخر وحده.
                const outgoing = await Transfer.findAll({
                    where: idTeam ? { id_team_from: idTeam } : { id_club_from: idClub },
                    attributes: ["id"],
                });
                const own = idTeam ? { id_team: idTeam } : { id_club: idClub };
                const where = outgoing.length
                    ? {
                        [Op.or]: [
                            own,
                            { entity_type: "transfer", entity_id: { [Op.in]: outgoing.map((row) => row.id) } },
                        ],
                    }
                    : own;
                if (stage) where.stage = stage;
                if (request_type) where.request_type = request_type;

                const rows = await RequestFlow.findAll({
                    where, include: FLOW_INCLUDE, order: [["updatedAt", "DESC"]],
                });
                return await enrich(rows, context);
            } catch (error) {
                logger.error(`RequestFlow.myRequestFlows: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },
    },

    Mutation: {
        // «فتح طلب عضوية» لمن انتقل إلى النادي انتقالاً دائماً (2026-12-27): يعيد المحاولة إن
        // فشل فتحها عند الاعتماد، ويفتحها للانتقالات المعتمدة قبل اليوم حالةً بحالة. للنادي
        // المستقبِل وحده، وما دام اللاعب في فرقه.
        openTransferMembership: async (obj, { id_transfer }, context) => {
            try {
                const idClub = await actingClubId(context);
                if (!idClub) return new ApolloError("طلب العضوية يُفتح من حساب النادي المستقبِل", "FORBIDDEN_ROLE");
                const transfer = id_transfer ? await Transfer.findByPk(id_transfer) : null;
                const move = transfer?.status === "accepted" ? await permanentMove(transfer) : null;
                if (!move) return new ApolloError("ليس انتقالاً دائماً معتمداً من نادٍ آخر", "NOT_PERMANENT_MOVE");
                if (String(move.to) !== String(idClub)) return new ApolloError("هذا الانتقال ليس إلى ناديك", "FORBIDDEN");
                const { subject } = await movedPerson(transfer);
                const team = subject?.id_team ? await Team.findByPk(subject.id_team, { attributes: ["id", "id_club"] }) : null;
                if (!team || String(team.id_club) !== String(idClub)) {
                    return new ApolloError("لم يعد في فرق ناديك — لا تُفتح له عضوية فيه", "NOT_IN_CLUB");
                }

                const result = await openTransferMembership(transfer, { id_user: context?.user?.id || null, actor: "club" });
                if (!result.ok) return new ApolloError(result.message, result.code);
                return {
                    status: true,
                    message: result.reactivated
                        ? "عاد إلى عضويته برقمه — فُتح طلب عضويته، يُكمل الفريق مستنداته"
                        : "فُتح طلب العضوية — يُكمل الفريق استمارة العضوية والمستندات، ثم تراجعه",
                };
            } catch (error) {
                logger.error(`RequestFlow.openTransferMembership: ${error?.message || error}`);
                throw new ApolloError("تعذّر فتح طلب العضوية");
            }
        },

        advanceRequestFlow: async (obj, { id, to, reason, amount }, context) => {
            try {
                const flow = await RequestFlow.findByPk(id);
                if (!flow) {
                    return { ok: false, code: "FLOW_NOT_FOUND", message: "مسار الطلب غير موجود", flow: null };
                }

                const by = await sideOf(await callerOf(context), flow);
                if (!by) {
                    return { ok: false, code: "FLOW_FORBIDDEN", message: "هذا الطلب ليس لك", flow: null };
                }
                if (by === "observer" || by === "chain") {
                    return {
                        ok: false, code: "FLOW_OBSERVER", flow: null,
                        message: by === "chain"
                            ? "قرار ناديك في هذا الطلب بالموافقة أو الرفض في سلسلة الناديين"
                            : "تتابع هذا الطلب ولا تملك البتّ فيه",
                    };
                }
                // المراجعة المبدئية للانتقال سلسلة الناديين نفسها، لا زرّ يتخطّاها.
                if (flow.entity_type === "transfer" && flow.stage === SUBMITTED && to !== CANCELLED) {
                    return {
                        ok: false, code: "TRANSFER_CHAIN", flow: null,
                        message: "الانتقال في مراجعة الناديين — يُقبل أو يُرفض بقرارهما",
                    };
                }

                const result = await advanceFlow({
                    flow, to, by, reason,
                    amount: amount ?? null,
                    id_user: context?.user?.id || null,
                });
                if (!result.ok) {
                    return { ok: false, code: result.code, message: result.message, flow: null };
                }

                const fresh = await flowFor(flow.entity_type, flow.entity_id);
                const [enriched] = fresh ? await enrich([fresh], context) : [null];
                return {
                    ok: true,
                    code: null,
                    message: result.autoBilled
                        ? `قُبل الطلب مبدئياً وطولب الفريق بـ ${result.autoBilled} ر.ع`
                        : result.reopened
                            ? "أُعيد فتح الطلب — بانتظار مراجعتك المبدئية، وأُبلغ الفريق"
                            : `الطلب الآن: ${result.label}${membershipNote(result.membership)}`,
                    flow: enriched,
                };
            } catch (error) {
                logger.error(`RequestFlow.advanceRequestFlow: ${error?.message || error}`);
                throw new ApolloError(error);
            }
        },
    },
};
