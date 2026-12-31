// الاستمارات الإلكترونية الموقّعة (العميل، 2026-12-20): القراءة والتوقيع.
//
// القرارات في Helpers/eForms.mjs، والتوليد والإصدار في Helpers/eFormDocuments.mjs، والرمز
// والتخويل في Resolvers/Signature.mjs — طريق التوقيع نفسه الذي توقّع به شهادات الانتساب.
//
// لا يرى الاستمارة إلا أطراف طلبها: فريقاه وناديا انتقاله، والسوبر أدمن. والحرّاس قبل
// try: الـ catch يلفّ الخطأ فيُسقط رمزه.

import { ApolloError } from "apollo-server-express";
import sequelize from "sequelize";

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { Club, DocumentSignature, EForm, RequestFlow, SignatureAsset, Team } from "../../Models/index.mjs";
import { actingClubId, callerRole, forbid, SUPER_ADMIN } from "../../Helpers/accessScope.mjs";
import { callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import {
    ACTIVE, DOC_TYPE, FORM_LABELS, formHash, mayReadForm, mayTouchFlow, opensLabel, parseSnapshot, signatureOf, signProblem,
    slotFor, slotOpen, slotsOf, statusOf,
} from "../../Helpers/eForms.mjs";
import { flowParties, syncFlowForms } from "../../Helpers/eFormDocuments.mjs";
import { requestTypeLabel, stageLabel } from "../../Helpers/requestFlow.mjs";
import { assetDataUrl } from "../../Helpers/signatureVault.mjs";
import { nameInImageOf } from "../../Helpers/signatureNameInImage.mjs";
import { documentSignerState, prepareDocumentSign, recordDocumentSign } from "./Signature.mjs";

const { Op } = sequelize;

const callerOf = async (context) => {
    if (!context.__eFormCaller) {
        context.__eFormCaller = (async () => {
            const [idClub, idTeam] = await Promise.all([actingClubId(context), callerTeamId(context)]);
            return { role: callerRole(context), idClub, idTeam };
        })();
    }
    return context.__eFormCaller;
};

/** حال المستدعي موقّعاً — مرةً في الطلب: نطاقه، وتخويله، ورمزه، وصورته. */
const signerStateOf = (context) => {
    if (!context.__eFormSigner) context.__eFormSigner = documentSignerState(context).catch(() => null);
    return context.__eFormSigner;
};

const namesOf = async (Model, ids) => {
    const list = [...new Set(ids.filter(Boolean).map(String))];
    if (!list.length) return new Map();
    const rows = await Model.findAll({ where: { id: list }, attributes: ["id", "name"], paranoid: false });
    return new Map(rows.map((row) => [String(row.id), row.name]));
};

const personName = (person) => [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
    .map((part) => String(part || "").trim()).filter(Boolean).join(" ") || null;

/**
 * الاستمارات كما تُعرض: حالها وخاناتها ومن وقّع، وهل يوقّع المستدعي الآن.
 * flows وsignatures تُجلب للقائمة كلها مرةً واحدة.
 */
const viewsOf = async (forms, context) => {
    if (!forms.length) return [];
    const ids = forms.map((form) => form.id);
    const [flows, signatures, signer] = await Promise.all([
        RequestFlow.findAll({ where: { id: [...new Set(forms.map((form) => form.id_flow))] } }),
        DocumentSignature.findAll({ where: { doc_type: DOC_TYPE, doc_id: ids } }),
        signerStateOf(context),
    ]);
    const flowOf = new Map(flows.map((flow) => [String(flow.id), flow]));
    const [teams, clubs] = await Promise.all([
        namesOf(Team, forms.flatMap((form) => [form.id_team_from, form.id_team_to])),
        namesOf(Club, forms.flatMap((form) => [form.id_club_from, form.id_club])),
    ]);

    return forms.map((form) => {
        const flow = flowOf.get(String(form.id_flow)) || null;
        const stage = flow?.stage || null;
        const mine = signatures.filter((row) => String(row.doc_id) === String(form.id));
        const hash = formHash(form);
        const slots = slotsOf(form).map((slot) => {
            const signature = signatureOf(slot, mine);
            return {
                key: slot.key,
                label: slot.label,
                kind: slot.kind,
                party: (slot.kind === "team" ? teams : clubs).get(String(slot.id)) || null,
                open: slotOpen(slot, stage),
                opensLabel: opensLabel(slot.opens),
                signed: Boolean(signature),
                signerName: signature?.signer_name || null,
                signerTitle: signature?.signer_title || null,
                signedAt: signature?.signed_at || null,
                withStamp: Boolean(signature?.with_stamp),
                valid: signature ? signature.content_hash === hash : null,
                _signature: signature?.id_signature_asset || null,
                _stamp: signature?.with_stamp ? signature.id_stamp_asset : null,
            };
        });
        const mySlot = slotFor(slotsOf(form), signer?.scope || null);
        const problem = signProblem({ form, stage, slot: mySlot, signatures: mine });
        const status = statusOf({ form, stage, signatures: mine });
        const snapshot = parseSnapshot(form.snapshot);
        return {
            id: form.id,
            id_flow: form.id_flow,
            form_type: form.form_type,
            form_label: FORM_LABELS[form.form_type] || "استمارة",
            template: form.template,
            serial: form.serial,
            version: form.version,
            status: form.status,
            statusCode: status.code,
            statusLabel: status.label,
            request_type: flow?.request_type || null,
            request_label: requestTypeLabel(flow?.request_type),
            stage,
            stage_label: stageLabel(stage),
            subject: personName(snapshot?.player?.person),
            snapshot: form.snapshot,
            slots,
            canSign: !problem && Boolean(signer?.canSign),
            signBlocker: mySlot ? problem?.message || signer?.blocker || null : null,
            mySlot: mySlot?.key || null,
            createdAt: form.createdAt,
            frozen_at: form.frozen_at,
        };
    });
};

const newestFirst = (rows) => [...rows].sort((a, b) =>
    new Date(b.createdAt || 0) - new Date(a.createdAt || 0) || (Number(b.version) || 0) - (Number(a.version) || 0));

const readable = async (form, context) => mayReadForm(form, await callerOf(context));

// السجل يحمل نوع الخطأ ورمزه وحدهما: رسالة القاعدة قد تحمل قطعةً من اللقطة (رقماً مدنياً).
const unexpected = (where, error) => {
    if (error instanceof ApolloError) return error;
    logger.error(`EForm.${where}: ${error?.name || "Error"}${error?.parent?.code ? ` (${error.parent.code})` : ""}`);
    return new ApolloError("تعذّر إتمام العملية — حاول مرة أخرى", "EFORM_ERROR");
};

// نادي خيار «الاستمارة الإلكترونية بدل الورقة»: السوبر أدمن يسمّيه، والنادي وفرقه ناديهم
// (كمرفقات تسجيل العضو — Assembly.mjs: requirementsClubId).
const optionClubId = async (context, idClub) =>
    (callerRole(context) === SUPER_ADMIN ? idClub || null : callerClubId(context));

const imageOf = async (idAsset) => {
    if (!idAsset) return null;
    const asset = await SignatureAsset.findByPk(idAsset, { paranoid: false });
    return asset ? assetDataUrl(asset.file) : null;
};

export const resolvers = {
    Query: {
        requestEForms: async (obj, { id_flow }, context) => {
            const flow = await RequestFlow.findByPk(id_flow);
            if (!flow) return [];
            // طرفٌ في الطلب أولاً: من يعرف معرّف طلبٍ ليس له لا يولّد له استمارةً ولا يرسل إشعاراً.
            const caller = await callerOf(context);
            const existing = await EForm.findAll({ where: { id_flow: flow.id } });
            if (!mayTouchFlow(await flowParties(flow), caller) && !existing.some((form) => mayReadForm(form, caller))) return [];
            try {
                await syncFlowForms(flow);
                const forms = await EForm.findAll({ where: { id_flow: flow.id } });
                const mine = [];
                for (const form of forms) if (await readable(form, context)) mine.push(form);
                return newestFirst(await viewsOf(mine, context));
            } catch (error) {
                throw unexpected("requestEForms", error);
            }
        },

        myEForms: async (obj, { awaiting = false }, context) => {
            const { role, idClub, idTeam } = await callerOf(context);
            let where;
            if (idTeam) where = { [Op.or]: [{ id_team_from: idTeam }, { id_team_to: idTeam }] };
            else if (idClub) where = { [Op.or]: [{ id_club: idClub }, { id_club_from: idClub }] };
            else if (role === SUPER_ADMIN) where = {};
            else forbid("الاستمارات لحسابات الأندية والفرق");
            try {
                const forms = await EForm.findAll({ where: { ...where, status: ACTIVE } });
                const views = await viewsOf(forms, context);
                return newestFirst(awaiting
                    ? views.filter((view) => view.mySlot && !view.slots.find((slot) => slot.key === view.mySlot)?.signed
                        && view.slots.find((slot) => slot.key === view.mySlot)?.open && !["closed", "returned"].includes(view.statusCode))
                    : views);
            } catch (error) {
                throw unexpected("myEForms", error);
            }
        },

        memberEFormAccepted: async (obj, { idClub }, context) => {
            const id = await optionClubId(context, idClub);
            if (!id) return false;
            try {
                const club = await Club.findByPk(id, { attributes: ["id", "member_eform"] });
                return Boolean(club?.member_eform);
            } catch (error) {
                throw unexpected("memberEFormAccepted", error);
            }
        },

        eForm: async (obj, { id }, context) => {
            const found = await EForm.findByPk(id);
            if (!found || !(await readable(found, context))) forbid("الاستمارة غير موجودة أو ليست لجهتك", "NOT_FOUND");
            try {
                // على حالها الآن: من يفتح نسخةً تغيّرت بيانات طلبها يرى أنها أُلغيت.
                await syncFlowForms(await RequestFlow.findByPk(found.id_flow));
                const form = await EForm.findByPk(id);
                const [view] = await viewsOf([form], context);
                return view;
            } catch (error) {
                throw unexpected("eForm", error);
            }
        },
    },

    EFormSlot: {
        signatureImage: (slot) => imageOf(slot._signature),
        stampImage: (slot) => imageOf(slot._stamp),
        // صورة التوقيع فيها الاسم والصفة: لا يُكتبان تحتها (2026-12-31).
        signerInImage: (slot) => nameInImageOf(slot._signature),
    },

    Mutation: {
        // «يقبل الاستمارة الإلكترونية بدل الورقة» (المالك، 2026-12-29): أحد الأندية رفض طلباً لأن
        // توقيع رئيس الفريق كان صورةً لا بالقلم — فلا يُفرض الإلكتروني على من لا يريده: النادي يختار.
        setMemberEFormAccepted: async (obj, { accepted, idClub }, context) => {
            const role = callerRole(context);
            if (role !== SUPER_ADMIN && role !== "2") forbid("النادي وحده يختار ما يقبله من استمارة العضوية", "FORBIDDEN_ROLE");
            const id = await optionClubId(context, idClub);
            if (!id) forbid("لم يُعرف النادي", "CLUB_NOT_FOUND");
            try {
                const club = await Club.findByPk(id, { attributes: ["id", "member_eform"] });
                if (!club) throw new ApolloError("لم يُعرف النادي", "CLUB_NOT_FOUND");
                await club.update({ member_eform: Boolean(accepted) });
                return Boolean(club.member_eform);
            } catch (error) {
                throw unexpected("setMemberEFormAccepted", error);
            }
        },

        signEForm: async (obj, { id, pin }, context) => {
            let form = await EForm.findByPk(id);
            if (!form || !(await readable(form, context))) forbid("الاستمارة غير موجودة أو ليست لجهتك", "NOT_FOUND");
            const flow = await RequestFlow.findByPk(form.id_flow);
            const signaturesNow = () => DocumentSignature.findAll({ where: { doc_type: DOC_TYPE, doc_id: form.id } });

            // الخانة والمرحلة قبل الرمز: من لا خانة له لا يُسأل رمزه ولا تُعدّ عليه محاولة،
            // ولا يُكتب شيء.
            const state = await signerStateOf(context);
            const slot = slotFor(slotsOf(form), state?.scope || null);
            const problem = signProblem({ form, stage: flow?.stage, slot, signatures: await signaturesNow() });
            if (problem) throw new ApolloError(problem.message, problem.code);
            const signer = await prepareDocumentSign(context, { pin });

            // اللقطة على بيانات الطلب الآن قبل أن تُجمَّد بالتوقيع.
            // وللطلب أكثر من استمارة: نسخة النوع نفسه هي التي تُقارَن.
            const current = (await syncFlowForms(flow)).find((row) => row.form_type === form.form_type);
            if (current && String(current.id) !== String(form.id)) {
                throw new ApolloError("صدر إصدارٌ أحدث من هذه الاستمارة — حدّث الصفحة ووقّع الإصدار الجديد", "EFORM_CANCELLED");
            }
            form = await EForm.findByPk(id);
            try {
                await DB.transaction(async (transaction) => {
                    // المرحلة والنسخة تُقرآن ثانيةً هنا مقفولتين: طلبٌ أُعيد للفريق أو أُلغي بين الفحص
                    // الأول والتوقيع لا يُوقَّع — وانتقالٌ متزامن ينتظر حتى تنتهي المعاملة.
                    const stage = (await RequestFlow.findByPk(form.id_flow, { transaction, lock: transaction.LOCK.UPDATE }))?.stage;
                    const locked = await EForm.findByPk(form.id, { transaction, lock: transaction.LOCK.UPDATE });
                    const signatures = await DocumentSignature.findAll({ where: { doc_type: DOC_TYPE, doc_id: form.id }, transaction });
                    const again = signProblem({ form: locked, stage, slot, signatures });
                    if (again) throw new ApolloError(again.message, again.code);
                    const now = new Date();
                    if (!locked.frozen_at) await locked.update({ frozen_at: now }, { transaction });
                    await DocumentSignature.create({
                        doc_type: DOC_TYPE,
                        doc_id: locked.id,
                        id_user: signer.idUser,
                        signer_name: signer.name,
                        signer_title: signer.title,
                        id_signature_asset: signer.sigAsset.id,
                        id_stamp_asset: signer.withStamp ? signer.stampAsset.id : null,
                        with_stamp: Boolean(signer.withStamp),
                        content_hash: formHash(locked),
                        id_club: signer.scope?.id_club ?? null,
                        id_team: signer.scope?.kind === "team" ? signer.scope.id_team : null,
                        signed_at: now,
                    }, { transaction });
                    await recordDocumentSign(context, signer, { detail: `${locked.serial} (${locked.version}) — ${slot.label}` }, transaction);
                });
            } catch (error) {
                throw unexpected("signEForm", error);
            }
            const [view] = await viewsOf([await EForm.findByPk(form.id)], context);
            return view;
        },
    },
};
