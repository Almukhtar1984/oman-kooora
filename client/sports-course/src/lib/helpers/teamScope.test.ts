import { describe, expect, test } from "vitest";

import { leagueClubId, optionsFor, splitTeams, teamOptions } from "./teamScope";

const teams = [
    { id: "a1", name: "الأول", category: 1, club: { id: "club-a", name: "نادي أ" } },
    { id: "a2", name: "الثاني", category: null, club: { id: "club-a", name: "نادي أ" } },
    { id: "b1", name: "الأول", category: 3, club: { id: "club-b", name: "نادي ب" } },
    { id: "x1", name: "بلا نادٍ", category: null, club: null },
];
const options = teamOptions(teams);

describe("فرق النادي والفرق الخارجية", () => {
    test("كل فريقٍ باسم ناديه ودرجته، ومعه ناديه للفرز", () => {
        expect(options.map((o) => [o.value, o.label, o.idClub])).toEqual([
            ["a1", "الأول (نادي أ - الدرجة الاولى)", "club-a"],
            ["a2", "الثاني (نادي أ)", "club-a"],
            ["b1", "الأول (نادي ب - الدرجة الثالثة)", "club-b"],
            ["x1", "بلا نادٍ", null],
        ]);
    });

    test("الداخلية فرق نادي الدورة وحدها، والخارجية ما سواها", () => {
        const { internal, external } = splitTeams(options, "club-a");
        expect(internal.map((o) => o.value)).toEqual(["a1", "a2"]);
        expect(external.map((o) => o.value)).toEqual(["b1", "x1"]);
    });

    test("ودورةٌ بلا نادٍ قائمةٌ واحدة كما كانت", () => {
        expect(leagueClubId({ club: null })).toBeNull();
        expect(optionsFor(options, null, "internal").map((o) => o.value)).toEqual(["a1", "a2", "b1", "x1"]);
    });

    test("والصف لا يفقد فريقه المختار من التبويب الآخر", () => {
        expect(optionsFor(options, "club-a", "internal", "b1").map((o) => o.value)).toEqual(["b1", "a1", "a2"]);
        expect(optionsFor(options, "club-a", "external", "a1").map((o) => o.value)).toEqual(["a1", "b1", "x1"]);
        expect(optionsFor(options, "club-a", "external").map((o) => o.value)).toEqual(["b1", "x1"]);
    });
});
