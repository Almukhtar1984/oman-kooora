// فصل الإشعارات (2026-12-11): صندوق النادي لحساب ناديه وحده، وصندوق الفريق
// لحساب فريقه وحده، والتعليم «مقروء» بالقاعدة نفسها — الخادم يأخذ المعرّف من
// الحساب لا من الواجهة. المشرف العام (١) وحده يختار المعرّف.
//
//   node tests/test-notification-scope.mjs

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { clubFeedWhere, markReadWhere, teamFeedWhere } from "../src/Helpers/notificationScope.mjs";

let pass = 0, fail = 0;
const check = (label, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (ok) { pass++; console.log(`\x1b[32m✓\x1b[0m ${label}`); }
    else { fail++; console.log(`\x1b[31m✗\x1b[0m ${label} — توقعنا ${JSON.stringify(want)} وجاء ${JSON.stringify(got)}`); }
};

const MY_CLUB = "club-a";
const OTHER_CLUB = "club-b";
const MY_TEAM = "team-1";
const OTHER_TEAM = "team-9";

const admin = { role: "1" };
const club = { role: "2", idClub: MY_CLUB };
const clubWithoutRow = { role: "2", idClub: null };
const team = { role: "3", idTeam: MY_TEAM };
const teamWithoutRow = { role: "3", idTeam: null };
const league = { role: "4" };
const stadiumOwner = { role: "6" };
const anonymous = { role: null };

// ── صندوق النادي ──

check("حساب النادي يقرأ ناديه", clubFeedWhere(club, MY_CLUB), { id_club: MY_CLUB });
check("ومعرّف نادٍ آخر يُتجاهل: يقرأ ناديه هو", clubFeedWhere(club, OTHER_CLUB), { id_club: MY_CLUB });
check("حساب نادٍ بلا صفّ إدارة لا يقرأ شيئاً", clubFeedWhere(clubWithoutRow, OTHER_CLUB), null);
check("حساب الفريق لا يقرأ صندوق ناديه", clubFeedWhere(team, MY_CLUB), null);
check("ولا صندوق نادٍ آخر", clubFeedWhere(team, OTHER_CLUB), null);
check("مشرف الدوري لا يقرأ صناديق الأندية", clubFeedWhere(league, OTHER_CLUB), null);
check("ولا صاحب الملعب", clubFeedWhere(stadiumOwner, OTHER_CLUB), null);
check("ولا المجهول", clubFeedWhere(anonymous, OTHER_CLUB), null);
check("ولا مستدعٍ غائب", clubFeedWhere(undefined, OTHER_CLUB), null);
check("المشرف العام يختار النادي", clubFeedWhere(admin, OTHER_CLUB), { id_club: OTHER_CLUB });
check("والمشرف بلا معرّف لا يقرأ الكل", clubFeedWhere(admin, ""), null);
check("الدور رقماً يُقرأ كنصّه", clubFeedWhere({ role: 2, idClub: MY_CLUB }, OTHER_CLUB), { id_club: MY_CLUB });

// ── صندوق الفريق ──

check("حساب الفريق يقرأ فريقه", teamFeedWhere(team, MY_TEAM), { id_team: MY_TEAM });
check("ومعرّف فريق آخر يُتجاهل: يقرأ فريقه هو", teamFeedWhere(team, OTHER_TEAM), { id_team: MY_TEAM });
check("حساب فريق بلا صفّ عضوية لا يقرأ شيئاً", teamFeedWhere(teamWithoutRow, OTHER_TEAM), null);
check("حساب النادي لا يقرأ صندوق فريق", teamFeedWhere(club, OTHER_TEAM), null);
check("مشرف الدوري لا يقرأ صناديق الفرق", teamFeedWhere(league, OTHER_TEAM), null);
check("ولا المجهول", teamFeedWhere(anonymous, OTHER_TEAM), null);
check("المشرف العام يختار الفريق", teamFeedWhere(admin, OTHER_TEAM), { id_team: OTHER_TEAM });
check("والمشرف بلا معرّف لا يقرأ الكل", teamFeedWhere(admin, null), null);

// ── التعليم «مقروء» ──

check("النادي يعلّم ناديه (ما ترسله واجهة النادي)", markReadWhere(club, { idClub: MY_CLUB }), { id_club: MY_CLUB });
check("ومعرّف نادٍ آخر لا يعلّم إلا ناديه", markReadWhere(club, { idClub: OTHER_CLUB }), { id_club: MY_CLUB });
check("ومعرّف فريق آخر من حساب النادي لا يلمس ذلك الفريق", markReadWhere(club, { idTeam: OTHER_TEAM }), { id_club: MY_CLUB });
check("الفريق يعلّم فريقه (ما ترسله واجهة الفريق)", markReadWhere(team, { idTeam: MY_TEAM }), { id_team: MY_TEAM });
check("ومعرّف فريق آخر لا يعلّم إلا فريقه", markReadWhere(team, { idTeam: OTHER_TEAM }), { id_team: MY_TEAM });
check("ومعرّف نادٍ من حساب الفريق لا يلمس صندوق النادي", markReadWhere(team, { idClub: OTHER_CLUB }), { id_team: MY_TEAM });
check("حساب بلا صفّ لا يعلّم شيئاً", markReadWhere(clubWithoutRow, { idClub: OTHER_CLUB }), null);
check("مشرف الدوري لا يعلّم شيئاً", markReadWhere(league, { idClub: OTHER_CLUB, idTeam: OTHER_TEAM }), null);
check("ولا صاحب الملعب", markReadWhere(stadiumOwner, { idClub: OTHER_CLUB }), null);
check("ولا المجهول", markReadWhere(anonymous, { idClub: OTHER_CLUB }), null);
check("المشرف العام يعلّم النادي الذي يختاره", markReadWhere(admin, { idClub: OTHER_CLUB }), { id_club: OTHER_CLUB });
check("أو الفريق", markReadWhere(admin, { idTeam: OTHER_TEAM }), { id_team: OTHER_TEAM });
check("أو كليهما معاً كما كان", markReadWhere(admin, { idClub: OTHER_CLUB, idTeam: OTHER_TEAM }),
    { id_club: OTHER_CLUB, id_team: OTHER_TEAM });
check("ونداء بلا معرّفين لا يصير «علّم كل إشعارات المنصّة»", markReadWhere(admin, {}), null);
check("ولا بلا وسائط أصلاً", markReadWhere(admin), null);

// ── المحلِّل يمرّ بالقاعدة، والمخطّط لم يتغيّر فلا تتغيّر الواجهتان ──

const here = path.dirname(fileURLToPath(import.meta.url));
const resolver = fs.readFileSync(path.join(here, "../src/Graphql/Resolvers/Notifications.mjs"), "utf8");
const schema = fs.readFileSync(path.join(here, "../src/Graphql/Schemas/Notifications.mjs"), "utf8");

check("صندوق النادي يمرّ بـclubFeedWhere", /allNotificationClub[\s\S]*?clubFeedWhere\(/.test(resolver), true);
check("صندوق الفريق يمرّ بـteamFeedWhere", /allNotificationTeam[\s\S]*?teamFeedWhere\(/.test(resolver), true);
check("والتعليم يمرّ بـmarkReadWhere", /markNotificationsAsRead[\s\S]*?markReadWhere\(/.test(resolver), true);
check("ولا يبقى id_club: idClub ولا id_team: idTeam من الواجهة مباشرة",
    /id_club:\s*idClub|id_team:\s*idTeam|where\.id_club\s*=\s*idClub|where\.id_team\s*=\s*idTeam/.test(resolver), false);
check("والمستدعي من الحساب (callerClubId / callerTeamId)",
    resolver.includes("callerClubId(context)") && resolver.includes("callerTeamId(context)"), true);

check("توقيع allNotificationClub كما هو", schema.includes("allNotificationClub(idClub: ID!): [Notification] @auth(requires: user)"), true);
check("توقيع allNotificationTeam كما هو", schema.includes("allNotificationTeam(idTeam: ID!): [Notification] @auth(requires: user)"), true);
check("توقيع markNotificationsAsRead كما هو", schema.includes("markNotificationsAsRead(idClub: ID, idTeam: ID): Boolean @auth(requires: user)"), true);

console.log(fail ? `\n\x1b[31m${fail} فشل\x1b[0m` : `\n\x1b[32mAll passed\x1b[0m (${pass})`);
process.exit(fail ? 1 : 0);
