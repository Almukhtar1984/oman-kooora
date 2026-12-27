import { describe, expect, test } from "vitest";

import { defaultGroup, fillClubTeams, leagueClubId, optionsFor, splitTeams, teamOptions } from "./teamScope";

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

    test("المجموعة الافتراضية بالتناوب على عدد المجموعات", () => {
        expect([0, 1, 2, 3].map((i) => defaultGroup(i, 2))).toEqual(["A", "B", "A", "B"]);
        expect(defaultGroup(5, 0)).toBe("A");
    });

    test("«تحديد كل فرق النادي» يملأ الصفوف الفارغة بفرق النادي غير المدعوّة", () => {
        const rows = [{ id_team: "", group: "" }, { id_team: "b1", group: "B" }, { id_team: "", group: "" }];
        const result = fillClubTeams(rows, options, "club-a", { invited: ["a1"], numberGroups: 2 });
        expect(result.rows).toEqual([{ id_team: "a2", group: "A" }, { id_team: "b1", group: "B" }, { id_team: "", group: "" }]);
        expect([result.filled, result.left]).toEqual([1, 0]);
    });

    test("وما لم يجد صفّاً يُعدّ — أو تُلحق له صفوف حين لا حدّ", () => {
        const one = [{ id_team: "", group: "" }];
        expect(fillClubTeams(one, options, "club-a", { numberGroups: 2 })).toMatchObject({ filled: 1, left: 1 });
        const open = fillClubTeams([], options, "club-a", { numberGroups: 2, unlimited: true });
        expect(open.rows).toEqual([{ id_team: "a1", group: "A" }, { id_team: "a2", group: "B" }]);
        expect(open.left).toBe(0);
    });
});
