import { Badge, Box, Button, Container, Group, Paper, Select, Stack, Tabs, Text, TextInput, Title } from "@mantine/core";
import { Lock, Plus, Search, Inbox as InboxIcon, Send, Signature } from "tabler-icons-react";
import { useRouter } from "next/router";
import Head from "next/head";
import React, { useEffect, useMemo, useState } from "react";
import { Notyf } from "notyf";
import { sortedData } from "../lib/helpers/sort";
import {
    filterMessages, MessageBox, MessageFilter, messageFilterFrom, messageFilterOptions, unreadCount,
} from "../lib/helpers/messages";
import {
    AddMessage,
    DeleteMessageModal,
    ShowMessage,
} from "../components/Modal";
import {
    AllMessagesSender, useAllMessageReceiver, useAllMessagesSender, useArchiveMessage, useSendMessage,
} from "../graphql";
import useStore from "../store/useStore";
import { useDisclosure } from "@mantine/hooks";
import { InboxTable, OutboxTable } from "../components/Tables";
import { CommentDrawer } from "../components/Drawer";
import { AddCommentModal } from "../components/Modal/AddCommentModal";
import { SignatureSettingsModal } from "../components/Messages/SignatureSettingsModal";
import { CertificateInfoForm } from "../components/Certificates/CertificateInfoForm";
import { disabledModulesOf, isModuleOn } from "../lib/helpers/clubModules";
import { useMessageTransaction } from "../components/Messages/useMessageTransaction";

// الرسائل — نظام المراسلات (العميل، 2026-12-08): رقم المعاملة وحالتها، والبحث
// الواحد، وفلتر الحالة، والمسودات، والرد.

type Compose = { draftId?: string | null; replyTo?: any } | null;

const notify = () => new Notyf({ position: { x: "right", y: "bottom" } });

export default function Messages() {
    const router = useRouter();
    const { tab, status: statusQuery } = router.query;
    const userData = useStore((state: any) => state.userData);

    const [searchValue, setSearchValue] = useState<string>("");
    const [statusFilter, setStatusFilter] = useState<MessageFilter>("all");
    const [selectedData, setSelectedData] = useState<any>("");
    const [showBox, setShowBox] = useState<MessageBox>("inbox");
    const [opened, { open, close }] = useDisclosure(false);

    const [compose, setCompose] = useState<Compose>(null);
    const [openDeleteModal, setOpenDeleteModal] = useState<boolean>(false);
    const [openShowModal, setOpenShowModal] = useState<boolean>(false);
    const [openCommentModal, setOpenCommentModal] = useState<boolean>(false);
    // «إعدادات التوقيع والختم» (العميل، 2026-12-08) — الخادم يقرّر ما يراه كل حساب.
    const [openSignatureSettings, setOpenSignatureSettings] = useState<boolean>(false);

    const [getInbox, { loading: loadingInbox, data: dataInbox }] = useAllMessageReceiver();
    const [getOutbox, { loading: loadingOutbox, data: dataOutbox }] = useAllMessagesSender();
    const [sendMessage] = useSendMessage();
    const [archiveMessage] = useArchiveMessage();
    const transaction = useMessageTransaction();

    const idClub = userData?.person?.clubManagement?.club?.id;
    useEffect(() => {
        if (idClub) {
            getInbox({ variables: { idClub } });
            getOutbox({ variables: { idClub } });
        }
    }, [idClub]);

    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);

    // صندوقا الوارد والصادر منفصلان: كانت الصفحة تدمج رموزهما في قائمة واحدة،
    // فـ«التعليقات» في الوارد (٣) تمنح «الحذف» في الصادر (٣) (العميل، 2026-12-08).
    const role = userData?.person?.clubManagement?.role ?? null;
    const codes = (value?: string | null) => (value ? String(value).split(",") : []);
    const inboxCodes = codes(userData?.permission?.inbox);
    const outboxCodes = codes(userData?.permission?.outbox);
    const hasInboxPermission = (code: string) => role === "1" || inboxCodes.includes(code);
    const hasOutboxPermission = (code: string) => role === "1" || outboxCodes.includes(code);

    const activeTab: MessageBox = tab === "outbox" || (!hasInboxPermission("1") && hasOutboxPermission("1"))
        ? "outbox" : "inbox";

    // «الطلبات» تفتح الصفحة على ما عدّته: ?status=unread أو حالةٌ من الحالات.
    useEffect(() => {
        setStatusFilter(messageFilterFrom(statusQuery, activeTab));
    }, [statusQuery, activeTab]);

    const inboxRows = useMemo(() => sortedData(dataInbox?.allMessageClubReceiver || []), [dataInbox]);
    const outboxRows = useMemo(() => sortedData(dataOutbox?.allMessageClubSender || []), [dataOutbox]);
    const unread = unreadCount(inboxRows);

    const visible = useMemo(
        () => filterMessages(activeTab === "inbox" ? inboxRows : outboxRows, { box: activeTab, status: statusFilter, search: searchValue }),
        [activeTab, inboxRows, outboxRows, statusFilter, searchValue],
    );

    const handleTabChange = (value: string) => {
        const { status, ...rest } = router.query;
        router.push({ query: { ...rest, tab: value } }, undefined, { shallow: true });
        setSearchValue("");
        setStatusFilter("all");
    };

    const openMessage = (box: MessageBox) => (id: string) => {
        setSelectedData(id);
        setShowBox(box);
        setOpenShowModal(true);
    };

    const openComments = (id: string) => {
        setSelectedData(id);
        open();
    };

    const onSend = (row: any) => {
        const notyf = notify();
        sendMessage({ variables: { id: row?.id }, refetchQueries: [AllMessagesSender] })
            .then(() => notyf.success("تم ارسال الرسالة"))
            .catch((error: any) => notyf.error(error?.graphQLErrors?.[0]?.message || "تعذّر إرسال المسودة"));
    };

    const onArchive = (row: any, archived: boolean) => {
        const notyf = notify();
        archiveMessage({ variables: { id: row?.id, archived }, refetchQueries: [AllMessagesSender] })
            .then(() => notyf.success(archived ? "أُرشفت الرسالة في صادرك" : "أُعيدت الرسالة من الأرشيف"))
            .catch((error: any) => notyf.error(error?.graphQLErrors?.[0]?.message || "تعذّرت الأرشفة"));
    };

    const onDelete = (id: string) => {
        setSelectedData(id);
        setOpenDeleteModal(true);
    };

    if (!hasInboxPermission("1") && !hasOutboxPermission("1")) {
        return (
            <Box>
                <Head><title>طموح</title></Head>
                <Container size={"xl"}>
                    <Stack justify={"center"} align={"center"} h={"calc(100vh - 200px)"}>
                        <Lock color="#ADB5BD" size={100} strokeWidth={1.5} />
                        <Title size={"h5"} color="#ADB5BD">ليس لديك الاذن بإكتشاف محتوى الصفحة</Title>
                    </Stack>
                </Container>
            </Box>
        );
    }

    return (
        <Box py="xl" sx={{ backgroundColor: '#F9FAFB', minHeight: 'calc(100vh - 64px)' }}>
            <Head>
                <title>المراسلات | طموح</title>
            </Head>
            <Container size="xl">
                <Box mb="xl">
                    <Title order={2} color="#1E3A8A" weight={700}>المراسلات</Title>
                    <Text color="gray.6">إدارة المراسلات الواردة والصادرة</Text>
                </Box>

                <Paper shadow="sm" radius="md" p="xl" withBorder>
                    <Tabs value={activeTab} onTabChange={handleTabChange} styles={{
                        tabsList: { borderBottom: '2px solid #E5E7EB', marginBottom: '2rem' },
                        tab: {
                            fontWeight: 600,
                            fontSize: '1.1rem',
                            padding: '1rem 1.5rem',
                            '&[data-active]': { borderColor: '#2563EB', color: '#2563EB' }
                        }
                    }}>
                        <Tabs.List position="center">
                            {hasInboxPermission("1") && (
                                <Tabs.Tab
                                    value="inbox"
                                    icon={<InboxIcon size={20} />}
                                    rightSection={unread > 0
                                        ? <Badge color="red" variant="filled" size="sm" aria-label={`${unread} رسائل جديدة`}>{unread}</Badge>
                                        : null}
                                >
                                    صندوق الوارد
                                </Tabs.Tab>
                            )}
                            {hasOutboxPermission("1") && <Tabs.Tab value="outbox" icon={<Send size={20} />}>صندوق الصادر</Tabs.Tab>}
                        </Tabs.List>

                        <Box mb="xl">
                            <Group position="apart">
                                <Group spacing="sm">
                                    <TextInput
                                        value={searchValue}
                                        icon={<Search size={16} color="#ADB5BD" />}
                                        placeholder="بحث: رقم المعاملة، الموضوع، الجهة، التاريخ"
                                        aria-label="بحث في المراسلات"
                                        onChange={(event) => setSearchValue(event.currentTarget.value)}
                                        sx={{ width: 320 }}
                                    />
                                    <Select
                                        aria-label="حالة المعاملة"
                                        value={statusFilter}
                                        onChange={(value) => setStatusFilter((value as MessageFilter) || "all")}
                                        data={messageFilterOptions(activeTab)}
                                        withinPortal
                                        sx={{ width: 200 }}
                                    />
                                </Group>
                                <Group spacing="xs">
                                    <Button
                                        variant="light"
                                        leftIcon={<Signature size={16} />}
                                        onClick={() => setOpenSignatureSettings(true)}
                                    >
                                        إعدادات التوقيع والختم
                                    </Button>
                                    {activeTab === "outbox" && hasOutboxPermission("2") && (
                                        <Button
                                            rightIcon={<Plus size={16} strokeWidth={3} />}
                                            onClick={() => setCompose({})}
                                            color="blue"
                                        >
                                            إضافة رسالة
                                        </Button>
                                    )}
                                </Group>
                            </Group>
                        </Box>

                        <Tabs.Panel value="inbox">
                            <InboxTable
                                loading={loadingInbox}
                                list={activeTab === "inbox" ? visible : []}
                                hasPermission={hasInboxPermission}
                                canReply={hasOutboxPermission("2")}
                                onOpen={openMessage("inbox")}
                                onComments={openComments}
                                onReply={(row) => setCompose({ replyTo: row })}
                                onStatus={(row, status) => transaction.setStatus(row?.id, status)}
                            />
                        </Tabs.Panel>

                        <Tabs.Panel value="outbox">
                            <OutboxTable
                                loading={loadingOutbox}
                                list={activeTab === "outbox" ? visible : []}
                                hasPermission={hasOutboxPermission}
                                onOpen={openMessage("outbox")}
                                onComments={openComments}
                                onEdit={(id) => setCompose({ draftId: id })}
                                onSend={onSend}
                                onArchive={onArchive}
                                onDelete={onDelete}
                            />
                        </Tabs.Panel>
                    </Tabs>
                </Paper>
            </Container>

            {/* Portal Components */}
            <AddMessage
                title={compose?.draftId ? "تعديل المسودة" : compose?.replyTo ? "رد على رسالة" : "إضافة رسالة"}
                opened={Boolean(compose)}
                draftId={compose?.draftId || null}
                replyTo={compose?.replyTo || null}
                onClose={() => setCompose(null)}
            />
            <ShowMessage
                title="الرسالة"
                data={selectedData}
                opened={openShowModal}
                box={showBox}
                canChangeStatus={hasInboxPermission("2")}
                canReply={hasOutboxPermission("2")}
                onReply={(message) => setCompose({ replyTo: message })}
                onClose={() => setOpenShowModal(false)}
            />
            <DeleteMessageModal title="حذف رسالة" data={selectedData} opened={openDeleteModal} onClose={() => setOpenDeleteModal(false)} />
            <AddCommentModal title="إضافة تعليق" data={selectedData} opened={openCommentModal} onClose={() => setOpenCommentModal(false)} />
            <CommentDrawer data={selectedData} opened={opened} onClose={() => close()} setOpenCommentModal={setOpenCommentModal} />
            {/* يُركَّب حين يُفتح فقط: لا استعلام ولا خطّاف Apollo للإعدادات قبل أن يطلبها أحد. */}
            {openSignatureSettings && (
                <SignatureSettingsModal
                    opened
                    onClose={() => setOpenSignatureSettings(false)}
                    // «بيانات الشهادة» من قسم «الفرق»: نادٍ أُطفئت فرقه لا شهادات له.
                    certificateInfo={isModuleOn(disabledModulesOf(userData), "teams") ? <CertificateInfoForm /> : undefined}
                />
            )}
        </Box>
    );
}
