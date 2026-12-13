// تقرير الاجتماعات صفحةً رسمية للطباعة والحفظ PDF (وثيقة العميل، القسمان 13 و14): شعار
// النادي واسمه، والفترة، والملخّص، والجدول، وترقيم الصفحات. الملف نفسه في اللوحتين.

import { periodText, reportFileName } from "./decisions";

const escapeHtml = (value: unknown) => String(value ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const reportHtml = (report: any, options: { logoUrl?: (name: string) => string } = {}) => {
    const logo = (name?: string | null, alt = "") => {
        const src = name ? (options.logoUrl ? options.logoUrl(name) : name) : "";
        return src ? `<img class="logo" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">` : `<span class="logo"></span>`;
    };
    // الجداول العريضة على الورقة بالعرض.
    const wide = (report?.columns || []).length > 6;
    return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<title>${escapeHtml(reportFileName(report))}</title>
<style>
    @page {
        size: A4${wide ? " landscape" : ""}; margin: 12mm 12mm 16mm;
        @bottom-center { content: "صفحة " counter(page) " من " counter(pages); font-family: "Tajawal", "Segoe UI", "Geeza Pro", Arial, sans-serif; font-size: 10px; color: #6b7280; }
    }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body { font-family: "Tajawal", "Segoe UI", "Geeza Pro", Arial, sans-serif; color: #111827; background: #fff; margin: 0; line-height: 1.6; font-size: 12.5px; overflow-wrap: break-word; }
    .head { display: grid; grid-template-columns: 76px 1fr 76px; align-items: center; gap: 12px; padding-bottom: 8px; border-bottom: 3px double #1e3a8a; }
    .logo { width: 68px; height: 68px; object-fit: contain; display: block; }
    .names { text-align: center; } .names strong { display: block; font-size: 19px; color: #1e3a8a; } .names span { font-size: 14px; color: #374151; }
    h1 { text-align: center; font-size: 18px; margin: 12px 0 2px; }
    .sub { text-align: center; color: #4b5563; margin: 0 0 12px; font-size: 12px; }
    .figures { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-bottom: 12px; }
    .figure { border: 1px solid #d1d5db; border-radius: 6px; padding: 4px 12px; text-align: center; }
    .figure b { display: block; font-size: 16px; color: #1e3a8a; } .figure span { font-size: 11px; color: #4b5563; }
    table { width: 100%; border-collapse: collapse; }
    thead { display: table-header-group; }
    th { background: #eff6ff; color: #1e3a8a; }
    th, td { border: 1px solid #d1d5db; padding: 4px 6px; text-align: right; vertical-align: top; }
    .code { white-space: nowrap; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    .empty { text-align: center; color: #6b7280; padding: 24px; }
</style>
</head>
<body>
<div class="head">
    ${logo(report?.clubLogo, report?.clubName || "")}
    <div class="names"><strong>${escapeHtml(report?.clubName || report?.teamName || "")}</strong>${report?.teamName && report?.clubName ? `<span>${escapeHtml(report.teamName)}</span>` : ""}</div>
    ${logo(report?.teamLogo, report?.teamName || "")}
</div>
<h1>${escapeHtml(report?.title || "")}</h1>
<p class="sub">الفترة (بتاريخ الاجتماع): ${report?.from ? `من <bdi>${escapeHtml(report.from)}</bdi> ` : ""}${report?.to ? `إلى <bdi>${escapeHtml(report.to)}</bdi>` : ""}${report?.from || report?.to ? "" : periodText()} — أُعدّ في <bdi>${escapeHtml(report?.createdAt || "")}</bdi></p>
<div class="figures">${(report?.summary || []).map((s: any) => `<div class="figure"><b>${escapeHtml(s.value)}</b><span>${escapeHtml(s.label)}</span></div>`).join("")}</div>
${(report?.rows || []).length ? `<table><thead><tr><th>م</th>${report.columns.map((c: string) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead><tbody>${
        report.rows.map((row: any, index: number) => `<tr><td>${index + 1}</td>${row.cells.map((cell: string) => `<td${/^[\x20-\x7e]+$/.test(cell) ? ' class="code"' : ""}><bdi>${escapeHtml(cell)}</bdi></td>`).join("")}</tr>`).join("")}</tbody></table>`
        : `<p class="empty">لا سجلات في هذه الفترة</p>`}
</body>
</html>`;
};
