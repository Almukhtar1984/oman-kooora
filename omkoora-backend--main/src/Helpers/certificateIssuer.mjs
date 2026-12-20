// شهادة انتساب الفريق — اليدان: الإنشاء والتوقيع والإبلاغ في قاعدة البيانات.
//
// القرارات في teamCertificate.mjs، والرمز والتخويل في Resolvers/Signature.mjs. هنا:
//   createPendingCertificate — «بانتظار التوقيع» عند اعتماد إيصال الانتساب أو الاعتماد
//                              النهائي على المسار. شهادةٌ حيّة واحدة لكل فريق في كل سنة:
//                              قفل صفّ الفريق في المعاملة يجعل إنشاءين متزامنين يمرّان
//                              واحداً بعد الآخر، فيرى الثاني ما أنشأه الأول.
//   issueCertificates        — التوقيع: رقمٌ تسلسلي، ولقطةٌ ثابتة، وسطرٌ في document_signatures.
//   announceIssued           — إشعار الفريق وسجل العمليات، بعد ثبوت المعاملة.

import { ApolloError } from "apollo-server-express";

import DB from "../Config/DBContact.mjs";
import logger from "../Config/logger.mjs";
import { ActionLog, Club, DocumentSignature, Team, TeamCertificate } from "../Models/index.mjs";
import { allocateSerial } from "./meetingCounter.mjs";
import { CreateDirectNotification } from "./Notification.mjs";
import {
    CERTIFICATE_ISSUED, CERTIFICATE_PENDING, DATA_MISSING_CODE, DOC_TYPE, LIVE_STATUSES,
    certificateDataProblem, certificateHash, certificateSerial, certificateSnapshot, issuedNotice,
} from "./teamCertificate.mjs";

const inTransaction = (transaction, work) => (transaction ? work(transaction) : DB.transaction(work));

/**
 * ينشئ شهادة «بانتظار التوقيع» — أو يعيد الحيّة القائمة لهذا الفريق في هذه السنة.
 *
 * @returns {Promise<{certificate: object, created: boolean}>}
 */
export const createPendingCertificate = async ({
    id_club, id_team, year, source, id_payment = null, id_flow = null, fee_waived = false, id_user = null,
}, { transaction = null } = {}) => inTransaction(transaction, async (t) => {
    await Team.findByPk(id_team, { attributes: ["id"], transaction: t, lock: t.LOCK.UPDATE, paranoid: false });
    const live = await TeamCertificate.findOne({
        where: { id_team, year, status: LIVE_STATUSES },
        transaction: t,
        lock: t.LOCK.UPDATE,
    });
    if (live) return { certificate: live, created: false };
    const certificate = await TeamCertificate.create({
        id_club, id_team, year, source, id_payment, id_flow,
        fee_waived: Boolean(fee_waived), id_created_by: id_user, status: CERTIFICATE_PENDING,
    }, { transaction: t });
    return { certificate, created: true };
});

/**
 * يوقّع الشهادات المنتظرة من بين `ids` — داخل معاملة التوقيع، بعد التحقق من الرمز.
 * ما وُقّع للتوّ من حسابٍ آخر يُتخطّى ولا يُوقَّع مرتين.
 *
 * @param {object} signer  من prepareCertificateSign: idUser, name, title, sigAsset, stampAsset, withStamp, scope
 * @returns {Promise<object[]>} الشهادات التي صدرت الآن.
 */
export const issueCertificates = async ({ signer, ids, id_club, now = new Date() }, transaction) => {
    const club = await Club.findByPk(id_club, { transaction });
    const problem = certificateDataProblem(club);
    if (problem) throw new ApolloError(problem, DATA_MISSING_CODE);

    // الأقفال بترتيبٍ واحد: توقيعان جماعيان متداخلان ينتظر أحدهما الآخر ولا يتعانقان.
    const ordered = [...new Set(ids.map(String))].sort();
    const issued = [];
    for (const id of ordered) {
        const certificate = await TeamCertificate.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
        if (!certificate || String(certificate.id_club) !== String(id_club)) {
            throw new ApolloError("بين المختار شهادةٌ لا تخصّ ناديك", "CERTIFICATE_FORBIDDEN");
        }
        if (certificate.status !== CERTIFICATE_PENDING) continue;

        const team = await Team.findByPk(certificate.id_team, { transaction, paranoid: false });
        const number = await allocateSerial(DB, { kind: "certificate", scopeKey: String(id_club), year: certificate.year }, transaction);
        const snapshot = certificateSnapshot({ club, team, signerName: signer.name, signerTitle: signer.title, now });
        await certificate.update({
            ...snapshot,
            status: CERTIFICATE_ISSUED,
            serial: certificateSerial(certificate.year, number),
        }, { transaction });

        await DocumentSignature.create({
            doc_type: DOC_TYPE,
            doc_id: certificate.id,
            id_user: signer.idUser,
            signer_name: certificate.signer_name,
            signer_title: certificate.signer_title,
            id_signature_asset: signer.sigAsset.id,
            id_stamp_asset: signer.withStamp ? signer.stampAsset.id : null,
            with_stamp: Boolean(signer.withStamp),
            content_hash: certificateHash(certificate),
            id_club: signer.scope?.id_club ?? id_club,
            id_team: signer.scope?.id_team ?? null,
            signed_at: now,
        }, { transaction });
        issued.push(certificate);
    }
    return issued;
};

/** سطرٌ في سجل العمليات — وفشله لا يُفشل العملية نفسها. */
export const logCertificateAction = async (context, certificate, { action_name, action_type = "Update", note = null }) => {
    try {
        await ActionLog.create({
            success: true,
            id_user: context?.user?.id || null,
            level: String(context?.user?.role || "4"),
            action_name,
            action_type,
            entity_type: "TeamCertificate",
            entity_id: certificate.id,
            id_team: certificate.id_team,
            id_club: certificate.id_club,
            action_variables: [certificate.serial, certificate.team_name, String(certificate.year), note]
                .filter(Boolean).join(" — ").slice(0, 255),
        });
    } catch (error) {
        logger.error(`certificateIssuer action log: ${error?.message || error}`);
    }
};

/** الفريق يُبلَّغ بشهادته، ويُكتب سطرٌ في سجل العمليات — بعد ثبوت المعاملة. */
export const announceIssued = async (context, certificates) => {
    for (const certificate of certificates) {
        void CreateDirectNotification({ id_team: certificate.id_team, body: issuedNotice(certificate.year) });
        await logCertificateAction(context, certificate, { action_name: "signTeamCertificates" });
    }
};
