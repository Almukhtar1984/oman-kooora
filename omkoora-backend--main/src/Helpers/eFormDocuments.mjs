// الاستمارات الإلكترونية الموقّعة — اليدان: التوليد من الطلب، والتحديث، والإصدار الجديد، والإشعار.
//
// القرارات في eForms.mjs. ومسار الطلب يستدعي syncFlowForms عند فتح الطلب وبعد كل انتقال
// (requestFlowRunner.mjs) — أفضل جهد: تعثّر الاستمارة لا يُسقط طلباً ولا يوقفه.
//
//   - تُولَّد حين يُقدَّم الطلب، مرقّمةً (EF-السنة-الرقم لكل نادٍ معتمِد في كل سنة). وطلبٌ كان
//     مفتوحاً قبل الاستمارات تُولَّد له عند أول انتقالٍ له (أو أول قراءة)، بخانات ما مضى من
//     مراحله مفتوحة. والمنتهي لا يُولَّد له شيء.
//   - قبل أول توقيع تتبع لقطتها بيانات الطلب. وبعده: إن تغيّر ما يظهر فيها (eForms.mjs:
//     requestChange — الشخص والمدة والسبب، أو طرفٌ تبدّل) أُلغيت الموقَّعة بسببها، وصدر إصدارٌ
//     جديد بالرقم نفسه بانتظار التوقيع، وأُشعر من وقّع. وطرفٌ كان فارغاً فسُمّي يُضاف ولا يُسقط
//     توقيعاً. وما ليس من الطلب (مرفق، اسم فريقٍ أو شعاره في ملفه) لا يمسّها.
//   - أُعيد الطلب للتعديل: الموقَّعة تُلغى ويصدر غيرها حين يُعاد إرساله؛ وغير الموقَّعة تبقى.
//   - أُلغي الطلب أو رُفض نهائياً: الاستمارة تُلغى. وإعادة فتحه تصدر إصداراً جديداً.
//   - بعد الاعتماد النهائي تثبت: ما يتغيّر بعده في بيانات الشخص لا يمسّ مستنداً اعتُمد.
//     ولحظة الاعتماد نفسها (moved) تُقارَن مرةً أخيرة: لا يوقّع النادي غير ما اعتمده.
//   - حين تُفتح خانة جهةٍ فيها مفوَّضٌ بالتوقيع تُشعَر بها مرةً واحدة.
//
// والرقم المدني في اللقطة: لا يُكتب في سجلٍّ ولا إشعارٍ ولا رسالة خطأ.

import DB from "../Config/DBContact.mjs";
import logger from "../Config/logger.mjs";
import {
    Assembly, Club, DocumentSignature, EForm, PlayerRelease, Players, Person, RequestFlow, SignatureGrant, Team,
    TechnicalApparatus, Transfer,
} from "../Models/index.mjs";
import { allocateSerial } from "./meetingCounter.mjs";
import { CreateDirectNotification } from "./Notification.mjs";
import { muscatDate, muscatYear } from "./omanTime.mjs";
import { APPROVED, isDone } from "./requestFlow.mjs";
import {
    ACTIVE, CANCEL_REASONS, CANCELLED_FORM, DOC_TYPE, PARTY_COLUMNS, TEMPLATE, awaitingNotice, canonical, closedReason, eFormSerial,
    formTypeFor, isClosed, isReturned, parseNotified, parseSnapshot, reissuedNotice, requestChange, signatureOf, slotOpen,
    slotsOf,
} from "./eForms.mjs";

/** سطر السجل: نوع الخطأ ورمزه وحدهما — رسالة القاعدة قد تحمل قطعةً من اللقطة (رقماً مدنياً). */
const logFailure = (where, error) =>
    logger.error(`eFormDocuments.${where}: ${error?.name || "Error"}${error?.parent?.code ? ` (${error.parent.code})` : ""}`);

const PERSON_FIELDS = ["first_name", "second_name", "third_name", "tribe", "card_number", "phone", "date_birth"];
const personOf = (row) => (row ? Object.fromEntries(PERSON_FIELDS.map((key) => [key, row[key] ?? null])) : null);
const brief = (row) => (row ? { name: row.name ?? null, logo: row.logo ?? null } : null);
const dateOnly = (value) => (value ? String(value instanceof Date ? value.toISOString() : value).slice(0, 10) : null);
const nameOf = (person) => [person?.first_name, person?.second_name, person?.third_name, person?.tribe]
    .map((part) => String(part || "").trim()).filter(Boolean).join(" ") || null;

const subjectPerson = async ({ id_player, id_technical_apparatus }) => {
    const Model = id_player ? Players : id_technical_apparatus ? TechnicalApparatus : null;
    if (!Model) return null;
    const row = await Model.findByPk(id_player || id_technical_apparatus, { paranoid: false, attributes: ["id", "id_person"] });
    const person = row?.id_person ? await Person.findByPk(row.id_person, { paranoid: false }) : null;
    return person ? personOf(person) : null;
};

const byPk = (Model, id) => (id ? Model.findByPk(id, { paranoid: false }) : null);

/**
 * ما تحمله استمارة هذا الطلب الآن: نوعها وأطرافها ولقطة بياناتها — أو null حين لا استمارة له.
 * اللقطة بأسماء القالب (lib/helpers/eForms.ts: EFormData).
 */
export const liveFormData = async (flow, { now = new Date() } = {}) => {
    const date = muscatDate(flow.createdAt || now);
    if (flow.entity_type === "transfer") {
        const formType = formTypeFor(flow.request_type);
        const move = formType && await Transfer.findByPk(flow.entity_id, { paranoid: false });
        if (!move) return null;
        const [person, teamFrom, teamTo] = await Promise.all([
            subjectPerson(move), byPk(Team, move.id_team_from), byPk(Team, move.id_team_to || flow.id_team),
        ]);
        const idClubFrom = move.id_club_from || teamFrom?.id_club || null;
        const idClub = flow.id_club || move.id_club_to || teamTo?.id_club || null;
        const [clubFrom, club] = await Promise.all([byPk(Club, idClubFrom), byPk(Club, idClub)]);
        const cross = idClubFrom && idClub && String(idClubFrom) !== String(idClub);
        return {
            formType,
            subject: nameOf(person),
            parties: { id_team_from: teamFrom?.id || null, id_team_to: teamTo?.id || null, id_club_from: idClubFrom, id_club: idClub },
            snapshot: {
                player: { person, team: { name: teamFrom?.name ?? null } },
                club: brief(clubFrom || club),
                team: brief(teamFrom),
                toTeam: teamTo?.name ?? null,
                toClub: cross ? club?.name ?? null : null,
                startDate: dateOnly(move.date_start),
                endDate: formType === "loan" ? dateOnly(move.date_end) : null,
                date,
            },
        };
    }
    if (flow.entity_type === "player_release") {
        const release = await PlayerRelease.findByPk(flow.entity_id, { paranoid: false });
        if (!release) return null;
        const idTeam = release.id_team || flow.id_team;
        const [person, team] = await Promise.all([subjectPerson({ id_player: release.id_player }), byPk(Team, idTeam)]);
        const idClub = flow.id_club || release.id_club || team?.id_club || null;
        const club = await byPk(Club, idClub);
        return {
            formType: "resignation",
            subject: nameOf(person),
            parties: { id_team_from: team?.id || null, id_team_to: null, id_club_from: idClub, id_club: idClub },
            snapshot: {
                player: { person, team: { name: team?.name ?? null } },
                club: brief(club),
                team: brief(team),
                reason: release.reason ?? null,
                date,
            },
        };
    }
    if (flow.entity_type === "assembly") {
        const member = await Assembly.findByPk(flow.entity_id, { paranoid: false });
        const formType = member && formTypeFor(flow.request_type, { birth: member.date_birth, now });
        if (!formType) return null;
        const idTeam = flow.id_team || member.id_team;
        const team = await byPk(Team, idTeam);
        const idClub = flow.id_club || member.id_club || team?.id_club || null;
        const club = await byPk(Club, idClub);
        const person = personOf(member);
        return {
            formType,
            subject: nameOf(person),
            parties: { id_team_from: team?.id || null, id_team_to: null, id_club_from: idClub, id_club: idClub },
            snapshot: { player: { person, team: { name: team?.name ?? null } }, club: brief(club), team: brief(team), date },
        };
    }
    return null;
};

/** أطراف الطلب نفسه — فرقه وأنديته — قبل أن تكون له استمارة (eForms.mjs: mayTouchFlow). */
export const flowParties = async (flow) => {
    const teams = [flow?.id_team];
    const clubs = [flow?.id_club];
    if (flow?.entity_type === "transfer") {
        const move = await Transfer.findByPk(flow.entity_id, { paranoid: false });
        teams.push(move?.id_team_from, move?.id_team_to);
        clubs.push(move?.id_club_from, move?.id_club_to);
    }
    return { teams: teams.filter(Boolean), clubs: clubs.filter(Boolean) };
};

export const signaturesOf = (form) => DocumentSignature.findAll({ where: { doc_type: DOC_TYPE, doc_id: form.id } });

/** هل في جهة الخانة من يوقّع؟ — بلا مفوَّضٍ لا إشعار يُرسل بلا جدوى. */
const hasSigner = async (slot) => {
    const where = slot.kind === "team" ? { id_team: slot.id, can_sign: true } : { id_club: slot.id, id_team: null, can_sign: true };
    return Boolean(await SignatureGrant.findOne({ where, attributes: ["id"] }));
};

/**
 * يُشعر كل جهةٍ فُتحت خانتها ولم توقّع بعد — مرةً واحدة لكل خانة.
 *
 * الخانة تُحجز قبل الإرسال بتحديثٍ مشروط على notified كما قُرئ: مزامنتان معاً (انتقالٌ وفتحُ
 * درج) تقرآن القيمة نفسها، فتنجح واحدةٌ فقط في كتابتها — والأخرى تعيد القراءة فلا تجد جديداً.
 */
const notifyOpenSlots = async (form, flow, subject) => {
    if (form.status !== ACTIVE) return;
    const signatures = await signaturesOf(form);
    let current = form;
    for (let attempt = 0; attempt < 3; attempt += 1) {
        if (attempt) current = await EForm.findByPk(form.id);
        if (!current || current.status !== ACTIVE) return;
        const notified = parseNotified(current.notified);
        const fresh = slotsOf(current)
            .filter((slot) => !notified.includes(slot.key) && slotOpen(slot, flow.stage) && !signatureOf(slot, signatures));
        if (!fresh.length) return;
        const next = [...notified, ...fresh.map((slot) => slot.key)].join(",").slice(0, 255);
        const [reserved] = await EForm.update({ notified: next }, { where: { id: current.id, notified: current.notified ?? null } });
        if (!reserved) continue;
        for (const slot of fresh) {
            if (!(await hasSigner(slot))) continue;
            void CreateDirectNotification({
                ...(slot.kind === "team" ? { id_team: slot.id } : { id_club: slot.id }),
                body: awaitingNotice({ form_type: current.form_type, serial: current.serial, subject }),
            });
        }
        return;
    }
};

const createForm = async ({ flow, live, previous = null, notified = null }) => DB.transaction(async (transaction) => {
    let serial = previous?.serial;
    if (!serial) {
        const year = muscatYear(new Date());
        const number = await allocateSerial(DB, { kind: "eform", scopeKey: String(live.parties.id_club || flow.id_club || "none"), year }, transaction);
        serial = eFormSerial(year, number);
    }
    return EForm.create({
        id_flow: flow.id,
        form_type: live.formType,
        template: TEMPLATE,
        serial,
        version: previous ? (Number(previous.version) || 1) + 1 : 1,
        status: ACTIVE,
        snapshot: JSON.stringify(live.snapshot),
        ...live.parties,
        id_previous: previous?.id || null,
        notified,
    }, { transaction });
});

/** أطراف النسخة غير الموقَّعة تتبع الطلب كما تتبعه لقطتها. */
const partyPatch = (form, parties) => Object.fromEntries(PARTY_COLUMNS
    .filter((column) => String(form[column] || "") !== String(parties[column] || ""))
    .map((column) => [column, parties[column] || null]));

const cancel = (form, reason, now) => form.update({ status: CANCELLED_FORM, cancelled_at: now, cancel_reason: reason });

/** الجهات التي وقّعت نسخةً — يُشعر كلٌّ منها بالإصدار الذي حلّ محلّها. */
const signedParties = (form, signatures) => slotsOf(form)
    .filter((slot) => signatureOf(slot, signatures))
    .map((slot) => (slot.kind === "team" ? { id_team: slot.id } : { id_club: slot.id }));

/**
 * طلبٌ يُستأنف من أوله على سجلّه نفسه (عضويةٌ جديدة بعد العودة بانتقالٍ دائم — 7a05e97):
 * ما وُقّع للطلب الأول لا يُحسب للجديد، ولو لم يتغيّر فيه حرف (requestChange لا يرى فرقاً).
 * فالنسخة الحيّة تُلغى بسببها — وتبقى بتوقيعاتها ملغاةً — ثم يجري الطلب كعادته: إصدارٌ جديد
 * بلا توقيعات إن كان ما زال يحتاجها (قاصر)، ولا شيء إن لم يعد (بلغ 18).
 * أفضل جهد: الخطأ يُسجَّل ولا يُرمى.
 */
export const restartFlowForms = async (flowOrId, { reason, now = new Date() } = {}) => {
    try {
        const flow = flowOrId && typeof flowOrId === "object" ? flowOrId : await RequestFlow.findByPk(flowOrId);
        if (!flow?.id) return null;
        for (const form of await EForm.findAll({ where: { id_flow: flow.id, status: ACTIVE } })) {
            await cancel(form, reason || CANCEL_REASONS.unneeded, now);
        }
        return await syncFlowForms(flow, { now, moved: true });
    } catch (error) {
        logFailure("restartFlowForms", error);
        return null;
    }
};

/**
 * يجعل استمارة الطلب على حالها الصحيح الآن — ويعيدها، أو null.
 * moved: استُدعيت من انتقالٍ على المسار (advanceFlow)، لا من قراءة.
 * أفضل جهد: الخطأ يُسجَّل ولا يُرمى.
 */
export const syncFlowForms = async (flowOrId, { now = new Date(), moved = false } = {}) => {
    try {
        const flow = flowOrId && typeof flowOrId === "object" ? flowOrId : await RequestFlow.findByPk(flowOrId);
        if (!flow?.id) return null;
        const stage = flow.stage;
        // الإصدار الأعلى — يُختار هنا لا بترتيب الاستعلام: إصداران حيّان لطلبٍ واحد خطأٌ لا يُحتمل.
        const latest = (await EForm.findAll({ where: { id_flow: flow.id } }))
            .reduce((top, row) => (!top || (Number(row.version) || 0) > (Number(top.version) || 0) ? row : top), null);
        const active = latest?.status === ACTIVE ? latest : null;

        // طلبٌ انتهى قبل أن توجد الاستمارات لا تُولَّد له اليوم.
        if (!latest && isDone(stage)) return null;

        // أُلغي أو رُفض نهائياً: لا يُعتمد بها شيء.
        if (isClosed(stage)) {
            if (active) await cancel(active, closedReason(stage), now);
            return latest;
        }

        // أُعيد للتعديل: الموقَّعة تُلغى، ويصدر غيرها حين يُعاد إرساله. وغير الموقَّعة تنتظره.
        if (isReturned(stage)) {
            if (active && (await signaturesOf(active)).length) await cancel(active, CANCEL_REASONS.returned, now);
            return latest;
        }

        // بعد الاعتماد تثبت — إلا لحظة الاعتماد نفسها.
        if (active && stage === APPROVED && !moved) {
            await notifyOpenSlots(active, flow, null);
            return active;
        }

        const live = await liveFormData(flow, { now });
        if (!live) {
            // لم يعد للطلب استمارة (عضوٌ صُحّح تاريخ ميلاده فلم يعد قاصراً): غير الموقَّعة تُلغى.
            if (active && !(await signaturesOf(active)).length) await cancel(active, CANCEL_REASONS.unneeded, now);
            return latest;
        }

        // لا استمارة حيّة: أول إصدار، أو إصدارٌ بعد إلغاءٍ (إعادة إرسالٍ أو إعادة فتح).
        if (!active) {
            const form = await createForm({ flow, live, previous: latest });
            await notifyOpenSlots(form, flow, live.subject);
            return form;
        }

        const signatures = await signaturesOf(active);
        if (!signatures.length) {
            // قبل أول توقيع: تتبع الطلب.
            const patch = {};
            if (canonical(parseSnapshot(active.snapshot)) !== canonical(live.snapshot)) patch.snapshot = JSON.stringify(live.snapshot);
            if (active.form_type !== live.formType) patch.form_type = live.formType;
            Object.assign(patch, partyPatch(active, live.parties));
            if (Object.keys(patch).length) await active.update(patch);
            await notifyOpenSlots(active, flow, live.subject);
            return active;
        }

        // موقَّعة وتغيّر ما يظهر فيها: تُلغى، ويصدر غيرها، ويُشعر من وقّع.
        const change = requestChange(active, live);
        if (change.changed) {
            await cancel(active, CANCEL_REASONS.changed, now);
            // من وقّع يُقال له «صدر الإصدار … بانتظار التوقيع من جديد»: خانته في الجديدة مُشعَرٌ
            // بها، فلا يصله إشعار «بانتظار التوقيع» ثانٍ للأمر نفسه.
            const informed = slotsOf(active).filter((slot) => signatureOf(slot, signatures)).map((slot) => slot.key);
            const form = await createForm({ flow, live, previous: active, notified: informed.join(",") || null });
            for (const party of signedParties(active, signatures)) {
                void CreateDirectNotification({ ...party, body: reissuedNotice(form) });
            }
            await notifyOpenSlots(form, flow, live.subject);
            return form;
        }

        // موقَّعة وما تغيّر فيها شيء: طرفٌ كان فارغاً فسُمّي يُضاف (لم يوقّع بعد، فلا توقيع
        // يسقط)، واللقطة باقية كما وُقّعت.
        if (Object.keys(change.added).length) await active.update(change.added);
        await notifyOpenSlots(active, flow, live.subject);
        return active;
    } catch (error) {
        logFailure("syncFlowForms", error);
        return null;
    }
};
