import * as XLSX from 'xlsx';
import { memberName, memberState, MEMBER_STATES, SUBSCRIPTION_LABELS, SubscriptionState } from './memberList';

// ملفٌّ يُصدَّر ويُعدَّل ثم يُرفع من «استيراد من إكسل»: عناوينه هي التي يقرؤها
// الاستيراد، والخانة الفارغة فيه تعني «لا تغيير». رقم العضوية يُكتب عدداً، فيرتّبه
// Excel عدداً لا نصّاً.

const numberCell = (value?: string | null) => (/^\d+$/.test(value || '') ? Number(value) : value || '');

export const registerRow = (item: any) => ({
    'رقم العضوية': numberCell(item?.membership_number),
    'الاسم': memberName(item),
    'الرقم المدني': item?.card_number || '',
    'رقم الهاتف': item?.phone || '',
    'تاريخ الميلاد': item?.date_birth || '',
    'نوع العضوية': item?.type || '',
    'تاريخ الانتساب': item?.membership_date || '',
    'تاريخ الاشتراك': item?.subscription_date || '',
    'الفريق': item?.team?.name || '',
    'حالة العضوية': MEMBER_STATES.find((state) => state.value === memberState(item))?.label || '',
});

const PERSON_STATUS: Record<string, string> = {
    accepted: 'معتمد', waiting: 'قيد الانتظار', rejected: 'مرفوض', suspended: 'موقوف',
};

/** صفّ العضوية الموحّدة: الشخص مرة واحدة بتصنيفاته. */
export const unifiedRow = (row: any) => ({
    'رقم العضوية': numberCell(row?.membership_number),
    'الاسم': row?.full_name || '',
    'الرقم المدني': row?.card_number || '',
    'رقم الهاتف': row?.phone || '',
    'تاريخ الميلاد': row?.date_birth || '',
    'نوع العضوية': row?.type || '',
    'تاريخ الانتساب': row?.membership_date || '',
    'تاريخ الاشتراك': row?.subscription_date || '',
    'التصنيف': row?.label || '',
    'الفريق': row?.team_name || '',
    'حالة الاشتراك': SUBSCRIPTION_LABELS[row?.subscription as SubscriptionState] || '',
    'الحالة': PERSON_STATUS[row?.status] || '',
});

export const writeExcel = (rows: Record<string, any>[], fileName: string) => {
    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = Object.keys(rows[0] || {}).map((header) => ({ wch: header === 'الاسم' ? 34 : 16 }));
    const workbook = XLSX.utils.book_new();
    workbook.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(workbook, worksheet, 'الأعضاء');
    XLSX.writeFile(workbook, `${fileName}.xlsx`);
};

export const exportToExcel = (data: any[], fileName: string) => writeExcel(data.map(registerRow), fileName);
