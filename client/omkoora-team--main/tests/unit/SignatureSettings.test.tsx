// «إعدادات التوقيع والختم» (العميل، 2026-12-08): رفع الصور والتحقق منها،
// وتعيين الرمز بعد التحقق من الهوية، وتخويل الحسابات — والخادم يقرّر ما يُعرض.
import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 15_000 });

const h = vi.hoisted(() => ({
    load: vi.fn(),
    settingsResult: { data: undefined as any, loading: false, error: undefined as any },
    upload: vi.fn(),
    remove: vi.fn(),
    grant: vi.fn(),
    savePin: vi.fn(),
    nameInImage: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useSignatureSettings: () => [h.load, h.settingsResult],
    useUploadSignatureAsset: () => [h.upload, { loading: false }],
    useRemoveSignatureAsset: () => [h.remove, { loading: false }],
    useSetSignatureGrant: () => [h.grant, { loading: false }],
    useSetSignatureNameInImage: () => [h.nameInImage, { loading: false }],
    useSetSignaturePin: () => [h.savePin, { loading: false }],
}));

import { NAME_IN_IMAGE_LABEL, SignatureSettingsModal } from "../../components/Messages/SignatureSettingsModal";

const PREVIEW = "data:image/jpeg;base64,/9j/PREVIEW=";

const settings = (extra: Record<string, unknown> = {}) => ({
    scope: "club",
    entityName: "نادي التجربة",
    canManage: true,
    me: { idUser: "u-1", name: "خالد المدير", title: "مدير النادي", canSign: true, canStamp: true, hasPin: false, isMe: true, personalSignature: null },
    pin: { hasPin: false, locked: false, lockedUntil: null, remaining: 5, changedAt: null },
    signature: null,
    stamp: { id: "a-2", kind: "stamp", preview: PREVIEW, updatedAt: "2026-12-08 09:00" },
    accounts: [
        { idUser: "u-1", name: "خالد المدير", title: "مدير النادي", canSign: true, canStamp: true, hasPin: false, isMe: true, personalSignature: null },
        { idUser: "u-2", name: "سعيد المشرف", title: "إدارة النادي", canSign: false, canStamp: false, hasPin: false, isMe: false, personalSignature: null },
    ],
    audit: [
        { id: "l-1", action: "sign", label: "توقيع رسالة", actorName: "خالد المدير", targetName: null, idMessage: "m-1", subject: "طلب اعتماد", withStamp: true, detail: "توقيع وختم", createdAt: "2026-12-08 10:00" },
    ],
    ...extra,
});

const renderModal = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <SignatureSettingsModal opened onClose={vi.fn()} />
    </MantineProvider>,
);

const png = (name = "sig.png", size = 2000) => {
    const file = new File([new Uint8Array(size)], name, { type: name.endsWith(".pdf") ? "application/pdf" : "image/png" });
    return file;
};

beforeEach(() => {
    Object.values(h).forEach((value: any) => typeof value?.mockReset === "function" && value.mockReset());
    h.settingsResult.data = { signatureSettings: settings() };
    h.settingsResult.error = undefined;
});

describe("SignatureSettingsModal — PIN", () => {
    it("loads the settings when opened", async () => {
        renderModal();
        expect(h.load).toHaveBeenCalled();
        expect(await screen.findByText(/إعدادات التوقيع والختم — نادي التجربة/)).toBeInTheDocument();
        expect(screen.getByText("غير مُعيَّن")).toBeInTheDocument();
    });

    it("checks the new PIN before sending it", async () => {
        renderModal();
        const dialog = await screen.findByRole("dialog");
        const fill = (label: string, value: string) => fireEvent.change(within(dialog).getByLabelText(label), { target: { value } });

        fill("الرمز الجديد (6 أرقام)", "123456");
        fill("تأكيد الرمز الجديد", "123456");
        fireEvent.click(within(dialog).getByRole("button", { name: "تعيين الرمز" }));
        expect(await within(dialog).findByText(/متسلسل/)).toBeInTheDocument();

        fill("الرمز الجديد (6 أرقام)", "382917");
        fill("تأكيد الرمز الجديد", "382910");
        fireEvent.click(within(dialog).getByRole("button", { name: "تعيين الرمز" }));
        expect(await within(dialog).findByText("الرمزان غير متطابقين")).toBeInTheDocument();

        // أول مرة: كلمة مرور الحساب لازمة.
        fill("تأكيد الرمز الجديد", "382917");
        fireEvent.click(within(dialog).getByRole("button", { name: "تعيين الرمز" }));
        expect(await within(dialog).findByText(/أدخل كلمة مرور الحساب/)).toBeInTheDocument();
        expect(h.savePin).not.toHaveBeenCalled();
    });

    it("sets the first PIN with the account password", async () => {
        h.savePin.mockResolvedValueOnce({ data: { setSignaturePin: { hasPin: true, locked: false, lockedUntil: null, remaining: 5, changedAt: "2026-12-08 11:00" } } });
        renderModal();
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("الرمز الجديد (6 أرقام)"), { target: { value: "382917" } });
        fireEvent.change(within(dialog).getByLabelText("تأكيد الرمز الجديد"), { target: { value: "382917" } });
        fireEvent.change(within(dialog).getByLabelText(/كلمة مرور الحساب/), { target: { value: "account-pass" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "تعيين الرمز" }));

        await waitFor(() => expect(h.savePin).toHaveBeenCalledWith({
            variables: { newPin: "382917", currentPin: null, password: "account-pass" },
        }));
        expect(await within(dialog).findByText("عُيِّن رمز التوقيع")).toBeInTheDocument();
        expect(within(dialog).getByText(/مُعيَّن — 2026-12-08 11:00/)).toBeInTheDocument();
        expect((within(dialog).getByLabelText("الرمز الجديد (6 أرقام)") as HTMLInputElement).value).toBe("");
    });

    it("changes an existing PIN with the current one, and shows the server's refusal", async () => {
        h.settingsResult.data = { signatureSettings: settings({ pin: { hasPin: true, locked: false, lockedUntil: null, remaining: 5, changedAt: "2026-12-01 09:00" } }) };
        h.savePin.mockRejectedValueOnce({ graphQLErrors: [{ message: "رمز التوقيع غير صحيح — بقيت 4 محاولات قبل القفل" }] });
        renderModal();
        const dialog = await screen.findByRole("dialog");
        fireEvent.change(within(dialog).getByLabelText("الرمز الجديد (6 أرقام)"), { target: { value: "582039" } });
        fireEvent.change(within(dialog).getByLabelText("تأكيد الرمز الجديد"), { target: { value: "582039" } });
        fireEvent.change(within(dialog).getByLabelText("الرمز الحالي"), { target: { value: "382918" } });
        fireEvent.click(within(dialog).getByRole("button", { name: "تغيير الرمز" }));

        await waitFor(() => expect(h.savePin).toHaveBeenCalledWith({
            variables: { newPin: "582039", currentPin: "382918", password: null },
        }));
        expect(await within(dialog).findByText(/بقيت 4 محاولات/)).toBeInTheDocument();
        expect((within(dialog).getByLabelText("الرمز الحالي") as HTMLInputElement).value).toBe("");
    });

    it("cannot change a locked PIN", async () => {
        h.settingsResult.data = { signatureSettings: settings({ pin: { hasPin: true, locked: true, lockedUntil: "2026-12-08 12:15", remaining: 0, changedAt: "2026-12-01 09:00" } }) };
        renderModal();
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByText(/مقفل حتى 2026-12-08 12:15/)).toBeInTheDocument();
        expect(within(dialog).getByRole("button", { name: "تغيير الرمز" })).toBeDisabled();
    });
});

describe("SignatureSettingsModal — images and accounts", () => {
    it("rejects a file that is not a PNG or JPEG before uploading", async () => {
        renderModal();
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /التوقيع والختم/ }));
        fireEvent.change(within(dialog).getByLabelText("صورة التوقيع"), { target: { files: [png("sig.pdf")] } });
        expect(await within(dialog).findByText("الصورة PNG أو JPG فقط")).toBeInTheDocument();
        fireEvent.change(within(dialog).getByLabelText("صورة التوقيع"), { target: { files: [png("big.png", 3 * 1024 * 1024)] } });
        expect(await within(dialog).findByText(/أكبر من 2 ميغابايت/)).toBeInTheDocument();
        expect(h.upload).not.toHaveBeenCalled();
    });

    it("uploads the signature and shows the striped preview the server returns", async () => {
        const after = settings({ signature: { id: "a-3", kind: "signature", preview: PREVIEW, updatedAt: "2026-12-08 11:30" } });
        h.upload.mockResolvedValueOnce({ data: { uploadSignatureAsset: after } });
        renderModal();
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /التوقيع والختم/ }));
        expect(within(dialog).getByAltText("معاينة الختم الرسمي")).toHaveAttribute("src", PREVIEW);

        const file = png("sig.png");
        fireEvent.change(within(dialog).getByLabelText("صورة التوقيع"), { target: { files: [file] } });
        await waitFor(() => expect(h.upload).toHaveBeenCalledWith({ variables: { kind: "signature", file, idUser: null, nameInImage: false } }));
        expect(await within(dialog).findByText("حُفظت صورة التوقيع")).toBeInTheDocument();
        expect(within(dialog).getByAltText("معاينة صورة التوقيع")).toHaveAttribute("src", PREVIEW);
    });

    it("replaces the stamp", async () => {
        h.upload.mockResolvedValueOnce({ data: { uploadSignatureAsset: settings() } });
        renderModal();
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /التوقيع والختم/ }));
        expect(within(dialog).getByRole("button", { name: /استبدال/ })).toBeInTheDocument();
        const file = png("stamp.png");
        fireEvent.change(within(dialog).getByLabelText("صورة الختم"), { target: { files: [file] } });
        await waitFor(() => expect(h.upload).toHaveBeenCalledWith({ variables: { kind: "stamp", file, idUser: null, nameInImage: false } }));
    });

    it("grants an account the signature", async () => {
        h.grant.mockResolvedValueOnce({ data: { setSignatureGrant: settings() } });
        renderModal();
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /الحسابات المخوّلة/ }));
        expect(within(dialog).getByLabelText("ختم سعيد المشرف")).toBeDisabled();
        fireEvent.click(within(dialog).getByLabelText("توقيع سعيد المشرف"));
        await waitFor(() => expect(h.grant).toHaveBeenCalledWith({ variables: { idUser: "u-2", canSign: true, canStamp: false } }));
    });

    it("shows the usage log to the manager", async () => {
        renderModal();
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /سجل الاستخدام/ }));
        expect(within(dialog).getByText("توقيع رسالة")).toBeInTheDocument();
        expect(within(dialog).getByText("طلب اعتماد")).toBeInTheDocument();
    });

    it("shows an account that does not manage only its PIN and its own signature", async () => {
        h.settingsResult.data = {
            signatureSettings: settings({ canManage: false, signature: { id: "a-1", kind: "signature" }, stamp: null, accounts: [], audit: [] }),
        };
        renderModal();
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).queryByRole("tab", { name: /الحسابات المخوّلة/ })).toBeNull();
        expect(within(dialog).queryByRole("tab", { name: /سجل الاستخدام/ })).toBeNull();
        fireEvent.click(within(dialog).getByRole("tab", { name: /توقيعي/ }));
        const file = png("mine.png");
        h.upload.mockResolvedValueOnce({ data: { uploadSignatureAsset: settings({ canManage: false }) } });
        fireEvent.change(within(dialog).getByLabelText("توقيعي الخاص"), { target: { files: [file] } });
        await waitFor(() => expect(h.upload).toHaveBeenCalledWith({ variables: { kind: "signature", file, idUser: "u-1", nameInImage: false } }));
    });

    it("explains a refusal from the server", async () => {
        h.settingsResult.data = undefined;
        h.settingsResult.error = { graphQLErrors: [{ message: "إعدادات التوقيع والختم لحسابات الأندية والفرق" }] };
        renderModal();
        expect(await screen.findByText("إعدادات التوقيع والختم لحسابات الأندية والفرق")).toBeInTheDocument();
    });
});

// «الصورة فيها الاسم والصفة، لا تكتبهما تحتها» (العميل، 2026-12-31): خيارٌ على صورة التوقيع.
describe("SignatureSettingsModal — الصورة فيها الاسم والصفة", () => {
    const imagesTab = async () => {
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /التوقيع والختم/ }));
        return dialog;
    };

    it("قبل الرفع: يُرسل الخيار مع الصورة ولا يُحفظ وحده", async () => {
        h.upload.mockResolvedValueOnce({ data: { uploadSignatureAsset: settings() } });
        renderModal();
        const dialog = await imagesTab();
        const box = within(dialog).getByRole("checkbox", { name: NAME_IN_IMAGE_LABEL });
        expect(box).not.toBeChecked();
        fireEvent.click(box);
        expect(box).toBeChecked();
        expect(h.nameInImage).not.toHaveBeenCalled();
        const file = png("sig.png");
        fireEvent.change(within(dialog).getByLabelText("صورة التوقيع"), { target: { files: [file] } });
        await waitFor(() => expect(h.upload).toHaveBeenCalledWith({ variables: { kind: "signature", file, idUser: null, nameInImage: true } }));
    });

    it("بعد الرفع: يُحفظ على الصورة نفسها، كما يعيده الخادم", async () => {
        const signature = { id: "a-3", kind: "signature", preview: PREVIEW, updatedAt: "2026-12-08 11:30", nameInImage: false };
        h.settingsResult.data = { signatureSettings: settings({ signature }) };
        h.nameInImage.mockResolvedValueOnce({ data: { setSignatureNameInImage: settings({ signature: { ...signature, nameInImage: true } }) } });
        renderModal();
        const dialog = await imagesTab();
        fireEvent.click(within(dialog).getByRole("checkbox", { name: NAME_IN_IMAGE_LABEL }));
        await waitFor(() => expect(h.nameInImage).toHaveBeenCalledWith({ variables: { nameInImage: true, idUser: null } }));
        expect(await within(dialog).findByText("لن يُكتب الاسم والصفة تحت هذه الصورة")).toBeInTheDocument();
        expect(within(dialog).getByRole("checkbox", { name: NAME_IN_IMAGE_LABEL })).toBeChecked();
    });

    it("والختم لا خيار له", async () => {
        renderModal();
        const dialog = await imagesTab();
        expect(within(dialog).getAllByRole("checkbox", { name: NAME_IN_IMAGE_LABEL })).toHaveLength(1);
    });

    it("والتوقيع الخاص لحسابٍ من جدول الحسابات", async () => {
        const personal = { id: "a-9", kind: "signature", preview: PREVIEW, updatedAt: "2026-12-08 12:00", nameInImage: true };
        const base = settings();
        h.settingsResult.data = {
            signatureSettings: { ...base, accounts: base.accounts.map((row: any) => (row.idUser === "u-2" ? { ...row, personalSignature: personal } : row)) },
        };
        h.nameInImage.mockResolvedValueOnce({ data: { setSignatureNameInImage: settings() } });
        renderModal();
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /الحسابات المخوّلة/ }));
        const box = within(dialog).getByRole("checkbox", { name: new RegExp(`^${NAME_IN_IMAGE_LABEL} — `) });
        expect(box).toBeChecked();
        fireEvent.click(box);
        await waitFor(() => expect(h.nameInImage).toHaveBeenCalledWith({ variables: { nameInImage: false, idUser: "u-2" } }));
    });
});

// «الصفة في التوقيع» و«بيانات الشهادة» (العميل، 2026-12-20): شهادة الانتساب تُطبع بصفة موقّعها.
describe("SignatureSettingsModal — شهادة الانتساب", () => {
    const renderWith = (certificateInfo?: React.ReactNode) => render(
        <MantineProvider theme={{ dir: "rtl" }}>
            <SignatureSettingsModal opened onClose={vi.fn()} certificateInfo={certificateInfo} />
        </MantineProvider>,
    );

    it("يحفظ «الصفة في التوقيع» لحسابٍ مخوَّل حين تتغيّر", async () => {
        h.settingsResult.data = { signatureSettings: settings() };
        h.grant.mockResolvedValueOnce({ data: { setSignatureGrant: settings() } });
        renderWith();
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /الحسابات المخوّلة/ }));
        const field = within(dialog).getByLabelText("الصفة في التوقيع لـخالد المدير");
        fireEvent.change(field, { target: { value: "رئيس النادي" } });
        fireEvent.blur(field);
        await waitFor(() => expect(h.grant).toHaveBeenCalledWith({
            variables: { idUser: "u-1", canSign: true, canStamp: true, signerTitle: "رئيس النادي" },
        }));
        expect(within(dialog).getByLabelText("الصفة في التوقيع لـسعيد المشرف")).toBeDisabled();
    });

    it("ولا يرسل شيئاً حين لا تتغيّر", async () => {
        h.settingsResult.data = { signatureSettings: settings({ accounts: [{ ...settings().accounts[0], signerTitle: "أمين السر" }] }) };
        renderWith();
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /الحسابات المخوّلة/ }));
        const field = within(dialog).getByLabelText("الصفة في التوقيع لـخالد المدير") as HTMLInputElement;
        expect(field.value).toBe("أمين السر");
        fireEvent.blur(field);
        expect(h.grant).not.toHaveBeenCalled();
    });

    it("والفريق لا صفة له في الشهادات ولا بيانات شهادة", async () => {
        h.settingsResult.data = { signatureSettings: settings({ scope: "team" }) };
        renderWith(<div>نموذج البيانات</div>);
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).queryByRole("tab", { name: /بيانات الشهادة/ })).toBeNull();
        fireEvent.click(within(dialog).getByRole("tab", { name: /الحسابات المخوّلة/ }));
        expect(within(dialog).queryByLabelText("الصفة في التوقيع لـخالد المدير")).toBeNull();
    });

    it("و«بيانات الشهادة» تبويبٌ لمدير إعدادات النادي", async () => {
        h.settingsResult.data = { signatureSettings: settings() };
        renderWith(<div>نموذج البيانات</div>);
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByRole("tab", { name: /بيانات الشهادة/ }));
        expect(within(dialog).getByText("نموذج البيانات")).toBeInTheDocument();
    });
});
