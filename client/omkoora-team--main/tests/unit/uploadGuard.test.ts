import { ApolloLink, Observable, execute, from, gql } from "@apollo/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// ملفٌ يبلغ حدّ الخادم (10,000,000 بايت) كان يُسقط الخادم كله: 502 لصاحبه ولغيره (2026-12-29).
// يُقال قبل أن يُرسل، في كل نموذجٍ يرفع ملفاً، ومرةً واحدة.

const h = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock("notyf", () => ({ Notyf: class { open = h.open; } }));

import { MAX_UPLOAD_BYTES, MAX_UPLOAD_SIZE, fileTooLargeText, oversizedFiles, rejectionText, tooLargeForUpload } from "../../lib/helpers/uploadLimits";
import { uploadGuardLink } from "../../lib/uploadGuard";
import { fileRejected, notifyUnlessShown } from "../../lib/fileNotices";
import { tooBig } from "../../lib/helpers/memberDocuments";

const sized = (name: string, size: number) => {
    const file = new File(["x"], name);
    Object.defineProperty(file, "size", { value: size });
    return file;
};
const MUTATION = gql`mutation Upload($file: Upload) { upload(file: $file) }`;
const run = (variables: Record<string, unknown>) => {
    const sent = vi.fn();
    const network = new ApolloLink((operation) => { sent(operation.variables); return Observable.of({ data: { upload: true } }); });
    return new Promise<{ result: any; sent: typeof sent }>((resolve) => {
        execute(from([uploadGuardLink, network]), { query: MUTATION, variables }).subscribe({ next: (result) => resolve({ result, sent }) });
    });
};

beforeEach(() => { vi.useFakeTimers(); h.open.mockClear(); document.body.innerHTML = ""; });
afterEach(() => vi.useRealTimers());

describe("حدّ الملف كما يقيسه الخادم", () => {
    it("is ten million bytes, and a file that reaches it is refused (busboy cuts at the limit itself)", () => {
        expect([MAX_UPLOAD_BYTES, MAX_UPLOAD_SIZE]).toEqual([10_000_000, 9_999_999]);
        expect([tooLargeForUpload(sized("a", 9_999_999)), tooLargeForUpload(sized("a", 10_000_000)), tooLargeForUpload(null)]).toEqual([false, true, false]);
    });

    it("«تسجيل عضو جديد» uses the same limit — 10 × 1024² let through what the server refuses", () => {
        expect([tooBig(sized("form.pdf", 10_000_000)), tooBig(sized("form.pdf", 10_400_000)), tooBig(sized("form.pdf", 9_999_999))]).toEqual([true, true, false]);
    });

    it("finds every oversized file in the variables, at any depth", () => {
        const big = sized("big.jpg", 12_400_000);
        const other = sized("scan.pdf", 10_000_000);
        expect(oversizedFiles({ id: "x", c: { person: { image: big }, attachments: [sized("ok.pdf", 100), other] } })).toEqual([big, other]);
        expect(oversizedFiles({ c: { attachments: [sized("ok.pdf", 9_999_999)] }, n: 3, s: "x" })).toEqual([]);
    });

    it("says the file, its size and the limit, in Arabic", () => {
        expect(fileTooLargeText(sized("صورة.jpg", 12_400_000))).toBe("الملف «صورة.jpg» حجمه 12.4 ميجابايت، والحدّ 10 ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه");
        expect(fileTooLargeText()).toBe("الملف أكبر من 10 ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه");
    });
});

describe("uploadGuardLink", () => {
    it("does not send a request whose file reaches the limit, and answers FILE_TOO_LARGE", async () => {
        const { result, sent } = await run({ file: sized("big.jpg", 12_400_000) });
        expect(sent).not.toHaveBeenCalled();
        expect(result.errors[0].message).toBe("الملف «big.jpg» حجمه 12.4 ميجابايت، والحدّ 10 ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه");
        expect(result.errors[0].extensions.code).toBe("FILE_TOO_LARGE");
    });

    it("sends what fits, untouched", async () => {
        const file = sized("ok.jpg", 9_999_999);
        const { result, sent } = await run({ file });
        expect(sent).toHaveBeenCalledWith({ file });
        expect(result).toEqual({ data: { upload: true } });
    });

    it("shows the message once: itself when the form says nothing, not again when the form already did", async () => {
        await run({ file: sized("big.jpg", 12_400_000) });
        await vi.runAllTimersAsync();
        expect(h.open).toHaveBeenCalledWith(expect.objectContaining({ type: "error", message: expect.stringContaining("«big.jpg»") }));

        h.open.mockClear();
        const message = "الملف «big.jpg» حجمه 12.4 ميجابايت، والحدّ 10 ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه";
        document.body.innerHTML = `<div class="notyf__toast"><div class="notyf__message">${message}</div></div>`;
        notifyUnlessShown(message);
        await vi.runAllTimersAsync();
        expect(h.open).not.toHaveBeenCalled();
    });
});

describe("Dropzone onReject", () => {
    const tooLarge = (name: string, size: number) => [{ file: sized(name, size), errors: [{ code: "file-too-large" }] }];

    it("says why a dropped file was left out — with the zone's own limit", async () => {
        expect(rejectionText(tooLarge("p.jpg", 4_200_000), 3 * 1024 ** 2)).toBe("الملف «p.jpg» حجمه 4.2 ميجابايت، والحدّ 3 ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه");
        expect(rejectionText([{ file: sized("a.exe", 10), errors: [{ code: "file-invalid-type" }] }])).toBe("نوع الملف «a.exe» غير مقبول هنا");
        fileRejected()(tooLarge("scan.pdf", 15_000_000));
        await vi.runAllTimersAsync();
        expect(h.open).toHaveBeenCalledWith(expect.objectContaining({ message: "الملف «scan.pdf» حجمه 15 ميجابايت، والحدّ 10 ميجابايت — اختر ملفاً أصغر أو صغّره ثم ارفعه" }));
    });
});
