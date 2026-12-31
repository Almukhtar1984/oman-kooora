// شهادة انتساب الفريق للنادي — صفحة A4 أفقية للمعاينة والطباعة (العميل، 2026-12-20).
//
// «النموذج واحد لكل الأندية، يختلف فيه شعار النادي ورقم قرار الإشهار». فالتصميم واحد
// بألوانٍ رسمية محايدة، وما يتغيّر بيانات النادي وشعاره. الترويسة: العربية يميناً،
// والشعار في الوسط، والإنجليزية يساراً — ولا تُطبع الإنجليزية لنادٍ بلا اسمٍ إنجليزي.
// والخاتمة من الأعلى: الختم، ثم التوقيع، ثم الاسم، ثم الصفة (العميل، 2026-12-10).
//
// النص والبيانات من الخادم (teamCertificate)، وصورتا التوقيع والختم لا تصلان إلا للفريق
// وناديه ولشهادةٍ صدرت وتوقيعها على نصّها. قرارات محضة. الملف نفسه في لوحتَي النادي والفريق.

export type TeamCertificateData = {
    id?: string | null;
    year?: number | null;
    status?: string | null;
    statusLabel?: string | null;
    serial?: string | null;
    title?: string | null;
    body?: string | null;
    clubName?: string | null;
    clubNameEn?: string | null;
    clubLogo?: string | null;
    teamName?: string | null;
    decreeText?: string | null;
    directorateAr?: string | null;
    directorateEn?: string | null;
    signerName?: string | null;
    signerTitle?: string | null;
    issuedOn?: string | null;
    cancelReason?: string | null;
    signatureValid?: boolean | null;
    withStamp?: boolean | null;
    signatureImage?: string | null;
    stampImage?: string | null;
    /** صورة التوقيع فيها الاسم والصفة: لا يُكتبان تحتها (العميل، 2026-12-31). */
    signerInImage?: boolean | null;
};

export type CertificateOptions = {
    /** يحوّل اسم ملف الشعار إلى رابطه. */
    logoUrl?: (name: string) => string;
};

export const CERTIFICATE_STATUS_LABELS: Record<string, string> = {
    pending: "بانتظار التوقيع",
    issued: "صادرة",
    cancelled: "ملغاة",
};

export const CERTIFICATE_STATUS_COLORS: Record<string, string> = {
    pending: "yellow",
    issued: "teal",
    cancelled: "red",
};

/** السنة المقترحة في نافذة المطالبة: القادمة في نوفمبر وديسمبر، وإلا الحالية. */
export const defaultClaimYear = (now: Date = new Date()) =>
    now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();

/** السنوات المعروضة في «لعام»: السابقة، والحالية، والقادمتان. */
export const claimYearOptions = (now: Date = new Date()) => {
    const year = now.getFullYear();
    return [year - 1, year, year + 1, year + 2].map((value) => ({ value: String(value), label: `${value}م` }));
};

const escapeHtml = (text: unknown) => String(text ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// صورة التوقيع والختم: data URL لصورةٍ نقطية فقط — لا شيء غيرها يدخل الصفحة.
const isImageDataUrl = (value?: string | null) => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(value || ""));

/** «2026-12-20» ← «2026/12/20م» */
export const certificateDate = (value?: string | null) => {
    const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    return match ? `${match[1]}/${match[2]}/${match[3]}م` : "";
};

/** هل يُطبع التوقيع؟ صادرة، وعلى نصّها، وصورة التوقيع وصلت. */
export const showsCertificateSignature = (certificate: TeamCertificateData) =>
    certificate.status === "issued" && Boolean(certificate.signatureValid) && isImageDataUrl(certificate.signatureImage);

export const showsCertificateStamp = (certificate: TeamCertificateData) =>
    showsCertificateSignature(certificate) && Boolean(certificate.withStamp) && isImageDataUrl(certificate.stampImage);

/** الاسم والصفة تحت التوقيع — إلا صورة توقيعٍ ظاهرة فيها الاسم والصفة (2026-12-31). */
export const showsCertificateSignerNames = (certificate: TeamCertificateData) =>
    !(showsCertificateSignature(certificate) && Boolean(certificate.signerInImage));

/** ما يُكتب على الصفحة فوق النص حين لا تكون شهادةً سارية. */
export const certificateWatermark = (certificate: TeamCertificateData): string | null => {
    if (certificate.status === "cancelled") return "ملغاة";
    if (certificate.status !== "issued") return "معاينة — بانتظار التوقيع";
    return null;
};

/** الشهادة صفحةً كاملة. */
export const teamCertificateHtml = (certificate: TeamCertificateData, options: CertificateOptions = {}) => {
    const logoSrc = certificate.clubLogo ? (options.logoUrl ? options.logoUrl(certificate.clubLogo) : certificate.clubLogo) : "";
    const english = Boolean(String(certificate.clubNameEn || "").trim());
    const signature = showsCertificateSignature(certificate);
    const stamp = showsCertificateStamp(certificate);
    const names = showsCertificateSignerNames(certificate);
    const watermark = certificateWatermark(certificate);
    const issued = certificateDate(certificate.issuedOn);

    return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>${escapeHtml(certificate.title || "شهادة انتساب")}${certificate.serial ? ` — ${escapeHtml(certificate.serial)}` : ""}</title>
<style>
    @page { size: A4 landscape; margin: 0; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; background: #fff; }
    body { font-family: "Tajawal", "Segoe UI", "Geeza Pro", Arial, sans-serif; color: #1f2937; }
    .sheet { position: relative; width: 297mm; height: 210mm; padding: 9mm; margin: 0 auto; overflow: hidden; }
    .frame { position: relative; height: 100%; border: 2.4px solid #2c3e5c; padding: 2.2mm; }
    .inner { height: 100%; border: 0.8px solid #8a96ab; padding: 7mm 12mm 8mm; display: flex; flex-direction: column; }
    .head { display: grid; grid-template-columns: 1fr 32mm 1fr; align-items: center; gap: 6mm; padding-bottom: 4mm; border-bottom: 1.4px solid #2c3e5c; }
    .ar { text-align: right; font-size: 13.5px; line-height: 1.75; font-weight: 700; color: #22314d; }
    .en { direction: ltr; text-align: left; font-family: "Times New Roman", Georgia, serif; font-size: 12.5px; line-height: 1.75; font-weight: 700; color: #22314d; }
    .ar .club, .en .club { font-size: 15px; color: #111827; }
    .logo { width: 30mm; height: 30mm; object-fit: contain; display: block; margin: 0 auto; }
    .logo-blank { width: 30mm; height: 30mm; display: block; margin: 0 auto; }
    .title { text-align: center; margin: 7mm 0 1.5mm; font-size: 27px; font-weight: 800; color: #22314d; letter-spacing: 0.2px; }
    .title span { display: inline-block; padding: 0 8mm 2.5mm; border-bottom: 1.4px solid #b8c0cf; }
    .serial { text-align: center; font-size: 12px; color: #4b5563; margin-bottom: 6mm; }
    .serial bdi { font-weight: 700; color: #1f2937; }
    .body { flex: 1; font-size: 17.5px; line-height: 2.15; text-align: justify; text-align-last: center; padding: 0 6mm; }
    .foot { display: flex; justify-content: space-between; align-items: flex-end; gap: 10mm; margin-top: 3mm; }
    .issued { font-size: 14px; color: #374151; padding-bottom: 4mm; min-width: 60mm; }
    .issued b { color: #111827; }
    .sign { width: 78mm; text-align: center; }
    .sign .stamp { display: block; width: 30mm; height: 30mm; margin: 0 auto -3mm; object-fit: contain; }
    .sign .signature { display: block; max-width: 56mm; max-height: 20mm; margin: 0 auto 1mm; object-fit: contain; }
    .sign .name { font-weight: 700; font-size: 15px; color: #111827; }
    .sign .role { font-size: 13.5px; color: #374151; }
    .sign .line { border-bottom: 1px dotted #6b7280; height: 18mm; margin: 0 10mm 1mm; }
    .sign .hint { font-size: 11px; color: #9ca3af; }
    .mark { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; pointer-events: none; }
    .mark span { transform: rotate(-18deg); font-size: 60px; font-weight: 800; color: rgba(185, 28, 28, 0.13); border: 5px solid rgba(185, 28, 28, 0.13); padding: 4mm 12mm; border-radius: 6mm; white-space: nowrap; }
    .mark.preview span { color: rgba(30, 58, 138, 0.10); border-color: rgba(30, 58, 138, 0.10); font-size: 44px; }
    @media screen { body { background: #eef1f6; padding: 10px 0; } .sheet { box-shadow: 0 2px 14px rgba(0,0,0,.12); background: #fff; } }
    @media print { .sheet { page-break-after: always; } }
</style>
</head>
<body>
<div class="sheet">
<div class="frame"><div class="inner">
    <div class="head">
        <div class="ar">
            <div>سلطنة عمان</div>
            <div>وزارة الثقافة والرياضة والشباب</div>
            ${certificate.directorateAr ? `<div>${escapeHtml(certificate.directorateAr)}</div>` : ""}
            <div class="club">${escapeHtml(certificate.clubName || "")}</div>
        </div>
        ${logoSrc ? `<img class="logo" src="${escapeHtml(logoSrc)}" alt="${escapeHtml(certificate.clubName || "")}">` : `<span class="logo-blank"></span>`}
        <div class="en">${english ? `
            <div>Sultanate of Oman</div>
            <div>Ministry of Culture, Sports and Youth</div>
            ${certificate.directorateEn ? `<div>${escapeHtml(certificate.directorateEn)}</div>` : ""}
            <div class="club">${escapeHtml(certificate.clubNameEn)}</div>` : ""}
        </div>
    </div>
    <h1 class="title"><span>${escapeHtml(certificate.title || "")}</span></h1>
    <div class="serial">${certificate.serial ? `الرقم: <bdi>${escapeHtml(certificate.serial)}</bdi>` : "&nbsp;"}</div>
    <p class="body">${escapeHtml(certificate.body || "")}</p>
    <div class="foot">
        <div class="issued">${issued ? `صدر بتاريخ <b><bdi>${escapeHtml(issued)}</bdi></b>` : ""}</div>
        <div class="sign">
            ${stamp ? `<img class="stamp" src="${certificate.stampImage}" alt="ختم النادي">` : ""}
            ${signature
                ? `<img class="signature" src="${certificate.signatureImage}" alt="التوقيع">`
                : `<div class="line"></div><div class="hint">التوقيع</div>`}
            ${names && certificate.signerName ? `<div class="name">${escapeHtml(certificate.signerName)}</div>` : ""}
            ${names && certificate.signerTitle ? `<div class="role">${escapeHtml(certificate.signerTitle)}</div>` : ""}
        </div>
    </div>
</div></div>
${watermark ? `<div class="mark${certificate.status === "cancelled" ? "" : " preview"}"><span>${escapeHtml(watermark)}</span></div>` : ""}
</div>
</body>
</html>`;
};
