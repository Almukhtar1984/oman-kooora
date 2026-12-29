// عالم الاستمارات الموقّعة للاختبارات: ناديان وفرقهما (support/accessWorld.mjs)، ومعها طلبات
// المسار وتخويلات التوقيع ورموزه وصوره، وعدّاد الأرقام في الذاكرة.
//
//   const W = await eFormWorld();
//   W.server.load(W.seed()); await W.syncFlowForms("fl-in"); …

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { memoryServer } from "./memoryServer.mjs";
import { accessWorld } from "./accessWorld.mjs";

export const eFormWorld = async () => {
    process.env.SIGNATURES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "omk-eform-vault-"));
    process.on("exit", () => fs.rmSync(process.env.SIGNATURES_DIR, { recursive: true, force: true }));
    const server = await memoryServer();
    const { hashPin } = await import("../../src/Helpers/signaturePin.mjs");
    const { default: DB } = await import("../../src/Config/DBContact.mjs");
    const { syncFlowForms: syncAll } = await import("../../src/Helpers/eFormDocuments.mjs");
    // syncFlowForms يعيد نسخةً لكلّ نوعٍ في الطلب (2026-12-29). وأكثر الاختبارات عن طلبٍ له
    // استمارةٌ واحدة: الأولى تكفيها، وsyncAll للقائمة.
    const syncFlowForms = async (...args) => (await syncAll(...args))[0] || null;
    const { openFlow } = await import("../../src/Helpers/requestFlowRunner.mjs");

    // الرقم التسلسلي من meeting_counters — عدّادٌ في الذاكرة.
    const counters = new Map();
    let lastSerial = 0;
    DB.query = async (sql, { replacements } = {}) => {
        if (/INSERT INTO meeting_counters/.test(sql)) {
            const key = replacements.join("|");
            lastSerial = (counters.get(key) || 0) + 1;
            counters.set(key, lastSerial);
            return [];
        }
        if (/LAST_INSERT_ID/.test(sql)) return [{ serial: lastSerial }];
        throw new Error(`unexpected query: ${sql}`);
    };

    const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const vault = (name) => { fs.writeFileSync(path.join(process.env.SIGNATURES_DIR, name), PNG); return name; };
    const PIN = "135790";
    const PIN_HASH = await hashPin(PIN);
    const NOW = new Date();
    const MINOR_BIRTH = `${NOW.getFullYear() - 12}-03-01`;
    const A = "club-a", B = "club-b";
    const tick = () => new Promise((resolve) => setTimeout(resolve, 15));

    // المرحلة التي تكون فيها طلبات الأبواب: تُغيَّر بين باب وآخر.
    const stage = { x: "submitted", rel: "submitted" };

    const signers = ["u-coach-a1", "u-coach-a2", "u-manager-a", "u-manager-b", "u-coach-b1"];
    const extra = () => ({
        Person: [{ id: "player-a1", first_name: "لاعب", second_name: "أول", third_name: "ثان", tribe: "التجريبي", card_number: "c-1", phone: "90000001", date_birth: "2001-05-05" }],
        Transfer: [
            { id: "tr-in", id_player: "pl-a1", transition_type: "transition", status: "waiting_club_from", id_team_from: "a1", id_team_to: "a2", id_club_from: A, id_club_to: A, date_start: "2027-01-01" },
            { id: "tr-x", id_player: "pl-a1", transition_type: "loan", status: "waiting_club_to", id_team_from: "a1", id_team_to: "b1", id_club_from: A, id_club_to: B, date_start: "2027-01-01", date_end: "2027-06-30" },
        ],
        PlayerRelease: [{ id: "rel-a1", id_player: "pl-a1", id_team: "a1", id_club: A, reason: "الدراسة", status: "waiting" }],
        Assembly: [
            { id: "as-minor", id_team: "a1", id_club: A, first_name: "صغير", tribe: "التجريبي", date_birth: MINOR_BIRTH, card_number: "m-1", phone: "91000001" },
            { id: "as-adult", id_team: "a1", id_club: A, first_name: "كبير", tribe: "التجريبي", date_birth: "1990-01-01", card_number: "m-2", phone: "91000002" },
        ],
        RequestFlow: [
            { id: "fl-in", request_type: "transfer", entity_type: "transfer", entity_id: "tr-in", id_club: A, id_team: "a2", stage: "submitted", createdAt: NOW },
            { id: "fl-x", request_type: "loan", entity_type: "transfer", entity_id: "tr-x", id_club: B, id_team: "b1", stage: stage.x, createdAt: NOW },
            { id: "fl-rel", request_type: "player_release", entity_type: "player_release", entity_id: "rel-a1", id_club: A, id_team: "a1", stage: stage.rel, createdAt: NOW },
            { id: "fl-minor", request_type: "member_registration", entity_type: "assembly", entity_id: "as-minor", id_club: A, id_team: "a1", stage: "submitted", createdAt: NOW },
            { id: "fl-adult", request_type: "member_registration", entity_type: "assembly", entity_id: "as-adult", id_club: A, id_team: "a1", stage: "submitted", createdAt: NOW },
        ],
        SignatureGrant: [
            { id: "g-coach-a1", id_user: "u-coach-a1", id_team: "a1", id_club: A, can_sign: true, can_stamp: true, signer_title: "رئيس الفريق" },
            { id: "g-coach-a2", id_user: "u-coach-a2", id_team: "a2", id_club: A, can_sign: true, can_stamp: false },
            { id: "g-manager-a", id_user: "u-manager-a", id_club: A, id_team: null, can_sign: true, can_stamp: true, signer_title: "رئيس النادي" },
            { id: "g-manager-b", id_user: "u-manager-b", id_club: B, id_team: null, can_sign: true, can_stamp: true },
            { id: "g-coach-b1", id_user: "u-coach-b1", id_team: "b1", id_club: B, can_sign: true, can_stamp: true },
        ],
        SignaturePin: signers.map((id_user) => ({
            id: `pin-${id_user}`, id_user, pin_hash: PIN_HASH, failed_count: 0, lock_count: 0, locked_until: null, pin_changed_at: NOW,
        })),
        SignatureAsset: [
            ["a1", A, "signature"], ["a1", A, "stamp"], ["a2", A, "signature"], ["b1", B, "signature"], ["b1", B, "stamp"],
            [null, A, "signature"], [null, A, "stamp"], [null, B, "signature"], [null, B, "stamp"],
        ].map(([id_team, id_club, kind], index) => ({
            id: `asset-${index}`, kind, id_team, id_club: id_team ? null : id_club, id_user: null,
            file: vault(`${String(index).padStart(8, "0")}-1111-4111-8111-111111111111.png`), createdAt: NOW,
        })),
        EForm: [
            { id: "ef-rel", id_flow: "fl-rel", form_type: "resignation", template: "v1", serial: "EF-2026-0099", version: 1, status: "active", snapshot: "{}", id_team_from: "a1", id_team_to: null, id_club_from: A, id_club: A, notified: "team_from" },
            { id: "ef-x", id_flow: "fl-x", form_type: "loan", template: "v1", serial: "EF-2026-0098", version: 1, status: "active", snapshot: "{}", id_team_from: "a1", id_team_to: "b1", id_club_from: A, id_club: B, notified: "team_from,team_to,club_from,club" },
        ],
    });
    const { seed, context, as, door, WHO, check, title, done } = accessWorld(server, extra);
    const ask = (who, source, variables) => server.ask(context(who), source, variables);
    const forms = (idFlow) => server.rows("EForm").filter((row) => row.id_flow === idFlow);
    const signaturesOf = (idForm) => server.rows("DocumentSignature").filter((row) => row.doc_id === idForm);
    const notices = () => server.rows("Notification").map((row) => row.id_team || row.id_club);

    return {
        server, DB, hashPin, syncFlowForms, syncAll, openFlow, seed, context, as, door, WHO, check, title, done, ask, forms,
        signaturesOf, notices, stage, PIN, NOW, MINOR_BIRTH, A, B, tick,
    };
};
