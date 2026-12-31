// المحضر الرسمي — صفحة A4 على ورق النادي، للعرض والطباعة والحفظ PDF (وثيقة العميل،
// القسمان 7 و13): الشعار والاسم، والرقم، وبيانات الاجتماع، والحضور والغياب، وجدول
// الأعمال، والمناقشات، والملاحظات الختامية، ووقت الانتهاء، والمعتمِد والتوقيعات، وترقيم
// الصفحات.
//
// ما لم يُعتمد يُطبع وعليه «مسودة — غير معتمد». وتوقيعات المنصة داخلية: يُكتب ذلك أسفل
// المحضر (القسم 11: «الفصل بين الاعتماد الداخلي والتوقيع الإلكتروني المعتمد قانونياً»).
// وبجانب توقيع رئيس الاجتماع — معتمِده — ختم النادي أو الفريق إن خُوِّله (العميل، 2026-12-20).
//
// الملف نفسه في لوحتي النادي والفريق.

import { formatArabicDate, formatTime } from "./meetings";
import { sanitizeLetterHtml } from "./officialLetter";

const escapeHtml = (value: unknown) => String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const lines = (value?: string | null) => escapeHtml(value).replace(/\n/g, "<br>");
const isImageDataUrl = (value?: string | null) => /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(String(value || ""));

const ORDINALS = ["أولاً", "ثانياً", "ثالثاً", "رابعاً", "خامساً", "سادساً", "سابعاً", "ثامناً"];

export type MinutesPrintOptions = { logoUrl?: (name: string) => string };

/** عنوان الصفحة — يصير اسم ملف الـPDF. */
export const minutesFileTitle = (doc: any) =>
    [`محضر ${doc?.reference || ""}`, Number(doc?.version) > 1 ? `نسخة ${doc.version}` : "", doc?.title].filter(Boolean).join(" - ");

const attendanceTable = (attendance: any[]) => {
    const withTimes = attendance.some((p) => p.checkIn || p.checkOut);
    const withNotes = attendance.some((p) => p.note);
    const head = ["م", "الاسم", "الصفة", "الحالة", ...(withTimes ? ["الحضور", "الانصراف"] : []), ...(withNotes ? ["ملاحظات"] : [])];
    const rows = attendance.map((p, index) => [
        String(index + 1),
        escapeHtml(p.name),
        escapeHtml([p.role === "member" ? null : p.roleLabel, p.title].filter(Boolean).join(" — ") || p.roleLabel || ""),
        `<span class="att ${escapeHtml(p.attendance || "none")}">${escapeHtml(p.attendanceLabel || "—")}</span>`,
        ...(withTimes ? [escapeHtml(formatTime(p.checkIn) || "—"), escapeHtml(formatTime(p.checkOut) || "—")] : []),
        ...(withNotes ? [escapeHtml(p.note || "")] : []),
    ]);
    return `<table class="grid"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${
        rows.map((cells) => `<tr>${cells.map((cell, i) => `<td data-label="${head[i]}"${cell && cell !== "—" ? "" : ' class="blank"'}>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
};

/** القرارات والتوصيات (القسم 7، البند 9): رقمها ونصّها وبندها، والمسؤول والاستحقاق. */
const decisionsTable = (decisions: any[]) => {
    const head = ["م", "النص", "المسؤول عن التنفيذ", "الاستحقاق", "الأولوية"];
    const rows = decisions.map((d) => [
        String(d.number),
        `<div class="dref">${escapeHtml(d.kindLabel)} <bdi>${escapeHtml(d.reference)}</bdi>${d.agendaNumber ? ` — البند ${d.agendaNumber}` : ""}</div>${lines(d.text)}`,
        escapeHtml(d.responsible || "—"), `<bdi>${escapeHtml(d.dueDate || "—")}</bdi>`, escapeHtml(d.priorityLabel || "—"),
    ]);
    return `<table class="grid decisions"><thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead><tbody>${
        rows.map((cells, r) => `<tr>${cells.map((cell, i) => `<td data-label="${head[i]}"${(i === 2 && !decisions[r].responsible) || (i === 3 && !decisions[r].dueDate) ? ' class="blank"' : ""}>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
};

/** ختم الجهة بجانب توقيع معتمِد المحضر (رئيس الاجتماع) — يضعه الخادم ساعة توقيعه. */
export const showsMinutesStamp = (signer: any, approved: boolean) =>
    Boolean(approved && signer?.signed && signer?.stamped && isImageDataUrl(signer?.stampImage));

// من الأعلى: الختم، ثم التوقيع، ثم الاسم، ثم الصفة — كما في الخطاب (العميل، 2026-12-10).
const signatureBox = (signer: any, approved: boolean) => {
    const image = approved && signer.signed && isImageDataUrl(signer.signatureImage);
    const mark = image
        ? `<img class="signature" src="${signer.signatureImage}" alt="توقيع ${escapeHtml(signer.name)}">`
        : approved && signer.signed
            ? `<div class="stamp-text">وُقّع داخل المنصة</div>`
            : `<div class="line"></div>`;
    const stamp = showsMinutesStamp(signer, approved) ? `<img class="stamp" src="${signer.stampImage}" alt="الختم الرسمي">` : "";
    // صورة توقيعه فيها اسمه وصفته: لا يُكتبان تحتها (العميل، 2026-12-31). وبلا صورةٍ يُكتبان.
    const names = !(image && signer.signerInImage);
    return `<div class="sign">
        <div class="role">${escapeHtml(signer.roleLabel || "")}</div>
        ${stamp}
        ${mark}
        ${names ? `<div class="name">${escapeHtml(signer.name)}</div>` : ""}
        ${names && signer.title ? `<div class="title">${escapeHtml(signer.title)}</div>` : ""}
        ${approved && signer.signed && signer.signedAt ? `<div class="when"><bdi>${escapeHtml(signer.signedAt)}</bdi></div>` : ""}
    </div>`;
};

/** المحضر صفحةً كاملة. */
export const minutesHtml = (doc: any, options: MinutesPrintOptions = {}) => {
    const approved = doc?.status === "approved";
    const superseded = approved && doc?.isCurrent === false;
    const logo = (name?: string | null, alt = "") => {
        const src = name ? (options.logoUrl ? options.logoUrl(name) : name) : "";
        return src ? `<img class="logo" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">` : `<span class="logo"></span>`;
    };
    const place = doc?.mode === "remote" ? "عن بُعد" : [doc?.place, doc?.mode === "hybrid" ? "وعن بُعد" : ""].filter(Boolean).join(" ");
    const facts: [string, string][] = ([
        ["رقم الاجتماع", `<bdi>${escapeHtml(doc?.meetingReference || "")}</bdi>`],
        ["نوع الاجتماع", escapeHtml(doc?.typeName || "")],
        ["التاريخ", escapeHtml([doc?.weekday, formatArabicDate(doc?.date)].filter(Boolean).join("، "))],
        ["المكان", escapeHtml(place)],
        ["وقت البداية", escapeHtml(formatTime(doc?.startTime))],
        ["وقت الانتهاء", escapeHtml(formatTime(doc?.endedAt))],
        ["رئيس الاجتماع", escapeHtml(doc?.chair?.name || "")],
        ["مقرر الاجتماع", escapeHtml(doc?.secretary?.name || "")],
    ] as [string, string][]).filter(([, value]) => value && value !== "<bdi></bdi>");

    const attendance: any[] = doc?.attendance || [];
    const agenda: any[] = doc?.agenda || [];
    const discussed = agenda.filter((item) => item.discussion);
    const files: any[] = [...(doc?.files || []), ...agenda.flatMap((item) => (item.files || [])), ...(doc?.decisions || []).flatMap((d: any) => d.files || [])];
    const signers: any[] = doc?.signers || [];

    const sections: [string, string][] = [];
    if (attendance.length) sections.push(["الحضور والغياب", attendanceTable(attendance)]);
    if (agenda.length) {
        sections.push(["جدول الأعمال", `<ol class="agenda">${agenda.map((item) =>
            `<li><b>${escapeHtml(item.title)}</b>${item.description ? `<div>${lines(item.description)}</div>` : ""}</li>`).join("")}</ol>`]);
    }
    sections.push(["وقائع الاجتماع ومناقشاته", `<div class="body">${sanitizeLetterHtml(doc?.bodyHtml)}</div>${
        discussed.map((item) => `<div class="item"><h4>البند ${item.number}: ${escapeHtml(item.title)}</h4><div>${lines(item.discussion)}</div></div>`).join("")}`]);
    if (doc?.decisions?.length) sections.push(["القرارات والتوصيات", decisionsTable(doc.decisions)]);
    if (doc?.closingNotes) sections.push(["الملاحظات الختامية", `<div>${lines(doc.closingNotes)}</div>`]);
    if (files.length) sections.push(["المرفقات", `<ol class="files">${files.map((file) => `<li>${escapeHtml(file.label || "مرفق")}</li>`).join("")}</ol>`]);

    const watermark = approved ? (superseded ? "نسخة سابقة" : "") : "مسودة — غير معتمد";

    return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>${escapeHtml(minutesFileTitle(doc))}</title>
<style>
    @page {
        size: A4; margin: 14mm 15mm 18mm;
        @bottom-center { content: "صفحة " counter(page) " من " counter(pages); font-family: "Tajawal", "Segoe UI", "Geeza Pro", Arial, sans-serif; font-size: 10px; color: #6b7280; }
        @bottom-right { content: "${escapeHtml(doc?.reference || "")}"; font-family: Arial, sans-serif; font-size: 10px; color: #6b7280; }
    }
    * { box-sizing: border-box; }
    body { font-family: "Tajawal", "Segoe UI", "Geeza Pro", Arial, sans-serif; color: #111827; background: #fff; margin: 0 auto; padding: 24px; max-width: 820px; line-height: 1.85; font-size: 14px; overflow-wrap: break-word; }
    .head { display: grid; grid-template-columns: 90px 1fr 90px; align-items: center; gap: 12px; padding-bottom: 10px; border-bottom: 3px double #1e3a8a; }
    .logo { width: 82px; height: 82px; object-fit: contain; display: block; max-width: 100%; }
    .names { text-align: center; }
    .names strong { display: block; font-size: 21px; color: #1e3a8a; }
    .names span { display: block; font-size: 15px; color: #374151; }
    .doc-title { text-align: center; margin: 14px 0 2px; font-size: 20px; color: #111827; }
    .doc-sub { text-align: center; color: #374151; margin: 0 0 14px; font-size: 13px; }
    .doc-sub b { color: #111827; }
    .facts { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    .facts td { border: 1px solid #d1d5db; padding: 5px 9px; width: 50%; vertical-align: top; }
    .facts span { color: #6b7280; font-size: 12px; margin-inline-end: 6px; }
    h3 { font-size: 15.5px; color: #1e3a8a; margin: 18px 0 8px; border-bottom: 1px solid #dbeafe; padding-bottom: 3px; page-break-after: avoid; break-after: avoid; }
    h4 { font-size: 14px; margin: 12px 0 3px; page-break-after: avoid; break-after: avoid; }
    .grid { width: 100%; border-collapse: collapse; font-size: 13px; }
    .grid th { background: #eff6ff; color: #1e3a8a; font-weight: 700; }
    .grid th, .grid td { border: 1px solid #d1d5db; padding: 5px 7px; text-align: right; }
    .grid tr { page-break-inside: avoid; break-inside: avoid; }
    .grid th:first-child, .grid td:first-child { width: 34px; text-align: center; }
    .att.present { color: #047857; } .att.absent { color: #b91c1c; } .att.excused { color: #b45309; } .att.none { color: #6b7280; }
    .decisions td:nth-child(2) { width: 52%; } .dref { font-size: 11.5px; color: #1e3a8a; font-weight: 700; }
    .agenda, .files { margin: 0; padding-inline-start: 22px; }
    .agenda li { margin-bottom: 5px; }
    .body p { margin: 0 0 8px; }
    .body table, .body img { max-width: 100%; }
    .body blockquote { margin: 8px 0; padding-inline-start: 12px; border-inline-start: 3px solid #bfdbfe; color: #374151; }
    .ended { margin-top: 16px; }
    .signs { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 18px 14px; margin-top: 8px; }
    /* الصفة أعلى الخانة، والتوقيع والاسم أسفلها: خانةٌ بختمٍ أطول، فتبقى الأسماء على سطرٍ واحد. */
    .sign { text-align: center; page-break-inside: avoid; break-inside: avoid; display: flex; flex-direction: column; }
    .sign .role { font-size: 12.5px; color: #4b5563; margin-bottom: auto; }
    .sign .stamp { display: block; width: 104px; height: 104px; margin: 4px auto 0; object-fit: contain; }
    .sign .signature { display: block; max-width: 180px; max-height: 74px; margin: 4px auto; object-fit: contain; }
    .sign .line { border-bottom: 1px dotted #6b7280; height: 56px; margin: 0 22px 6px; }
    .sign .stamp-text { height: 56px; display: flex; align-items: center; justify-content: center; color: #047857; font-size: 13px; }
    .sign .name { font-weight: 700; }
    .sign .title, .sign .when { font-size: 11.5px; color: #6b7280; }
    .approval { margin-top: 22px; padding: 9px 12px; border: 1px solid #a7f3d0; background: #ecfdf5; border-radius: 6px; font-size: 13px; page-break-inside: avoid; break-inside: avoid; }
    .legal { font-size: 10.5px; color: #6b7280; margin-top: 8px; }
    .watermark { position: fixed; top: 42%; left: 0; right: 0; text-align: center; font-size: 54px; font-weight: 800; color: rgba(185, 28, 28, 0.09); transform: rotate(-24deg); pointer-events: none; }
    @media screen and (max-width: 560px) {
        body { padding: 14px; font-size: 13px; }
        .head { grid-template-columns: 56px 1fr 56px; } .logo { width: 52px; height: 52px; }
        .names strong { font-size: 17px; }
        .facts, .facts tbody, .facts tr, .facts td { display: block; width: 100%; }
        /* الهاتف: كل حاضرٍ بطاقةٌ لا صفٌّ يُقصّ. */
        .grid, .grid tbody { display: block; } .grid thead { display: none; }
        .grid tr { display: block; border: 1px solid #d1d5db; border-radius: 6px; padding: 6px 9px; margin-bottom: 6px; }
        .grid td, .grid td:first-child { display: block; width: auto; border: 0; padding: 0; text-align: right; }
        .grid td:first-child, .grid td.blank { display: none; }
        .grid td:nth-child(2) { font-weight: 700; }
        .decisions td:nth-child(2) { width: auto; font-weight: 400; }
        .grid td:nth-child(n+5)::before, .decisions td:nth-child(n+3)::before { content: attr(data-label) ": "; color: #6b7280; }
        .watermark { font-size: 30px; }
    }
    @media print {
        body { padding: 0; max-width: none; }
        * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
</style>
</head>
<body>
${watermark ? `<div class="watermark">${watermark}</div>` : ""}
<div class="head">
    ${logo(doc?.clubLogo, doc?.clubName || "")}
    <div class="names">
        <strong>${escapeHtml(doc?.clubName || doc?.teamName || "")}</strong>
        ${doc?.teamName && doc?.clubName ? `<span>${escapeHtml(doc.teamName)}</span>` : ""}
    </div>
    ${logo(doc?.teamLogo, doc?.teamName || "")}
</div>
<h1 class="doc-title">محضر اجتماع: ${escapeHtml(doc?.title || "")}</h1>
<p class="doc-sub">رقم المحضر: <b><bdi>${escapeHtml(doc?.reference || "")}</bdi></b>${Number(doc?.version) > 1 || superseded ? ` — النسخة ${escapeHtml(doc.version)}` : ""}${superseded ? " (صدرت بعدها نسخة معدّلة)" : ""}</p>
<table class="facts"><tbody>${
    facts.reduce((rows: string[], [label, value], index) => {
        const cell = `<td><span>${label}</span><b>${value}</b></td>`;
        if (index % 2 === 0) rows.push(cell); else rows[rows.length - 1] += cell;
        return rows;
    }, []).map((cells) => `<tr>${cells}</tr>`).join("")}</tbody></table>
${sections.map(([title, html], index) => `<h3>${ORDINALS[index] || index + 1}: ${title}</h3>\n${html}`).join("\n")}
${doc?.endedAt ? `<p class="ended">انتهى الاجتماع الساعة ${escapeHtml(formatTime(doc.endedAt))}.</p>` : ""}
${signers.length ? `<h3>التوقيعات</h3><div class="signs">${signers.map((signer) => signatureBox(signer, approved)).join("")}</div>` : ""}
${approved && doc?.approverName ? `<div class="approval">اعتمد هذا المحضر داخل المنصة: <b>${escapeHtml(doc.approverName)}</b> — <bdi>${escapeHtml(doc.approvedAt || "")}</bdi></div>` : ""}
${approved ? `<p class="legal">الاعتماد والتوقيع داخل المنصة إجراءٌ إداري داخلي، وليسا توقيعاً إلكترونياً صادراً عن جهةٍ معتمدة.</p>` : ""}
</body>
</html>`;
};
