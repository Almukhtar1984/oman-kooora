// «إعدادات التوقيع والختم» — في المراسلات، لكل نادٍ وفريق.
//
// العميل (2026-12-08): «رفع صورة التوقيع وصورة الختم الرسمي وتعديلها
// واستبدالها، وتحديد التوقيع والختم لكل حساب حسب الصلاحيات، ورمز من ستة أرقام
// يغيّره صاحبه بعد التحقق من هويته، وتسجيل كل استخدام».
//
// الخادم يقرّر ما يُعرض: مدير الحساب يرى الصور والحسابات والسجل، وغيره يرى
// رمزه وتوقيعه الخاص إن خُوِّل. والمعاينة مخطّطة مصغّرة عمداً — الصورة النظيفة
// لا تخرج إلا في خطابٍ موقّع برمزه.
// «الصفة في التوقيع» لكل حسابٍ مخوَّل، و«بيانات الشهادة» للنادي: شهادة الانتساب
// (العميل، 2026-12-20) تُطبع بصفة موقّعها — «رئيس النادي» — وبقرار إشهار النادي.
// و«الصورة فيها الاسم والصفة» على كل صورة توقيع (العميل، 2026-12-31): لا يُكتبان تحتها في
// الخطاب والشهادة والمحضر والاستمارة، ويسري على ما وُقّع بالصورة نفسها من قبل.
// الملف نفسه في لوحتَي النادي والفريق.

import React, { useEffect, useState } from "react";
import {
    Alert, Autocomplete, Badge, Box, Button, Center, Checkbox, FileButton, Group, Image, Loader, Modal, Paper, PasswordInput,
    SegmentedControl, SimpleGrid, Stack, Switch, Table, Tabs, Text,
} from "@mantine/core";
import { AlertCircle, CircleCheck, FileDescription, History, Key, RubberStamp, Signature, Trash, Upload, Users } from "tabler-icons-react";

import {
    useRemoveSignatureAsset, useSetSignatureGrant, useSetSignatureNameInImage, useSetSignaturePin, useSignatureSettings,
    useUploadSignatureAsset,
} from "../../graphql";
import { assetFileProblem, errorMessage, normalizePin, pinProblem } from "../../lib/helpers/signaturePin";

type Props = {
    opened: boolean;
    onClose: () => void;
    /** «بيانات الشهادة» — تبويبٌ لمدير إعدادات النادي حين يُمرَّر. */
    certificateInfo?: React.ReactNode;
};

/** ما يقترحه حقل «الصفة في التوقيع» — والكتابة الحرّة مقبولة. */
export const SIGNER_TITLE_SUGGESTIONS = ["رئيس النادي", "نائب رئيس النادي", "أمين السر"];

/** «الصفة في التوقيع» لحساب: تُحفظ حين تتغيّر ويغادرها المؤشّر أو يُختار اقتراح. */
const SignerTitleField = ({ account, busy, onSave }: {
    account: any;
    busy?: boolean;
    onSave: (title: string) => void;
}) => {
    const saved = account.signerTitle || "";
    const [value, setValue] = useState(saved);
    useEffect(() => { setValue(saved); }, [saved]);
    const commit = (next: string) => { if (next.trim() !== saved.trim()) onSave(next.trim()); };
    return (
        <Autocomplete
            aria-label={`الصفة في التوقيع لـ${account.name || ""}`}
            placeholder={account.title || "رئيس النادي"}
            data={SIGNER_TITLE_SUGGESTIONS}
            value={value}
            onChange={setValue}
            onItemSubmit={(item) => commit(item.value)}
            onBlur={() => commit(value)}
            disabled={busy || !account.canSign}
            size="xs"
            maxLength={100}
            withinPortal
            sx={{ minWidth: 150 }}
        />
    );
};

type Notice = { color: "green" | "red"; text: string } | null;

export const NAME_IN_IMAGE_LABEL = "الصورة فيها الاسم والصفة، لا تكتبهما تحتها";
const NAME_IN_IMAGE_HINT = "في الخطاب والشهادة والمحضر والاستمارة — وفيما وُقّع بهذه الصورة من قبل.";

/** «الصورة فيها الاسم والصفة»: قبل الرفع يُرسل معه، وبعده يُحفظ على الصورة نفسها. */
type NameOption = { checked: boolean; busy?: boolean; onChange: (checked: boolean) => void; label?: string };

const NameInImageBox = ({ option, compact = false }: { option: NameOption; compact?: boolean }) => (
    <Checkbox
        size="xs"
        label={compact ? "فيها الاسم والصفة" : NAME_IN_IMAGE_LABEL}
        description={compact ? undefined : NAME_IN_IMAGE_HINT}
        aria-label={option.label || NAME_IN_IMAGE_LABEL}
        checked={option.checked}
        disabled={option.busy}
        onChange={(event) => option.onChange(event.currentTarget.checked)}
    />
);

const ACCEPT = "image/png,image/jpeg";

// الملف نفسه يُختار مرةً ثانية بعد رفضه — والمتصفح لا يرسل «تغيّر» لقيمةٍ لم تتغيّر.
const clearPicked = (event: React.MouseEvent<HTMLInputElement>) => {
    event.currentTarget.value = "";
};

/** صورة مرفوعة: معاينتها، ورفعٌ أو استبدال، وحذف — وللتوقيع «الصورة فيها الاسم والصفة». */
const AssetCard = ({ title, hint, asset, label, busy, onPick, onRemove, nameOption }: {
    title: string;
    hint: string;
    asset: any;
    label: string;
    busy?: boolean;
    onPick: (file: File | null) => void;
    onRemove: () => void;
    nameOption?: NameOption;
}) => (
    <Paper withBorder radius="md" p="md">
        <Stack spacing={8}>
            <Text weight={700} size="sm">{title}</Text>
            <Text size="xs" color="dimmed">{hint}</Text>
            <Center sx={{ height: 120, background: "#F8FAFC", borderRadius: 8, border: "1px dashed #CBD5E1" }}>
                {asset?.preview
                    ? <Image src={asset.preview} alt={`معاينة ${title}`} height={110} fit="contain" />
                    : <Text size="xs" color="dimmed">{asset ? "مرفوعة" : "لم تُرفع بعد"}</Text>}
            </Center>
            {asset?.updatedAt && <Text size="xs" color="dimmed">آخر تحديث: {asset.updatedAt}</Text>}
            {nameOption && <NameInImageBox option={nameOption} />}
            <Group spacing={6}>
                <FileButton onChange={onPick} accept={ACCEPT} inputProps={{ "aria-label": label, onClick: clearPicked }}>
                    {(props) => (
                        <Button {...props} size="xs" leftIcon={<Upload size={14} />} loading={busy}>
                            {asset ? "استبدال" : "رفع صورة"}
                        </Button>
                    )}
                </FileButton>
                {asset && (
                    <Button size="xs" variant="subtle" color="red" leftIcon={<Trash size={14} />} onClick={onRemove}>
                        حذف
                    </Button>
                )}
            </Group>
        </Stack>
    </Paper>
);

export const SignatureSettingsModal = ({ opened, onClose, certificateInfo }: Props) => {
    const [load, { data, loading, error }] = useSignatureSettings();
    const [uploadAsset] = useUploadSignatureAsset();
    const [removeAsset] = useRemoveSignatureAsset();
    const [setGrant] = useSetSignatureGrant();
    const [setNameInImage] = useSetSignatureNameInImage();
    // الخيار قبل رفع صورةٍ أولى: يُرسل معها (المفتاح: الحساب، و"" لتوقيع الجهة).
    const [pendingName, setPendingName] = useState<Record<string, boolean>>({});
    const [savePin, { loading: savingPin }] = useSetSignaturePin();

    const [settings, setSettings] = useState<any>(null);
    const [tab, setTab] = useState<string | null>("pin");
    const [notice, setNotice] = useState<Notice>(null);
    const [busy, setBusy] = useState<string | null>(null);

    // نموذج الرمز
    const [newPin, setNewPin] = useState("");
    const [confirmPin, setConfirmPin] = useState("");
    const [verifyBy, setVerifyBy] = useState<string>("pin");
    const [currentPin, setCurrentPin] = useState("");
    const [password, setPassword] = useState("");
    const [pinError, setPinError] = useState<string | null>(null);

    useEffect(() => {
        if (!opened) return;
        setNotice(null);
        setTab("pin");
        load();
    }, [opened]);

    useEffect(() => {
        if (data?.signatureSettings) setSettings(data.signatureSettings);
    }, [data]);

    const clearPinForm = () => {
        setNewPin("");
        setConfirmPin("");
        setCurrentPin("");
        setPassword("");
    };

    const closeModal = () => {
        clearPinForm();
        setPinError(null);
        onClose();
    };

    /** عمليةٌ تعيد الإعدادات كاملة: تُعرض كما أعادها الخادم. */
    const run = async (key: string, field: string, promise: () => Promise<any>, ok: string) => {
        setBusy(key);
        setNotice(null);
        try {
            const result = await promise();
            const next = result?.data?.[field];
            if (next) setSettings(next);
            setNotice({ color: "green", text: ok });
        } catch (failure) {
            setNotice({ color: "red", text: errorMessage(failure) });
        } finally {
            setBusy(null);
        }
    };

    const pick = (kind: "signature" | "stamp", idUser: string | null = null) => (file: File | null) => {
        if (!file) return;
        const problem = assetFileProblem(file);
        if (problem) {
            setNotice({ color: "red", text: problem });
            return;
        }
        const ok = kind === "stamp" ? "حُفظ الختم الرسمي" : "حُفظت صورة التوقيع";
        // الصورة الجديدة بالخيار كما يراه المستخدم على البطاقة.
        const nameInImage = kind === "signature" ? nameChecked(idUser) : false;
        run(`${kind}:${idUser || ""}`, "uploadSignatureAsset",
            () => uploadAsset({ variables: { kind, file, idUser, nameInImage } }), ok);
    };

    /** صورة التوقيع الحالية: توقيع الجهة (بلا حساب)، أو توقيع الحساب الخاص. */
    const signatureOf = (idUser: string | null) => {
        if (!idUser) return settings?.signature || null;
        const account = (settings?.accounts || []).find((row: any) => row.idUser === idUser);
        if (account) return account.personalSignature || null;
        return idUser === settings?.me?.idUser ? settings?.me?.personalSignature || null : null;
    };

    const nameChecked = (idUser: string | null) => {
        const asset = signatureOf(idUser);
        return asset ? Boolean(asset.nameInImage) : Boolean(pendingName[idUser || ""]);
    };

    const nameOption = (idUser: string | null = null, label?: string): NameOption => ({
        checked: nameChecked(idUser),
        busy: busy === `name:${idUser || ""}`,
        label,
        onChange: (checked) => {
            if (!signatureOf(idUser)) {
                setPendingName((prev) => ({ ...prev, [idUser || ""]: checked }));
                return;
            }
            run(`name:${idUser || ""}`, "setSignatureNameInImage",
                () => setNameInImage({ variables: { nameInImage: checked, idUser } }),
                checked ? "لن يُكتب الاسم والصفة تحت هذه الصورة" : "يُكتب الاسم والصفة تحت التوقيع");
        },
    });

    const drop = (kind: "signature" | "stamp", idUser: string | null = null) => () =>
        run(`${kind}:${idUser || ""}`, "removeSignatureAsset",
            () => removeAsset({ variables: { kind, idUser } }), "حُذفت الصورة");

    const grant = (idUser: string, canSign: boolean, canStamp: boolean, signerTitle?: string) =>
        run(`grant:${idUser}`, "setSignatureGrant",
            () => setGrant({ variables: { idUser, canSign, canStamp: canSign && canStamp, ...(signerTitle === undefined ? {} : { signerTitle }) } }),
            signerTitle === undefined ? "حُفظ التخويل" : "حُفظت الصفة في التوقيع");

    const hasPin = Boolean(settings?.pin?.hasPin);
    const byPassword = !hasPin || verifyBy === "password";

    const submitPin = async () => {
        const problem = pinProblem(newPin);
        if (problem) return setPinError(problem);
        if (normalizePin(newPin) !== normalizePin(confirmPin)) return setPinError("الرمزان غير متطابقين");
        if (byPassword && !password) return setPinError("أدخل كلمة مرور الحساب للتحقق من هويتك");
        if (!byPassword && !currentPin) return setPinError("أدخل الرمز الحالي للتحقق من هويتك");
        setPinError(null);
        try {
            const result = await savePin({
                variables: {
                    newPin,
                    currentPin: byPassword ? null : currentPin,
                    password: byPassword ? password : null,
                },
            });
            const pin = result?.data?.setSignaturePin;
            if (pin) setSettings((prev: any) => (prev ? { ...prev, pin, me: { ...prev.me, hasPin: true } } : prev));
            clearPinForm();
            setNotice({ color: "green", text: hasPin ? "تغيّر رمز التوقيع" : "عُيِّن رمز التوقيع" });
        } catch (failure) {
            setCurrentPin("");
            setPassword("");
            setPinError(errorMessage(failure, "تعذّر حفظ الرمز"));
        }
    };

    const me = settings?.me;
    const manage = Boolean(settings?.canManage);
    const pin = settings?.pin;
    // الصفة في التوقيع وبيانات الشهادة للنادي: الشهادات يوقّعها النادي.
    const clubScope = settings?.scope === "club";
    const showsCertificateInfo = manage && clubScope && Boolean(certificateInfo);

    const pinStatus = !pin ? null : pin.locked
        ? <Badge color="red" variant="light">مقفل حتى {pin.lockedUntil}</Badge>
        : pin.hasPin
            ? <Badge color="green" variant="light">مُعيَّن{pin.changedAt ? ` — ${pin.changedAt}` : ""}</Badge>
            : <Badge color="gray" variant="light">غير مُعيَّن</Badge>;

    return (
        <Modal
            opened={opened}
            onClose={closeModal}
            centered
            size="xl"
            title={(
                <Group spacing={8}>
                    <Signature size={20} />
                    <Text weight={700}>إعدادات التوقيع والختم{settings?.entityName ? ` — ${settings.entityName}` : ""}</Text>
                </Group>
            )}
            styles={{ header: { direction: "rtl" }, body: { direction: "rtl" } }}
        >
            {loading && !settings && <Center py="xl"><Loader size="sm" /></Center>}
            {error && !settings && (
                <Alert color="red" icon={<AlertCircle size={16} />}>{errorMessage(error, "تعذّر تحميل الإعدادات")}</Alert>
            )}

            {settings && (
                <Stack spacing="md">
                    {notice && (
                        <Alert
                            color={notice.color}
                            icon={notice.color === "green" ? <CircleCheck size={16} /> : <AlertCircle size={16} />}
                            withCloseButton
                            onClose={() => setNotice(null)}
                        >
                            {notice.text}
                        </Alert>
                    )}

                    <Group spacing={6}>
                        <Text size="sm">حسابك:</Text>
                        <Badge color={me?.canSign ? "blue" : "gray"} variant="light">{me?.canSign ? "مخوَّل بالتوقيع" : "غير مخوَّل بالتوقيع"}</Badge>
                        {me?.canStamp && <Badge color="blue" variant="light">مخوَّل بالختم</Badge>}
                        {clubScope && me?.canSign && me?.signerTitle && <Badge color="gray" variant="light">الصفة: {me.signerTitle}</Badge>}
                    </Group>

                    <Tabs value={tab} onTabChange={setTab}>
                        <Tabs.List>
                            <Tabs.Tab value="pin" icon={<Key size={16} />}>رمز التوقيع</Tabs.Tab>
                            {manage && <Tabs.Tab value="images" icon={<RubberStamp size={16} />}>التوقيع والختم</Tabs.Tab>}
                            {manage && <Tabs.Tab value="accounts" icon={<Users size={16} />}>الحسابات المخوّلة</Tabs.Tab>}
                            {!manage && me?.canSign && <Tabs.Tab value="mine" icon={<Signature size={16} />}>توقيعي</Tabs.Tab>}
                            {showsCertificateInfo && <Tabs.Tab value="certificate" icon={<FileDescription size={16} />}>بيانات الشهادة</Tabs.Tab>}
                            {manage && <Tabs.Tab value="audit" icon={<History size={16} />}>سجل الاستخدام</Tabs.Tab>}
                        </Tabs.List>

                        <Tabs.Panel value="pin" pt="md">
                            <Stack spacing="sm" maw={460}>
                                <Group spacing={8}><Text size="sm" weight={600}>حال الرمز:</Text>{pinStatus}</Group>
                                <Text size="xs" color="dimmed">
                                    الرمز ستة أرقام يُطلب عند كل توقيع. يُحفظ مشفّراً لا يطّلع عليه أحد — ولا إدارة
                                    المنصة. وبعد خمس محاولات خاطئة يُقفل مؤقتاً. إن نسيته فغيّره بكلمة مرور حسابك.
                                </Text>
                                <PasswordInput
                                    label="الرمز الجديد (6 أرقام)"
                                    inputMode="numeric"
                                    maxLength={6}
                                    autoComplete="new-password"
                                    value={newPin}
                                    onChange={(event) => setNewPin(event.currentTarget.value)}
                                />
                                <PasswordInput
                                    label="تأكيد الرمز الجديد"
                                    inputMode="numeric"
                                    maxLength={6}
                                    autoComplete="new-password"
                                    value={confirmPin}
                                    onChange={(event) => setConfirmPin(event.currentTarget.value)}
                                />
                                {hasPin && (
                                    <SegmentedControl
                                        value={verifyBy}
                                        onChange={setVerifyBy}
                                        data={[
                                            { value: "pin", label: "التحقق بالرمز الحالي" },
                                            { value: "password", label: "التحقق بكلمة مرور الحساب" },
                                        ]}
                                    />
                                )}
                                {byPassword ? (
                                    <PasswordInput
                                        label="كلمة مرور الحساب"
                                        description={hasPin ? undefined : "للتحقق من هويتك قبل تعيين الرمز أول مرة"}
                                        autoComplete="current-password"
                                        value={password}
                                        onChange={(event) => setPassword(event.currentTarget.value)}
                                    />
                                ) : (
                                    <PasswordInput
                                        label="الرمز الحالي"
                                        inputMode="numeric"
                                        maxLength={6}
                                        autoComplete="off"
                                        value={currentPin}
                                        onChange={(event) => setCurrentPin(event.currentTarget.value)}
                                    />
                                )}
                                {pinError && <Alert color="red" icon={<AlertCircle size={16} />}>{pinError}</Alert>}
                                <Group>
                                    <Button leftIcon={<Key size={16} />} loading={savingPin} onClick={submitPin} disabled={pin?.locked}>
                                        {hasPin ? "تغيير الرمز" : "تعيين الرمز"}
                                    </Button>
                                </Group>
                            </Stack>
                        </Tabs.Panel>

                        {manage && (
                            <Tabs.Panel value="images" pt="md">
                                <Stack spacing="sm">
                                    <Text size="xs" color="dimmed">
                                        الصور محفوظة في خزنةٍ خاصة على الخادم لا تُنزَّل برابط، ولا تظهر إلا في خطابٍ وُقّع
                                        برمزه. المعاينة هنا مصغّرة ومخطّطة عمداً. PNG بخلفيةٍ شفافة أفضل، حتى 2 ميغابايت.
                                    </Text>
                                    <SimpleGrid cols={2} breakpoints={[{ maxWidth: "sm", cols: 1 }]}>
                                        <AssetCard
                                            title="صورة التوقيع"
                                            hint="تُستعمل لكل حسابٍ مخوَّل ليس له توقيعٌ خاص."
                                            asset={settings.signature}
                                            label="صورة التوقيع"
                                            busy={busy === "signature:"}
                                            onPick={pick("signature")}
                                            onRemove={drop("signature")}
                                            nameOption={nameOption(null)}
                                        />
                                        <AssetCard
                                            title="الختم الرسمي"
                                            hint="ختم الجهة كلها، يضيفه المخوَّل بالختم عند التوقيع."
                                            asset={settings.stamp}
                                            label="صورة الختم"
                                            busy={busy === "stamp:"}
                                            onPick={pick("stamp")}
                                            onRemove={drop("stamp")}
                                        />
                                    </SimpleGrid>
                                </Stack>
                            </Tabs.Panel>
                        )}

                        {manage && (
                            <Tabs.Panel value="accounts" pt="md">
                                <Text size="xs" color="dimmed" mb="sm">
                                    من يوقّع ومن يختم. الختم يمرّ مع التوقيع. ولكل حسابٍ أن يكون له توقيعه الخاص بدل
                                    توقيع الجهة. والرمز يعيّنه صاحب الحساب نفسه.
                                    {clubScope && " و«الصفة في التوقيع» تُطبع تحت الاسم في شهادات الانتساب، و«النادي» فيها اسم ناديك."}
                                </Text>
                                <Box sx={{ overflowX: "auto" }}>
                                    <Table verticalSpacing="sm" striped>
                                        <thead>
                                            <tr>
                                                <th>الحساب</th>
                                                <th>يوقّع</th>
                                                <th>يختم</th>
                                                {clubScope && <th>الصفة في التوقيع</th>}
                                                <th>الرمز</th>
                                                <th>توقيعه الخاص</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {(settings.accounts || []).map((account: any) => (
                                                <tr key={account.idUser}>
                                                    <td>
                                                        <Text size="sm" weight={600}>{account.name || "حساب بلا اسم"}{account.isMe ? " (أنت)" : ""}</Text>
                                                        {account.title && <Text size="xs" color="dimmed">{account.title}</Text>}
                                                    </td>
                                                    <td>
                                                        <Switch
                                                            aria-label={`توقيع ${account.name || ""}`}
                                                            checked={Boolean(account.canSign)}
                                                            disabled={busy === `grant:${account.idUser}`}
                                                            onChange={(event) => grant(account.idUser, event.currentTarget.checked, Boolean(account.canStamp))}
                                                        />
                                                    </td>
                                                    <td>
                                                        <Switch
                                                            aria-label={`ختم ${account.name || ""}`}
                                                            checked={Boolean(account.canStamp)}
                                                            disabled={!account.canSign || busy === `grant:${account.idUser}`}
                                                            onChange={(event) => grant(account.idUser, true, event.currentTarget.checked)}
                                                        />
                                                    </td>
                                                    {clubScope && (
                                                        <td>
                                                            <SignerTitleField
                                                                account={account}
                                                                busy={busy === `grant:${account.idUser}`}
                                                                onSave={(title) => grant(account.idUser, Boolean(account.canSign), Boolean(account.canStamp), title)}
                                                            />
                                                        </td>
                                                    )}
                                                    <td>
                                                        <Badge color={account.hasPin ? "green" : "gray"} variant="light">
                                                            {account.hasPin ? "مُعيَّن" : "بلا رمز"}
                                                        </Badge>
                                                    </td>
                                                    <td>
                                                        <Group spacing={6} noWrap>
                                                            {account.personalSignature?.preview && (
                                                                <Image src={account.personalSignature.preview} alt="" width={64} height={36} fit="contain" />
                                                            )}
                                                            <FileButton onChange={pick("signature", account.idUser)} accept={ACCEPT} inputProps={{ "aria-label": `توقيع خاص لـ${account.name || ""}`, onClick: clearPicked }}>
                                                                {(props) => (
                                                                    <Button {...props} size="xs" variant="light" loading={busy === `signature:${account.idUser}`}>
                                                                        {account.personalSignature ? "استبدال" : "رفع"}
                                                                    </Button>
                                                                )}
                                                            </FileButton>
                                                            {account.personalSignature && (
                                                                <Button size="xs" variant="subtle" color="red" onClick={drop("signature", account.idUser)}>حذف</Button>
                                                            )}
                                                        </Group>
                                                        {account.personalSignature && (
                                                            <Box mt={4}>
                                                                <NameInImageBox compact option={nameOption(account.idUser, `${NAME_IN_IMAGE_LABEL} — ${account.name || ""}`)} />
                                                            </Box>
                                                        )}
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </Table>
                                </Box>
                            </Tabs.Panel>
                        )}

                        {!manage && me?.canSign && (
                            <Tabs.Panel value="mine" pt="md">
                                <Box maw={360}>
                                    <AssetCard
                                        title="توقيعي الخاص"
                                        hint="يُستعمل بدل توقيع الجهة في الرسائل التي توقّعها أنت."
                                        asset={me.personalSignature}
                                        label="توقيعي الخاص"
                                        busy={busy === `signature:${me.idUser}`}
                                        onPick={pick("signature", me.idUser)}
                                        onRemove={drop("signature", me.idUser)}
                                        nameOption={nameOption(me.idUser)}
                                    />
                                </Box>
                            </Tabs.Panel>
                        )}

                        {showsCertificateInfo && (
                            <Tabs.Panel value="certificate" pt="md">
                                {certificateInfo}
                            </Tabs.Panel>
                        )}

                        {manage && (
                            <Tabs.Panel value="audit" pt="md">
                                {(settings.audit || []).length === 0
                                    ? <Text size="sm" color="dimmed">لا استخدام مسجّل بعد.</Text>
                                    : (
                                        <Box sx={{ overflowX: "auto" }}>
                                            <Table verticalSpacing="xs" fontSize="xs" striped>
                                                <thead>
                                                    <tr><th>التاريخ</th><th>الإجراء</th><th>الحساب</th><th>الرسالة / الحساب المعني</th><th>تفاصيل</th></tr>
                                                </thead>
                                                <tbody>
                                                    {settings.audit.map((entry: any) => (
                                                        <tr key={entry.id}>
                                                            <td>{entry.createdAt}</td>
                                                            <td>
                                                                <Badge
                                                                    size="sm"
                                                                    variant="light"
                                                                    color={/^sign(_|$)/.test(entry.action) && !/failed/.test(entry.action) ? "green" : /failed|locked/.test(entry.action) ? "red" : "gray"}
                                                                >
                                                                    {entry.label}
                                                                </Badge>
                                                            </td>
                                                            <td>{entry.actorName || "—"}</td>
                                                            <td>{entry.subject || entry.targetName || "—"}</td>
                                                            <td>{entry.detail || ""}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </Table>
                                        </Box>
                                    )}
                            </Tabs.Panel>
                        )}
                    </Tabs>
                </Stack>
            )}
        </Modal>
    );
};
