// الاستمارات الإلكترونية الموقّعة — اليدان: التوليد من الطلب، والتحديث، والإصدار الجديد، والإشعار.
//
// القرارات في eForms.mjs. ومسار الطلب يستدعي syncFlowForms عند فتح الطلب وبعد كل انتقال
// (requestFlowRunner.mjs) — أفضل جهد: تعثّر الاستمارة لا يُسقط طلباً ولا يوقفه.
//
//   - تُولَّد حين يُقدَّم الطلب، مرقّمةً (EF-السنة-الرقم لكل نادٍ معتمِد في كل سنة). وطلبٌ كان
//     مفتوحاً قبل الاستمارات تُولَّد له عند أول انتقالٍ له (أو أول قراءة)، بخانات ما مضى من
//     مراحله مفتوحة. والمنتهي لا يُولَّد له شيء.
//   - قبل أول توقيع تتبع لقطتها بيانات الطلب. وبعده: إن تغيّر ما يظهر فيها (eForms.mjs:
//     substanceChanged) أُلغيت الموقَّعة بسببها، وصدر إصدارٌ جديد بالرقم نفسه بانتظار التوقيع،
//     وأُشعر من وقّع. وما لا يظهر فيها (مرفق، شعار) لا يمسّها.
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
    ACTIVE, CANCEL_REASONS, CANCELLED_FORM, DOC_TYPE, TEMPLATE, awaitingNotice, canonical, closedReason, eFormSerial,
    formTypeFor, isClosed, isReturned, parseNotified, parseSnapshot, reissuedNotice, signatureOf, slotOpen, slotsOf,
    substanceChanged,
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

const cancel = (form, reason, now) => form.update({ status: CANCELLED_FORM, cancelled_at: now, cancel_reason: reason });

/** الجهات التي وقّعت نسخةً — يُشعر كلٌّ منها بالإصدار الذي حلّ محلّها. */
const signedParties = (form, signatures) => slotsOf(form)
    .filter((slot) => signatureOf(slot, signatures))
    .map((slot) => (slot.kind === "team" ? { id_team: slot.id } : { id_club: slot.id }));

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
            Object.assign(patch, partyPatch(active, live.parties, []));
            if (Object.keys(patch).length) await active.update(patch);
            await notifyOpenSlots(active, flow, live.subject);
            return active;
        }

        // موقَّعة وتغيّر ما يظهر فيها: تُلغى، ويصدر غيرها، ويُشعر من وقّع.
        if (substanceChanged(active.snapshot, live.snapshot)) {
            await cancel(active, CANCEL_REASONS.changed, now);
            const form = await createForm({ flow, live, previous: active });
            for (const party of signedParties(active, signatures)) {
                void CreateDirectNotification({ ...party, body: reissuedNotice(form) });
            }
            await notifyOpenSlots(form, flow, live.subject);
            return form;
        }

        // موقَّعة وما تغيّر فيها شيءٌ يظهر: أطرافٌ لم توقّع بعد قد تتغيّر، واللقطة باقية.
        const patch = partyPatch(active, live.parties, signatures);
        if (Object.keys(patch).length) await active.update(patch);
        await notifyOpenSlots(active, flow, live.subject);
        return active;
    } catch (error) {
        logFailure("syncFlowForms", error);
        return null;
    }
};
