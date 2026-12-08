import * as React from 'react';
import {ActionIcon, Box, Group, Menu, Stack, Text} from '@mantine/core';
import {Archive, DotsVertical, EditCircle, ExternalLink, Message, Send, Trash} from "tabler-icons-react";
import { useMediaQuery } from "@mantine/hooks";
import DataTable, {TableColumn, TableStyles} from 'react-data-table-component';
import { CommentsBadge } from "../Messages/CommentsBadge";
import { MessageStatusBadge, PriorityBadge, ReferenceText } from "../Messages/MessageBadges";
import { DataLoading, DataEmpty } from "../Loading/DataState";
import { messageReceiverName } from "../../lib/helpers/messages";

// صندوق الصادر ومسوداته. البحث والفلترة في الصفحة (lib/helpers/messages.ts).

const customStyles: TableStyles = {
    table: { style: { minHeight: 300, background: "#f8f9fa" } },
    headRow: {
        style: { minHeight: 44, borderRadius: "6px 6px 0px 0px", background: "#E9ECEF", borderBottomWidth: "0px !important" },
    },
    headCells: { style: { fontWeight: 600, fontSize: 14 } },
    rows: { style: { minHeight: 64, marginTop: "20px", borderBottomWidth: "0px !important", borderRadius: "5px" } },
};

interface Props {
    loading?: boolean;
    list: any[];
    // صلاحيات صادر الفريق وحده: ١ عرض، ٢ اضافة، ٣ فتح، ٤ التعليقات — بلا «حذف»:
    // ما أرسله الفريق يبقى، ويحذف مسوداته بصلاحية الإضافة.
    hasPermission: (permission: string) => boolean;
    onOpen: (id: string) => void;
    onComments: (id: string) => void;
    onEdit?: (id: string) => void;
    onSend?: (row: any) => void;
    onArchive?: (row: any, archived: boolean) => void;
    onDelete?: (id: string) => void;
}

const formatDate = (value?: string | null) => (value ? String(value).slice(0, 16) : "-");

export const OutboxTable = ({ loading, list, hasPermission, onOpen, onComments, onEdit, onSend, onArchive, onDelete }: Props) => {
    const isMobile = useMediaQuery("(max-width: 768px)");
    const canAdd = hasPermission("2");
    const canOpen = hasPermission("3");
    // كانت شارة التعليقات تُفتح بـ«٣» (الفتح) بدل «٤» (التعليقات).
    const canComment = hasPermission("4");
    const canArchive = hasPermission("1");

    // المسودة تُعدَّل وتُرسل وتُحذف؛ والمرسلة تُفتح وتُؤرشف — ولا تُعدَّل بعد الإرسال.
    const actions = (item: any) => {
        const draft = Boolean(item?.is_draft);
        return (
            <Menu withinPortal shadow="md" width={200} position="bottom">
                <Menu.Target>
                    <ActionIcon color="gray" variant="light" aria-label="الإجراءات">
                        <DotsVertical size={18} />
                    </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                    {canOpen && <Menu.Item icon={<ExternalLink size={14} />} onClick={() => onOpen(item?.id)}>فتح</Menu.Item>}
                    {draft && canAdd && onEdit && <Menu.Item icon={<EditCircle size={14} />} onClick={() => onEdit(item?.id)}>تعديل</Menu.Item>}
                    {draft && canAdd && onSend && <Menu.Item icon={<Send size={14} />} onClick={() => onSend(item)}>إرسال</Menu.Item>}
                    {!draft && canComment && <Menu.Item icon={<Message size={14} />} onClick={() => onComments(item?.id)}>التعليقات</Menu.Item>}
                    {!draft && canArchive && onArchive && (
                        <Menu.Item icon={<Archive size={14} />} onClick={() => onArchive(item, !item?.sender_archived)}>
                            {item?.sender_archived ? "إلغاء الأرشفة" : "أرشفة"}
                        </Menu.Item>
                    )}
                    {draft && canAdd && onDelete && (
                        <Menu.Item color="red" icon={<Trash size={14} />} onClick={() => onDelete(item?.id)}>حذف</Menu.Item>
                    )}
                </Menu.Dropdown>
            </Menu>
        );
    };

    const subject = (item: any) => (
        <Group spacing={6} noWrap>
            <Text size="sm">{item?.subject}</Text>
            <CommentsBadge count={item?.comment?.length} onClick={canComment ? () => onComments(item?.id) : undefined} />
        </Group>
    );

    // «الخيارات» صارت «الإجراءات» (العميل، 2026-12-08).
    const COLUMNS: TableColumn<any>[] = [
        { name: 'الإجراءات', cell: actions, width: '90px' },
        { name: 'رقم المعاملة', cell: (item) => <ReferenceText reference={item?.reference} draft={item?.is_draft} />, width: '160px' },
        { name: 'الاولوية', cell: (item) => <PriorityBadge priority={item?.priority} />, width: '110px' },
        { name: 'المرسل اليه', cell: (item) => <Text size="sm">{messageReceiverName(item) || "-"}</Text>, width: '160px' },
        { name: 'الموضوع', cell: subject, grow: 2 },
        { name: 'الحالة', cell: (item) => item?.is_draft ? <Text size="sm" color="dimmed">—</Text> : <MessageStatusBadge status={item?.status} />, width: '150px' },
        { name: 'تاريخ الارسال', selector: (item) => item?.is_draft ? "—" : formatDate(item?.createdAt), width: '160px' },
    ];

    const MOBILE_COLUMNS: TableColumn<any>[] = [
        {
            name: 'تفاصيل الرسالة',
            cell: (item) => (
                <Stack spacing={4} py={10} sx={{ width: "100%" }}>
                    <Group position="apart" noWrap>
                        <ReferenceText reference={item?.reference} draft={item?.is_draft} />
                        {!item?.is_draft && <MessageStatusBadge status={item?.status} />}
                    </Group>
                    <Text weight={500} size="sm">المرسل اليه: {messageReceiverName(item) || 'غير متوفر'}</Text>
                    {subject(item)}
                    <Group position="apart" noWrap>
                        <PriorityBadge priority={item?.priority} />
                        <Text size="xs" color="dimmed">{item?.is_draft ? "—" : formatDate(item?.createdAt)}</Text>
                    </Group>
                </Stack>
            ),
        },
        { name: '', cell: actions, width: '70px' },
    ];

    return (
        <Box>
            <DataTable
                columns={isMobile ? MOBILE_COLUMNS : COLUMNS}
                data={list || []}
                customStyles={customStyles}
                highlightOnHover={false}
                pagination={true}
                paginationComponentOptions={{
                    rowsPerPageText: "الاسطر في كل صفحة",
                    rangeSeparatorText: "من"
                }}
                noDataComponent={loading ? <DataLoading variant="rows" /> : <DataEmpty label="لا يوجد بيانات" />}
            />
        </Box>
    );
};
