// التوقيع والختم الرسمي للمراسلات، والخطاب الرسمي (العميل، 2026-12-08).
//
// القرارات في Helpers/signatureAccess.mjs و signaturePin.mjs و officialLetter.mjs،
// والملفات في Helpers/signatureVault.mjs. هنا القراءة والكتابة وحدهما.

import { ApolloError, AuthenticationError } from "apollo-server-express";
import bcrypt from "bcryptjs";

import DB from "../../Config/DBContact.mjs";
import logger from "../../Config/logger.mjs";
import { callerClubId, callerTeamId } from "../../Helpers/clubScope.mjs";
import {
    AUDIT_LABELS, auditRow, canManageSignatures, contentHash, grantInScope, isDraftMessage, isSignatureValid,
    messageParty, normalizeGrant, personName, scopeOf, scopeWhere, signBlocker, signerTitle,
} from "../../Helpers/signatureAccess.mjs";
import {
    afterFailure, afterSuccess, hashPin, lockMessage, lockState, pinProblem, verifyPin, wrongPinMessage,
} from "../../Helpers/signaturePin.mjs";
import { stampAllowed } from "../../Helpers/meetingMinutes.mjs";
import { buildOfficialLetter } from "../../Helpers/officialLetter.mjs";
import { normalizeSignerTitle } from "../../Helpers/teamCertificate.mjs";
import { assetDataUrl, assetPreviewDataUrl, storeAsset } from "../../Helpers/signatureVault.mjs";
import {
    Club, ClubManagement, Members, Message, MessageSignature, Permission, Person,
    SignatureAsset, SignatureAuditLog, SignatureGrant, SignaturePin, Team, User,
} from "../../Models/index.mjs";

const fail = (message, code, extra) => new ApolloError(message, code, extra);

// ---- المستدعي --------------------------------------------------------------

/** من يسأل، وما نطاقه، وهل يدير الإعدادات — يُقرأ مرة في الطلب. */
const loadCaller = async (context) => {
    if (context.__signatureCaller) return context.__signatureCaller;
    const user = context?.user;
    if (!context?.isAuth || !user) throw new AuthenticationError("سجّل الدخول أولاً");

    const role = String(user.role);
    let scope = null;
    let clubManagementRole = null;
    let classification = null;
    let entityName = null;

    if (role === "2" || role === "3") {
        const [clubId, teamId] = await Promise.all([callerClubId(context), callerTeamId(context)]);
        scope = scopeOf({ clubId, teamId: role === "3" ? teamId : null });
    }
    // الصفة من صفّ النطاق نفسه: شخصٌ «رئيس» في فريقٍ ولاعبٌ في آخر لا يدير
    // إعدادات الثاني بصفته في الأول.
    if (role === "2" && user.id_person && scope?.id_club) {
        const mgmt = await ClubManagement.findOne({ where: { id_person: user.id_person, id_club: scope.id_club }, attributes: ["role"] });
        clubManagementRole = mgmt?.role ?? null;
    }
    if (role === "3" && user.id_person && scope?.id_team) {
        const member = await Members.findOne({ where: { id_person: user.id_person, id_team: scope.id_team }, attributes: ["classification"] });
        classification = member?.classification ?? null;
    }
    if (scope?.kind === "team") entityName = (await Team.findByPk(scope.id_team, { attributes: ["name"] }))?.name ?? null;
    else if (scope) entityName = (await Club.findByPk(scope.id_club, { attributes: ["name"] }))?.name ?? null;

    const [permission, person] = await Promise.all([
        Permission.findOne({ where: { id_user: user.id }, attributes: ["permissions"] }),
        user.id_person ? Person.findByPk(user.id_person) : null,
    ]);

    context.__signatureCaller = {
        user,
        scope,
        entityName,
        name: personName(person),
        title: signerTitle({ role, clubManagementRole, classification }),
        isHead: String(clubManagementRole || "") === "1" || classification === "رئيس",
        canManage: Boolean(scope) && canManageSignatures({
            role, clubManagementRole, classification, permissions: permission?.permissions,
        }),
    };
    return context.__signatureCaller;
};

/** المستدعي كما يراه التوقيع — لشهادات الانتساب (Resolvers/TeamCertificate.mjs). */
export const loadSignatureCaller = (context) => loadCaller(context);

const requireScope = (caller) => {
    if (!caller.scope) throw fail("إعدادات التوقيع والختم لحسابات الأندية والفرق", "SIGNATURE_SCOPE_REQUIRED");
    return caller.scope;
};

const requireManager = (caller) => {
    requireScope(caller);
    if (!caller.canManage) throw fail("إدارة التوقيع والختم لمدير الحساب وحده", "SIGNATURE_MANAGE_FORBIDDEN");
};

/**
 * الصفة التي تُكتب في المستند الموقّع: «الصفة في التوقيع» كما حفظها مدير التوقيع لهذا الحساب،
 * وإلا صفته من دوره. واحدةٌ للخطاب والشهادة والاستمارة (2026-12-31): كان الخطاب يكتب صفة الدور
 * («مدير النادي») والشهادة صفة التخويل («رئيس النادي»). grant: تخويله في نطاقه، أو null.
 */
const signingTitle = (caller, grant) => normalizeSignerTitle(grant?.signer_title) || caller.title;

const requestMeta = (context) => ({
    ip: context?.req?.ip || null,
    userAgent: typeof context?.req?.get === "function" ? context.req.get("user-agent") : null,
});

const audit = (context, caller, fields, options) =>
    SignatureAuditLog.create(auditRow({ ...fields, actor: caller.user.id, scope: caller.scope, ...requestMeta(context) }), options);

// ---- الحسابات والصور -------------------------------------------------------

/** حسابات النادي أو الفريق: من يمكن تخويله. */
const accountsOf = async (scope) => {
    if (scope.kind === "team") {
        const members = await Members.findAll({
            where: { id_team: scope.id_team },
            attributes: ["id_person", "classification"],
            include: {
                model: Person, as: "person", required: true,
                include: { model: User, as: "user", required: true, attributes: ["id", "role"] },
            },
        });
        return members
            .filter((member) => String(member.person?.user?.role) === "3")
            .map((member) => ({
                idUser: member.person.user.id,
                name: personName(member.person),
                title: signerTitle({ role: "3", classification: member.classification }),
            }));
    }

    const managers = await ClubManagement.findAll({ where: { id_club: scope.id_club }, attributes: ["id_person", "role"] });
    const ids = managers.map((row) => row.id_person).filter(Boolean);
    if (!ids.length) return [];
    const [people, users] = await Promise.all([
        Person.findAll({ where: { id: ids } }),
        User.findAll({ where: { id_person: ids, role: "2" }, attributes: ["id", "id_person"] }),
    ]);
    return users.map((user) => {
        const mgmt = managers.find((row) => row.id_person === user.id_person);
        return {
            idUser: user.id,
            name: personName(people.find((person) => person.id === user.id_person)),
            title: signerTitle({ role: "2", clubManagementRole: mgmt?.role }),
        };
    });
};

const requireAccountInScope = async (scope, idUser) => {
    const accounts = await accountsOf(scope);
    const account = accounts.find((row) => String(row.idUser) === String(idUser));
    if (!account) throw fail("هذا الحساب ليس من حسابات جهتك", "SIGNATURE_ACCOUNT_NOT_IN_SCOPE");
    return account;
};

const latest = { order: [["createdAt", "DESC"]] };
const entityAsset = (scope, kind) =>
    SignatureAsset.findOne({ where: { ...scopeWhere(scope), kind, id_user: null }, ...latest });
const personalSignature = (scope, idUser) =>
    SignatureAsset.findOne({ where: { ...scopeWhere(scope), kind: "signature", id_user: idUser }, ...latest });

/** صورة التوقيع التي تُستعمل لهذا الحساب: توقيعه هو، وإلا توقيع الجهة. */
const signatureFor = async (scope, idUser) => (await personalSignature(scope, idUser)) || entityAsset(scope, "signature");

const assetInfo = async (asset) => asset
    ? {
        id: asset.id, kind: asset.kind, preview: await assetPreviewDataUrl(asset.file), updatedAt: asset.createdAt,
        nameInImage: Boolean(asset.name_in_image),
    }
    : null;

const pinStatus = (row) => {
    const state = lockState(row);
    return {
        hasPin: Boolean(row?.pin_changed_at),
        locked: state.locked,
        lockedUntil: state.until,
        remaining: state.remaining,
        changedAt: row?.pin_changed_at ?? null,
    };
};

// ---- الإعدادات --------------------------------------------------------------

const settingsFor = async (caller) => {
    const scope = requireScope(caller);
    const me = caller.user.id;
    const [pin, grant, signature, stamp, mine] = await Promise.all([
        SignaturePin.findOne({ where: { id_user: me } }),
        SignatureGrant.findOne({ where: { id_user: me } }),
        entityAsset(scope, "signature"),
        entityAsset(scope, "stamp"),
        personalSignature(scope, me),
    ]);
    const myGrant = grantInScope(grant, scope) ? grant : null;

    const result = {
        scope: scope.kind,
        entityName: caller.entityName,
        canManage: caller.canManage,
        pin: pinStatus(pin),
        me: {
            idUser: me,
            name: caller.name,
            title: caller.title,
            canSign: Boolean(myGrant?.can_sign),
            canStamp: Boolean(myGrant?.can_stamp),
            signerTitle: myGrant?.signer_title ?? null,
            hasPin: Boolean(pin?.pin_changed_at),
            isMe: true,
            personalSignature: await assetInfo(mine),
        },
        // صورة الجهة: معاينتها لمدير الإعدادات، ولغيره «موجودة» فقط.
        signature: caller.canManage
            ? await assetInfo(signature)
            : (signature ? { id: signature.id, kind: "signature", nameInImage: Boolean(signature.name_in_image) } : null),
        stamp: caller.canManage ? await assetInfo(stamp) : (stamp ? { id: stamp.id, kind: "stamp" } : null),
        accounts: [],
        audit: [],
    };
    if (!caller.canManage) return result;

    const accounts = await accountsOf(scope);
    const ids = accounts.map((row) => row.idUser);
    const [grants, pins, personal, log] = await Promise.all([
        SignatureGrant.findAll({ where: { id_user: ids } }),
        SignaturePin.findAll({ where: { id_user: ids }, attributes: ["id_user", "pin_changed_at"] }),
        SignatureAsset.findAll({ where: { ...scopeWhere(scope), kind: "signature", id_user: ids }, ...latest }),
        SignatureAuditLog.findAll({ where: scopeWhere(scope), order: [["createdAt", "DESC"]], limit: 50 }),
    ]);

    result.accounts = await Promise.all(accounts.map(async (account) => {
        const row = grants.find((item) => String(item.id_user) === String(account.idUser));
        const accountGrant = grantInScope(row, scope) ? row : null;
        const asset = personal.find((item) => String(item.id_user) === String(account.idUser));
        return {
            ...account,
            canSign: Boolean(accountGrant?.can_sign),
            canStamp: Boolean(accountGrant?.can_stamp),
            signerTitle: accountGrant?.signer_title ?? null,
            hasPin: Boolean(pins.find((item) => String(item.id_user) === String(account.idUser))?.pin_changed_at),
            isMe: String(account.idUser) === String(me),
            personalSignature: await assetInfo(asset),
        };
    }));

    // سجل الاستخدام بأسماء أصحابه وموضوعات رسائله.
    const userIds = [...new Set(log.flatMap((row) => [row.id_user, row.id_target_user]).filter(Boolean))];
    const messageIds = [...new Set(log.map((row) => row.id_message).filter(Boolean))];
    const [users, messages] = await Promise.all([
        userIds.length ? User.findAll({ where: { id: userIds }, attributes: ["id", "id_person"] }) : [],
        messageIds.length ? Message.findAll({ where: { id: messageIds }, attributes: ["id", "subject"], paranoid: false }) : [],
    ]);
    const people = users.length
        ? await Person.findAll({ where: { id: users.map((user) => user.id_person).filter(Boolean) } })
        : [];
    const nameOf = (idUser) => {
        const user = users.find((row) => String(row.id) === String(idUser));
        return personName(people.find((person) => person.id === user?.id_person));
    };
    result.audit = log.map((row) => ({
        id: row.id,
        action: row.action,
        label: AUDIT_LABELS[row.action] || row.action,
        actorName: nameOf(row.id_user),
        targetName: row.id_target_user ? nameOf(row.id_target_user) : null,
        idMessage: row.id_message,
        subject: messages.find((message) => String(message.id) === String(row.id_message))?.subject ?? null,
        withStamp: row.with_stamp,
        detail: row.detail,
        createdAt: row.createdAt,
    }));
    return result;
};

// ---- الخطاب ----------------------------------------------------------------

const brief = { attributes: ["id", "name", "logo", "id_club"] };
const briefClub = { attributes: ["id", "name", "logo"] };

/** الخطاب لطرفٍ من طرفَي الرسالة — وإلا رفض. */
const letterFor = async (caller, message) => {
    const [clubSender, teamSender, teamReceiver, clubReceiver] = await Promise.all([
        message.id_club_sender ? Club.findByPk(message.id_club_sender, briefClub) : null,
        message.id_team_sender ? Team.findByPk(message.id_team_sender, brief) : null,
        message.id_team_receiver ? Team.findByPk(message.id_team_receiver, brief) : null,
        message.id_club_receiver ? Club.findByPk(message.id_club_receiver, briefClub) : null,
    ]);
    const senderTeamClub = teamSender?.id_club ? await Club.findByPk(teamSender.id_club, briefClub) : null;

    const scope = caller.scope;
    const party = scope
        ? messageParty(message, { clubId: scope.id_club, teamId: scope.id_team }, { senderTeamClub: teamSender?.id_club })
        : null;
    // المسودة لا مستقبِل لها (messageParty): لا يراها إلا مُرسِلها.
    if (!party) throw fail("هذه الرسالة ليست لجهتك", "MESSAGE_FORBIDDEN");

    const signature = await MessageSignature.findOne({ where: { id_message: message.id } });
    const valid = isSignatureValid(signature, message);
    const images = {};
    let nameInImage = false;
    if (signature && valid) {
        // الصورة القديمة تبقى بعد الاستبدال (حذف ليّن): الخطاب بتوقيعه يوم وُقّع.
        const [sigAsset, stampAsset] = await Promise.all([
            SignatureAsset.findByPk(signature.id_signature_asset, { paranoid: false }),
            signature.id_stamp_asset ? SignatureAsset.findByPk(signature.id_stamp_asset, { paranoid: false }) : null,
        ]);
        images.signature = sigAsset ? await assetDataUrl(sigAsset.file) : null;
        images.stamp = stampAsset ? await assetDataUrl(stampAsset.file) : null;
        // الخيار من الصورة التي وُقّع بها، لا من الحالية (Helpers/signatureNameInImage.mjs).
        nameInImage = Boolean(sigAsset?.name_in_image);
    }

    // اسم الحساب المرسل (messages.id_user_sender) — كما يعرضه sender_name في الرسالة.
    let senderName = null;
    if (message.id_user_sender) {
        const user = await User.findByPk(message.id_user_sender, { attributes: ["id_person"] });
        senderName = user?.id_person ? personName(await Person.findByPk(user.id_person)) : null;
    }

    const letter = buildOfficialLetter({
        message, clubSender, teamSender, teamReceiver, clubReceiver, senderTeamClub, signature, valid, images, senderName,
        nameInImage,
    });

    // أزرار التوقيع لجهة الإرسال وحدها.
    let canSign = false;
    let canStamp = false;
    let blocker = null;
    if (party === "sender" && !signature) {
        const [grant, sigAsset, stampAsset, pin] = await Promise.all([
            SignatureGrant.findOne({ where: { id_user: caller.user.id } }),
            signatureFor(scope, caller.user.id),
            entityAsset(scope, "stamp"),
            SignaturePin.findOne({ where: { id_user: caller.user.id } }),
        ]);
        const myGrant = grantInScope(grant, scope) ? grant : null;
        const lock = lockState(pin);
        blocker = signBlocker({
            party, draft: isDraftMessage(message), signed: false, grant: myGrant,
            hasPin: Boolean(pin?.pin_changed_at), locked: lock.locked,
            hasSignatureImage: Boolean(sigAsset), hasStampImage: Boolean(stampAsset),
        });
        if (blocker?.code === "PIN_LOCKED") blocker = { ...blocker, message: lockMessage(lock.until) };
        canSign = !blocker;
        canStamp = canSign && Boolean(myGrant?.can_stamp) && Boolean(stampAsset);
    }

    return { ...letter, party, canSign, canStamp, signBlocker: blocker?.message ?? null };
};

// ---- الرمز -----------------------------------------------------------------

/** كلمة مرور الحساب — للتحقق من الهوية قبل تعيين الرمز أو تغييره. */
const passwordMatches = async (idUser, password) => {
    if (!password) return false;
    try {
        const user = await User.findByPk(idUser, { attributes: ["id", "password"] });
        return Boolean(user?.password) && await bcrypt.compare(String(password), user.password);
    } catch {
        return false;
    }
};

/** محاولةٌ خاطئة: تُعدّ، وتُسجَّل، وقد تقفل. يعيد الخطأ الذي يُرمى. */
const recordFailure = async (context, caller, row, { action, idMessage = null, wrong }) => {
    const next = afterFailure(row);
    const fields = { failed_count: next.failed_count, lock_count: next.lock_count, locked_until: next.locked_until };
    if (row) await row.update(fields);
    else await SignaturePin.create({ id_user: caller.user.id, ...fields });

    await audit(context, caller, { action, idMessage, detail: `بقي ${next.remaining}` });
    if (next.locked) {
        await audit(context, caller, { action: "pin_locked", idMessage, detail: `حتى ${next.locked_until.toISOString()}` });
        return fail(lockMessage(next.locked_until), "PIN_LOCKED", { lockedUntil: next.locked_until });
    }
    return fail(wrong(next.remaining), "WRONG_PIN", { remaining: next.remaining });
};

// ---- التوقيع عند الإرسال ----------------------------------------------------
//
// العميل (2026-12-10): «الختم والتوقيع» زرٌّ في نافذة إضافة الرسالة نفسها، بين
// «حفظ كمسودة» و«المعاينة». فالرسالة تُرسل موقّعة: يُتحقَّق من الرمز وشروط
// التوقيع قبل أن يُكتب شيء (prepareSignOnSend)، ثم يُوقَّع كل صفٍّ يُرسل داخل
// معاملة الإرسال نفسها (applySignOnSend) — فإمّا رسالةٌ موقّعة، وإمّا لا رسالة.

/**
 * يتحقق من الرمز والتخويل والصور قبل الإرسال.
 * @returns {Promise<object>} الموقِّع — يُمرَّر إلى applySignOnSend.
 * @throws ApolloError برسالةٍ تُعرض: الرمز خاطئ، أو مقفل، أو غير مخوّل…
 */
export const prepareSignOnSend = async (context, { pin, withStamp = false } = {}) => {
    try {
        const caller = await loadCaller(context);
        const scope = requireScope(caller);
        const stamping = Boolean(withStamp);
        const [grant, sigAsset, stampAsset, pinRow] = await Promise.all([
            SignatureGrant.findOne({ where: { id_user: caller.user.id } }),
            signatureFor(scope, caller.user.id),
            stamping ? entityAsset(scope, "stamp") : null,
            SignaturePin.scope("withHash").findOne({ where: { id_user: caller.user.id } }),
        ]);
        const lock = lockState(pinRow);
        // الرسالة تُكتب الآن من جهة المستدعي: هو مُرسِلها، وليست مسودة.
        const blocker = signBlocker({
            party: "sender", draft: false, signed: false,
            grant: grantInScope(grant, scope) ? grant : null, withStamp: stamping,
            hasPin: Boolean(pinRow?.pin_hash), locked: lock.locked,
            hasSignatureImage: Boolean(sigAsset), hasStampImage: Boolean(stampAsset),
        });
        if (blocker) {
            if (blocker.code === "PIN_LOCKED") throw fail(lockMessage(lock.until), "PIN_LOCKED", { lockedUntil: lock.until });
            throw fail(blocker.message, blocker.code);
        }
        if (!await verifyPin(pin, pinRow.pin_hash)) {
            throw await recordFailure(context, caller, pinRow, { action: "sign_failed", wrong: wrongPinMessage });
        }
        const title = signingTitle(caller, grantInScope(grant, scope) ? grant : null);
        return { caller, scope, sigAsset, stampAsset, pinRow, withStamp: stamping, title };
    } catch (error) {
        return rethrow("prepareSignOnSend")(error);
    }
};

/**
 * يوقّع الصفوف المكتوبة للتوّ — داخل معاملة الإرسال: إن تعذّر التوقيع لم تُرسل.
 * كل صفٍّ يجب أن يكون من جهة الموقِّع نفسها.
 */
export const applySignOnSend = async (context, signer, rows, transaction) => {
    const { caller, scope, sigAsset, stampAsset, pinRow, withStamp, title } = signer;
    for (const row of rows) {
        if (messageParty(row, { clubId: scope.id_club, teamId: scope.id_team }) !== "sender") {
            throw fail("التوقيع والختم لجهة إرسال الرسالة وحدها", "NOT_SENDER");
        }
    }
    await pinRow.update(afterSuccess(), { transaction });
    for (const row of rows) {
        await MessageSignature.create({
            id_message: row.id,
            id_user: caller.user.id,
            signer_name: caller.name,
            signer_title: title || caller.title,
            id_signature_asset: sigAsset.id,
            id_stamp_asset: withStamp ? stampAsset.id : null,
            with_stamp: withStamp,
            content_hash: contentHash(row),
            id_club: scope.id_club,
            id_team: scope.id_team,
        }, { transaction });
        await audit(context, caller, {
            action: "sign", idMessage: row.id, withStamp,
            detail: `${withStamp ? "توقيع وختم" : "توقيع"} عند الإرسال`,
        }, { transaction });
    }
};

// ---- توقيع محضر الاجتماع -----------------------------------------------------
//
// (وثيقة العميل 2026-12-10، القسم 11) الموقّع في المحضر هو المشارك نفسه في خانته، لا
// الجهة: فلا يحتاج تخويل «التوقيع على المراسلات»، ويكفيه رمز توقيعه. وصورته توقيعه هو؛
// وتوقيع الجهة لمدير النادي أو رئيس الفريق وحده — مقررٌ بلا صورة لا يوقّع بتوقيع غيره.

/**
 * ختم الجهة صاحبة المحضر لهذا الحساب، أو null: خوّلته الجهة نفسها الختمَ ولها ختمٌ مرفوع
 * (MM.stampAllowed). scope: MM.stampScopeOf(meeting).
 */
export const minutesStampFor = async (idUser, scope) => {
    if (!idUser || !scope) return null;
    const [grant, stamp] = await Promise.all([
        SignatureGrant.findOne({ where: { id_user: idUser } }),
        entityAsset(scope, "stamp"),
    ]);
    return stampAllowed({ grant, scope, hasStamp: Boolean(stamp) }) ? stamp : null;
};

/**
 * يتحقق من الرمز قبل توقيع محضر. stampScope: نطاق الجهة صاحبة الاجتماع حين يوقّع معتمِد
 * المحضر (MM.isApprovingSigner) — فيحمل توقيعه ختمها إن خُوِّله؛ وإلا لا ختم.
 * @returns الموقِّع — يُمرَّر إلى recordMinutesSign. stamp: صورة الختم أو null.
 */
export const prepareMinutesSign = async (context, { pin, stampScope = null } = {}) => {
    try {
        const caller = await loadCaller(context);
        const scope = requireScope(caller);
        const [mine, entity, pinRow] = await Promise.all([
            personalSignature(scope, caller.user.id),
            caller.isHead ? entityAsset(scope, "signature") : null,
            SignaturePin.scope("withHash").findOne({ where: { id_user: caller.user.id } }),
        ]);
        if (!pinRow?.pin_hash) throw fail("عيّن رمز التوقيع أولاً — من «إعدادات التوقيع والختم»", "PIN_NOT_SET");
        const lock = lockState(pinRow);
        if (lock.locked) throw fail(lockMessage(lock.until), "PIN_LOCKED", { lockedUntil: lock.until });
        if (!await verifyPin(pin, pinRow.pin_hash)) {
            throw await recordFailure(context, caller, pinRow, { action: "sign_failed", wrong: wrongPinMessage });
        }
        // الختم لا يُدرج إلا بعد الرمز الصحيح، كالتوقيع.
        const stamp = stampScope ? await minutesStampFor(caller.user.id, stampScope) : null;
        return { caller, asset: mine || entity || null, stamp, pinRow };
    } catch (error) {
        return rethrow("prepareMinutesSign")(error);
    }
};

/** يصفّر المحاولات ويسجّل الاستخدام — داخل معاملة التوقيع. */
export const recordMinutesSign = async (context, { caller, pinRow, stamp = null }, detail, transaction) => {
    await pinRow.update(afterSuccess(), { transaction });
    await audit(context, caller, {
        action: "sign_minutes", withStamp: Boolean(stamp), detail: stamp ? `${detail} — مع الختم` : detail,
    }, { transaction });
};

// ---- توقيع شهادات الانتساب -----------------------------------------------------
//
// (العميل، 2026-12-20) يوقّعها من النادي حسابٌ مخوَّل بالتوقيع، برمزه، كما في المراسلات:
// الرمز يُتحقَّق منه مرةً واحدة، ثم تُوقَّع كل الشهادات المختارة في معاملةٍ واحدة. والختم
// يُضاف حين يخوّله تخويله ويكون مرفوعاً. والصفة «الصفة في التوقيع» من تخويله، وإلا
// صفته من دوره.

/**
 * ما يمنع المستدعي من توقيع وثيقةٍ باسم جهته الآن — بلا رمز: تخويله في نطاقه، ورمزه، وصورة
 * توقيعه. والختم يُضاف حين يخوّله تخويله ويكون مرفوعاً. للشهادات (النادي) والاستمارات (الفريق
 * أو النادي) معاً: طريق توقيعٍ واحد.
 */
const documentSignerParts = async (caller) => {
    const scope = requireScope(caller);
    const [grant, sigAsset, stampAsset, pinRow] = await Promise.all([
        SignatureGrant.findOne({ where: { id_user: caller.user.id } }),
        signatureFor(scope, caller.user.id),
        entityAsset(scope, "stamp"),
        SignaturePin.scope("withHash").findOne({ where: { id_user: caller.user.id } }),
    ]);
    const myGrant = grantInScope(grant, scope) ? grant : null;
    const lock = lockState(pinRow);
    let blocker = signBlocker({
        party: "sender", draft: false, signed: false, grant: myGrant, withStamp: false,
        hasPin: Boolean(pinRow?.pin_hash), locked: lock.locked,
        hasSignatureImage: Boolean(sigAsset), hasStampImage: Boolean(stampAsset),
    });
    if (blocker?.code === "PIN_LOCKED") blocker = { ...blocker, message: lockMessage(lock.until) };
    const withStamp = Boolean(myGrant?.can_stamp) && Boolean(stampAsset);
    return { scope, grant: myGrant, sigAsset, stampAsset: withStamp ? stampAsset : null, pinRow, lock, blocker, withStamp };
};

/** ما يمنع المستدعي من توقيع الشهادات الآن — بلا رمز. */
const certificateSignerParts = async (caller) => {
    const scope = requireScope(caller);
    if (scope.kind !== "club") throw fail("شهادات الانتساب يوقّعها النادي", "CERTIFICATE_CLUB_ONLY");
    return documentSignerParts(caller);
};

/** هل يوقّع المستدعي شهادات الانتساب الآن؟ { canSign, blocker, withStamp } — بلا رمز. */
export const certificateSignerState = async (context) => {
    try {
        const caller = await loadCaller(context);
        if (caller.scope?.kind !== "club") {
            return { canSign: false, withStamp: false, blocker: "شهادات الانتساب يوقّعها النادي" };
        }
        const parts = await certificateSignerParts(caller);
        return { canSign: !parts.blocker, withStamp: !parts.blocker && parts.withStamp, blocker: parts.blocker?.message ?? null };
    } catch (error) {
        return rethrow("certificateSignerState")(error);
    }
};

/**
 * يتحقق من التخويل والصورة والرمز قبل توقيع الشهادات.
 * @returns {Promise<object>} الموقِّع — يُمرَّر إلى issueCertificates و recordCertificateSign.
 */
export const prepareCertificateSign = async (context, { pin } = {}) => {
    try {
        const caller = await loadCaller(context);
        const parts = await certificateSignerParts(caller);
        if (parts.blocker) {
            if (parts.blocker.code === "PIN_LOCKED") {
                throw fail(parts.blocker.message, "PIN_LOCKED", { lockedUntil: parts.lock.until });
            }
            throw fail(parts.blocker.message, parts.blocker.code);
        }
        if (!await verifyPin(pin, parts.pinRow.pin_hash)) {
            throw await recordFailure(context, caller, parts.pinRow, { action: "sign_failed", wrong: wrongPinMessage });
        }
        return {
            caller,
            scope: parts.scope,
            idUser: caller.user.id,
            name: caller.name,
            // الصفة كما اختارها مدير التوقيع لهذا الحساب، وإلا صفته من دوره.
            title: signingTitle(caller, parts.grant),
            sigAsset: parts.sigAsset,
            stampAsset: parts.stampAsset,
            withStamp: parts.withStamp,
            pinRow: parts.pinRow,
        };
    } catch (error) {
        return rethrow("prepareCertificateSign")(error);
    }
};

/** يصفّر المحاولات ويسجّل كل شهادةٍ وُقّعت — داخل معاملة التوقيع. */
export const recordCertificateSign = async (context, signer, certificates, transaction) => {
    await signer.pinRow.update(afterSuccess(), { transaction });
    for (const certificate of certificates) {
        await audit(context, signer.caller, {
            action: "sign_certificate", withStamp: signer.withStamp,
            detail: `${certificate.serial || ""} — ${certificate.team_name || ""} — ${certificate.year}`,
        }, { transaction });
    }
};

// ---- توقيع الاستمارات الإلكترونية -------------------------------------------------
//
// (العميل، 2026-12-20) الفريق يوقّع بمفوَّضه وختمه، ثم النادي. الطريق نفسه الذي توقّع به
// الشهادات: الرمز والتخويل والصفة والختم وسجل التدقيق (Resolvers/EForm.mjs).

/** هل يوقّع المستدعي باسم جهته الآن؟ { canSign, blocker, withStamp, scope } — بلا رمز. */
export const documentSignerState = async (context) => {
    try {
        const caller = await loadCaller(context);
        if (!caller.scope) return { canSign: false, withStamp: false, blocker: "التوقيع لحسابات الأندية والفرق", scope: null };
        const parts = await documentSignerParts(caller);
        return {
            canSign: !parts.blocker, withStamp: !parts.blocker && parts.withStamp,
            blocker: parts.blocker?.message ?? null, scope: parts.scope,
        };
    } catch (error) {
        return rethrow("documentSignerState")(error);
    }
};

/**
 * يتحقق من التخويل والصورة والرمز قبل توقيع وثيقةٍ باسم جهة المستدعي.
 * @returns {Promise<object>} الموقِّع — كما يعيده prepareCertificateSign، ومعه نطاقه.
 */
export const prepareDocumentSign = async (context, { pin } = {}) => {
    try {
        const caller = await loadCaller(context);
        const parts = await documentSignerParts(caller);
        if (parts.blocker) {
            if (parts.blocker.code === "PIN_LOCKED") {
                throw fail(parts.blocker.message, "PIN_LOCKED", { lockedUntil: parts.lock.until });
            }
            throw fail(parts.blocker.message, parts.blocker.code);
        }
        if (!await verifyPin(pin, parts.pinRow.pin_hash)) {
            throw await recordFailure(context, caller, parts.pinRow, { action: "sign_failed", wrong: wrongPinMessage });
        }
        return {
            caller,
            scope: parts.scope,
            idUser: caller.user.id,
            name: caller.name,
            title: signingTitle(caller, parts.grant),
            sigAsset: parts.sigAsset,
            stampAsset: parts.stampAsset,
            withStamp: parts.withStamp,
            pinRow: parts.pinRow,
        };
    } catch (error) {
        return rethrow("prepareDocumentSign")(error);
    }
};

/** يصفّر المحاولات ويسجّل التوقيع — داخل معاملة التوقيع. */
export const recordDocumentSign = async (context, signer, { action = "sign_eform", detail }, transaction) => {
    await signer.pinRow.update(afterSuccess(), { transaction });
    await audit(context, signer.caller, { action, withStamp: signer.withStamp, detail }, { transaction });
};

// رموز أخطاء الخزنة (signatureVault.mjs): رسائلها عربية مكتوبة للمستخدم.
const VAULT_CODES = ["INVALID_UPLOAD", "INVALID_SIGNATURE_IMAGE", "ASSET_TOO_LARGE"];

const rethrow = (where) => (error) => {
    if (error instanceof ApolloError || error instanceof AuthenticationError) throw error;
    if (VAULT_CODES.includes(error?.code)) throw fail(error.message, error.code);
    logger.error(`Signature.${where}: ${error?.message || error}`);
    throw fail("تعذّر إتمام العملية", "SIGNATURE_ERROR");
};

// ---- المحلِّلات --------------------------------------------------------------

export const resolvers = {
    Query: {
        signatureSettings: async (obj, args, context) => {
            try {
                return await settingsFor(await loadCaller(context));
            } catch (error) {
                return rethrow("signatureSettings")(error);
            }
        },

        officialLetter: async (obj, { idMessage }, context) => {
            try {
                const caller = await loadCaller(context);
                const message = await Message.findByPk(idMessage);
                if (!message) throw fail("الرسالة غير موجودة", "MESSAGE_NOT_FOUND");
                return await letterFor(caller, message);
            } catch (error) {
                return rethrow("officialLetter")(error);
            }
        },
    },

    Mutation: {
        uploadSignatureAsset: async (obj, { kind, file, idUser, nameInImage = false }, context) => {
            try {
                const caller = await loadCaller(context);
                const scope = requireScope(caller);
                const forUser = idUser || null;
                const self = forUser && String(forUser) === String(caller.user.id);

                // المدير يرفع صور الجهة وتوقيع أي حساب فيها؛ والموقّع المخوَّل يرفع توقيعه هو.
                if (!caller.canManage) {
                    const grant = await SignatureGrant.findOne({ where: { id_user: caller.user.id } });
                    if (!(self && kind === "signature" && grantInScope(grant, scope) && grant.can_sign)) {
                        throw fail("رفع صور التوقيع والختم لمدير الحساب وحده", "SIGNATURE_MANAGE_FORBIDDEN");
                    }
                } else if (forUser) {
                    await requireAccountInScope(scope, forUser);
                }

                const stored = await storeAsset(file, { kind, forUser: Boolean(forUser) });
                const where = { ...scopeWhere(scope), kind, id_user: forUser };
                await DB.transaction(async (transaction) => {
                    const replaced = await SignatureAsset.destroy({ where, transaction });
                    await SignatureAsset.create({
                        kind, file: stored.file, id_club: scope.id_club, id_team: scope.id_team,
                        id_user: forUser, id_uploader: caller.user.id,
                        // للتوقيع وحده: صورةٌ فيها اسم الموقّع وصفته. والصورة الجديدة مطفأة ما لم يُطلب.
                        name_in_image: kind === "signature" && Boolean(nameInImage),
                    }, { transaction });
                    await audit(context, caller, {
                        action: "asset_uploaded", idTargetUser: forUser,
                        detail: `${kind === "stamp" ? "الختم" : "التوقيع"}${replaced ? " — استبدال" : ""}`,
                    }, { transaction });
                });
                return await settingsFor(caller);
            } catch (error) {
                return rethrow("uploadSignatureAsset")(error);
            }
        },

        removeSignatureAsset: async (obj, { kind, idUser }, context) => {
            try {
                const caller = await loadCaller(context);
                const scope = requireScope(caller);
                const forUser = idUser || null;
                const self = forUser && String(forUser) === String(caller.user.id);
                if (!caller.canManage && !(self && kind === "signature")) {
                    throw fail("حذف صور التوقيع والختم لمدير الحساب وحده", "SIGNATURE_MANAGE_FORBIDDEN");
                }
                if (caller.canManage && forUser) await requireAccountInScope(scope, forUser);

                // حذفٌ ليّن: الملف يبقى للخطابات التي وُقّعت به.
                const removed = await SignatureAsset.destroy({ where: { ...scopeWhere(scope), kind, id_user: forUser } });
                if (removed) {
                    await audit(context, caller, {
                        action: "asset_removed", idTargetUser: forUser, detail: kind === "stamp" ? "الختم" : "التوقيع",
                    });
                }
                return await settingsFor(caller);
            } catch (error) {
                return rethrow("removeSignatureAsset")(error);
            }
        },

        // «الصورة فيها الاسم والصفة، لا تكتبهما تحتها» على صورة التوقيع الحالية — بعد الرفع أيضاً
        // (العميل، 2026-12-31). ويسري على ما وُقّع بها من قبل: المستند يحمل id_signature_asset.
        setSignatureNameInImage: async (obj, { nameInImage, idUser }, context) => {
            try {
                const caller = await loadCaller(context);
                const scope = requireScope(caller);
                const forUser = idUser || null;
                const self = forUser && String(forUser) === String(caller.user.id);
                // كالحذف: المدير لصور الجهة وتوقيع كل حسابٍ فيها، وصاحب التوقيع لتوقيعه هو.
                if (!caller.canManage && !self) {
                    throw fail("إعدادات صور التوقيع لمدير الحساب وحده", "SIGNATURE_MANAGE_FORBIDDEN");
                }
                if (caller.canManage && forUser) await requireAccountInScope(scope, forUser);

                const asset = forUser ? await personalSignature(scope, forUser) : await entityAsset(scope, "signature");
                if (!asset) throw fail("ارفع صورة التوقيع أولاً", "SIGNATURE_IMAGE_MISSING");
                const wanted = Boolean(nameInImage);
                if (Boolean(asset.name_in_image) !== wanted) {
                    await DB.transaction(async (transaction) => {
                        await asset.update({ name_in_image: wanted }, { transaction });
                        await audit(context, caller, {
                            action: "asset_name_option", idTargetUser: forUser,
                            detail: wanted ? "الصورة فيها الاسم والصفة — لا يُكتبان تحتها" : "يُكتب الاسم والصفة تحت التوقيع",
                        }, { transaction });
                    });
                }
                return await settingsFor(caller);
            } catch (error) {
                return rethrow("setSignatureNameInImage")(error);
            }
        },

        setSignatureGrant: async (obj, { idUser, canSign, canStamp, signerTitle }, context) => {
            try {
                const caller = await loadCaller(context);
                requireManager(caller);
                const scope = caller.scope;
                await requireAccountInScope(scope, idUser);

                const grant = normalizeGrant({ canSign, canStamp });
                const values = { ...grant, id_club: scope.id_club, id_team: scope.id_team, id_granted_by: caller.user.id };
                // «الصفة في التوقيع» تُحفظ حين تُرسل، وإلا تبقى كما هي (مفاتيح التوقيع والختم لا تمحوها).
                const titled = signerTitle !== undefined;
                if (titled) values.signer_title = normalizeSignerTitle(signerTitle);
                const existing = await SignatureGrant.findOne({ where: { id_user: idUser } });
                // تخويلٌ في جهةٍ أخرى لا يحمل صفته إلى هذه.
                if (existing && !titled && !grantInScope(existing, scope)) values.signer_title = null;
                if (existing) await existing.update(values);
                else await SignatureGrant.create({ id_user: idUser, ...values });

                await audit(context, caller, {
                    action: "grant_changed", idTargetUser: idUser,
                    detail: `توقيع: ${grant.can_sign ? "نعم" : "لا"}، ختم: ${grant.can_stamp ? "نعم" : "لا"}`
                        + (titled ? `، الصفة: ${values.signer_title || "من الدور"}` : ""),
                });
                return await settingsFor(caller);
            } catch (error) {
                return rethrow("setSignatureGrant")(error);
            }
        },

        setSignaturePin: async (obj, { newPin, currentPin, password }, context) => {
            try {
                const caller = await loadCaller(context);
                requireScope(caller);
                const problem = pinProblem(newPin);
                if (problem) throw fail(problem, "BAD_PIN");

                const row = await SignaturePin.scope("withHash").findOne({ where: { id_user: caller.user.id } });
                const state = lockState(row);
                if (state.locked) throw fail(lockMessage(state.until), "PIN_LOCKED", { lockedUntil: state.until });

                // التحقق من الهوية: الرمز الحالي أو كلمة مرور الحساب؛ وأول مرة كلمة المرور.
                const hasPin = Boolean(row?.pin_hash);
                if (!password && !(hasPin && currentPin)) {
                    throw fail(hasPin ? "أدخل الرمز الحالي أو كلمة مرور الحساب" : "أدخل كلمة مرور الحساب لتعيين الرمز أول مرة", "IDENTITY_REQUIRED");
                }
                const verified = hasPin && currentPin
                    ? await verifyPin(currentPin, row.pin_hash)
                    : await passwordMatches(caller.user.id, password);
                if (!verified) {
                    throw await recordFailure(context, caller, row, {
                        action: "pin_change_failed",
                        wrong: (remaining) => (hasPin && currentPin ? wrongPinMessage(remaining) : `كلمة المرور غير صحيحة${remaining ? ` — بقيت ${remaining} محاولات` : ""}`),
                    });
                }
                if (hasPin && await verifyPin(newPin, row.pin_hash)) {
                    throw fail("الرمز الجديد هو الرمز الحالي نفسه", "BAD_PIN");
                }

                const values = { pin_hash: await hashPin(newPin), pin_changed_at: new Date(), ...afterSuccess() };
                if (row) await row.update(values);
                else await SignaturePin.create({ id_user: caller.user.id, ...values });
                await audit(context, caller, { action: hasPin ? "pin_changed" : "pin_set" });

                return pinStatus(await SignaturePin.findOne({ where: { id_user: caller.user.id } }));
            } catch (error) {
                return rethrow("setSignaturePin")(error);
            }
        },

        signMessage: async (obj, { idMessage, pin, withStamp = false }, context) => {
            try {
                const caller = await loadCaller(context);
                const scope = requireScope(caller);
                const message = await Message.findByPk(idMessage);
                if (!message) throw fail("الرسالة غير موجودة", "MESSAGE_NOT_FOUND");

                const teamSender = message.id_team_sender
                    ? await Team.findByPk(message.id_team_sender, { attributes: ["id", "id_club"] })
                    : null;
                const party = messageParty(message, { clubId: scope.id_club, teamId: scope.id_team }, { senderTeamClub: teamSender?.id_club });

                const [existing, grant, sigAsset, stampAsset, pinRow] = await Promise.all([
                    MessageSignature.findOne({ where: { id_message: message.id } }),
                    SignatureGrant.findOne({ where: { id_user: caller.user.id } }),
                    signatureFor(scope, caller.user.id),
                    withStamp ? entityAsset(scope, "stamp") : null,
                    SignaturePin.scope("withHash").findOne({ where: { id_user: caller.user.id } }),
                ]);
                const lock = lockState(pinRow);
                const blocker = signBlocker({
                    party, draft: isDraftMessage(message), signed: Boolean(existing),
                    grant: grantInScope(grant, scope) ? grant : null, withStamp: Boolean(withStamp),
                    hasPin: Boolean(pinRow?.pin_hash), locked: lock.locked,
                    hasSignatureImage: Boolean(sigAsset), hasStampImage: Boolean(stampAsset),
                });
                if (blocker) {
                    if (blocker.code === "PIN_LOCKED") throw fail(lockMessage(lock.until), "PIN_LOCKED", { lockedUntil: lock.until });
                    throw fail(blocker.message, blocker.code);
                }

                // الصورتان لا تُدرجان إلا بعد الرمز الصحيح.
                if (!await verifyPin(pin, pinRow.pin_hash)) {
                    throw await recordFailure(context, caller, pinRow, { action: "sign_failed", idMessage: message.id, wrong: wrongPinMessage });
                }

                try {
                    await DB.transaction(async (transaction) => {
                        await pinRow.update(afterSuccess(), { transaction });
                        await MessageSignature.create({
                            id_message: message.id,
                            id_user: caller.user.id,
                            signer_name: caller.name,
                            signer_title: signingTitle(caller, grantInScope(grant, scope) ? grant : null),
                            id_signature_asset: sigAsset.id,
                            id_stamp_asset: withStamp ? stampAsset.id : null,
                            with_stamp: Boolean(withStamp),
                            content_hash: contentHash(message),
                            id_club: scope.id_club,
                            id_team: scope.id_team,
                        }, { transaction });
                        // كل استخدامٍ يُسجَّل — وإن تعذّر التسجيل لم يُوقَّع.
                        await audit(context, caller, {
                            action: "sign", idMessage: message.id, withStamp: Boolean(withStamp),
                            detail: withStamp ? "توقيع وختم" : "توقيع",
                        }, { transaction });
                    });
                } catch (error) {
                    if (error?.name === "SequelizeUniqueConstraintError") throw fail("الرسالة موقّعة من قبل", "ALREADY_SIGNED");
                    throw error;
                }

                return await letterFor(caller, message);
            } catch (error) {
                return rethrow("signMessage")(error);
            }
        },
    },
};
