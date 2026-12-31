import { ApolloError } from 'apollo-server-express';
import sequelize from "sequelize";

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { ActionLog, Club, ClubFee, PaymentTransaction, RequestPayment, Team } from '../../Models/index.mjs';
import { callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import { CLUB, sameId, TEAM } from "../../Helpers/accessScope.mjs";
import { CreateDirectNotification } from "../../Helpers/index.mjs";
import { isModuleEnabled } from "../../Helpers/clubModules.mjs";
import {
    claimYearOf, defaultClaimYear, feeLabel, normalizeAmount, normalizeClaimYear,
    PAYMENT_ACCEPTED, PAYMENT_SUBMITTED, PAYMENT_WAITING, TEAM_REGISTRATION,
} from "../../Helpers/clubFees.mjs";
import { createPendingCertificate, logCertificateAction } from "../../Helpers/certificateIssuer.mjs";
import { dayOf } from "../../Helpers/teamRegistration.mjs";
import {
    addDays, clubRenewalDays, daysText, deadlineTarget, isRenewalClaim, isRenewed, lockingClaims, lockMessage,
    METHOD_WAIVED, NOTICE_DAY, NOTICE_SENT, NOTICE_WEEK, noticesAtStart, normalizeRenewalDays, omanToday,
    reminderNotice, remindersSummary, RENEWAL_NOTE, renewalDaysLeft, renewalStage, serializeNotices,
} from "../../Helpers/teamRenewal.mjs";
import {
    forgetRenewalLocks, mayPayRenewal, renewalLockOfContext, renewalLockOfTeam,
} from "../../Helpers/teamRenewalAccess.mjs";

const { Op } = sequelize;

// عمود البيان والسبب: 255 حرفاً.
const TEXT_MAX = 255;
// دفعةٌ إلكترونية بدأت ولم يصل إشعارها: ساعة صفحة الدفع وربع ساعة لتأخّر الإشعار.
const ONLINE_IN_FLIGHT_MS = (60 + 15) * 60 * 1000;

const fail = (message, code) => { throw new ApolloError(message, code); };

/** النادي صاحب الفرق وحده — حساب النادي بناديه. والسوبر أدمن لا نادي له يُرسل منه. */
const requireClub = async (context) => {
    if (!context?.isAuth || String(context?.user?.role) !== CLUB) fail("تجديد انتساب الفرق من صلاحية النادي", "FORBIDDEN_RENEWAL");
    const idClub = await callerClubId(context);
    if (!idClub) fail("تجديد انتساب الفرق من صلاحية النادي", "FORBIDDEN_RENEWAL");
    return idClub;
};

/** مطالبةٌ من مطالبات النادي نفسه، أو رفض — بلا قولٍ إن كانت لنادٍ آخر. */
const clubClaim = async (context, id) => {
    const idClub = await requireClub(context);
    const claim = id ? await RequestPayment.findByPk(id) : null;
    if (!claim || !sameId(claim.id_club, idClub)) fail("المطالبة غير موجودة", "PAYMENT_NOT_FOUND");
    if (claim.fee_type !== TEAM_REGISTRATION || claim.entity_id) fail("هذه ليست مطالبة انتساب", "NOT_RENEWAL");
    return claim;
};

/** سطرٌ في سجل عمليات النادي — وفشله لا يُفشل العملية. */
const logAction = async (context, claim, action_name, text, action_type = "Update") => {
    try {
        await ActionLog.create({
            success: true,
            id_user: context?.user?.id || null,
            level: String(context?.user?.role || "2"),
            action_name,
            action_type,
            entity_type: "RequestPayment",
            entity_id: claim?.id || null,
            id_team: claim?.id_team || null,
            id_club: claim?.id_club || null,
            action_variables: String(text || "").slice(0, 255),
        });
    } catch (error) {
        logger.error(`TeamRenewal action log: ${error?.message || error}`);
    }
};

const yearOf = (claim) => (claimYearOf(claim) ? ` لعام ${claimYearOf(claim)}` : "");
const dateText = (day) => `\u2066${day}\u2069`;

/** خطأٌ متوقّع يصل بنصّه، وغيره يُسجَّل ويُقال عنه نصٌّ عام. */
const guarded = async (name, work) => {
    try {
        return await work();
    } catch (error) {
        if (error instanceof ApolloError) throw error;
        logger.error(`TeamRenewal.${name}: ${error?.message || error}`);
        throw new ApolloError("تعذّر تنفيذ العملية — حاول بعد قليل", "RENEWAL_FAILED");
    }
};

// ترتيب قائمة النادي: ما يحتاج فعلاً أولاً.
const STAGE_ORDER = ["locked", "overdue", "review", "due", "open", "none", "renewed", "waived"];

/** أيّ مطالبةٍ تمثّل الفريق لهذه السنة: ما له موعد، ثم المعتمدة، ثم الأحدث. */
const pickClaim = (claims) => [...claims].sort((a, b) => {
    const rank = (claim) => (claim.status === PAYMENT_ACCEPTED ? 0 : dayOf(claim.due_date) ? 1 : 2);
    return rank(a) - rank(b) || new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
})[0] || null;

export const resolvers = {
    Query: {
        teamRenewal: (obj, args, context) => guarded("teamRenewal", async () => {
            const idTeam = String(context?.user?.role) === TEAM ? await callerTeamId(context) : null;
            if (!idTeam) return { locked: false, canPay: false, message: null, claims: [] };
            const team = await Team.findByPk(idTeam, { attributes: ["id", "id_club"] });
            const club = team?.id_club ? await Club.findByPk(team.id_club, { attributes: ["id", "disabled_modules"] }) : null;
            // نادٍ أُطفئ قسم «الفرق» له: لا تذكير يظهر ولا قفل.
            if (club && !isModuleEnabled(club.disabled_modules, "teams")) return { locked: false, canPay: false, message: null, claims: [] };

            const today = omanToday();
            const rows = await RequestPayment.findAll({
                where: {
                    id_team: idTeam, fee_type: TEAM_REGISTRATION, entity_id: null,
                    due_date: { [Op.ne]: null }, status: [PAYMENT_WAITING, PAYMENT_SUBMITTED],
                },
            });
            const open = rows.map((row) => row.get({ plain: true })).filter((claim) => !isRenewed(claim));
            const locking = await renewalLockOfTeam(idTeam, { today, fresh: true });
            const lockingIds = new Set(locking.map((claim) => String(claim.id)));
            // ما يقفل أولاً، ثم الأقرب موعداً.
            open.sort((a, b) => Number(lockingIds.has(String(b.id))) - Number(lockingIds.has(String(a.id)))
                || String(dayOf(a.due_date)).localeCompare(String(dayOf(b.due_date))));
            return {
                locked: locking.length > 0,
                canPay: await mayPayRenewal(context),
                message: locking.length ? lockMessage(locking[0]) : null,
                claims: open.map((claim) => ({ ...claim, label: feeLabel(claim.fee_type) })),
            };
        }),

        clubRenewals: (obj, { year }, context) => guarded("clubRenewals", async () => {
            const idClub = await requireClub(context);
            const wanted = year === null || year === undefined ? defaultClaimYear() : normalizeClaimYear(year);
            if (!wanted) fail("السنة غير صحيحة", "YEAR_INVALID");
            const today = omanToday();
            const [club, teams, claims, price] = await Promise.all([
                Club.findByPk(idClub, { attributes: ["id", "renewal_days"] }),
                Team.findAll({ where: { id_club: idClub } }),
                RequestPayment.findAll({
                    where: {
                        id_club: idClub, fee_type: TEAM_REGISTRATION, entity_id: null,
                        status: [PAYMENT_WAITING, PAYMENT_SUBMITTED, PAYMENT_ACCEPTED],
                    },
                }),
                ClubFee.findOne({ where: { id_club: idClub, fee_type: TEAM_REGISTRATION } }),
            ]);
            const ofYear = claims.filter((claim) => claimYearOf(claim) === wanted);
            const counts = Object.fromEntries(STAGE_ORDER.map((stage) => [stage, 0]));
            const rows = teams.map((team) => {
                const claim = pickClaim(ofYear.filter((row) => sameId(row.id_team, team.id)));
                const stage = claim ? renewalStage(claim, today) : "none";
                counts[stage] += 1;
                return { team, stage, claim: claim ? { ...claim.get({ plain: true }), label: feeLabel(claim.fee_type) } : null };
            });
            rows.sort((a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage)
                || (renewalDaysLeft(a.claim || {}, today) ?? 9999) - (renewalDaysLeft(b.claim || {}, today) ?? 9999)
                || String(a.team.name || "").localeCompare(String(b.team.name || ""), "ar"));
            return {
                year: wanted,
                days: clubRenewalDays(club),
                amount: price?.active && Number(price.amount) > 0 ? Number(price.amount) : null,
                today,
                rows,
                counts,
            };
        }),
    },

    Mutation: {
        saveRenewalDays: (obj, { days }, context) => guarded("saveRenewalDays", async () => {
            const idClub = await requireClub(context);
            const value = normalizeRenewalDays(days);
            if (!value) fail("المهلة بين يومٍ واحد و365 يوماً", "DAYS_INVALID");
            await Club.update({ renewal_days: value }, { where: { id: idClub } });
            await logAction(context, { id_club: idClub }, "saveRenewalDays", `مهلة التجديد ${value} يوماً`);
            return { status: true, message: `صارت مهلة التجديد ${daysText(value)}` };
        }),

        sendRenewalReminders: (obj, { content, idTeams }, context) => guarded("sendRenewalReminders", async () => {
            const idClub = await requireClub(context);
            const year = normalizeClaimYear(content?.year);
            if (!year) fail("سنة الانتساب غير صحيحة", "YEAR_INVALID");
            const ids = [...new Set((idTeams || []).map((id) => String(id ?? "").trim()).filter(Boolean))];
            if (!ids.length) fail("اختر فريقاً واحداً على الأقل", "TEAMS_REQUIRED");
            // النطاق قبل أي شيءٍ آخر: نادٍ يسمّي فرق غيره يُقال له ذلك وحده.
            const named = await Team.findAll({ where: { id: ids }, attributes: ["id", "id_club"] });
            const owner = new Map(named.map((team) => [String(team.id), team.id_club]));
            const notMine = () => fail(ids.length === 1 ? "هذا الفريق لا يتبع ناديك" : "بين المختار فريقٌ لا يتبع ناديك", "TEAM_NOT_IN_CLUB");
            if (ids.some((id) => !sameId(owner.get(id), idClub))) notMine();

            const club = await Club.findByPk(idClub, { attributes: ["id", "renewal_days"] });
            const sentDays = content?.days;
            const days = sentDays === null || sentDays === undefined ? clubRenewalDays(club) : normalizeRenewalDays(sentDays);
            if (!days) fail("المهلة بين يومٍ واحد و365 يوماً", "DAYS_INVALID");

            const price = await ClubFee.findOne({ where: { id_club: idClub, fee_type: TEAM_REGISTRATION } });
            const amount = normalizeAmount(content?.amount ?? (price?.active ? price.amount : null));
            if (!(amount > 0)) {
                fail("اكتب مبلغ الانتساب، أو سعّر «انتساب فريق للنادي» في الرسوم — لا يُطلب تجديدٌ بلا مبلغ", "RENEWAL_AMOUNT_REQUIRED");
            }
            const note = String(content?.note ?? "").trim() || `${RENEWAL_NOTE} لعام ${year}`;
            if (note.length > TEXT_MAX) fail(`نصّ التذكير أطول من ${TEXT_MAX} حرفاً`, "NOTE_TOO_LONG");

            const lock = content?.lock === true;
            const today = omanToday();
            const due_date = addDays(today, days);
            const due_notices = noticesAtStart(days);

            const result = await DB.transaction(async (transaction) => {
                // قفل صفوف الفرق: ضغطتان على «إرسال» تمرّان واحدةً بعد الأخرى، فترى الثانية ما أنشأته الأولى.
                const teams = await Team.findAll({ where: { id: ids }, transaction, lock: transaction.LOCK.UPDATE });
                const byId = new Map(teams.map((team) => [String(team.id), team]));
                if (ids.some((id) => !byId.has(id) || !sameId(byId.get(id).id_club, idClub))) notMine();
                const existing = (await RequestPayment.findAll({
                    where: { id_team: ids, fee_type: TEAM_REGISTRATION, status: [PAYMENT_WAITING, PAYMENT_SUBMITTED, PAYMENT_ACCEPTED] },
                    transaction,
                })).filter((claim) => claimYearOf(claim) === year);

                const created = [], attached = [], skipped = [];
                for (const id of ids) {
                    const mine = existing.filter((claim) => sameId(claim.id_team, id));
                    if (mine.some((claim) => claim.status === PAYMENT_ACCEPTED || isRenewed(claim) || dayOf(claim.due_date) || claim.entity_id)) {
                        skipped.push(id);
                        continue;
                    }
                    const target = mine.find(deadlineTarget);
                    if (target) {
                        // مطالبةٌ تنتظر بلا موعد: يُضاف إليها الموعد — والشرط في الكتابة نفسها.
                        const [changed] = await RequestPayment.update(
                            { due_date, lock_after_due: lock, due_notices, year },
                            { where: { id: target.id, due_date: null, status: [PAYMENT_WAITING, PAYMENT_SUBMITTED] }, transaction },
                        );
                        if (changed) attached.push({ ...target.get({ plain: true }), due_date, lock_after_due: lock, year });
                        else skipped.push(id);
                        continue;
                    }
                    const claim = await RequestPayment.create({
                        fee_type: TEAM_REGISTRATION,
                        amount,
                        entity_type: null,
                        entity_id: null,
                        note,
                        year,
                        status: PAYMENT_WAITING,
                        id_club: idClub,
                        id_team: id,
                        id_requested_by: context?.user?.id || null,
                        due_date,
                        lock_after_due: lock,
                        due_notices,
                    }, { transaction });
                    created.push(claim.get({ plain: true }));
                }
                return { created, attached, skipped };
            });

            forgetRenewalLocks();
            // بعد ثبوت المعاملة: ما أُلغي لا يُعلَن.
            for (const claim of [...result.created, ...result.attached]) {
                void CreateDirectNotification({ id_team: claim.id_team, body: reminderNotice(claim, today) });
            }
            await logAction(context, { id_club: idClub }, "sendRenewalReminders",
                `تذكير تجديد ${year} — ${amount} ر.ع — حتى ${due_date}${lock ? " — بقفل" : ""}`
                + ` — جديد ${result.created.length}، مضاف ${result.attached.length}، متخطّى ${result.skipped.length}`, "Create");

            return {
                created: result.created.length,
                attached: result.attached.length,
                skipped: result.skipped.length,
                due_date,
                message: remindersSummary({
                    created: result.created.length, attached: result.attached.length, skipped: result.skipped.length,
                }) + (result.created.length || result.attached.length ? ` — آخر موعد ${due_date}` : ""),
            };
        }),

        extendRenewal: (obj, { id, days }, context) => guarded("extendRenewal", async () => {
            const claim = await clubClaim(context, id);
            const more = normalizeRenewalDays(days);
            if (!more) fail("التمديد بين يومٍ واحد و365 يوماً", "DAYS_INVALID");
            if (!isRenewalClaim(claim)) fail("لا موعد لهذه المطالبة يُمدَّد — أرسل تذكيراً أولاً", "NO_DEADLINE");
            if (isRenewed(claim) || ![PAYMENT_WAITING, PAYMENT_SUBMITTED].includes(claim.status)) {
                fail("جدّد هذا الفريق — لا مهلة تُمدَّد", "ALREADY_RENEWED");
            }
            const today = omanToday();
            const before = dayOf(claim.due_date);
            const wasLocked = lockingClaims([claim.get({ plain: true })], today).length > 0;
            const base = before < today ? today : before;
            const due_date = addDays(base, more);
            const left = renewalDaysLeft({ due_date }, today);
            const [changed] = await RequestPayment.update(
                { due_date, due_notices: serializeNotices([NOTICE_SENT, left <= 7 ? NOTICE_WEEK : null, left <= 1 ? NOTICE_DAY : null]) },
                { where: { id: claim.id, due_date: before, status: [PAYMENT_WAITING, PAYMENT_SUBMITTED] } },
            );
            if (!changed) fail("تغيّرت حال هذه المطالبة للتوّ — حدّث الصفحة", "PAYMENT_CHANGED");
            forgetRenewalLocks();
            void CreateDirectNotification({
                id_team: claim.id_team,
                body: (`مدّد النادي مهلة تجديد شهادة الانتساب${yearOf(claim)} حتى ${dateText(due_date)}`
                    + (wasLocked ? " — وفُتحت لوحة الفريق" : "")).slice(0, TEXT_MAX),
            });
            await logAction(context, claim, "extendRenewal", `${before} → ${due_date}`);
            return {
                status: true,
                message: `مُدّدت المهلة حتى ${due_date} (${daysText(left)})${wasLocked ? " — وفُتحت لوحة الفريق" : ""}، وأُبلغ الفريق`,
            };
        }),

        waiveRenewal: (obj, { id, reason }, context) => guarded("waiveRenewal", async () => {
            const claim = await clubClaim(context, id);
            const why = String(reason ?? "").trim();
            if (!why) fail("اكتب سبب الإعفاء — يُحفظ مع المطالبة ويراه الفريق", "REASON_REQUIRED");
            if (why.length > TEXT_MAX) fail(`سبب الإعفاء أطول من ${TEXT_MAX} حرفاً`, "REASON_TOO_LONG");
            if (claim.status === PAYMENT_ACCEPTED) fail("اعتُمدت هذه المطالبة — لا إعفاء بعد الاعتماد", "ALREADY_RENEWED");
            if (claim.status === PAYMENT_SUBMITTED) {
                fail(claim.payment_method ? "دُفعت هذه المطالبة إلكترونياً — لا إعفاء منها" : "رفع الفريق إيصالاً لهذه المطالبة — اعتمده أو ارفضه أولاً", "PAYMENT_NOT_WAITING");
            }
            if (claim.status !== PAYMENT_WAITING) fail("لا إعفاء من هذه المطالبة في حالتها", "PAYMENT_NOT_WAITING");
            const year = claimYearOf(claim);
            if (!year) fail("لا سنة لهذه المطالبة — لا تُصدَر لها شهادة", "CERTIFICATE_YEAR_REQUIRED");
            // دفعٌ إلكتروني بدأ ولم يصل إشعاره: لا يُعفى تحته فيدفع الفريق ما أُعفي منه.
            const pending = await PaymentTransaction.findAll({ where: { id_payment: claim.id, status: "pending" } });
            if (pending.some((tx) => Date.now() - new Date(tx.createdAt).getTime() < ONLINE_IN_FLIGHT_MS)) {
                fail("الفريق يدفع هذه المطالبة إلكترونياً الآن — انتظر نتيجتها", "PAYMENT_IN_PROGRESS");
            }

            const made = await DB.transaction(async (transaction) => {
                const [changed] = await RequestPayment.update({
                    status: PAYMENT_ACCEPTED,
                    payment_method: METHOD_WAIVED,
                    decision_note: why,
                    decided_at: new Date(),
                    id_decided_by: context?.user?.id || null,
                    year,
                }, { where: { id: claim.id, status: PAYMENT_WAITING, payment_method: null }, transaction });
                if (!changed) fail("تغيّرت حال هذه المطالبة للتوّ — حدّث الصفحة", "PAYMENT_CHANGED");
                // الشهادة بانتظار التوقيع، كما بعد اعتماد الإيصال — وعليها أن الرسوم أُعفيت.
                return createPendingCertificate({
                    id_club: claim.id_club, id_team: claim.id_team, year, source: "payment",
                    id_payment: claim.id, fee_waived: true, id_user: context?.user?.id || null,
                }, { transaction });
            });

            forgetRenewalLocks();
            void CreateDirectNotification({
                id_team: claim.id_team,
                body: `أعفاك النادي من ${feeLabel(TEAM_REGISTRATION)}${yearOf(claim)} — السبب: ${why}`.slice(0, TEXT_MAX),
            });
            if (made.created) await logCertificateAction(context, made.certificate, { action_name: "createTeamCertificate", action_type: "Create" });
            await logAction(context, claim, "waiveRenewal", why);
            return {
                status: true,
                message: made.created
                    ? `أُعفي الفريق — وشهادة انتسابه لعام ${year} بانتظار التوقيع في «شهادات الانتساب»`
                    : `أُعفي الفريق — وله شهادة انتساب لعام ${year} من قبل`,
            };
        }),

        withdrawRenewalReminder: (obj, { id, reason }, context) => guarded("withdrawRenewalReminder", async () => {
            const claim = await clubClaim(context, id);
            if (!dayOf(claim.due_date)) fail("لا تذكير بموعدٍ على هذه المطالبة", "NO_DEADLINE");
            if (![PAYMENT_WAITING, PAYMENT_SUBMITTED].includes(claim.status) || isRenewed(claim)) {
                fail("جدّد هذا الفريق — لا تذكير يُسحب", "ALREADY_RENEWED");
            }
            const why = String(reason ?? "").trim().slice(0, 200) || null;
            const [changed] = await RequestPayment.update(
                { due_date: null, lock_after_due: false, due_notices: null },
                { where: { id: claim.id, due_date: dayOf(claim.due_date) } },
            );
            if (!changed) fail("تغيّرت حال هذه المطالبة للتوّ — حدّث الصفحة", "PAYMENT_CHANGED");
            forgetRenewalLocks();
            void CreateDirectNotification({
                id_team: claim.id_team,
                body: (`سحب النادي تذكير تجديد الانتساب${yearOf(claim)}: لا موعد ولا قفل، والمطالبة باقية في «المدفوعات»`
                    + (why ? ` — ${why}` : "")).slice(0, TEXT_MAX),
            });
            await logAction(context, claim, "withdrawRenewalReminder", why || "");
            return { status: true, message: "سُحب التذكير: لا موعد ولا قفل — والمطالبة باقية في «المدفوعات»، وأُبلغ الفريق" };
        }),
    },

    RequestPayment: {
        due_date: (claim) => dayOf(claim?.due_date),
        lock_after_due: (claim) => Boolean(claim?.lock_after_due),
        days_left: (claim) => (dayOf(claim?.due_date) ? renewalDaysLeft(claim) : null),
        renewal_stage: (claim) => (claim?.fee_type === TEAM_REGISTRATION && !claim?.entity_id ? renewalStage(claim) : null),
    },

    User: {
        // حساب الفريق نفسه وحده: قائمة حسابات السوبر أدمن لا تسأل عن قفل كل فريق.
        renewal_locked: async (user, args, context) => {
            if (String(user?.role) !== TEAM || !sameId(user?.id, context?.user?.id)) return false;
            return (await renewalLockOfContext(context)).length > 0;
        },
    },
};
