import { ApolloError, AuthenticationError } from 'apollo-server-express';
import sequelize, {where} from 'sequelize';
import dotenv from 'dotenv';

import logger from "../../Config/logger.mjs";
import { membershipStartProblem, personCreateDates, personPatchDates } from "../../Helpers/personDates.mjs";
import { firstTooLong, tooLongError } from "../../Helpers/fieldLimits.mjs";
import db from "../../Config/DBContact.mjs";
// تاريخ ميلادٍ في المستقبل لا يُحفظ (2026-12-30).
import { futureBirthProblem } from "../../Helpers/personDates.mjs";

import {Assembly, Members, Person, Players, Team, User, TechnicalApparatus, Permission} from '../../Models/index.mjs';
import { callerClubId, callerTeamId, isForeignTeam } from "../../Helpers/clubScope.mjs";
import { classifyProblem } from "../../Helpers/memberRegistration.mjs";
import { classificationDetails, classificationDetailsProblem, roleNeedsSetting } from "../../Helpers/classificationDetails.mjs";
import { muscatDate } from "../../Helpers/omanTime.mjs";
import { ageClassFromBirth } from "../../Helpers/ageClass.mjs";
import {alreadyExistUser, hashPassword} from "../../Helpers/index.mjs";
import {CreateNotificationTeam} from "../../Helpers/index.mjs"
import {
    CLUB, SUPER_ADMIN, TEAM, assertMayRegisterInto, assertRecordScope, assertRecordsScope, assertRole, assertStatusByCaller, assertTeamScope,
    callerRole, clubOfAccount, forbid, TEAM_HEADS, keepTeam, mayManageTeam, sameId,
} from "../../Helpers/accessScope.mjs";
import { credentialsPatch } from "../../Helpers/accountAccess.mjs";

dotenv.config();


const {Op, col} = sequelize;



/**
 * يصنّف عضواً من العضوية: لاعب، جهاز فني، أو مجلس إدارة (العميل، 2026-11-08).
 *
 * اعتمد النادي العضوية — ورسومها — فالتصنيف بعدها تنظيمٌ داخلي للفريق يُعتمد
 * مباشرة («النادي ما يهمه لاعب أو جهاز فني»). وسجلّ العضوية يبقى كما هو.
 */
// فئة الشخص العمرية من تاريخ ميلاده، أيّاً كان سجله الحالي — أو null.
const birthClassOf = async (fromType, id) => {
    const model = { technical: TechnicalApparatus, member: Members, player: Players }[fromType];
    if (!model) return null;
    const record = await model.findByPk(id, { attributes: ["id_person"] });
    if (!record?.id_person) return null;
    const person = await Person.findByPk(record.id_person, { attributes: ["date_birth"], paranoid: false });
    return ageClassFromBirth(person?.date_birth);
};

const classifyAssemblyMember = async ({ id, toType, content, context }) => {
    const assembly = await Assembly.findByPk(id);
    if (!assembly) throw new ApolloError("العضو غير موجود", "RECORD_NOT_FOUND");
    if (assembly.left_at) throw new ApolloError("عضوٌ سابق انتقل إلى نادٍ آخر — لا يُصنَّف في فريق", "MEMBER_LEFT_CLUB");

    // الفريق يصنّف أعضاءه هو، والنادي أعضاء فرقه.
    const myTeam = await callerTeamId(context);
    if (myTeam && myTeam !== assembly.id_team) {
        throw new ApolloError("هذا العضو ليس في فريقك", "FORBIDDEN");
    }
    if (!myTeam && isForeignTeam(await callerClubId(context), assembly.id_club)) {
        throw new ApolloError("هذا العضو لا يتبع ناديك", "TEAM_NOT_IN_CLUB");
    }

    const card = String(assembly.card_number || "").trim();
    const person = card ? await Person.findOne({ where: { card_number: card } }) : null;
    const [player, technical, member] = person ? await Promise.all([
        Players.findOne({ where: { id_person: person.id }, include: [{ model: Team, attributes: ["name"] }] }),
        TechnicalApparatus.findOne({ where: { id_person: person.id, id_team: assembly.id_team } }),
        Members.findOne({ where: { id_person: person.id, id_team: assembly.id_team } }),
    ]) : [null, null, null];

    const problem = classifyProblem(assembly, toType, {
        player: player ? { sameTeam: player.id_team === assembly.id_team, teamName: player.team?.name } : null,
        technical: Boolean(technical),
        member: Boolean(member),
    });
    if (problem) throw new ApolloError(problem, "CLASSIFY_REFUSED");
    // المركز والفئة العمرية، أو الصفة، أو المنصب — لا تصنيف بلا تفاصيله.
    // والفئة العمرية من تاريخ الميلاد إن عُرف.
    const birth = { birthClass: ageClassFromBirth(person?.date_birth || assembly.date_birth) };
    const missing = classificationDetailsProblem(toType, content, birth);
    if (missing) throw new ApolloError(missing, "DETAILS_REQUIRED");
    const details = classificationDetails(toType, content, birth);

    const fit = (value) => String(value || "").trim().slice(0, 20);
    const today = muscatDate();

    return db.transaction(async (t) => {
        const who = person || await Person.create({
            first_name: fit(assembly.first_name), second_name: fit(assembly.second_name),
            third_name: fit(assembly.third_name), tribe: fit(assembly.tribe),
            phone: String(assembly.phone || "").slice(0, 15),
            card_number: card || null,
            date_birth: assembly.date_birth ? String(assembly.date_birth).slice(0, 10) : "",
            personal_picture: assembly.personal_picture || null,
        }, { transaction: t });

        const common = { id_person: who.id, id_team: assembly.id_team, status: "accepted" };
        if (toType === "player") {
            return Players.create({
                ...common,
                activity: content.activity || "", player_center: details.player_center,
                job: content.job || "", class: details.class, type: "internal",
                nationalID: assembly.nationalID || null, nationalIDBack: assembly.nationalIDBack || null,
            }, { transaction: t });
        }
        if (toType === "technical") {
            return TechnicalApparatus.create({
                ...common,
                classification: details.classification,
                occupation: content.occupation || content.job || "",
                membership_date: content.membership_date || today,
                membership_date_end: content.membership_date_end || null,
                testimony_experience: "",
            }, { transaction: t });
        }
        return Members.create({
            ...common,
            classification: details.classification,
            occupation: content.occupation || content.job || "",
            membership_date: content.membership_date || today,
            membership_date_end: content.membership_date_end || null,
            paid: false,
        }, { transaction: t });
    });
};

export const resolvers = {
    Query: {
        member: async (obj, {id}, context, info) =>  {
            try {
                return await Members.findByPk(id)
            } catch (error) {
                logger.error(`Members.member: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allMembers: async (obj, {idTeam}, context, info) =>  {
            // Returns member PII: require a team. Never dump all members to an
            // unauthenticated caller. (id_team: undefined also made Sequelize throw.)
            if (!idTeam) return []
            try {
                return await Members.findAll({
                    where: { id_team: idTeam }
                })
            } catch (error) {
                logger.error(`allMembers: ${error?.message}`)
                throw new ApolloError(error)
            }
        },

        // حسابات أعضاء الفريق (صفحة «الصلاحيات»): لفريقه وناديه، لا لغيرهما.
        allMembersHasAccount: async (obj, {idTeam}, context, info) =>  {
            if (!idTeam || !(await mayManageTeam(context, idTeam, { team: true }))) return []   // team-scoped: no team → no rows (avoids the undefined-where crash)
            try {
                return await Members.findAll({
                    where: {
                        id_team: idTeam
                    },
                    include: {
                        model: Person,
                        as: "person",
                        required: true,
                        right: true,
                        include: {
                            model: User,
                            as: "user",
                            required: true,
                            right: true
                        }
                    }
                })
            } catch (error) {
                logger.error(`Members.allMembersHasAccount: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        allMembersClub: async (obj, {idClub}, context, info) =>  {
            try {
                return await Members.findAll({
                    include: {
                        model: Team,
                        as: "team",
                        required: true,
                        right: true,
                        where: {
                            id_club: idClub
                        }
                    }
                })
            } catch (error) {
                logger.error(`Members.allMembersClub: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        }
    },

    Member: {
        person: async ({id_person}, {}, context, info) =>  {
            if (!id_person) return null;
            try {
                if (context?.loaders?.person) {
                    return await context.loaders.person.load(id_person);
                }
                return await Person.findByPk(id_person)
            } catch (error) {
                logger.error(`Members.person: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        team: async ({id_team}, {}, context, info) =>  {
            if (!id_team) return null;
            try {
                if (context?.loaders?.team) {
                    return await context.loaders.team.load(id_team);
                }
                return await Team.findByPk(id_team)
            } catch (error) {
                logger.error(`Members.team: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    },

    Mutation: {
        // عامّ: نموذج «تسجيل عضو فريق» في الموقع، وإضافة عضو من اللوحتين.
        createMember: async (obj, {content}, context, info) =>  {
            await assertMayRegisterInto(context, content?.id_team);
            // تاريخ بداية العضوية (العمود NOT NULL): يُرفض قبل أي كتابة، لا بعد حفظ الشخص.
            const startProblem = membershipStartProblem(content, { creating: true });
            if (startProblem) return new ApolloError(startProblem, "MEMBERSHIP_DATE_REQUIRED");
            const tooLong = firstTooLong([Person, content?.person], [Members, content]);
            if (tooLong) return tooLongError(tooLong);
            const futureBirth = futureBirthProblem(content?.person?.date_birth);
            if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");

            try {
                const onePerson = await Person.findOne({ where: {card_number: content.person.card_number, phone: content.person.phone} })
                if (onePerson) {
                    if (onePerson.card_number === content.person.card_number) {
                        return new ApolloError("card number already exists", "CARD_NUMBER_ALREADY_EXISTS")
                    } else if (onePerson.phone === content.person.phone) {
                        return new ApolloError("phone number already exists", "PHONE_NUMBER_ALREADY_EXISTS")
                    }
                }

                // الشخص والعضو معاً (2026-12-30): كان فشل حفظ العضو يترك شخصاً بلا أي دور.
                return await db.transaction(async (transaction) => {
                    const person = await Person.create(personCreateDates(content.person), { transaction })
                    const memberPayload = { ...content };
                    if (!memberPayload.membership_date_end) memberPayload.membership_date_end = null;
                    if (!memberPayload.membership_date) memberPayload.membership_date = null;
                    return Members.create({...memberPayload, id_person: person.id}, { transaction })
                })
            } catch (error) {
                logger.error(`Members.createMember: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        createAdminMember: async (obj, {content}, context, info) =>  {
            // Roles are stored as strings: "1" = super-admin, "2" = club admin, "3" = team user.
            const { user, isAuth } = context;
            if (!isAuth || !user) {
                return new AuthenticationError("Authentication required");
            }
            const requestedRole = content?.user?.role;
            const callerRole = user.role;
            if (requestedRole === "1") {
                return new ApolloError("Cannot create super-admin via this endpoint", "FORBIDDEN_ROLE");
            }
            if (requestedRole === "2" && callerRole !== "1") {
                return new ApolloError("Only super-admin can create club admins", "FORBIDDEN_ROLE");
            }
            if (requestedRole === "3" && callerRole !== "1" && callerRole !== "2") {
                return new ApolloError("Only super-admin or club admin can create team users", "FORBIDDEN_ROLE");
            }
            if (!["2", "3"].includes(requestedRole)) {
                return new ApolloError("Invalid role", "INVALID_ROLE");
            }
            // تاريخ بداية العضوية (العمود NOT NULL): يُرفض قبل أي كتابة، لا بعد حفظ الشخص.
            const startProblem = membershipStartProblem(content, { creating: true });
            if (startProblem) return new ApolloError(startProblem, "MEMBERSHIP_DATE_REQUIRED");
            const tooLong = firstTooLong([Person, content?.user?.person], [User, content?.user], [Members, content]);
            if (tooLong) return tooLongError(tooLong);
            const futureBirth = futureBirthProblem(content?.user?.person?.date_birth);
            if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");

            // والحساب يعمل للفريق الذي يُكتب فيه، فلا يكتبه النادي في فريق غيره.
            await assertTeamScope(context, content?.id_team);

            const onePerson = await Person.findOne({ where: {card_number: content.user.person.card_number, phone: content.user.person.phone} })
            if (onePerson) {
                if (onePerson.card_number === content.user.person.card_number) {
                    return new ApolloError("card number already exists", "CARD_NUMBER_ALREADY_EXISTS")
                } else if (onePerson.phone === content.user.person.phone) {
                    return new ApolloError("phone number already exists", "PHONE_NUMBER_ALREADY_EXISTS")
                }
            }

            const alreadyExist = await alreadyExistUser(content.user.email);
            if (alreadyExist !== false) {
                return new ApolloError(alreadyExist.message, alreadyExist.code)
            }

            // Wrap Person/Member/User/Permission writes in a single transaction
            // so a failure mid-way (e.g. unique-constraint on User) doesn't
            // leave orphan Person/Member rows the caller can never log into.
            try {
                return await db.transaction(async (t) => {
                    const person = await Person.create(personCreateDates(content.user.person), { transaction: t });

                    const memberPayload = { ...content };
                    delete memberPayload.user;
                    // MySQL refuses empty strings on DATE/DATETIME columns.
                    // Normalize the optional end-of-membership date so the
                    // form can keep its convenient "" default.
                    if (!memberPayload.membership_date_end) memberPayload.membership_date_end = null;
                    if (!memberPayload.membership_date) memberPayload.membership_date = null;
                    const member = await Members.create(
                        { ...memberPayload, id_person: person.id },
                        { transaction: t }
                    );

                    const password = await hashPassword(content.user.password);
                    const newUser = await User.create({
                        email: content.user.email,
                        password,
                        role: requestedRole,
                        activation: true,
                        email_verify: true,
                        id_person: person.id,
                    }, { transaction: t });

                    // Grant the new team admin a permission row covering every
                    // section. Without this currentUser.permission is null and
                    // the team dashboard sidebar renders empty after login.
                    const fullGrant = "1,2,3,4,5,6,7,8,9,10";
                    await Permission.create({
                        teams: fullGrant,
                        members: fullGrant,
                        technicals: fullGrant,
                        players: fullGrant,
                        transfer_players: fullGrant,
                        loan_players: fullGrant,
                        assembly: fullGrant,
                        inbox: fullGrant,
                        outbox: fullGrant,
                        meeting: fullGrant,
                        blogs: fullGrant,
                        forms: fullGrant,
                        permissions: fullGrant,
                        complaints: fullGrant,
                        expenses: fullGrant,
                        leagues: fullGrant,
                        id_user: newUser.id,
                    }, { transaction: t });

                    return member;
                });
            } catch (error) {
                logger.error(`createAdminMember error: ${error.message}`)
                throw new ApolloError(error)
            }
        },

        // idPerson باقٍ في الطلب لأن الشاشة ترسله، ولا يُعتمد: صاحب السجلّ من السجلّ نفسه.
        updateAdminMember: async (obj, {id, content}, context, info) =>  {
            assertRole(context, [SUPER_ADMIN, CLUB], "تعديل مديري الفرق من صلاحيات النادي");
            const record = await Members.findByPk(id);
            await assertTeamScope(context, record?.id_team, {}, "هذا العضو ليس في فرق ناديك");
            if (!record) forbid("هذا العضو غير موجود", "NOT_FOUND");
            const idPerson = record.id_person;
            // تاريخ بداية العضوية (العمود NOT NULL): يُرفض قبل أي كتابة، لا بعد حفظ الشخص.
            const startProblem = membershipStartProblem(content, { creating: false });
            if (startProblem) return new ApolloError(startProblem, "MEMBERSHIP_DATE_REQUIRED");
            const tooLong = firstTooLong([Person, content?.user?.person], [User, content?.user], [Members, content]);
            if (tooLong) return tooLongError(tooLong);
            // وسجلٌّ قديم أُرسل تاريخه كما هو لا يُسأل عنه.
            if (content?.user?.person?.date_birth !== undefined) {
                const stored = await Person.findByPk(idPerson, { attributes: ["id", "date_birth"] });
                const futureBirth = futureBirthProblem(content.user.person.date_birth, { stored: stored?.date_birth ?? null });
                if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");
            }

            const { account, patch: userPatch } = await credentialsPatch(idPerson, TEAM, content.user || {});
            const byClub = callerRole(context) === CLUB;
            // وقد يكون عضواً في فريقٍ هنا ومديراً لفريقٍ في نادٍ آخر: حسابه لذاك النادي.
            if (byClub && Object.keys(userPatch).length
                && !sameId(await clubOfAccount(account), await clubOfAccount(context.user))) {
                forbid("حساب هذا العضو يعمل لنادٍ آخر — بريده وكلمة مروره لا يُغيَّران من هنا");
            }

            try {
                let personResult = null
                if (content.user && content.user.person) {
                    const personPatch = personPatchDates({...content.user.person});
                    if (!personPatch.personal_picture) delete personPatch.personal_picture;
                    personResult = await Person.update(personPatch, { where: { id: idPerson } })
                }

                // Members.update only takes member-table columns. Strip the
                // nested user payload before passing it through.
                const memberPatch = {...content};
                delete memberPatch.user;
                // النقل بين الفرق طلبٌ له طريقه، لا حقلٌ في هذا النموذج.
                if (byClub) delete memberPatch.id_team;
                // Empty strings on DATE columns make MySQL throw
                // ER_TRUNCATED_WRONG_VALUE — normalize to null so the form
                // can keep its "" defaults for optional date fields.
                if (memberPatch.membership_date === "") memberPatch.membership_date = null;
                if (memberPatch.membership_date_end === "") memberPatch.membership_date_end = null;
                const memberResult = await Members.update(memberPatch, { where: { id } });

                // Password is only touched when the caller explicitly sent a
                // new non-empty value, otherwise the existing hash stays put.
                // (The previous version had a typo — `passwor` — and ended up
                // overwriting password with an empty string on every save,
                // which silently locked the manager out.)
                let userResult = null;
                if (userPatch.password) userPatch.password = await hashPassword(userPatch.password);
                if (Object.keys(userPatch).length > 0) {
                    userResult = await User.update(userPatch, { where: { id_person: idPerson, role: TEAM } });
                }

                return {
                    status: (memberResult && memberResult[0] === 1)
                        || (personResult && personResult[0] === 1)
                        || (userResult && userResult[0] === 1)
                }
            } catch (error) {
                logger.error(`updateAdminMember error: ${error.message}`)
                throw new ApolloError(error)
            }
        },

        updateMember: async (obj, {id, idPerson: asked, content}, context, info) =>  {
            const row = await Members.findByPk(id);
            await assertRecordScope(context, row);
            // تاريخ بداية العضوية (العمود NOT NULL): يُرفض قبل أي كتابة، لا بعد حفظ الشخص.
            const startProblem = membershipStartProblem(content, { creating: false });
            if (startProblem) return new ApolloError(startProblem, "MEMBERSHIP_DATE_REQUIRED");
            const tooLong = firstTooLong([Person, content?.person], [Members, content]);
            if (tooLong) return tooLongError(tooLong);
            keepTeam(context, content, row);
            const idPerson = row ? row.id_person : asked;
            // تاريخ ميلادٍ في المستقبل لا يُحفظ — وسجلٌّ قديم أُرسل تاريخه كما هو لا يُسأل عنه.
            if (content?.person?.date_birth !== undefined) {
                const stored = await Person.findByPk(idPerson, { attributes: ["id", "date_birth"] });
                const futureBirth = futureBirthProblem(content.person.date_birth, { stored: stored?.date_birth ?? null });
                if (futureBirth) return new ApolloError(futureBirth, "BIRTH_DATE_IN_FUTURE");
            }

            try {

                let person = null
                if (content.person) {
                    const personPatch = personPatchDates({...content.person});
                    if (!personPatch.personal_picture) delete personPatch.personal_picture;
                    person = await Person.update(personPatch, { where: { id: idPerson } })
                }

                let result = await Members.update(content, { where: { id } })

                return {
                    status: result[0] === 1 || person[0] === 1
                }
            } catch (error) {
                if (error instanceof ApolloError) throw error
                logger.error(`Members.updateMember: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        changeStatusMember: async (obj, {id, status, note}, context, info) =>  {
            await assertRecordScope(context, await Members.findByPk(id));
            assertStatusByCaller(context, status);

            try {

                let result = await Members.update({status, note}, { where: { id } })

                if(result[0] === 1 && (status == "accepted" || status == "rejected" ) ){
                    let memeber = await Members.findByPk(id)
                    CreateNotificationTeam("memeber","update",memeber.id_team,memeber.id)

                }
                return {
                    status: result[0] === 1
                }
            } catch (error) {
                logger.error(`Members.changeStatusMember: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        changeStatusMembersBulk: async (obj, {ids, status, note}, context, info) =>  {
            assertStatusByCaller(context, status)
            await assertRecordsScope(context, await Members.findAll({ where: { id: { [Op.in]: ids || [] } } }))

            try {
                if (!ids || ids.length === 0) {
                    return { success: 0, total: 0 }
                }

                const patch = note !== undefined && note !== null ? {status, note} : {status}
                const [affected] = await Members.update(patch, { where: { id: { [Op.in]: ids } } })

                if (affected > 0 && (status === "accepted" || status === "rejected")) {
                    const updated = await Members.findAll({ where: { id: { [Op.in]: ids } } })
                    for (const m of updated) {
                        try {
                            CreateNotificationTeam("memeber", "update", m.id_team, m.id)
                        } catch (e) {
                            logger.error(`bulk member notification failed for ${m.id}: ${e.message}`)
                        }
                    }
                }

                return { success: affected, total: ids.length }
            } catch (error) {
                logger.error(`changeStatusMembersBulk error: ${error.message}`)
                throw new ApolloError(error)
            }
        },

        deleteMember: async (obj, {id}, context, info) =>  {
            const member = await Members.findByPk(id)
            await assertRecordScope(context, member);
            // حذف العضو يحذف شخصه: لا يحذف الفريق نفسه فيفقد حسابه.
            if (member && sameId(member.id_person, context.user.id_person)) forbid("لا تحذف نفسك من فريقك");

            try {
                const result = await Members.destroy({ where: { id } })

                if (result === 1) {
                    await Person.destroy({ where: { id: member.id_person } })
                }
                
                return {
                    status: result === 1
                }
            } catch (error) {
                if (error instanceof ApolloError) throw error
                logger.error(`Members.deleteMember: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        setMemberRole: async (obj, { id, type, classification }, context) => {
            // الدور والنطاق كسائر الكتابات (Helpers/accessScope.mjs): السوبر أدمن، والنادي في
            // فرق ناديه، والفريق في فريقه هو.
            assertRole(context, [SUPER_ADMIN, CLUB, TEAM], "تحديد المنصب من صلاحيات النادي والفريق");
            const model = { technical: TechnicalApparatus, member: Members }[type];
            if (!model) throw new ApolloError("نوعٌ غير معروف", "INVALID_TYPE");
            const record = await model.findByPk(id);
            if (!record) throw new ApolloError("السجل غير موجود", "RECORD_NOT_FOUND");
            // بلا قفل الاعتماد: المنصب العامّ («عضو»، «جهاز فني») على سجلٍّ معتمد هو بالضبط ما
            // يُطلب من الفريق تحديده (العميل، 2026-11-22). وتعديل المحدّد بعده للنادي.
            await assertRecordScope(context, record, { lock: false });
            if (callerRole(context) === TEAM && !roleNeedsSetting(record.classification)) {
                forbid("المنصب محدد — تعديله بعد الاعتماد من صلاحية النادي", "ROLE_ALREADY_SET");
            }
            // «رئيس» يجعل صاحبه رأس الفريق (isTeamHead): التوقيع، والاجتماعات، وبريد حسابات
            // الفريق وكلمات مرورها. فلا يمنحه الفريق — ولا حسابٌ فرعي لنفسه — بل النادي.
            const wanted = String(classification ?? "").trim();
            if (callerRole(context) === TEAM && (TEAM_HEADS.includes(wanted) || wanted.toLowerCase() === "manager")) {
                forbid("تعيين رئيس الفريق من صلاحية النادي", "HEAD_IS_CLUBS");
            }

            const problem = classificationDetailsProblem(type, { classification });
            if (problem) throw new ApolloError(problem, "DETAILS_REQUIRED");
            await record.update({ classification: classificationDetails(type, { classification }).classification });
            return { status: true };
        },

        changeMemberClassification: async (obj, args, context, info) => {
            const { id, fromType, toType, ...content } = args;
            assertRole(context, [SUPER_ADMIN, CLUB, TEAM], "التصنيف من صلاحيات النادي والفريق");
            // عضو الجمعية العمومية في فريقه كسائر السجلّات: والفحص القديم أدناه يمرّر من لا فريق له.
            const source = { player: Players, technical: TechnicalApparatus, member: Members, assembly: Assembly }[fromType];
            if (source) await assertRecordScope(context, await source.findByPk(id), { lock: false });

            // عضوٌ اعتمد النادي عضويته يُصنَّف — ويبقى في العضوية: العضوية هي
            // الأساس والتصنيف صفةٌ عليها، فلا يُحسب الشخص مرتين.
            if (fromType === "assembly") return classifyAssemblyMember({ id, toType, content, context });

            if (fromType === toType) {
                throw new ApolloError("From and to types are identical", "INVALID_TYPE_CHANGE");
            }
            // الفئة العمرية من تاريخ ميلاد الشخص إن عُرف.
            const birth = { birthClass: toType === "player" ? await birthClassOf(fromType, id) : null };
            const missing = classificationDetailsProblem(toType, content, birth);
            if (missing) throw new ApolloError(missing, "DETAILS_REQUIRED");
            const details = classificationDetails(toType, content, birth);

            const t = await db.transaction();
            try {
                let currentRecord;
                if (fromType === "player") {
                    currentRecord = await Players.findByPk(id, { transaction: t });
                } else if (fromType === "technical") {
                    currentRecord = await TechnicalApparatus.findByPk(id, { transaction: t });
                } else if (fromType === "member") {
                    currentRecord = await Members.findByPk(id, { transaction: t });
                }

                if (!currentRecord) {
                    await t.rollback();
                    throw new ApolloError("Record not found", "RECORD_NOT_FOUND");
                }

                const commonData = {
                    id_person: currentRecord.id_person,
                    id_team: currentRecord.id_team,
                    // الفريق لا يعتمد أحداً: ما لم يعتمده النادي يبقى على حاله في صفته الجديدة.
                    status: callerRole(context) === TEAM ? currentRecord.status : "accepted",
                    note: currentRecord.note,
                };

                let newRecord;
                if (toType === "player") {
                    newRecord = await Players.create({
                        ...commonData,
                        activity: content.activity || "",
                        player_center: details.player_center,
                        job: content.job || currentRecord.occupation || currentRecord.job || "",
                        class: details.class,
                    }, { transaction: t });
                } else if (toType === "technical") {
                    newRecord = await TechnicalApparatus.create({
                        ...commonData,
                        classification: details.classification,
                        membership_date: content.membership_date || new Date(),
                        membership_date_end: content.membership_date_end,
                        occupation: content.occupation || content.job || currentRecord.occupation || currentRecord.job || "",
                        testimony_experience: "",
                    }, { transaction: t });
                } else if (toType === "member") {
                    newRecord = await Members.create({
                        ...commonData,
                        classification: details.classification,
                        occupation: content.occupation || content.job || currentRecord.occupation || currentRecord.job || "",
                        membership_date: content.membership_date || new Date(),
                        membership_date_end: content.membership_date_end,
                        paid: false,
                    }, { transaction: t });
                } else {
                    await t.rollback();
                    throw new ApolloError("Invalid toType", "INVALID_TO_TYPE");
                }

                if (!newRecord) {
                    await t.rollback();
                    throw new ApolloError("Failed to create new record", "CREATE_FAILED");
                }

                if (fromType === "player") {
                    await Players.destroy({ where: { id }, transaction: t });
                } else if (fromType === "technical") {
                    await TechnicalApparatus.destroy({ where: { id }, transaction: t });
                } else if (fromType === "member") {
                    await Members.destroy({ where: { id }, transaction: t });
                }

                await t.commit();
                return newRecord;
            } catch (error) {
                if (t && !t.finished) {
                    try { await t.rollback(); } catch (_) { /* already rolled back */ }
                }
                logger.error(error);
                if (error instanceof ApolloError) throw error;
                throw new ApolloError(error.message || "Failed to change classification", "CHANGE_CLASSIFICATION_FAILED");
            }
        },
    }
}