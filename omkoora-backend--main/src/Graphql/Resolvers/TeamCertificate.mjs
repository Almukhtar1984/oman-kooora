// شهادة انتساب الفريق للنادي (العميل، 2026-12-20): القراءة والتوقيع والإلغاء وبيانات النادي.
//
// القرارات في Helpers/teamCertificate.mjs، والإنشاء والتوقيع في Helpers/certificateIssuer.mjs،
// والرمز والتخويل في Resolvers/Signature.mjs.

import { ApolloError, AuthenticationError } from "apollo-server-express";

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import { CreateDirectNotification } from "../../Helpers/Notification.mjs";
import { announceIssued, createPendingCertificate, issueCertificates, logCertificateAction } from "../../Helpers/certificateIssuer.mjs";
import { normalizeClaimYear, roadCertificateYear } from "../../Helpers/clubFees.mjs";
import { muscatYear } from "../../Helpers/omanTime.mjs";
import { assetDataUrl } from "../../Helpers/signatureVault.mjs";
import {
    CERTIFICATE_CANCELLED, CERTIFICATE_ISSUED, CERTIFICATE_PENDING, DATA_MISSING_CODE, DOC_TYPE, LIVE_STATUSES,
    STATUS_LABELS, canReadCertificate, cancelProblem, cancelledNotice, certificateBody, certificateCandidates,
    certificateDataProblem, certificateHash, certificateTitle, decreeTextOf, defaultDirectorateAr, directorateArOf,
    directorateEnOf, governorateOf, normalizeCertificateInfo,
} from "../../Helpers/teamCertificate.mjs";
import {
    ActionLog, Club, DocumentSignature, RequestFlow, RequestFlowEvent, RequestPayment, SignatureAsset, Team, TeamCertificate,
} from "../../Models/index.mjs";
import { certificateSignerState, loadSignatureCaller, prepareCertificateSign, recordCertificateSign } from "./Signature.mjs";

const fail = (message, code, extra) => new ApolloError(message, code, extra);

const SUPER_ADMIN = "1";
const CLUB = "2";
const TEAM = "3";

/** من يسأل: دوره، وناديه، وفريقه إن كان حساب فريق — مرةً في الطلب. */
const whoAsks = async (context) => {
    if (context.__certificateCaller) return context.__certificateCaller;
    if (!context?.isAuth || !context?.user) throw new AuthenticationError("سجّل الدخول أولاً");
    const role = String(context.user.role);
    const [clubId, teamId] = role === CLUB || role === TEAM
        ? await Promise.all([callerClubId(context), role === TEAM ? callerTeamId(context) : null])
        : [null, null];
    context.__certificateCaller = { role, clubId, teamId };
    return context.__certificateCaller;
};

/** «شهادة واحدة، شهادتان، ٣ شهادات، ١١ شهادة». */
export const certificatesCount = (n) => {
    if (n === 1) return "شهادة واحدة";
    if (n === 2) return "شهادتان";
    const tail = n % 100;
    return tail >= 3 && tail <= 10 ? `${n} شهادات` : `${n} شهادة`;
};

// ---- العرض -------------------------------------------------------------------

/**
 * الشهادة كما تُعرض وتُطبع: اللقطة الثابتة لما صدر، وبيانات اليوم لما ينتظر التوقيع
 * (معاينةٌ تتغيّر حتى يُوقَّع).
 */
const toView = (certificate, { club = null, team = null } = {}) => {
    const row = certificate.get ? certificate.get({ plain: true }) : certificate;
    const frozen = Boolean(row.issued_at);
    const clubName = frozen ? row.club_name : club?.name ?? null;
    const teamName = frozen ? row.team_name : team?.name ?? null;
    const decreeText = frozen ? row.decree_text : decreeTextOf(club);
    const clubNameEn = frozen ? row.club_name_en : (club?.name_en || null);
    return {
        __row: row,
        id: row.id,
        year: row.year,
        status: row.status,
        statusLabel: STATUS_LABELS[row.status] || row.status,
        serial: row.serial,
        source: row.source,
        fee_waived: Boolean(row.fee_waived),
        id_team: row.id_team,
        id_club: row.id_club,
        title: certificateTitle(teamName),
        body: certificateBody({ decreeText, clubName, year: row.year }),
        clubName,
        clubNameEn,
        clubLogo: frozen ? row.club_logo : club?.logo ?? null,
        teamName,
        decreeText,
        directorateAr: frozen ? row.directorate_ar : (club ? directorateArOf(club) : null),
        directorateEn: frozen ? row.directorate_en : (clubNameEn ? directorateEnOf(club) : null),
        signerName: row.signer_name,
        signerTitle: row.signer_title,
        issuedOn: row.issued_on ? String(row.issued_on).slice(0, 10) : null,
        issuedAt: row.issued_at,
        cancelledAt: row.cancelled_at,
        cancelReason: row.cancel_reason,
        createdAt: row.createdAt,
    };
};

/** يعرض قائمة شهادات: نادٍ واحد وفرقه يُقرآن مرة. */
const viewsOf = async (rows) => {
    const clubIds = [...new Set(rows.filter((row) => !row.issued_at).map((row) => row.id_club))];
    const teamIds = [...new Set(rows.filter((row) => !row.issued_at).map((row) => row.id_team))];
    const [clubs, teams] = await Promise.all([
        clubIds.length ? Club.findAll({ where: { id: clubIds } }) : [],
        teamIds.length ? Team.findAll({ where: { id: teamIds }, paranoid: false }) : [],
    ]);
    return rows.map((row) => toView(row, {
        club: clubs.find((club) => String(club.id) === String(row.id_club)),
        team: teams.find((team) => String(team.id) === String(row.id_team)),
    }));
};

/** توقيع الشهادة، مرةً لكل شهادة في الطلب. */
const signatureOf = (view, context) => {
    const cache = (context.__certificateSignatures ||= new Map());
    if (!cache.has(view.id)) {
        cache.set(view.id, view.__row?.issued_at
            ? DocumentSignature.findOne({ where: { doc_type: DOC_TYPE, doc_id: view.id } })
            : Promise.resolve(null));
    }
    return cache.get(view.id);
};

const validSignature = async (view, context) => {
    const signature = await signatureOf(view, context);
    return signature && signature.content_hash === certificateHash(view.__row) ? signature : null;
};

/** صورةٌ من الخزنة للفريق وناديه وحدهما — ولشهادةٍ لم تُلغَ وتوقيعها على نصّها. */
const assetOf = async (field, view, context) => {
    if (!view?.__row || view.status === CERTIFICATE_CANCELLED) return null;
    const who = await whoAsks(context);
    if (!canReadCertificate(view.__row, who)) return null;
    const signature = await validSignature(view, context);
    const id = signature?.[field];
    return id ? SignatureAsset.findByPk(id, { paranoid: false }) : null;
};

const imageOf = (field) => async (view, args, context) => {
    const asset = await assetOf(field, view, context);
    return asset ? assetDataUrl(asset.file) : null;
};

// ---- ما يستحق شهادةً ولا شهادة له -------------------------------------------------

/**
 * لكل فريقٍ من فرق النادي (أو فريقٍ بعينه): السنوات التي يستحق فيها شهادة — إيصال انتسابٍ
 * معتمد سنته تلك، أو انتسابٌ معتمد على المسار سنته تلك — ولا شهادة حيّة له فيها.
 */
const candidatesOf = async (idClub, { idTeam = null, minYear = null } = {}) => {
    const scope = { id_club: idClub, ...(idTeam ? { id_team: idTeam } : {}) };
    const [claims, flows, live, teams] = await Promise.all([
        RequestPayment.findAll({ where: { ...scope, fee_type: "team_registration", status: "accepted" } }),
        RequestFlow.findAll({
            where: {
                id_club: idClub, request_type: "team_registration", entity_type: "team", stage: "approved",
                ...(idTeam ? { entity_id: idTeam } : {}),
            },
        }),
        TeamCertificate.findAll({ where: { ...scope, status: LIVE_STATUSES }, attributes: ["id_team", "year", "status"] }),
        Team.findAll({ where: { id_club: idClub, ...(idTeam ? { id: idTeam } : {}) }, attributes: ["id", "name"] }),
    ]);
    // سنة الطريق: سنة مطالبته، وإلا قاعدة نافذة المطالبة يوم الاعتماد النهائي.
    const [approvals, payments] = await Promise.all([
        flows.length ? RequestFlowEvent.findAll({ where: { id_flow: flows.map((flow) => flow.id), stage: "approved" } }) : [],
        flows.some((flow) => flow.id_payment)
            ? RequestPayment.findAll({ where: { id: flows.map((flow) => flow.id_payment).filter(Boolean) }, paranoid: false })
            : [],
    ]);
    const roadFlows = flows.map((flow) => {
        const approvedAt = approvals.find((event) => String(event.id_flow) === String(flow.id))?.createdAt || flow.updatedAt;
        const payment = payments.find((row) => String(row.id) === String(flow.id_payment)) || null;
        return {
            id: flow.id, id_team: flow.entity_id || flow.id_team, fee_waived: flow.fee_waived, id_payment: flow.id_payment,
            year: roadCertificateYear(payment, approvedAt || new Date()),
        };
    });
    const names = new Map(teams.map((team) => [String(team.id), team.name]));
    return certificateCandidates({ claims, flows: roadFlows, live, minYear })
        // فريقٌ حُذف أو انتقل إلى نادٍ آخر لا يُصدر له هذا النادي شهادة.
        .filter((entry) => names.has(entry.id_team))
        .map((entry) => ({ ...entry, teamName: names.get(entry.id_team) }));
};

// ---- بيانات النادي -----------------------------------------------------------------

const infoOf = (club, canEdit) => ({
    id_club: club.id,
    club_name: club.name,
    decree_number: club.decree_number ?? null,
    decree_year: club.decree_year ?? null,
    name_en: club.name_en ?? null,
    directorate_ar: club.directorate_ar ?? null,
    default_directorate: defaultDirectorateAr(club),
    directorate_en: directorateEnOf(club),
    governorate: governorateOf(club),
    problem: certificateDataProblem(club),
    canEdit: Boolean(canEdit),
});

/** النادي الذي تُقرأ بياناته أو تُحفظ، ومن يعدّلها: السوبر أدمن لأي نادٍ، ومدير التوقيع لناديه. */
const infoTarget = async (context, idClub) => {
    const who = await whoAsks(context);
    if (who.role === SUPER_ADMIN) {
        if (!idClub) throw fail("اختر النادي", "CLUB_REQUIRED");
        return { idClub, canEdit: true };
    }
    if (who.role !== CLUB || !who.clubId) throw fail("بيانات الشهادة للنادي وإدارة المنصة", "FORBIDDEN_CERTIFICATE_INFO");
    if (idClub && String(idClub) !== String(who.clubId)) throw fail("هذا النادي ليس ناديك", "FORBIDDEN_CERTIFICATE_INFO");
    const caller = await loadSignatureCaller(context);
    return { idClub: who.clubId, canEdit: Boolean(caller.canManage) };
};

const rethrow = (where) => (error) => {
    if (error instanceof ApolloError || error instanceof AuthenticationError) throw error;
    logger.error(`TeamCertificate.${where}: ${error?.message || error}`);
    throw fail("تعذّر إتمام العملية", "CERTIFICATE_ERROR");
};

// ---- المحلِّلات --------------------------------------------------------------

export const resolvers = {
    Query: {
        teamCertificates: async (obj, { status, idTeam }, context) => {
            try {
                const who = await whoAsks(context);
                const where = {};
                if (who.role === TEAM && who.teamId) {
                    // الفريق يرى ما صدر له: الصادرة، والملغاة بعد صدورها.
                    where.id_team = who.teamId;
                    where.status = [CERTIFICATE_ISSUED, CERTIFICATE_CANCELLED];
                } else if (who.role === CLUB && who.clubId) {
                    where.id_club = who.clubId;
                    if (idTeam) where.id_team = idTeam;
                    if (status) where.status = status;
                } else {
                    return [];
                }
                const rows = await TeamCertificate.findAll({ where, order: [["year", "DESC"], ["createdAt", "DESC"]] });
                const visible = rows.filter((row) => canReadCertificate(row, who));
                return viewsOf(status && who.role === TEAM ? visible.filter((row) => row.status === status) : visible);
            } catch (error) {
                return rethrow("teamCertificates")(error);
            }
        },

        teamCertificate: async (obj, { id }, context) => {
            try {
                const who = await whoAsks(context);
                const row = await TeamCertificate.findByPk(id);
                if (!row || !canReadCertificate(row, who)) throw fail("الشهادة غير موجودة", "CERTIFICATE_NOT_FOUND");
                return (await viewsOf([row]))[0];
            } catch (error) {
                return rethrow("teamCertificate")(error);
            }
        },

        // فرقٌ تستحق شهادة انتساب ولا شهادة حيّة لها — للنادي وحده، ومن هذه السنة فصاعداً.
        certificateCandidates: async (obj, { idTeam }, context) => {
            try {
                const who = await whoAsks(context);
                if (who.role !== CLUB || !who.clubId) return [];
                return await candidatesOf(who.clubId, { idTeam: idTeam || null, minYear: muscatYear() });
            } catch (error) {
                return rethrow("certificateCandidates")(error);
            }
        },

        certificateSigning: async (obj, args, context) => {
            try {
                const who = await whoAsks(context);
                const state = await certificateSignerState(context);
                const club = who.role === CLUB && who.clubId ? await Club.findByPk(who.clubId) : null;
                const dataProblem = club ? certificateDataProblem(club) : null;
                return { ...state, canSign: state.canSign && !dataProblem, dataProblem };
            } catch (error) {
                return rethrow("certificateSigning")(error);
            }
        },

        clubCertificateInfo: async (obj, { idClub }, context) => {
            try {
                const target = await infoTarget(context, idClub);
                const club = await Club.findByPk(target.idClub);
                if (!club) throw fail("النادي غير موجود", "CLUB_NOT_FOUND");
                return infoOf(club, target.canEdit);
            } catch (error) {
                return rethrow("clubCertificateInfo")(error);
            }
        },
    },

    Mutation: {
        saveClubCertificateInfo: async (obj, { idClub, content }, context) => {
            try {
                const target = await infoTarget(context, idClub);
                if (!target.canEdit) {
                    throw fail("بيانات الشهادة يحفظها مدير حساب النادي — من «إعدادات التوقيع والختم»", "FORBIDDEN_CERTIFICATE_INFO");
                }
                const club = await Club.findByPk(target.idClub);
                if (!club) throw fail("النادي غير موجود", "CLUB_NOT_FOUND");
                const result = normalizeCertificateInfo(content || {});
                if (!result.ok) throw fail(result.message, "CERTIFICATE_INFO_INVALID");
                await club.update(result.values);
                try {
                    await ActionLog.create({
                        success: true,
                        id_user: context?.user?.id || null,
                        level: String(context?.user?.role || "4"),
                        action_name: "saveClubCertificateInfo",
                        action_type: "Update",
                        entity_type: "Club",
                        entity_id: club.id,
                        id_club: club.id,
                        action_variables: [decreeTextOf(club), club.name_en].filter(Boolean).join(" — ").slice(0, 255) || null,
                    });
                } catch (error) {
                    logger.error(`TeamCertificate.saveClubCertificateInfo log: ${error?.message || error}`);
                }
                return infoOf(club, true);
            } catch (error) {
                return rethrow("saveClubCertificateInfo")(error);
            }
        },

        signTeamCertificates: async (obj, { ids, pin }, context) => {
            try {
                const who = await whoAsks(context);
                if (who.role !== CLUB || !who.clubId) throw fail("شهادات الانتساب يوقّعها النادي", "CERTIFICATE_CLUB_ONLY");
                const wanted = [...new Set((ids || []).map((id) => String(id ?? "").trim()).filter(Boolean))];
                if (!wanted.length) throw fail("اختر الشهادات التي توقّعها", "CERTIFICATES_REQUIRED");
                if (wanted.length > 200) throw fail("وقّع مئتي شهادة على الأكثر في المرة الواحدة", "CERTIFICATES_TOO_MANY");

                const rows = await TeamCertificate.findAll({ where: { id: wanted } });
                if (rows.length !== wanted.length || rows.some((row) => String(row.id_club) !== String(who.clubId))) {
                    throw fail("بين المختار شهادةٌ لا تخصّ ناديك", "CERTIFICATE_FORBIDDEN");
                }
                if (!rows.some((row) => row.status === CERTIFICATE_PENDING)) {
                    throw fail("لا شهادة بانتظار التوقيع بين المختار", "NOTHING_TO_SIGN");
                }
                // بيانات الإشهار قبل الرمز: لا تُهدر محاولةٌ على شهادةٍ لن تُوقَّع.
                const problem = certificateDataProblem(await Club.findByPk(who.clubId));
                if (problem) throw fail(problem, DATA_MISSING_CODE);

                const signer = await prepareCertificateSign(context, { pin });
                const issued = await DB.transaction(async (transaction) => {
                    const done = await issueCertificates({ signer, ids: wanted, id_club: who.clubId }, transaction);
                    if (done.length) await recordCertificateSign(context, signer, done, transaction);
                    return done;
                });
                if (!issued.length) throw fail("وُقّعت الشهادات المختارة أو أُلغيت قبل قليل — حدّث الصفحة", "NOTHING_TO_SIGN");
                await announceIssued(context, issued);

                const skipped = wanted.length - issued.length;
                const head = issued.length === 1
                    ? `صدرت الشهادة ${issued[0].serial} — وأُبلغ الفريق`
                    : `صدرت ${certificatesCount(issued.length)} — وأُبلغت فرقها`;
                return {
                    signed: issued.length,
                    skipped,
                    message: skipped ? `${head}، وتُخطّيت ${certificatesCount(skipped)} لم تعد بانتظار التوقيع` : head,
                    certificates: await viewsOf(issued),
                };
            } catch (error) {
                return rethrow("signTeamCertificates")(error);
            }
        },

        // «إصدار شهادة» لفريقٍ وسنة: فريقٌ اعتُمد إيصاله قبل وجود الشهادات، أو أُلغيت شهادته
        // الخاطئة. بشرط ما يستحقها لتلك السنة، وألّا تكون له شهادةٌ حيّة فيها — والقفل نفسه.
        issueTeamCertificate: async (obj, { idTeam, year }, context) => {
            try {
                const who = await whoAsks(context);
                const team = await Team.findByPk(idTeam, { attributes: ["id", "id_club", "name"] });
                const owning = who.role === CLUB && team && String(team.id_club) === String(who.clubId);
                if (!owning && who.role !== SUPER_ADMIN) {
                    throw fail("إصدار الشهادة من صلاحية نادي الفريق", "CERTIFICATE_FORBIDDEN");
                }
                if (!team) throw fail("الفريق غير موجود", "TEAM_NOT_FOUND");
                const wanted = normalizeClaimYear(year);
                if (!wanted) throw fail("سنة الانتساب غير صحيحة", "YEAR_INVALID");

                const live = await TeamCertificate.findOne({ where: { id_team: team.id, year: wanted, status: LIVE_STATUSES } });
                if (live) {
                    throw fail(`لـ${team.name || "هذا الفريق"} شهادة انتساب لعام ${wanted} ${STATUS_LABELS[live.status]} — ألغِها أولاً إن كانت خطأً`, "CERTIFICATE_EXISTS");
                }
                const entry = (await candidatesOf(team.id_club, { idTeam: team.id })).find((row) => row.year === wanted);
                if (!entry) {
                    throw fail(`لا إيصال انتسابٍ معتمد ولا انتساب معتمد على المسار لـ${team.name || "هذا الفريق"} لعام ${wanted}`, "CERTIFICATE_NOT_ELIGIBLE");
                }

                const made = await createPendingCertificate({
                    id_club: team.id_club, id_team: team.id, year: wanted, source: entry.source,
                    id_payment: entry.id_payment, id_flow: entry.id_flow, fee_waived: entry.fee_waived,
                    id_user: context?.user?.id || null,
                });
                if (!made.created) throw fail(`لهذا الفريق شهادة انتساب لعام ${wanted} أُنشئت للتوّ`, "CERTIFICATE_EXISTS");
                await logCertificateAction(context, made.certificate, { action_name: "issueTeamCertificate", action_type: "Create" });
                return (await viewsOf([made.certificate]))[0];
            } catch (error) {
                return rethrow("issueTeamCertificate")(error);
            }
        },

        cancelTeamCertificate: async (obj, { id, reason }, context) => {
            try {
                const who = await whoAsks(context);
                const why = String(reason ?? "").trim().slice(0, 255);
                // يُقرأ الصف ويُلغى تحت قفله: توقيعٌ يجري في اللحظة نفسها ينتظر، فيُبلَّغ الفريق
                // بحسب ما كانت عليه الشهادة فعلاً ساعة إلغائها.
                const { row, wasIssued } = await DB.transaction(async (transaction) => {
                    const locked = await TeamCertificate.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
                    const owning = who.role === CLUB && locked && String(locked.id_club) === String(who.clubId);
                    if (locked && !owning && who.role !== SUPER_ADMIN) {
                        throw fail("إلغاء الشهادة من صلاحية النادي صاحبها", "CERTIFICATE_FORBIDDEN");
                    }
                    const problem = cancelProblem(locked, reason);
                    if (problem) throw fail(problem.message, problem.code);
                    const issued = locked.status === CERTIFICATE_ISSUED;
                    await locked.update({
                        status: CERTIFICATE_CANCELLED,
                        cancelled_at: new Date(),
                        cancel_reason: why,
                        id_cancelled_by: context?.user?.id || null,
                    }, { transaction });
                    return { row: locked, wasIssued: issued };
                });

                // الفريق لم يرَ شهادةً لم تُوقَّع، فلا يُبلَّغ بإلغائها.
                if (wasIssued) void CreateDirectNotification({ id_team: row.id_team, body: cancelledNotice(row.year, why) });
                await logCertificateAction(context, row, { action_name: "cancelTeamCertificate", note: why });
                return (await viewsOf([row]))[0];
            } catch (error) {
                return rethrow("cancelTeamCertificate")(error);
            }
        },
    },

    TeamCertificate: {
        signatureValid: async (view, args, context) => Boolean(await validSignature(view, context)),
        withStamp: async (view, args, context) => Boolean((await validSignature(view, context))?.with_stamp),
        signatureImage: imageOf("id_signature_asset"),
        stampImage: imageOf("id_stamp_asset"),
        // صورة التوقيع التي وُقّعت بها فيها الاسم والصفة: لا يُكتبان تحتها (2026-12-31).
        signerInImage: async (view, args, context) => {
            const asset = await assetOf("id_signature_asset", view, context);
            return Boolean(asset?.kind === "signature" && asset.name_in_image);
        },
    },
};
