// العالم الذي تُسأل فيه أبواب الصلاحيات: ناديان وفرقهما وحساباتهما، وثمانية عشر سائلاً.
//
// يستعمله test-access-scope.mjs (الحسابات والفرق والدوريّات) وtest-records-scope.mjs
// (اللاعبون والمسابقات والمحتوى). وكل اختبارٍ يضيف ما يحتاجه إلى seed().

import { reporter } from "./memoryServer.mjs";

export const accessWorld = (server, extra = () => ({})) => {
    const { check, title, done } = reporter(server.say);

    const A = "club-a", B = "club-b";
    const base = () => ({
        Club: [{ id: A, name: "نادي أ" }, { id: B, name: "نادي ب" }],
        Team: [
            { id: "a1", id_club: A, name: "الأول" }, { id: "a2", id_club: A, name: "الثاني" },
            { id: "b1", id_club: B, name: "الأول" },
        ],
        Person: ["owner", "manager-a", "helper-a", "manager-b", "lost-club", "coach-a1", "helper-a1", "coach-a2", "coach-b1",
            "lost-team", "member-a1", "member-b1", "player-a1", "player-a2", "player-b1", "orphan", "tech-a1"]
            .map((id, index) => ({ id, first_name: id, card_number: `card-${index}`, phone: `9000${index}` })),
        ClubManagement: [
            { id: "cm-manager-a", id_club: A, id_person: "manager-a", role: "1" },
            { id: "cm-helper-a", id_club: A, id_person: "helper-a", role: "2" },
            { id: "cm-manager-b", id_club: B, id_person: "manager-b", role: "1" },
        ],
        Members: [
            { id: "m-coach-a1", id_team: "a1", id_person: "coach-a1", classification: "manager" },
            { id: "m-helper-a1", id_team: "a1", id_person: "helper-a1" },
            { id: "m-member-a1", id_team: "a1", id_person: "member-a1" },
            { id: "m-coach-a2", id_team: "a2", id_person: "coach-a2", classification: "manager" },
            { id: "m-coach-b1", id_team: "b1", id_person: "coach-b1", classification: "manager" },
            { id: "m-member-b1", id_team: "b1", id_person: "member-b1" },
        ],
        Players: [
            { id: "pl-a1", id_team: "a1", id_person: "player-a1", status: "accepted" },
            { id: "pl-a2", id_team: "a2", id_person: "player-a2", status: "accepted" },
            { id: "pl-b1", id_team: "b1", id_person: "player-b1", status: "accepted" },
        ],
        TechnicalApparatus: [{ id: "te-a1", id_team: "a1", id_person: "tech-a1", status: "accepted" }],
        User: [
            { id: "u-owner", role: "1", id_person: "owner", email: "owner@x.test" },
            { id: "u-manager-a", role: "2", id_person: "manager-a", email: "manager-a@x.test" },
            { id: "u-helper-a", role: "2", id_person: "helper-a", email: "helper-a@x.test" },
            { id: "u-manager-b", role: "2", id_person: "manager-b", email: "manager-b@x.test" },
            { id: "u-lost-club", role: "2", id_person: "lost-club", email: "lost-club@x.test" },
            { id: "u-coach-a1", role: "3", id_person: "coach-a1", email: "coach-a1@x.test" },
            { id: "u-helper-a1", role: "3", id_person: "helper-a1", email: "helper-a1@x.test" },
            { id: "u-coach-a2", role: "3", id_person: "coach-a2", email: "coach-a2@x.test" },
            { id: "u-coach-b1", role: "3", id_person: "coach-b1", email: "coach-b1@x.test" },
            { id: "u-lost-team", role: "3", id_person: "lost-team", email: "lost-team@x.test" },
            { id: "u-league-a", role: "4", id_person: null, email: "league-a@x.test" },
            { id: "u-league-b", role: "4", id_person: null, email: "league-b@x.test" },
            { id: "u-official", role: "5", id_person: null, email: "match-testcode@match.omkoora" },
            { id: "u-stadium", role: "6", id_person: null, email: "stadium@x.test" },
            { id: "u-academy", role: "7", id_person: null, email: "academy@x.test" },
            { id: "u-store", role: "8", id_person: null, email: "store@x.test" },
        ].map((user) => ({ password: "old-hash", activation: true, email_verify: true, ...user })),
        Permission: [
            { id: "perm-helper-a", id_user: "u-helper-a", members: "1", players: "1,2" },
            { id: "perm-manager-a", id_user: "u-manager-a", members: "1" },
            { id: "perm-coach-a1", id_user: "u-coach-a1", members: "1" },
            { id: "perm-manager-b", id_user: "u-manager-b", members: "1" },
            { id: "perm-owner", id_user: "u-owner", members: "1" },
        ],
        League: [
            { id: "la", id_club: A, id_user: "u-league-a", name: "دوري أ", expiryDate: "2999-01-01" },
            { id: "lb", id_club: B, id_user: "u-league-b", name: "دوري ب", expiryDate: "2999-01-01" },
        ],
        Match: [
            { id: "ma", id_league: "la", id_user: "u-official", code: "TESTCODE", date: "2026-01-01" },
            { id: "mb", id_league: "lb", id_user: null, code: "OTHERCOD", date: "2026-01-01" },
        ],
        Event: [{ id: "ev-a1", id_team: "a1", name: "فعالية", images: "folder" }, { id: "ev-b1", id_team: "b1", images: "folder" }],
        RequestPayment: [
            { id: "pay-a1", id_club: A, id_team: "a1", fee_type: "loan", amount: 10, status: "waiting" },
            { id: "pay-b1", id_club: B, id_team: "b1", fee_type: "loan", amount: 10, status: "waiting" },
        ],
        RequestFlow: [{
            id: "flow-a2", request_type: "player_registration", entity_type: "player", entity_id: "pl-a2",
            id_club: A, id_team: "a2", stage: "submitted",
        }],
        Transfer: [
            {   // نادي أ يُخرج، ونادي ب يستقبل — والدور على المُرسِل
                id: "tr-from", id_player: "pl-a1", transition_type: "transition", status: "waiting_club_from",
                id_club_from: A, id_club_to: B, id_team_from: "a1", id_team_to: "b1",
            },
            {
                id: "tr-to", id_player: "pl-a1", transition_type: "transition", status: "waiting_club_to",
                id_club_from: A, id_club_to: B, id_team_from: "a1", id_team_to: "b1",
            },
            {   // إعارةٌ قديمة بلا نوادٍ مكتوبة: عند الفريق المستقبِل وناديه
                id: "loan-old", id_player: "pl-a1", transition_type: "loan", status: "waiting",
                id_club_from: null, id_club_to: null, id_team_from: "a1", id_team_to: "b1",
            },
            {
                id: "loan-new", id_player: "pl-a1", transition_type: "loan", status: "waiting_club_from",
                id_club_from: A, id_club_to: B, id_team_from: "a1", id_team_to: "b1",
            },
            {
                id: "loan-live", id_player: "pl-b1", transition_type: "loan", status: "accepted",
                id_club_from: A, id_club_to: B, id_team_from: "a1", id_team_to: "b1",
            },
            {
                id: "tr-done", id_player: "pl-a2", transition_type: "transition", status: "accepted",
                id_club_from: A, id_club_to: A, id_team_from: "a1", id_team_to: "a2",
            },
        ],
    });
    // ما يضيفه الاختبار: صفوفٌ تُلحق بجداول العالم، أو جداول جديدة.
    const seed = () => {
        const rows = base();
        // صفٌّ بمعرّفٍ موجود يحلّ محلّه، وما سواه يُضاف.
        for (const [table, more] of Object.entries(extra(rows))) {
            const replaced = new Set(more.map((row) => row.id));
            rows[table] = [...(rows[table] || []).filter((row) => !replaced.has(row.id)), ...more];
        }
        return rows;
    };

    // ── السائلون ──
    const contextOf = (id) => {
        const user = seed().User.find((row) => row.id === id);
        const { password, ...session } = user;                       // كما تصنعه serializeUser
        return { isAuth: true, user: session, req: { ip: "127.0.0.1", headers: {} } };
    };
    const WHO = {
        owner: "السوبر أدمن", "manager-a": "مدير نادي أ", "helper-a": "مشرف نادي أ (حساب فرعي)", "manager-b": "مدير نادي ب",
        "lost-club": "حساب نادٍ بلا نادٍ", "coach-a1": "مدير فريق أ1", "helper-a1": "حساب فرعي لفريق أ1",
        "coach-a2": "الفريق الشقيق أ2", "coach-b1": "فريق نادي ب", "lost-team": "حساب فريقٍ بلا فريق",
        "league-a": "مسؤول دوري أ", "league-b": "مسؤول دوري ب", official: "مسؤول المباراة", stadium: "مالك ملعب (6)",
        academy: "مالك أكاديمية (7)", store: "مالك متجر (8)", anonymous: "بلا دخول", portal: "بوّابة اللاعب",
    };
    const context = (who) => {
        if (who === "anonymous") return { isAuth: false, req: { ip: "127.0.0.1", headers: {} } };
        if (who === "portal") return { isAuth: false, portalPerson: { id: "player-a1" }, req: { ip: "127.0.0.1", headers: {} } };
        return contextOf(`u-${who}`);
    };
    const as = async (who, source, variables) => {
        server.load(seed());
        return server.ask(context(who), source, typeof variables === "function" ? await variables() : variables);
    };

    /** البابُ يُسأل بالجميع: المسمَّون يمرّون ويكتبون، ومن سواهم يُرفض ولا يُكتب شيء. */
    const door = async (label, source, variables, allowed) => {
        title(label);
        for (const [who, name] of Object.entries(WHO)) {
            const { data, error, writes } = await as(who, source, variables);
            const answer = data && Object.values(data)[0];
            const refused = Boolean(error) || answer?.ok === false;
            if (allowed.includes(who)) check(`${label}: يمرّ ${name}`, [error, refused, writes.length > 0], [null, false, true]);
            else check(`${label}: يُرفض ${name} ولا يُكتب شيء`, [refused, writes], [true, []]);
        }
    };
    const written = (writes, name) => writes.filter(([key]) => key === name).map(([, data]) => data);

    const OWNER = ["owner"], CLUB_A = ["owner", "manager-a", "helper-a"], TEAM_A1 = ["coach-a1", "helper-a1"];

    const person = { first_name: "جديد", card_number: "new-card", phone: "99999999" };

    return { A, B, seed, contextOf, WHO, context, as, door, written, OWNER, CLUB_A, TEAM_A1, person, check, title, done };
};
