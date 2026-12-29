import crypto from "crypto";
import { ApolloError } from 'apollo-server-express';

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import {
    Members, PaymentTransaction, Person, Players, Team, TeamCollection, TeamCollectionPayer, TechnicalApparatus,
} from '../../Models/index.mjs';
import { callerTeamId } from "../../Helpers/clubScope.mjs";
import { callerRole, forbid, isTeamHead, TEAM } from "../../Helpers/accessScope.mjs";
import { clientIp } from "../../Helpers/authThrottle.mjs";
import { createRateLimiter } from "../../Helpers/rateLimit.mjs";
import { accountForTeam, linkingEnabled, OWNER_TEAM, TEAM_ACCOUNTS_OFF } from "../../Helpers/paymentAccounts.mjs";
import { openToken, payUrl, publicView, refreshByToken, startCollectionPayment } from "../../Helpers/collectionPayments.mjs";
import {
    attentionLabel, cleanName, cleanNote, cleanTitle, COLLECTION_CANCELLED, COLLECTION_OPEN, collectionProblem, KIND_GUEST,
    KIND_MEMBER, KIND_PUBLIC, MAX_PAYERS, newToken, normalizeCollectionAmount, normalizePhone, PAYER_UNPAID, payerProblem,
    progressOf, PURPOSE_COLLECTION, reasonLabel, whatsappText,
} from "../../Helpers/teamCollections.mjs";

// «المدفوعات والمطالبات المالية» في لوحة الفريق (2026-12-27).
//
// الفريق وحده — حسابه وحساباته الفرعية (دور ٣، فريقه هو)، كالمصروفات: لا النادي ولا
// السوبر أدمن. والمطالبة الجديدة لا تُنشأ ما لم يكن للفريق حسابٌ مفعّل في Paymob: المال
// إليه وحده. والصفحة العامة بلا @auth: الرابط (256 بت) هو الإذن، ولها حدّ معدّلٍ لكل عنوان.

const requireTeam = async (context) => {
    const message = "التحصيلات لحساب الفريق";
    if (callerRole(context) !== TEAM) forbid(message, "FORBIDDEN_COLLECTION");
    return (await callerTeamId(context)) || forbid(message, "FORBIDDEN_COLLECTION");
};

// الصفحة العامة: قراءةٌ تُحدَّث أثناء انتظار الإشعار، ودفعٌ لا يتكرر كثيراً.
const READS = createRateLimiter({ limit: 120, windowMs: 10 * 60 * 1000 });
const STARTS = createRateLimiter({ limit: 20, windowMs: 10 * 60 * 1000 });
const throttle = (limiter, context) => {
    if (limiter.hit(clientIp(context))) throw new ApolloError("طلباتٌ كثيرة — حاول بعد دقائق", "RATE_LIMITED");
};

const personName = (person) => [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
    .map((part) => String(part || "").trim()).filter(Boolean).join(" ");

/** من يُختار دافعاً: أعضاء الفريق ولاعبوه المقبولون وجهازه الفني — باسمه، بلا هاتفٍ ولا رقم. */
const candidatesOf = async (idTeam) => {
    const [members, players, staff] = await Promise.all([
        Members.findAll({ where: { id_team: idTeam }, attributes: ["id_person"] }),
        Players.findAll({ where: { id_team: idTeam, status: "accepted" }, attributes: ["id_person"] }),
        TechnicalApparatus.findAll({ where: { id_team: idTeam, status: "accepted" }, attributes: ["id_person"] }),
    ]);
    const roles = new Map();
    for (const [rows, role] of [[members, "عضو"], [players, "لاعب"], [staff, "جهاز فني"]]) {
        for (const row of rows) if (row.id_person && !roles.has(String(row.id_person))) roles.set(String(row.id_person), role);
    }
    if (!roles.size) return [];
    const people = await Person.findAll({ where: { id: [...roles.keys()] }, attributes: ["id", "first_name", "second_name", "third_name", "tribe"] });
    return people
        .map((person) => ({ id_person: String(person.id), name: personName(person), role: roles.get(String(person.id)) }))
        .filter((c) => c.name)
        .sort((a, b) => a.name.localeCompare(b.name, "ar"));
};

const waUrl = (phone, text) => `https://wa.me/${phone ? String(phone).replace(/^\+/, "") : ""}?text=${encodeURIComponent(text)}`;

const collectionView = async (collection, { teamName, origin }) => {
    const payers = await TeamCollectionPayer.findAll({ where: { id_collection: collection.id }, order: [["createdAt", "ASC"]] });
    const amount = collection.amount === null || collection.amount === undefined ? null : Number(collection.amount);
    const share = (url) => whatsappText({ teamName, title: collection.title, amount, url });
    const publicUrl = collection.public_token && collection.status !== COLLECTION_CANCELLED ? payUrl(collection.public_token, origin) : null;
    return {
        id: collection.id,
        title: collection.title,
        reason: collection.reason,
        reason_label: reasonLabel(collection.reason),
        note: collection.note || null,
        amount,
        open_amount: amount === null,
        due_date: collection.due_date || null,
        status: collection.status,
        public_url: publicUrl,
        public_whatsapp_url: publicUrl ? waUrl(null, share(publicUrl)) : null,
        createdAt: collection.createdAt,
        ...progressOf(collection, payers),
        // داعمٌ ضغط «ادفع» في الرابط المفتوح ولم يدفع ليس دافعاً يُتابَع.
        payers: payers.filter((payer) => !(payer.kind === KIND_PUBLIC && payer.status === PAYER_UNPAID)).map((payer) => {
            const link = payUrl(payer.token, origin);
            const phone = payer.kind === KIND_GUEST ? payer.phone || null : null;
            return {
                id: payer.id,
                kind: payer.kind,
                name: payer.name,
                phone,
                amount: payer.amount === null || payer.amount === undefined ? amount : Number(payer.amount),
                status: payer.status,
                paid_amount: payer.paid_amount === null || payer.paid_amount === undefined ? null : Number(payer.paid_amount),
                paid_at: payer.paid_at || null,
                receipt_no: payer.receipt_no || null,
                gateway_txn_id: payer.gateway_txn_id || null,
                test: Boolean(payer.test),
                link,
                whatsapp_url: waUrl(phone, share(link)),
            };
        }),
    };
};

/** الدافعون من النموذج، مفحوصين: العضو من قائمة فريقه باسمه المسجّل، وغيره باسمه. */
const payerRows = async (idTeam, collection, payers = [], existing = []) => {
    for (const payer of payers) {
        const problem = payerProblem(payer);
        if (problem) throw new ApolloError(problem.message, problem.code);
    }
    const wanted = payers.filter((p) => p.id_person).map((p) => String(p.id_person));
    const candidates = wanted.length ? new Map((await candidatesOf(idTeam)).map((c) => [c.id_person, c])) : new Map();
    const stranger = wanted.find((id) => !candidates.has(id));
    if (stranger) throw new ApolloError("بين المختارين من ليس في فريقك", "PAYER_NOT_IN_TEAM");

    const taken = new Set(existing.filter((p) => p.id_person).map((p) => String(p.id_person)));
    const rows = [];
    for (const payer of payers) {
        if (payer.id_person) {
            const id = String(payer.id_person);
            if (taken.has(id)) continue;          // مختارٌ مرتين: دافعٌ واحد
            taken.add(id);
            rows.push({ kind: KIND_MEMBER, id_person: id, name: candidates.get(id).name, phone: null });
        } else {
            rows.push({ kind: KIND_GUEST, id_person: null, name: cleanName(payer.name), phone: normalizePhone(payer.phone) });
        }
    }
    const amount = collection.amount === null || collection.amount === undefined ? null : Number(collection.amount);
    return rows.map((row) => ({
        id: crypto.randomUUID(), id_collection: collection.id, id_team: idTeam, token: newToken(),
        amount, status: PAYER_UNPAID, ...row,
    }));
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const guarded = async (name, work) => {
    try {
        return await work();
    } catch (error) {
        if (error instanceof ApolloError) throw error;
        logger.error(`TeamCollection.${name}: ${error?.message || error}`);
        throw new ApolloError("تعذّر تنفيذ العملية — حاول بعد قليل", "COLLECTION_FAILED");
    }
};

const teamNameOf = async (idTeam) => (await Team.findByPk(idTeam))?.name || null;

/** مالٌ يحتاج نظر الفريق: معاملات تحصيله المعلَّمة، بالدافع والمطالبة والسبب بالعربية. */
const attentionOf = async (idTeam) => {
    const flagged = (await PaymentTransaction.findAll({ where: { purpose: PURPOSE_COLLECTION, id_team: idTeam } }))
        .filter((tx) => tx.attention);
    if (!flagged.length) return [];
    const payers = await TeamCollectionPayer.findAll({ where: { id: flagged.map((tx) => tx.id_payment) } });
    const payerOf = new Map(payers.map((p) => [String(p.id), p]));
    const collections = await TeamCollection.findAll({ where: { id: [...new Set(payers.map((p) => p.id_collection))] } });
    const titleOf = new Map(collections.map((c) => [String(c.id), c.title]));
    return flagged
        .map((tx) => {
            const payer = payerOf.get(String(tx.id_payment));
            return {
                id: tx.id,
                reason: tx.attention,
                reason_label: attentionLabel(tx.attention),
                amount: Number(tx.amount),
                gateway_txn_id: tx.gateway_txn_id || null,
                payer_name: payer?.name || null,
                collection_title: payer ? titleOf.get(String(payer.id_collection)) || null : null,
                at: tx.paid_at || tx.updatedAt || tx.createdAt,
                test: tx.mode === "test",
            };
        })
        .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
};

export const resolvers = {
    Query: {
        teamCollections: (obj, args, context) => guarded("teamCollections", async () => {
            const idTeam = await requireTeam(context);
            const [account, collections, teamName, head, attention] = await Promise.all([
                accountForTeam(idTeam),
                TeamCollection.findAll({ where: { id_team: idTeam }, order: [["createdAt", "DESC"]] }),
                teamNameOf(idTeam),
                isTeamHead(context.user),
                attentionOf(idTeam),
            ]);
            // «ربط حسابات الفرق» (2026-12-29): مطفأً لا تحصيلات إلكترونية — والصفحة تقول إن الخدمة لم تُفعَّل.
            const linking = await linkingEnabled(OWNER_TEAM);
            return {
                account_ready: Boolean(account),
                account_mode: account?.mode || null,
                linking_enabled: linking,
                // ربط حساب الفريق: لرأسه، وحين يكون الربط مفعّلاً.
                can_link: Boolean(head) && linking,
                attention,
                collections: await Promise.all(collections.map((c) => collectionView(c, { teamName, origin: context.origin }))),
            };
        }),

        collectionCandidates: (obj, args, context) => guarded("collectionCandidates", async () =>
            candidatesOf(await requireTeam(context))),

        publicCollection: (obj, { token }, context) => guarded("publicCollection", async () => {
            throttle(READS, context);
            const found = await openToken(token);
            return found ? publicView(found) : null;
        }),
    },

    Mutation: {
        createTeamCollection: (obj, { content }, context) => guarded("createTeamCollection", async () => {
            const idTeam = await requireTeam(context);
            // إلى حساب الفريق وحده (شرط العميل 2026-12-24)، و«ربط حسابات الفرق» مفعّل (2026-12-29).
            if (!(await linkingEnabled(OWNER_TEAM))) throw new ApolloError(TEAM_ACCOUNTS_OFF, "TEAM_ACCOUNTS_OFF");
            if (!(await accountForTeam(idTeam))) {
                throw new ApolloError("اربط حساب الفريق في Paymob وفعّله أولاً — المال يذهب إليه مباشرة", "NO_TEAM_ACCOUNT");
            }
            const payers = content?.payers || [];
            const problem = collectionProblem({ ...content, payers });
            if (problem) throw new ApolloError(problem.message, problem.code);
            const due = content.due_date ? String(content.due_date).trim() : null;
            if (due && !DATE.test(due)) throw new ApolloError("تاريخ الاستحقاق غير صحيح", "DUE_DATE_INVALID");

            const team = await Team.findByPk(idTeam);
            const collection = {
                id: crypto.randomUUID(), id_team: idTeam, id_club: team?.id_club || null,
                title: cleanTitle(content.title), reason: content.reason, note: cleanNote(content.note),
                amount: content.open_amount ? null : normalizeCollectionAmount(content.amount),
                due_date: due, public_token: content.public_link ? newToken() : null,
                status: COLLECTION_OPEN, id_created_by: context.user.id || null,
            };
            const rows = await payerRows(idTeam, collection, payers);
            if (!rows.length && !collection.public_token) throw new ApolloError("اختر الدافعين، أو افتح رابطاً عاماً للداعمين", "PAYERS_REQUIRED");
            const created = await DB.transaction(async (transaction) => {
                const row = await TeamCollection.create(collection, { transaction });
                for (const payer of rows) await TeamCollectionPayer.create(payer, { transaction });
                return row;
            });
            return collectionView(created, { teamName: team?.name || null, origin: context.origin });
        }),

        addCollectionPayers: (obj, { id, payers }, context) => guarded("addCollectionPayers", async () => {
            const idTeam = await requireTeam(context);
            // دافعٌ جديد رابطُ تحصيلٍ جديد: لا يُفتح و«ربط حسابات الفرق» مطفأ.
            if (!(await linkingEnabled(OWNER_TEAM))) throw new ApolloError(TEAM_ACCOUNTS_OFF, "TEAM_ACCOUNTS_OFF");
            const collection = await TeamCollection.findByPk(id);
            if (!collection || String(collection.id_team) !== String(idTeam)) throw new ApolloError("المطالبة غير موجودة", "COLLECTION_NOT_FOUND");
            if (collection.status === COLLECTION_CANCELLED) throw new ApolloError("أُلغيت هذه المطالبة", "COLLECTION_CANCELLED");
            const existing = await TeamCollectionPayer.findAll({ where: { id_collection: collection.id } });
            if (existing.length + (payers || []).length > MAX_PAYERS) throw new ApolloError(`حتى ${MAX_PAYERS} دافعاً في المطالبة الواحدة`, "TOO_MANY_PAYERS");
            const rows = await payerRows(idTeam, collection, payers || [], existing);
            if (!rows.length) throw new ApolloError("لا دافع جديد — المختارون في المطالبة من قبل", "NOTHING_TO_ADD");
            await DB.transaction(async (transaction) => {
                for (const payer of rows) await TeamCollectionPayer.create(payer, { transaction });
            });
            return collectionView(collection, { teamName: await teamNameOf(idTeam), origin: context.origin });
        }),

        cancelTeamCollection: (obj, { id }, context) => guarded("cancelTeamCollection", async () => {
            const idTeam = await requireTeam(context);
            const collection = await TeamCollection.findByPk(id);
            if (!collection || String(collection.id_team) !== String(idTeam)) throw new ApolloError("المطالبة غير موجودة", "COLLECTION_NOT_FOUND");
            if (collection.status === COLLECTION_CANCELLED) return { status: true, message: "أُلغيت من قبل" };
            await collection.update({ status: COLLECTION_CANCELLED, cancelled_at: new Date() });
            return { status: true, message: "أُلغيت المطالبة — روابطها لا تفتح دفعاً بعد الآن، وما دُفع يبقى في السجلّ" };
        }),

        startCollectionPayment: (obj, { token, amount, name }, context) => guarded("startCollectionPayment", async () => {
            throttle(STARTS, context);
            return startCollectionPayment({ token, amount, name, origin: context.origin });
        }),

        refreshCollectionPayment: (obj, { token }, context) => guarded("refreshCollectionPayment", async () => {
            throttle(READS, context);
            const found = await refreshByToken(token);
            return found ? publicView(found) : null;
        }),
    },
};
