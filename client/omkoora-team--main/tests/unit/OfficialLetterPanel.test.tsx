// الخطاب الرسمي في الرسالة: التوقيع برمزٍ خاطئ ثم صحيح، والمعاينة والطباعة
// بالتوقيع وبدونه (العميل، 2026-12-08).
import React from "react";
import { MantineProvider } from "@mantine/core";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 15_000 });

const SIG = "data:image/png;base64,iVBORw0KGgoSIG=";
const STAMP = "data:image/png;base64,iVBORw0KGgoSTAMP=";

const h = vi.hoisted(() => ({
    getLetter: vi.fn(),
    letterResult: { data: undefined as any, loading: false, error: undefined as any },
    signMessage: vi.fn(),
}));

vi.mock("../../graphql", () => ({
    useOfficialLetter: () => [h.getLetter, h.letterResult],
    useSignMessage: () => [h.signMessage, { loading: false }],
}));

import { OfficialLetterPanel } from "../../components/Messages/OfficialLetterPanel";

// بيئة الاختبار بلا localStorage (Node يحجبه بلا --localstorage-file): مخزنٌ في الذاكرة.
const memoryStorage = () => {
    const items = new Map<string, string>();
    return {
        getItem: (key: string) => (items.has(key) ? items.get(key)! : null),
        setItem: (key: string, value: string) => { items.set(key, String(value)); },
        removeItem: (key: string) => { items.delete(key); },
        clear: () => items.clear(),
        key: (index: number) => Array.from(items.keys())[index] ?? null,
        get length() { return items.size; },
    };
};
Object.defineProperty(window, "localStorage", { value: memoryStorage(), configurable: true });

const letter = (extra: Record<string, unknown> = {}) => ({
    id: "m-1",
    reference: null,
    date: "2026-12-08",
    subject: "طلب اعتماد",
    bodyHtml: "<p>نص الخطاب</p>",
    clubName: "نادي التجربة",
    clubLogo: "club.png",
    teamName: "فريق الأمل",
    teamLogo: "team.png",
    senderParty: "فريق الأمل",
    recipientName: "نادي التجربة",
    recipientLine: "الفاضل/ رئيس نادي التجربة المحترم",
    senderName: null,
    senderTitle: null,
    signed: false,
    signatureValid: false,
    signedAt: null,
    withStamp: false,
    signatureImage: null,
    stampImage: null,
    party: "sender",
    canSign: true,
    canStamp: true,
    signBlocker: null,
    ...extra,
});

const signedLetter = letter({
    signed: true, signatureValid: true, withStamp: true, signatureImage: SIG, stampImage: STAMP,
    senderName: "سالم العامري", senderTitle: "رئيس الفريق", signedAt: "2026-12-08 10:00", canSign: false, canStamp: false,
});

const renderPanel = () => render(
    <MantineProvider theme={{ dir: "rtl" }}>
        <OfficialLetterPanel idMessage="m-1" opened />
    </MantineProvider>,
);

const previewDoc = () => (document.querySelector('iframe[title="معاينة الخطاب الرسمي"]') as HTMLIFrameElement | null)?.getAttribute("srcdoc") || "";
const pinInputs = (dialog: HTMLElement) => Array.from(dialog.querySelectorAll("input")).filter((input) => input.type === "password");
const typePin = (dialog: HTMLElement, pin: string) => fireEvent.change(pinInputs(dialog)[0], { target: { value: pin } });

beforeEach(() => {
    h.getLetter.mockReset();
    h.signMessage.mockReset();
    h.letterResult.data = { officialLetter: letter() };
    h.letterResult.error = undefined;
    document.querySelectorAll("iframe").forEach((frame) => frame.remove());
});

describe("OfficialLetterPanel", () => {
    // حجم الخط بجانب زر الطباعة (العميل، 2026-12-31): 16 افتراضياً، ويتذكّره المتصفح.
    it("يختار حجم الخط فيتغيّر الخطاب ويُحفظ", () => {
        window.localStorage.clear();
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: /معاينة الخطاب/ }));
        expect(previewDoc()).toContain("font-size: 16pt");
        fireEvent.click(screen.getByLabelText("18"));
        expect(previewDoc()).toContain("font-size: 18pt");
        expect(window.localStorage.getItem("omk.letterFontSize")).toBe("18");
    });

    it("ويفتح بالحجم المحفوظ", () => {
        window.localStorage.setItem("omk.letterFontSize", "14");
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: /معاينة الخطاب/ }));
        expect(previewDoc()).toContain("font-size: 14pt");
        window.localStorage.clear();
    });

    it("asks the server for the letter of the opened message", () => {
        renderPanel();
        expect(h.getLetter).toHaveBeenCalledWith({ variables: { idMessage: "m-1" } });
        expect(screen.getByText("غير موقّعة")).toBeInTheDocument();
    });

    it("previews an unsigned letter without a signature or stamp", () => {
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: /معاينة الخطاب/ }));
        const doc = previewDoc();
        expect(doc).toContain("نادي التجربة");
        expect(doc).not.toContain('class="signature"');
        expect(doc).not.toContain('class="stamp"');
        // معزول: لا سكربت من نصّ الرسالة يعمل.
        expect(document.querySelector('iframe[title="معاينة الخطاب الرسمي"]')?.getAttribute("sandbox")).toBe("allow-same-origin allow-modals");
    });

    it("previews and prints a signed letter with its signature and stamp", () => {
        h.letterResult.data = { officialLetter: signedLetter };
        renderPanel();
        expect(screen.getByText("موقّعة ومختومة")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /^توقيع/ })).toBeNull();

        fireEvent.click(screen.getByRole("button", { name: /معاينة الخطاب/ }));
        expect(previewDoc()).toContain(`<img class="signature" src="${SIG}"`);
        expect(previewDoc()).toContain(`<img class="stamp" src="${STAMP}"`);

        fireEvent.click(screen.getByRole("button", { name: /طباعة الخطاب الرسمي/ }));
        const printFrame = Array.from(document.querySelectorAll("iframe")).find((frame) => frame.getAttribute("aria-hidden") === "true");
        expect(printFrame).toBeTruthy();
        expect(printFrame!.getAttribute("sandbox")).toBe("allow-same-origin allow-modals");
        expect(printFrame!.getAttribute("srcdoc") || (printFrame as any).srcdoc).toContain(SIG);
    });

    it("says why the sender cannot sign yet", () => {
        h.letterResult.data = { officialLetter: letter({ canSign: false, canStamp: false, signBlocker: "عيّن رمز التوقيع أولاً" }) };
        renderPanel();
        expect(screen.queryByRole("button", { name: /^توقيع/ })).toBeNull();
        expect(screen.getByText(/عيّن رمز التوقيع أولاً/)).toBeInTheDocument();
    });

    it("does not offer to sign a draft", () => {
        h.letterResult.data = { officialLetter: letter({ canSign: false, canStamp: false, signBlocker: "المسودة لا تُوقَّع — أرسلها أولاً ثم وقّعها" }) };
        renderPanel();
        expect(screen.queryByRole("button", { name: /^توقيع/ })).toBeNull();
        expect(screen.getByText(/المسودة لا تُوقَّع/)).toBeInTheDocument();
    });

    it("prints the transaction number and date", () => {
        h.letterResult.data = { officialLetter: letter({ reference: "MSG-2026-000123" }) };
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: /طباعة الخطاب الرسمي/ }));
        const printFrame = Array.from(document.querySelectorAll("iframe")).find((frame) => frame.getAttribute("aria-hidden") === "true");
        const doc = printFrame!.getAttribute("srcdoc") || (printFrame as any).srcdoc;
        expect(doc).toContain("MSG-2026-000123");
        expect(doc).toContain("2026/12/08");
    });

    it("warns when the text was edited after signing", () => {
        h.letterResult.data = { officialLetter: letter({ signed: true, signatureValid: false, canSign: false }) };
        renderPanel();
        expect(screen.getByText(/عُدّل نص الرسالة بعد توقيعها/)).toBeInTheDocument();
    });

    it("refuses a wrong PIN, clears it, then signs with the right one", async () => {
        h.signMessage
            .mockRejectedValueOnce({ graphQLErrors: [{ message: "رمز التوقيع غير صحيح — بقيت 4 محاولات قبل القفل", extensions: { code: "WRONG_PIN", remaining: 4 } }] })
            .mockResolvedValueOnce({ data: { signMessage: signedLetter } });
        renderPanel();

        fireEvent.click(screen.getByRole("button", { name: "توقيع وختم" }));
        const dialog = await screen.findByRole("dialog");
        expect(within(dialog).getByLabelText("إضافة الختم الرسمي")).toBeChecked();

        // رمزٌ ناقص لا يصل إلى الخادم.
        typePin(dialog, "382");
        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع وختم" }));
        expect(await within(dialog).findByText(/أدخل رمز التوقيع كاملاً/)).toBeInTheDocument();
        expect(h.signMessage).not.toHaveBeenCalled();

        typePin(dialog, "382918");
        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع وختم" }));
        expect(await within(dialog).findByText(/رمز التوقيع غير صحيح — بقيت 4 محاولات/)).toBeInTheDocument();
        expect(h.signMessage).toHaveBeenLastCalledWith({ variables: { idMessage: "m-1", pin: "382918", withStamp: true } });
        await waitFor(() => expect(pinInputs(dialog).every((input) => input.value === "")).toBe(true));
        // لا توقيع بعد الرمز الخاطئ.
        expect(screen.getByText("غير موقّعة")).toBeInTheDocument();

        typePin(dialog, "382917");
        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع وختم" }));
        await waitFor(() => expect(screen.getByText("موقّعة ومختومة")).toBeInTheDocument());
        expect(h.signMessage).toHaveBeenLastCalledWith({ variables: { idMessage: "m-1", pin: "382917", withStamp: true } });
        // المعاينة تُفتح لتُرى الصورتان.
        await waitFor(() => expect(previewDoc()).toContain(SIG));
    });

    it("signs without the stamp when it is unticked", async () => {
        h.signMessage.mockResolvedValueOnce({ data: { signMessage: { ...signedLetter, withStamp: false, stampImage: null } } });
        renderPanel();
        fireEvent.click(screen.getByRole("button", { name: "توقيع وختم" }));
        const dialog = await screen.findByRole("dialog");
        fireEvent.click(within(dialog).getByLabelText("إضافة الختم الرسمي"));
        typePin(dialog, "٣٨٢٩١٧");
        fireEvent.click(within(dialog).getByRole("button", { name: "توقيع" }));
        await waitFor(() => expect(h.signMessage).toHaveBeenCalledWith({ variables: { idMessage: "m-1", pin: "٣٨٢٩١٧", withStamp: false } }));
    });
});
