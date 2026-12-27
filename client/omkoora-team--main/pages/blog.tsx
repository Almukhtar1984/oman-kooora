import { Badge, Box, Button, Container, Group, Paper, SimpleGrid, Stack, Tabs, Text, TextInput, Title } from "@mantine/core";
import { Lock, News, Plus, Robot, Search } from "tabler-icons-react";
import Head from "next/head";
import React, { useEffect, useMemo, useState } from "react";
import { filterNews, NEWS_TABS, NewsTab, newsCounts } from "../lib/helpers/news";
import { AddBlog, ShowBlog, DeleteBlog, UpdateBlog, GenerateMatchNewsModal } from "../components/Modal";
import { useAllBlog } from "../graphql";
import useStore from "../store/useStore";
import CardBlog from "../components/Card/CardBlog";
import { ListState } from "../components/News/NewsParts";

// أخبار الفريق بتصميم «المراسلات» و«الاجتماعات»: العنوان، وتبويبات بحالة الخبر وأعدادها
// (خبر الفريق يُرسل إلى النادي فيبقى «قيد الانتظار» حتى يقبله)، وبحثٌ واحد، وبطاقات
// تُفتح من عنوانها، وحالات التحميل والخطأ والفراغ.

export default function Blog() {
    const userData = useStore((state: any) => state.userData);
    const [openAddModal, setOpenAddModal] = useState<boolean>(false);
    const [openMatchNewsModal, setOpenMatchNewsModal] = useState<boolean>(false);
    // خبر المباراة المكتوب يُفتح به نموذج «إضافة خبر» قبل أن يُرسل.
    const [matchDraft, setMatchDraft] = useState<any>(null);
    const [openShowModal, setOpenShowModal] = useState<boolean>(false);
    const [openEditModal, setOpenEditModal] = useState<boolean>(false);
    const [openDeleteModal, setOpenDeleteModal] = useState<boolean>(false);

    const [searchValue, setSearchValue] = useState<string>("");
    const [tab, setTab] = useState<NewsTab>("all");
    const [selectedData, setSelectedData] = useState<any>("");

    const [getAllBlogs, { loading, error, data: dataAllBlogs, refetch }] = useAllBlog();
    const idTeam = userData?.person?.member?.team?.id;

    useEffect(() => {
        if (idTeam) getAllBlogs({ variables: { idTeam } });
    }, [idTeam]);

    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);

    const classification = userData?.person?.member?.classification;
    const role = classification === null || classification === undefined ? "" : classification === "رئيس" ? "1" : "2";
    const permissions: string[] = userData?.permission?.blogs ? String(userData.permission.blogs).split(",") : [];
    const hasPermission = (permission: string) => role === "1" || permissions.includes(permission);

    const blogs: any[] = dataAllBlogs?.allBlogsTeam || [];
    const counts = useMemo(() => newsCounts(blogs), [blogs]);
    const visible = useMemo(() => filterNews(blogs, { tab, search: searchValue }), [blogs, tab, searchValue]);
    const filtered = Boolean(searchValue.trim()) || tab !== "all";
    const canAdd = hasPermission("2");

    if (!hasPermission("1")) {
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
        <Box py="xl" sx={{ backgroundColor: "#F9FAFB", minHeight: "calc(100vh - 64px)" }}>
            <Head>
                <title>الأخبار | طموح</title>
            </Head>
            <Container size="xl">
                <Group position="apart" mb="lg" align="flex-end" spacing="sm">
                    <Box>
                        <Title order={2} color="#1E3A8A" weight={700}>الأخبار</Title>
                        <Text color="gray.6">أخبار الفريق — يُرسل الخبر إلى النادي ويُنشر بعد قبوله</Text>
                    </Box>
                    {canAdd ? (
                        <Group spacing="xs">
                            <Button variant="light" color="grape" leftIcon={<Robot size={16} />} onClick={() => setOpenMatchNewsModal(true)}>
                                توليد خبر مباراة
                            </Button>
                            <Button leftIcon={<Plus size={16} strokeWidth={3} />} onClick={() => setOpenAddModal(true)}>
                                إضافة خبر
                            </Button>
                        </Group>
                    ) : null}
                </Group>

                <Paper shadow="sm" radius="md" p="md" withBorder>
                    <Tabs value={tab} onTabChange={(value) => setTab((value as NewsTab) || "all")}>
                        <Tabs.List mb="md" sx={{ flexWrap: "nowrap", overflowX: "auto", overflowY: "hidden", scrollbarWidth: "none", "& > button[data-active]": { boxShadow: "inset 0 -3px 0 #2563EB", color: "#1E40AF", fontWeight: 700 } }}>
                            {NEWS_TABS.map((item) => (
                                <Tabs.Tab
                                    key={item.value}
                                    value={item.value}
                                    rightSection={
                                        <Badge
                                            size="sm"
                                            variant={item.value === "waiting" && counts.waiting ? "filled" : "light"}
                                            color={item.value === "waiting" && counts.waiting ? "yellow" : "gray"}
                                            aria-label={`${counts[item.value]} خبر`}
                                        >
                                            {counts[item.value]}
                                        </Badge>
                                    }
                                >
                                    {item.label}
                                </Tabs.Tab>
                            ))}
                        </Tabs.List>
                    </Tabs>

                    <Group spacing="sm" mb="md" align="center">
                        <TextInput
                            sx={{ flex: 1, minWidth: 220, maxWidth: 460 }}
                            icon={<Search size={16} color="#ADB5BD" />}
                            placeholder="بحث: العنوان، الوصف"
                            aria-label="بحث في الأخبار"
                            value={searchValue}
                            onChange={(event) => setSearchValue(event.currentTarget.value)}
                        />
                        {filtered && !loading ? <Text size="sm" color="dimmed">{visible.length} من {counts.all}</Text> : null}
                    </Group>

                    <ListState
                        loading={loading && !dataAllBlogs}
                        error={!dataAllBlogs ? error : null}
                        onRetry={() => refetch?.()}
                        empty={!visible.length}
                        emptyIcon={<News size={48} color="#CED4DA" strokeWidth={1.5} />}
                        emptyText={filtered ? "لا أخبار تطابق البحث" : "لا أخبار بعد"}
                        emptyAction={!filtered && canAdd ? (
                            <Button variant="light" size="xs" leftIcon={<Plus size={14} />} onClick={() => setOpenAddModal(true)}>إضافة خبر</Button>
                        ) : null}
                    >
                        <SimpleGrid cols={3} spacing="md" breakpoints={[{ maxWidth: "lg", cols: 2 }, { maxWidth: "sm", cols: 1 }]}>
                            {visible.map((item: any) => (
                                <CardBlog
                                    key={item.id}
                                    data={item}
                                    onEditModal={(data) => {
                                        setOpenEditModal(true);
                                        setSelectedData(data!());
                                    }}
                                    onDeleteModal={(data) => {
                                        setOpenDeleteModal(true);
                                        setSelectedData(data!());
                                    }}
                                    setOpenShowModal={(data) => {
                                        setOpenShowModal(true);
                                        setSelectedData(data!());
                                    }}
                                    hasPermission={hasPermission}
                                />
                            ))}
                        </SimpleGrid>
                    </ListState>
                </Paper>
            </Container>

            {/* Portal Components */}
            <AddBlog title="إضافة خبر" opened={openAddModal} draft={matchDraft} onClose={() => { setOpenAddModal(false); setMatchDraft(null); }}/>
            <GenerateMatchNewsModal title="توليد خبر مباراة" opened={openMatchNewsModal} onClose={() => setOpenMatchNewsModal(false)}
                onDraft={(draft) => { setMatchDraft(draft); setOpenMatchNewsModal(false); setOpenAddModal(true); }}/>
            <ShowBlog title="" opened={openShowModal} data={selectedData} onClose={() => setOpenShowModal(false)}/>
            <DeleteBlog title="" opened={openDeleteModal} data={selectedData} onClose={() => setOpenDeleteModal(false)}/>

            <UpdateBlog title="تعديل الخبر" opened={openEditModal} data={selectedData} onClose={() => setOpenEditModal(false)}/>
        </Box>
    );
}
