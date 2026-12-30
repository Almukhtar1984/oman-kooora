import { ApolloError, AuthenticationError } from 'apollo-server-express';
import sequelize from 'sequelize';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv'
import path from "path";
import { createHash } from "crypto";
import { v4 as UUID } from 'uuid';

import logger from "../../Config/logger.mjs";
import { writeUpload } from "../../Helpers/uploadLimits.mjs";
import {
    refreshCookieOptions,
    refreshCookieName,
    LEGACY_REFRESH_COOKIE,
    getAppKeyFromOrigin,
} from "../../Config/runtime.mjs";

import {AuthToken, createMail, RefreshToken, VerifyToken, sameUserAgent, isExistUser, comparePassword, hashPassword, alreadyExistUser} from '../../Helpers/index.mjs';
import {
    User, Person, Club, Team, ClubManagement, Members, Players, TechnicalApparatus, Permission, Assembly
} from '../../Models/index.mjs';
import {createWriteStream} from "fs";
import {__dirname} from "../../app.mjs";
import { suspensionForUser } from "../../Helpers/teamAccess.mjs";
import {
    cardKey, clientIp, emailKey, loginThrottle, lookupThrottle, passwordResetThrottle, tooManyAttempts,
} from "../../Helpers/authThrottle.mjs";
import { findPersonByCredentials, minimalPerson } from "../../Helpers/personLookup.mjs";
import { grantPii } from "../../Helpers/piiAccess.mjs";
import { canReadPii, cardLastDigits } from "../../Helpers/piiScope.mjs";
import {
    SUPER_ADMIN, CLUB, TEAM, assertPersonScope, assertRole, callerRole, clubOfAccount, forbid, mayEditTeamAccount, mayManageTeam,
    mayReadAccount, sameId, teamOfAccount,
} from "../../Helpers/accessScope.mjs";
import {
    ACCOUNT_ROLES, accountEmailPatch, assertNotLastSuperAdmin, hiddenAccountEmail,
} from "../../Helpers/accountAccess.mjs";

dotenv.config();

const { hash, compare } = bcrypt;
const SECRET = process.env.SECRET_JWT

const {Op, col} = sequelize;

const PWD_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const PWD_LOWER = "abcdefghijkmnpqrstuvwxyz";
const PWD_DIGIT = "23456789";
const generateRandomPassword = (length = 10) => {
    const all = PWD_UPPER + PWD_LOWER + PWD_DIGIT;
    const pick = (pool) => pool[Math.floor(Math.random() * pool.length)];
    const chars = [pick(PWD_UPPER), pick(PWD_LOWER), pick(PWD_DIGIT)];
    while (chars.length < length) chars.push(pick(all));
    return chars.sort(() => Math.random() - 0.5).join("");
};

/**
 * حساب البريد الذي يدخل به صاحبه.
 *
 * The email column has no unique index and duplicates exist in production, so an
 * unordered findOne could resolve to a stale twin of the intended account — the
 * row a super-admin edit never touches. Prefer a row that actually has a password
 * hash, then the most recently updated one, so the lookup is stable — and so the
 * password a reset link changes is the one the login compares.
 */
const accountByEmail = async (email) => {
    const address = String(email ?? "").trim();
    if (!address) return null;
    const candidates = await User.findAll({ where: { email: address }, order: [['updatedAt', 'DESC']] });
    return candidates.find((row) => row.password && row.password !== "") || candidates[0] || null;
};

const RESET_LINK_HOURS = 1;
const passwordFingerprint = (passwordHash) =>
    createHash("sha256").update(String(passwordHash || "")).digest("hex").slice(0, 16);

// رسالة البريد لم تخرج: يُقال السبب وما العمل، ولا يُقال «أُرسلت».
const MAIL_FAILURES = {
    MAIL_ADDRESS_NOT_REAL: "هذا الحساب مسجّل ببريد لا نستطيع الإرسال إليه. اطلب كلمة مرور جديدة: الفرق من ناديها، والأندية من إدارة المنصة.",
    MAIL_NOT_CONFIGURED: "إرسال البريد متوقف حالياً. اطلب كلمة مرور جديدة: الفرق من ناديها، والأندية من إدارة المنصة.",
    MAIL_NOT_SENT: "تعذّر إرسال الرسالة الآن. حاول مرة أخرى بعد قليل.",
};

const sendAccountMail = async (type, user, token, { appKey, origin }) => {
    try {
        await createMail({ type, to: user.email, token: token.split(" ")[1], role: user.role, appKey, origin });
        return { status: true };
    } catch (error) {
        if (!MAIL_FAILURES[error?.code]) throw error;
        logger.error(`User.sendAccountMail ${type}: ${error.code} — ${error.message}`);
        return new ApolloError(MAIL_FAILURES[error.code], error.code);
    }
};

export const resolvers = {
    Query: {
        // حسابٌ في نطاق المستدعي، أو حسابه هو — بقاعدة البيانات الشخصية نفسها.
        user: async (obj, {id}, context, info) =>  {
            try {
                const account = await User.findByPk(id)
                return account && await canReadPii(context, "User", account) ? account : null
            } catch (error) {
                logger.error(`User.user: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        // قائمة حسابات المنصة كلها: للسوبر أدمن وحده (لا شاشة غيرها تستعملها).
        allUser: async (obj, {}, context, info) =>  {
            assertRole(context, [SUPER_ADMIN], "قائمة الحسابات للسوبر أدمن وحده");
            try {
                return await User.findAll()
            } catch (error) {
                logger.error(`User.allUser: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        person: async (obj, {cardNumber}, context, info) =>  {
            try {
                return await Person.findOne({
                    where: {
                        card_number: cardNumber
                    }
                })
            } catch (error) {
                logger.error(`User.person: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        searchPersons: async (obj, {query}, context, info) => {
            try {
                const q = (query || "").trim();
                if (!q) return [];
                const tokens = q.split(/\s+/).filter(Boolean);
                const nameField = (t) => ({ [Op.or]: [
                    { first_name:  { [Op.like]: `%${t}%` } },
                    { second_name: { [Op.like]: `%${t}%` } },
                    { third_name:  { [Op.like]: `%${t}%` } },
                    { tribe:       { [Op.like]: `%${t}%` } },
                ]});
                return await Person.findAll({
                    where: {
                        [Op.or]: [
                            { card_number: { [Op.like]: `%${q}%` } },
                            { [Op.and]: tokens.map(nameField) },
                        ],
                    },
                    limit: 25,
                    order: [["first_name", "ASC"]],
                });
            } catch (error) {
                logger.error("searchPersons: " + error.message);
                throw new ApolloError(error);
            }
        },
        // بحث عام عن شخص (تطبيق الجوال): كان يكفيه رقم الهاتف وحده فيُرجع سجلّ صاحبه
        // كاملاً برقمه المدني وتاريخ ميلاده (2026-12-08). الآن: الهاتف والرقم المدني معاً
        // ومطابقَين تماماً، بعدد محاولات محدود، ويُرجع الاسم والصورة وحدهما (minimalPerson).
        personExternal: async (obj, { cardNumber, phone }, context, info) => {
            if (!cardNumber || !phone || !String(cardNumber).trim() || !String(phone).trim()) {
                return new ApolloError("أدخل الرقم المدني ورقم الهاتف معاً", "LOOKUP_MISSING_FIELDS");
            }
            if (lookupThrottle.attempt({ ip: clientIp(context), id: cardKey(cardNumber) })) {
                return tooManyAttempts();
            }
            try {
                const person = await findPersonByCredentials(phone, cardNumber);
                if (!person || person === "AMBIGUOUS") {
                    return new ApolloError("There is no person with the provided card number and phone.", "PERSON_NOT_FOUND");
                }
                return minimalPerson(person);
            } catch (error) {
                logger.error(`personExternal: ${error?.message || error}`);
                throw new ApolloError("تعذّر البحث");
            }
        },

        currentUser: async (obj, args, {isAuth, user}, info) => {
            try {
                if (isAuth) {
                    return user
                }
                return new AuthenticationError("You must be the authenticated user to get this information")
            } catch (error) {
                logger.error("User file | Query type | get current User function | lines between [ 40 - 50 ]")
                throw new ApolloError(error)
            }
        },

        // Mint a fresh, short-lived access token for the print app. The print
        // frontend sends no Authorization header of its own, so an authenticated
        // dashboard requests this token and hands it to the print tab via URL.
        // Intentionally issued without an `aud` so it is accepted from the print
        // origin (which is not in the per-app origin map). Kept short-lived (15m)
        // to bound exposure since it travels in a URL.
        printToken: async (obj, args, { isAuth, user }, info) => {
            try {
                if (!isAuth || !user) {
                    return new AuthenticationError("You must be the authenticated user to get this information");
                }
                const token = await AuthToken({ id: user.id }, 0.25);
                return token.replace(/^Bearer\s+/i, "");
            } catch (error) {
                logger.error(`Print token error: ${error.message || error}`);
                throw new ApolloError(error);
            }
        },

        refreshToken: async (obj, args, context, info) => {
            const { refreshToken, appKey } = context;
            try {
                if (!refreshToken || refreshToken === "") {
                    return null;
                }

                let decodedToken = await VerifyToken(refreshToken);

                if (!decodedToken) {
                    return null;
                }

                // Reject a refresh attempt that uses a cookie issued for a
                // different frontend (cross-app session reuse).
                if (decodedToken.aud && decodedToken.aud !== appKey) {
                    return null;
                }

                let isExist = await isExistUser(decodedToken.id);
                if (!isExist) {
                    return null;
                }

                // A stopped account or a suspended team gets no new access token: the session ends.
                if (!isExist.activation || await suspensionForUser(isExist)) {
                    return null;
                }

                let token = await AuthToken({id: isExist.id}, undefined, appKey);

                context.res.cookie(refreshCookieName(appKey), refreshToken, refreshCookieOptions);
                // Best-effort cleanup of the pre-split shared cookie so it
                // stops lingering in the browser after a few visits.
                context.res.cookie(LEGACY_REFRESH_COOKIE, '', { ...refreshCookieOptions, maxAge: 0 });

                return {
                    token
                }
            } catch (error) {
                logger.error(`Refresh token error: ${error.message}`)
                return null;
            }
        },
    },

    User: {
        // بريد حساب مسؤول المباراة هو رمز دخوله نفسه.
        email: (user, args, context) => (hiddenAccountEmail(context, user) ? null : user.email),
        person: async ({id_person}, {}, context, info) =>  {
            try {
                return await Person.findByPk(id_person)
            } catch (error) {
                logger.error(`User.person: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
        // صلاحيات الحساب: لصاحبه، ولناديه أو فريقه (accessScope.mayReadAccount).
        permission: async (account, {}, context, info) =>  {
            const {id} = account
            if (!(await mayReadAccount(context, account))) return null
            try {
                return await Permission.findOne({
                    where: {
                        id_user: id
                    }
                })
            } catch (error) {
                logger.error(`User.permission: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    },

    Person: {
        card_last4: (person, args, context) => (context?.isAuth && context?.user ? cardLastDigits(person.card_number) : null),
        team: async ({id_team}, {}, context, info) =>  {
            try {
                return await Team.findByPk(id_team)
            } catch (error) {
                logger.error(`User.team: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        member: async ({id}, {}, context, info) =>  {
            try {
                return await Members.findOne({
                    where: {
                        id_person: id
                    }
                })
            } catch (error) {
                logger.error(`User.member: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        player: async ({id}, {}, context, info) =>  {
            try {
                return await Players.findOne({
                    where: {
                        id_person: id
                    }
                })
            } catch (error) {
                logger.error(`User.player: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        technicalApparatus: async ({id}, {}, context, info) =>  {
            try {
                return await TechnicalApparatus.findOne({
                    where: {
                        id_person: id
                    }
                })
            } catch (error) {
                logger.error(`User.technicalApparatus: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        clubManagement: async ({id}, {}, context, info) =>  {
            try {
                return await ClubManagement.findOne({
                    where: {
                        id_person: id
                    }
                })
            } catch (error) {
                logger.error(`User.clubManagement: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        user: async ({id}, {}, context, info) =>  {
            try {
                return await User.findOne({
                    where: {
                        id_person: id
                    }
                })
            } catch (error) {
                logger.error(`User.user: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },
    },

    Mutation: {
        authenticateUser: async (obj, {content}, context, info) => {
            // كبح التخمين: كل محاولة تُعدّ على العنوان، والفاشلة على البريد (authThrottle.mjs).
            const throttle = { ip: clientIp(context), id: emailKey(content?.email) };
            if (loginThrottle.attempt(throttle)) {
                return tooManyAttempts();
            }
            try {
                const { appKey } = context;

                const user = await accountByEmail(content.email);

                // User is existed
                if (!user) {
                    loginThrottle.failed(throttle);
                    return new ApolloError('User not found', 'USER_NOT_EXIST');
                }

                // An empty hash makes bcrypt.compare reject every password, which
                // surfaces to the user as "wrong password" on a correct one.
                if (!user.password || user.password === "") {
                    return new ApolloError("Account has no password set", "PASSWORD_NOT_SET");
                }

                let isMatch = await comparePassword(content.password, user.password);

                if (!isMatch) {
                    loginThrottle.failed(throttle);
                    return new ApolloError("Password not incorrect", "PASSWORD_INCORRECT");
                }
                loginThrottle.succeeded(throttle);

                if (!user.email_verify) {
                    return new ApolloError("Email not verify", "EMAIL_NOT_VERIFY");
                }

                if (!user.activation) {
                    return new ApolloError("Account is not active", "ACCOUNT_NOT_ACTIVE");
                }

                // A team stopped by its club, or past its registration end, does
                // not sign in — and is told why, and who can lift it.
                const suspension = await suspensionForUser(user);
                if (suspension) {
                    return new ApolloError(suspension.message, suspension.code);
                }

                // Issue access + refresh tokens scoped to the calling frontend.
                // Each app stores its own cookie so a login here cannot revive
                // a session on a sibling app and a logout there cannot kill
                // this one.
                let token = await AuthToken({id: user.id}, undefined, appKey);
                let refreshToken = await RefreshToken({id: user.id, useragent: context.req.useragent}, appKey);

                if (refreshToken !== null && refreshToken !== "") {
                    context.res.cookie(refreshCookieName(appKey), refreshToken, refreshCookieOptions);
                }
                // Drop any pre-split shared cookie this browser still carries.
                context.res.cookie(LEGACY_REFRESH_COOKIE, '', { ...refreshCookieOptions, maxAge: 0 });

                // الطلب نفسه بلا توكن بعد: من أثبت كلمة مروره يرى بياناته في جواب الدخول (@pii).
                grantPii(context, { id: user.id_person });

                return {
                    token,
                    user
                }
            } catch (error) {
                logger.error(`Authenticate user error: ${error.message}`)
                throw new ApolloError(error)
            }
        },

        createUser: async (obj, {content}, context, info) =>  {
            // السوبر أدمن أيّ حساب، والفريق حساباً يعمل لفريقه هو («الصلاحيات»). والنادي
            // يضيف إدارييه ومديري فرقه من عمليّاتهم (createClubManagement، createAdminMember).
            const callerIs = assertRole(context, [SUPER_ADMIN, TEAM], "إنشاء هذا الحساب ليس من صلاحيات حسابك");
            const role = String(content.role || TEAM);   // كافتراض النموذج
            if (callerIs === TEAM) {
                if (role !== TEAM) forbid("ينشئ الفريق حساباتٍ لفريقه وحده");
                // وإلا كان عضوٌ في فريقين باباً من أحدهما إلى الآخر: الحساب يعمل للفريق
                // الذي يُقرأ من سجلّ عضويته، فيُسأل عنه كما سيُسأل بعد دخوله.
                const [works, mine] = await Promise.all([
                    teamOfAccount({ role: TEAM, id_person: content.id_person }), teamOfAccount(context.user),
                ]);
                if (!sameId(works, mine)) forbid("اختر صاحب الحساب من أعضاء فريقك");
            } else if (!ACCOUNT_ROLES.includes(role)) {
                forbid("نوع الحساب غير معروف", "INVALID_ROLE");
            }

            try {
                let alreadyExist = await alreadyExistUser(content.email);

                if (alreadyExist !== false) {
                    return new ApolloError(alreadyExist.message, alreadyExist.code)
                }

                let password = await hashPassword(content.password);

                let user = await User.create({
                    email: content.email,
                    id_person: content.id_person,
                    role,
                    password,
                    activation: true,
                    email_verify: true
                })

                // let token = await AuthToken({id: user.id}, 5);

                return user
            } catch (error) {
                logger.error(`User.createUser: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        addPersonImage: async (obj, {id, image}, context, info) => {
            // صورة من في فرق المستدعي، أو صورته هو.
            if (!sameId(id, context?.user?.id_person)) {
                await assertPersonScope(context, id);
            }

            try {
                const listType = ["JPEG", "JPG", "PNG"]

                const { createReadStream, filename, mimetype, encoding } = await image;

                const imgType = filename.split(".")[filename.split(".").length-1].toUpperCase()

                const isImage = listType.indexOf(imgType) !== -1

                if(!isImage) { return new ApolloError("This file is not image") }

                const imgUniqName = `${UUID()}.${imgType}`;
                const pathName = path.join(__dirname,   `./../uploads/${imgUniqName}`);

                const stream = createReadStream();
                await writeUpload(stream, pathName, { name: filename });

                await Person.update({personal_picture: imgUniqName}, { where: { id } })

                return {
                    url: imgUniqName
                }
            } catch (error) {
                throw new ApolloError(error)
            }
        },

        // صاحب الحساب يغيّر بريده وكلمة مروره، والفريق ما لحسابٍ من حساباته (رأسه، أو من له
        // «تعديل» في صفحة الصلاحيات ولا يمسّ حساب الرأس — mayEditTeamAccount)، والسوبر أدمن
        // كل شيء. وما عدا البريد وكلمة المرور (الدور، الشخص، التفعيل) للسوبر أدمن وحده:
        // يُتجاهل من غيره ولا يُسقط حفظه، فقد ترسله شاشةٌ بقيمته الحالية.
        updateUser: async (obj, {id, content}, context, info) =>  {
            const byOwner = callerRole(context) === SUPER_ADMIN;
            const target = await User.findByPk(id);
            const allowed = byOwner || sameId(id, context?.user?.id) || await mayEditTeamAccount(context, target);
            if (!allowed) forbid("لا تغيّر إلا بيانات حسابك");
            if (!target) return new ApolloError('User not found', 'USER_NOT_EXIST');

            const { email, password, ...rest } = content;
            const patch = { ...(byOwner ? rest : {}), ...(await accountEmailPatch(email, target)) };
            if (byOwner && "role" in patch && !ACCOUNT_ROLES.includes(String(patch.role))) delete patch.role;
            if (String(patch.role ?? SUPER_ADMIN) !== SUPER_ADMIN || ["false", "0"].includes(String(patch.activation))) {
                await assertNotLastSuperAdmin(target);
            }

            try {
                // contentUser carries `password`, never `newPassword` — hashing
                // the latter fed bcrypt an undefined value, and the helper's
                // error object was then written into the password column,
                // locking the account out for good.
                if (password && password !== "") {
                    patch.password = await hashPassword(password);
                }
                if (Object.keys(patch).length === 0) return { status: true };   // لا جديد في الحفظ

                const result = await User.update(patch, { where: { id } })

                return {
                    status: result[0] === 1
                }
            } catch (error) {
                logger.error(`User.updateUser: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        deleteUser: async (obj, {id}, context, info) =>  {
            assertRole(context, [SUPER_ADMIN], "حذف الحسابات من صلاحيات السوبر أدمن وحده");
            if (sameId(id, context.user.id)) forbid("لا تحذف حسابك وأنت داخلٌ به");
            await assertNotLastSuperAdmin(await User.findByPk(id));

            try {
                const user = await User.destroy({ where: { id } })

                return {
                    status: user === 1
                }
            } catch (error) {
                logger.error(`User.deleteUser: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        emailVerification: async (obj, {token}, context, info) => {
            try {
                if (!token || token === "") {
                    return  new ApolloError("Token invalid or expired");
                }

                // Verify the extracted token
                let decodedToken = await VerifyToken(token);

                // If decoded token is null then set authentication of the request false
                if (!decodedToken) {
                    return  new ApolloError("Token invalid or expired");
                }

                // If the user has valid token then Find the user by decoded token's id
                let isExist = await isExistUser(decodedToken.id);
                if (!isExist) {
                    return new ApolloError("User Does not exist");
                }

                let user = await User.update({'activation': true, 'email_verify': true }, { where: { id: isExist.id } })

                return {
                    status: user[0] === 1
                }

            } catch (error) {
                logger.error(`User.emailVerification: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        resendVerificationEmail: async (obj, {email}, context, info) => {
            // كل طلب يرسل بريداً: يُعدّ على العنوان وعلى البريد.
            if (passwordResetThrottle.attempt({ ip: clientIp(context), id: emailKey(email) })) {
                return tooManyAttempts();
            }
            try {
                const user = await accountByEmail(email);
                if (!user) return new ApolloError('User not found', 'USER_NOT_EXIST');

                const token = await AuthToken({id: user.id, email: user.email}, 5);
                return await sendAccountMail("Verification", user, token, context);
            }  catch (error) {
                logger.error(`User.resendVerificationEmail: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        forgetPassword: async (obj, {email}, context, info) => {
            // كل طلب يرسل بريداً: يُعدّ على العنوان وعلى البريد.
            if (passwordResetThrottle.attempt({ ip: clientIp(context), id: emailKey(email) })) {
                return tooManyAttempts();
            }
            try {
                const user = await accountByEmail(email);
                if (!user) return new ApolloError('User not found', 'USER_NOT_EXIST');

                // بصمة كلمة المرور الحالية في الرمز: متى تغيّرت بطل الرابط، فهو لمرة واحدة.
                const token = await AuthToken(
                    { id: user.id, email: user.email, pf: passwordFingerprint(user.password) }, RESET_LINK_HOURS
                );
                return await sendAccountMail("Forget", user, token, context);
            }  catch (error) {
                logger.error(`User.forgetPassword: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        changePassword: async (obj, {content}, context, info) => {
            if (passwordResetThrottle.attempt({ ip: clientIp(context) })) {
                return tooManyAttempts();
            }
            try {
                const {token, password, confirmPassword} = content;

                if (!token || token === "") {
                    return  new ApolloError("Token invalid or expired");
                }

                if (password !== confirmPassword) {
                    return  new ApolloError("Password not incorrect", "PASSWORD_INCORRECT");
                }

                // Verify the extracted token
                let decodedToken = await VerifyToken(token);

                // If decoded token is null then set authentication of the request false
                if (!decodedToken) {
                    return  new ApolloError("Token invalid or expired");
                }

                let isExist = await isExistUser(decodedToken.id);

                if (!isExist) {
                    return new AuthenticationError("User Does not exist");
                }

                // رمز «نسيت كلمة المرور» وحده يغيّرها: يحمل بريد صاحبه (forgetPassword).
                // توكن الدخول وتوكن الطباعة — وهذا يسافر في رابط — وتوكن تفعيل البريد
                // كلها موقّعة بالسرّ نفسه، فكانت تغيّر كلمة المرور أيضاً (2026-12-08). ولا
                // يحمل بصمة كلمة المرور (pf) غيره.
                if (!decodedToken.email || String(decodedToken.email).toLowerCase() !== String(isExist.email || "").toLowerCase()) {
                    return new ApolloError("Token invalid or expired");
                }
                if (decodedToken.pf !== passwordFingerprint(isExist.password)) {
                    return new ApolloError("Token invalid or expired", "RESET_LINK_USED");
                }
                if (String(password || "").length < 6) {
                    return new ApolloError("كلمة المرور الجديدة قصيرة جدًا", "PASSWORD_TOO_SHORT");
                }

                // Hash the user password
                let hash = await hashPassword(password);

                let user = await User.update({ password: hash }, { where: { id: isExist.id } })

                return {
                    status: user[0] === 1
                }

            }  catch (error) {
                logger.error(`User.changePassword: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        updatePassword: async (obj, {oldPassword, newPassword}, context, info) => {
            try {
                const {user, isAuth} = context;
                if (!isAuth || !user) return new AuthenticationError("Authentication required");
                if (!newPassword || newPassword.length < 6) {
                    return new ApolloError("كلمة المرور الجديدة قصيرة جدًا", "PASSWORD_TOO_SHORT");
                }
                const dbUser = await User.findByPk(user.id);
                if (!dbUser) return new AuthenticationError("User does not exist");

                const isMatch = await comparePassword(oldPassword, dbUser.password);
                if (!isMatch) {
                    return new ApolloError("كلمة المرور الحالية غير صحيحة", "OLD_PASSWORD_INCORRECT");
                }

                const hash = await hashPassword(newPassword);
                const result = await User.update({password: hash}, {where: {id: dbUser.id}});
                return {status: result[0] === 1};
            } catch (error) {
                logger.error("updatePassword: " + error.message);
                throw new ApolloError(error);
            }
        },

        // Save the authenticated user's FCM device token so the server can push
        // notifications to them while the app is closed.
        saveFcmToken: async (obj, {token, platform}, context, info) => {
            try {
                const {user, isAuth} = context;
                if (!isAuth || !user) return new AuthenticationError("Authentication required");
                if (!token || !token.trim()) return new ApolloError("token مطلوب", "FCM_TOKEN_REQUIRED");

                const result = await User.update(
                    { fcm_token: token.trim(), fcm_platform: (platform || "").trim() || null },
                    { where: { id: user.id } }
                );
                return {status: result[0] === 1};
            } catch (error) {
                logger.error("saveFcmToken: " + error.message);
                throw new ApolloError(error);
            }
        },

        // السوبر أدمن يوقف ويفعّل، وصاحب الحساب يوقف حسابه هو ولا يفعّله.
        activeUser: async (obj, {id, activation}, context, info) => {
            const ownStop = sameId(id, context?.user?.id) && activation === false;
            if (!ownStop) assertRole(context, [SUPER_ADMIN], "إيقاف الحسابات وتفعيلها من صلاحيات السوبر أدمن");
            if (activation === false) await assertNotLastSuperAdmin(await User.findByPk(id));

            try {
                let user = await User.update({activation}, { where: { id } })

                return {
                    status: user[0] === 1
                }
            } catch (error) {
                logger.error(`User.activeUser: ${error?.message || error}`)
                throw new ApolloError(error)
            }
        },

        logOut: async (obj, {}, context, info) => {
            try {
                const { appKey } = context;
                const expired = { ...refreshCookieOptions, maxAge: 0 };

                // Only clear this frontend's cookie. Sibling apps keep their
                // own session cookies untouched.
                context.res.cookie(refreshCookieName(appKey), '', expired);
                // Also evict the legacy shared cookie so users carried over
                // from the pre-split deploy don't keep a stray session.
                context.res.cookie(LEGACY_REFRESH_COOKIE, '', expired);

                return {
                    status: true,
                };
            } catch (error) {
                throw new ApolloError(error);
            }
        },

        resetTeamPassword: async (obj, { idTeam }, context, info) => {
            const { user, isAuth } = context;
            if (!isAuth || !user) {
                return new AuthenticationError("Authentication required");
            }
            if (user.role !== "1" && user.role !== "2") {
                return new ApolloError("Only super-admin or club admin can reset team passwords", "FORBIDDEN_ROLE");
            }

            const team = await Team.findByPk(idTeam);
            if (!team) {
                return new ApolloError("Team not found", "TEAM_NOT_FOUND");
            }

            // Club admin (role 2) can only reset for teams inside their own club.
            if (user.role === "2") {
                const callerMgmt = await ClubManagement.findOne({ where: { id_person: user.id_person } });
                if (!callerMgmt || callerMgmt.id_club !== team.id_club) {
                    return new ApolloError("Team does not belong to your club", "FORBIDDEN_TEAM");
                }
            }

            // Locate the team-manager User via the Member row created alongside it.
            const member = await Members.findOne({
                where: { id_team: idTeam, classification: 'manager' }
            });

            let targetUser = member
                ? await User.findOne({ where: { id_person: member.id_person, role: '3' } })
                : null;

            // Teams added before the current flow kept the member's board title
            // (رئيس، نائب رئيس …) instead of classification "manager", so the
            // lookup above finds nothing for them. The login account is the
            // reliable signal: the role-3 User attached to any member of this
            // team is that team's manager.
            if (!targetUser) {
                const teamMembers = await Members.findAll({
                    where: { id_team: idTeam },
                    attributes: ['id_person']
                });
                const personIds = teamMembers.map((m) => m.id_person).filter(Boolean);
                if (personIds.length) {
                    targetUser = await User.findOne({
                        where: { id_person: { [Op.in]: personIds }, role: '3' }
                    });
                }
            }

            if (!targetUser) {
                return new ApolloError("No manager set for this team", "TEAM_MANAGER_NOT_FOUND");
            }

            const newPassword = generateRandomPassword(10);
            const hashed = await hashPassword(newPassword);
            await User.update({ password: hashed }, { where: { id: targetUser.id } });

            return { email: targetUser.email, password: newPassword };
        },
        // «هذا الشخص لا ينتمي لأي فريق، يمكنك مسحه» (بحث الفريق عن شخص): بقايا تسجيلٍ لم
        // يكتمل، تُمسح ليُعاد تسجيله. فلا يُمسح من له سجلٌّ قائم — أي سجلّ — ولا من كان
        // سجلّه المحذوف في نادٍ آخر.
        deletePerson: async (obj, { id }, context, info) => {
            const role = assertRole(context, [SUPER_ADMIN, CLUB, TEAM], "حذف الأشخاص ليس من صلاحيات حسابك");
            if (role !== SUPER_ADMIN && !(await clubOfAccount(context.user))) forbid("حسابك غير مرتبط بنادٍ أو فريق");
            const person = await Person.findByPk(id);
            if (!person) forbid("Person not found", "PERSON_NOT_FOUND");

            const where = { id_person: id };
            const [user, management, ...records] = await Promise.all([
                User.findOne({ where }), ClubManagement.findOne({ where }),
                ...[Members, Players, TechnicalApparatus].map((Model) => Model.findAll({ where, paranoid: false })),
            ]);
            const history = records.flat();
            // عضو الجمعية لا يرتبط بشخصه إلا بالرقم المدني، وبه يدخل بوّابته.
            const membership = person.card_number
                ? await Assembly.findOne({ where: { card_number: person.card_number } }) : null;
            if (user || management || membership || history.some((row) => !row.deletedAt)) {
                forbid("Cannot delete person with associated records", "PERSON_HAS_DEPENDENCIES");
            }
            if (role !== SUPER_ADMIN) {
                for (const { id_team } of history) {
                    if (id_team && !(await mayManageTeam(context, id_team, { team: true }))) {
                        forbid("كان هذا الشخص مسجّلاً في فريقٍ آخر — حذفه لناديه أو للسوبر أدمن");
                    }
                }
            }

            try {
                // Delete the person
                const result = await Person.destroy({ where: { id }, force: true });
        
                return {
                    status: result === 1
                };
            } catch (error) {
                logger.error("Error deleting person:", error);
                throw new ApolloError(error.message || "An unexpected error occurred");
            }
        }
        
    }
}
