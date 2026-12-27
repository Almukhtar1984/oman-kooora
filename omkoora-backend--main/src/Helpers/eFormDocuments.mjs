// الاستمارات الإلكترونية الموقّعة — اليدان: التوليد من الطلب، والتحديث، والإصدار الجديد، والإشعار.
//
// القرارات في eForms.mjs. ومسار الطلب يستدعي syncFlowForms عند فتح الطلب وبعد كل انتقال
// (requestFlowRunner.mjs) — أفضل جهد: تعثّر الاستمارة لا يُسقط طلباً ولا يوقفه.
//
//   - تُولَّد حين يُقدَّم الطلب، مرقّمةً (EF-السنة-الرقم لكل نادٍ معتمِد في كل سنة).
//   - لقطتها تتبع بيانات الطلب حتى أول توقيع، ثم تُجمَّد عليه.
//   - إن أُعيد الطلب للتعديل («مرفوض مبدئياً») بعد توقيعها أُلغيت، وصدر إصدارٌ جديد بالرقم
//     نفسه حين يُعاد إرساله. وبلا توقيعٍ تبقى هي وتتبع التعديل.
//   - حين تُفتح خانة جهةٍ فيها مفوَّضٌ بالتوقيع تُشعَر بها مرةً واحدة.

import DB from "../Config/DBContact.mjs";
import logger from "../Config/logger.mjs";
import {
    Assembly, Club, DocumentSignature, EForm, PlayerRelease, Players, Person, RequestFlow, SignatureGrant, Team,
    TechnicalApparatus, Transfer,
} from "../Models/index.mjs";
import { allocateSerial } from "./meetingCounter.mjs";
import { CreateDirectNotification } from "./Notification.mjs";
import { muscatDate, muscatYear } from "./omanTime.mjs";
import { isDone, REJECTED_INITIAL } from "./requestFlow.mjs";
import {
    ACTIVE, CANCELLED_FORM, DOC_TYPE, TEMPLATE, awaitingNotice, canonical, eFormSerial, formTypeFor, parseNotified,
    parseSnapshot, signatureOf, slotOpen, slotsOf,
} from "./eForms.mjs";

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

export const signaturesOf = (form) => DocumentSignature.findAll({ where: { doc_type: DOC_TYPE, doc_id: form.id } });

/** هل في جهة الخانة من يوقّع؟ — بلا مفوَّضٍ لا إشعار يُرسل بلا جدوى. */
const hasSigner = async (slot) => {
    const where = slot.kind === "team" ? { id_team: slot.id, can_sign: true } : { id_club: slot.id, id_team: null, can_sign: true };
    return Boolean(await SignatureGrant.findOne({ where, attributes: ["id"] }));
};

/** يُشعر كل جهةٍ فُتحت خانتها ولم توقّع بعد — مرةً واحدة لكل خانة. */
const notifyOpenSlots = async (form, flow, subject) => {
    if (form.status !== ACTIVE) return;
    const notified = parseNotified(form.notified);
    const signatures = await signaturesOf(form);
    const fresh = [];
    for (const slot of slotsOf(form)) {
        if (notified.includes(slot.key) || !slotOpen(slot, flow.stage) || signatureOf(slot, signatures)) continue;
        fresh.push(slot.key);
        if (!(await hasSigner(slot))) continue;
        void CreateDirectNotification({
            ...(slot.kind === "team" ? { id_team: slot.id } : { id_club: slot.id }),
            body: awaitingNotice({ form_type: form.form_type, serial: form.serial, subject }),
        });
    }
    if (fresh.length) await form.update({ notified: [...notified, ...fresh].join(",").slice(0, 255) });
};

const createForm = async ({ flow, live, previous = null }) => DB.transaction(async (transaction) => {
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
    }, { transaction });
});

const PARTY_SLOT = { id_team_from: "team_from", id_team_to: "team_to", id_club_from: "club_from", id_club: "club" };

/** أطرافٌ تغيّرت بعد التجميد (فريقٌ مستقبِل سمّاه ناديه) — ما لم توقّع خانتها. */
const partyPatch = (form, parties, signatures) => {
    const patch = {};
    for (const [column, key] of Object.entries(PARTY_SLOT)) {
        const next = parties[column] || null;
        if (String(form[column] || "") === String(next || "")) continue;
        const slot = slotsOf(form).find((row) => row.key === key);
        if (slot && signatureOf(slot, signatures)) continue;
        patch[column] = next;
    }
    return patch;
};

/**
 * يجعل استمارة الطلب على حالها الصحيح الآن — ويعيدها، أو null.
 * أفضل جهد: الخطأ يُسجَّل ولا يُرمى.
 */
export const syncFlowForms = async (flowOrId, { now = new Date() } = {}) => {
    try {
        const flow = flowOrId && typeof flowOrId === "object" ? flowOrId : await RequestFlow.findByPk(flowOrId);
        if (!flow?.id) return null;
        // الإصدار الأعلى — يُختار هنا لا بترتيب الاستعلام: إصداران حيّان لطلبٍ واحد خطأٌ لا يُحتمل.
        const latest = (await EForm.findAll({ where: { id_flow: flow.id } }))
            .reduce((top, row) => (!top || (Number(row.version) || 0) > (Number(top.version) || 0) ? row : top), null);
        const done = isDone(flow.stage);
        // طلبٌ انتهى قبل أن توجد الاستمارات لا تُولَّد له اليوم.
        if (!latest && done) return null;

        if (flow.stage === REJECTED_INITIAL) {
            // أُعيد للتعديل: الموقَّعة تُلغى، ويصدر غيرها حين يُعاد إرساله.
            if (latest?.status === ACTIVE && (await signaturesOf(latest)).length) {
                await latest.update({ status: CANCELLED_FORM, cancelled_at: now, cancel_reason: "أُلغيت: أُعيد الطلب للتعديل بعد توقيعها — يصدر إصدارٌ جديد حين يُعاد إرساله" });
            }
            return latest;
        }

        if (latest?.status === ACTIVE && latest.frozen_at) {
            const live = await liveFormData(flow, { now });
            const patch = live ? partyPatch(latest, live.parties, await signaturesOf(latest)) : {};
            if (Object.keys(patch).length) await latest.update(patch);
            await notifyOpenSlots(latest, flow, live?.subject);
            return latest;
        }
        if (latest && done) {
            await notifyOpenSlots(latest, flow, null);
            return latest;
        }

        const live = await liveFormData(flow, { now });
        if (!live) {
            // لم يعد للطلب استمارة (عضوٌ صُحّح تاريخ ميلاده فلم يعد قاصراً): غير الموقَّعة تُلغى.
            if (latest?.status === ACTIVE) await latest.update({ status: CANCELLED_FORM, cancelled_at: now, cancel_reason: "أُلغيت: لم يعد الطلب يحتاجها" });
            return latest;
        }

        let form = latest;
        if (!latest) form = await createForm({ flow, live });
        else if (latest.status === CANCELLED_FORM) form = await createForm({ flow, live, previous: latest });
        else {
            const patch = {};
            if (canonical(parseSnapshot(latest.snapshot)) !== canonical(live.snapshot)) patch.snapshot = JSON.stringify(live.snapshot);
            if (latest.form_type !== live.formType) patch.form_type = live.formType;
            Object.assign(patch, partyPatch(latest, live.parties, []));
            if (Object.keys(patch).length) await latest.update(patch);
        }
        await notifyOpenSlots(form, flow, live.subject);
        return form;
    } catch (error) {
        logger.error(`eFormDocuments.syncFlowForms: ${error?.message || error}`);
        return null;
    }
};

/** هل تغيّرت بيانات الطلب بعد تجميد الاستمارة؟ — تنبيهٌ لمن يقرؤها، لا قرار. */
export const changedSinceSigning = async (form, flow) => {
    if (!form?.frozen_at || form.status !== ACTIVE || !flow || isDone(flow.stage)) return false;
    const live = await liveFormData(flow);
    return Boolean(live) && canonical(parseSnapshot(form.snapshot)) !== canonical(live.snapshot);
};
