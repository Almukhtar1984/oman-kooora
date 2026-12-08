import * as React from 'react';
import {ActionIcon, Box, Group, Menu, Stack, Text} from '@mantine/core';
import {ArrowBackUp, DotsVertical, ExternalLink, Message, Flag} from "tabler-icons-react";
import { useMediaQuery } from "@mantine/hooks";
import DataTable, {TableColumn, TableStyles} from 'react-data-table-component';
import { CommentsBadge } from "../Messages/CommentsBadge";
import { MessageStatusBadge, PriorityBadge, ReferenceText } from "../Messages/MessageBadges";
import { DataLoading, DataEmpty } from "../Loading/DataState";
import { MESSAGE_STATUSES, isUnreadMessage, messageSenderName } from "../../lib/helpers/messages";

// صندوق الوارد. البحث والفلترة في الصفحة (lib/helpers/messages.ts) — الجدول
// يعرض ما يصله. كان فيه فلترا «الفريق» و«تاريخ الميلاد» منسوخين من جدول الأعضاء،
// يقرآن حقولاً لا تحملها الرسالة (العميل، 2026-12-08).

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
    // صلاحيات صندوق الوارد وحده: ١ عرض، ٢ فتح، ٣ التعليقات.
    hasPermission: (permission: string) => boolean;
    // «رد» يحتاج صلاحية الإضافة في الصادر.
    canReply?: boolean;
    onOpen: (id: string) => void;
    onComments: (id: string) => void;
    onReply?: (row: any) => void;
    onStatus?: (row: any, status: string) => void;
}

const formatDate = (value?: string | null) => (value ? String(value).slice(0, 16) : "-");

export const InboxTable = ({ loading, list, hasPermission, canReply, onOpen, onComments, onReply, onStatus }: Props) => {
    const isMobile = useMediaQuery("(max-width: 768px)");
    const canOpen = hasPermission("2");
    const canComment = hasPermission("3");

    const actions = (item: any) => (
        <Menu withinPortal shadow="md" width={220} position="bottom">
            <Menu.Target>
                <ActionIcon color="gray" variant="light" aria-label="الإجراءات">
                    <DotsVertical size={18} />
                </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
                {canOpen && <Menu.Item icon={<ExternalLink size={14} />} onClick={() => onOpen(item?.id)}>فتح</Menu.Item>}
                {canReply && onReply && <Menu.Item icon={<ArrowBackUp size={14} />} onClick={() => onReply(item)}>رد</Menu.Item>}
                {canComment && <Menu.Item icon={<Message size={14} />} onClick={() => onComments(item?.id)}>التعليقات</Menu.Item>}
                {canOpen && onStatus && (
                    <>
                        <Menu.Divider />
                        <Menu.Label>حالة المعاملة</Menu.Label>
                        {MESSAGE_STATUSES.map((status) => (
                            <Menu.Item
                                key={status.value}
                                icon={<Flag size={14} />}
                                disabled={item?.status === status.value}
                                onClick={() => onStatus(item, status.value)}
                            >
                                {status.label}
                            </Menu.Item>
                        ))}
                    </>
                )}
            </Menu.Dropdown>
        </Menu>
    );

    // الجديدة بخطٍّ عريض: «لم تُقرأ» تُرى قبل أن تُفتح.
    const subject = (item: any) => (
        <Group spacing={6} noWrap>
            <Text size="sm" weight={isUnreadMessage(item) ? 700 : 400} data-unread={isUnreadMessage(item) || undefined}>
                {item?.subject}
            </Text>
            <CommentsBadge count={item?.comment?.length} onClick={canComment ? () => onComments(item?.id) : undefined} />
        </Group>
    );

    // «الخيارات» صارت «الإجراءات» (العميل، 2026-12-08).
    const COLUMNS: TableColumn<any>[] = [
        { name: 'الإجراءات', cell: actions, width: '90px' },
        { name: 'رقم المعاملة', cell: (item) => <ReferenceText reference={item?.reference} draft={item?.is_draft} />, width: '160px' },
        { name: 'الاولوية', cell: (item) => <PriorityBadge priority={item?.priority} />, width: '110px' },
        { name: 'المرسل', cell: (item) => (
            <Box>
                <Text size="sm">{messageSenderName(item) || "-"}</Text>
                {item?.sender_name && <Text size="xs" color="dimmed">{item.sender_name}</Text>}
            </Box>
        ), width: '180px' },
        { name: 'الموضوع', cell: subject, grow: 2 },
        { name: 'الحالة', cell: (item) => <MessageStatusBadge status={item?.status} />, width: '150px' },
        { name: 'تاريخ الارسال', selector: (item) => formatDate(item?.createdAt), width: '160px' },
    ];

    const MOBILE_COLUMNS: TableColumn<any>[] = [
        {
            name: 'تفاصيل الرسالة',
            cell: (item) => (
                <Stack spacing={4} py={10} sx={{ width: "100%" }}>
                    <Group position="apart" noWrap>
                        <ReferenceText reference={item?.reference} draft={item?.is_draft} />
                        <MessageStatusBadge status={item?.status} />
                    </Group>
                    <Text weight={500} size="sm">المرسل: {messageSenderName(item) || 'غير متوفر'}</Text>
                    {subject(item)}
                    <Group position="apart" noWrap>
                        <PriorityBadge priority={item?.priority} />
                        <Text size="xs" color="dimmed">{formatDate(item?.createdAt)}</Text>
                    </Group>
                </Stack>
            ),
        },
        { name: '', cell: actions, width: '70px' },
    ];

    return (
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
    );
};
