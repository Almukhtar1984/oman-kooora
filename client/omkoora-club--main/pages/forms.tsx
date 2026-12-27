import { Box, Button, Container, Group, Paper, SimpleGrid, Stack, Text, TextInput, Title } from "@mantine/core";
import { FileText, Files, Lock, Plus, Search } from "tabler-icons-react";
import Head from "next/head";
import React, { useEffect, useMemo, useState } from "react";
import { filterForms } from "../lib/helpers/news";
import { AddForm, DeleteForm, UpdateForm } from "../components/Modal";
import { useAllForm, useAllPlayers } from "../graphql";
import { EFormBuilder } from "../components/EForms/EFormBuilder";
import useStore from "../store/useStore";
import CardForm from "../components/Card/CardForm";
import { ListState } from "../components/News/NewsParts";
import SavedEForms from "../components/EForms/SavedEForms";

// الاستمارات بتصميم «المراسلات» و«الاجتماعات»: العنوان والأزرار، وبحثٌ واحد،
// وبطاقات بزرّ تحميل، وحالات التحميل والخطأ والفراغ.

export default function Forms() {
    const userData = useStore((state: any) => state.userData);
    const [openAddModal, setOpenAddModal] = useState<boolean>(false);
    const [openEditModal, setOpenEditModal] = useState<boolean>(false);
    const [openDeleteModal, setOpenDeleteModal] = useState<boolean>(false);
    // الاستمارة الإلكترونية: لاعبو النادي يُجلبون حين تُفتح وحدها.
    const [openEForm, setOpenEForm] = useState<boolean>(false);
    const [getPlayers, { data: playersData, loading: playersLoading }] = useAllPlayers();
    const club = userData?.person?.clubManagement?.club;
    useEffect(() => {
        if (openEForm && club?.id) getPlayers({ variables: { idClub: club.id }, fetchPolicy: "cache-first" });
    }, [openEForm, club?.id]);

    const [searchValue, setSearchValue] = useState<string>("");
    const [selectedData, setSelectedData] = useState<any>("");

    const [getAllForms, { loading, error, data: dataAllForms, refetch }] = useAllForm();

    useEffect(() => {
        if (club?.id) getAllForms({ variables: { idClub: club.id } });
    }, [club?.id]);

    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);

    const role = userData?.person?.clubManagement?.role ?? null;
    const permissions: string[] = userData?.permission?.forms ? String(userData.permission.forms).split(",") : [];
    const hasPermission = (permission: string) => role === "1" || permissions.includes(permission);

    const forms: any[] = dataAllForms?.allForms || [];
    const visible = useMemo(() => filterForms(forms, searchValue), [forms, searchValue]);
    const filtered = Boolean(searchValue.trim());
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
                <title>الاستمارات | طموح</title>
            </Head>
            <Container size="xl">
                <Group position="apart" mb="lg" align="flex-end" spacing="sm">
                    <Box>
                        <Title order={2} color="#1E3A8A" weight={700}>الاستمارات</Title>
                        <Text color="gray.6">نماذج النادي الجاهزة للتحميل، والاستمارة الإلكترونية</Text>
                    </Box>
                    <Group spacing="xs">
                        <Button variant="light" leftIcon={<FileText size={16} />} onClick={() => setOpenEForm(true)}>
                            استمارة إلكترونية
                        </Button>
                        {canAdd ? (
                            <Button leftIcon={<Plus size={16} strokeWidth={3} />} onClick={() => setOpenAddModal(true)}>
                                إضافة استمارة
                            </Button>
                        ) : null}
                    </Group>
                </Group>

                {/* استمارات الطلبات المحفوظة الموقّعة (العميل، 2026-12-20). */}
                <SavedEForms />

                <Paper shadow="sm" radius="md" p="md" withBorder>
                    <Group spacing="sm" mb="md" align="center">
                        <TextInput
                            sx={{ flex: 1, minWidth: 220, maxWidth: 460 }}
                            icon={<Search size={16} color="#ADB5BD" />}
                            placeholder="بحث في عناوين الاستمارات"
                            aria-label="بحث في الاستمارات"
                            value={searchValue}
                            onChange={(event) => setSearchValue(event.currentTarget.value)}
                        />
                        {!loading && forms.length ? (
                            <Text size="sm" color="dimmed">{filtered ? `${visible.length} من ${forms.length}` : `${forms.length} استمارة`}</Text>
                        ) : null}
                    </Group>

                    <ListState
                        loading={loading && !dataAllForms}
                        error={!dataAllForms ? error : null}
                        onRetry={() => refetch?.()}
                        empty={!visible.length}
                        emptyIcon={<Files size={48} color="#CED4DA" strokeWidth={1.5} />}
                        emptyText={filtered ? "لا استمارات تطابق البحث" : "لا استمارات بعد"}
                        emptyAction={!filtered && canAdd ? (
                            <Button variant="light" size="xs" leftIcon={<Plus size={14} />} onClick={() => setOpenAddModal(true)}>إضافة استمارة</Button>
                        ) : null}
                    >
                        <SimpleGrid cols={3} spacing="md" breakpoints={[{ maxWidth: "lg", cols: 2 }, { maxWidth: "sm", cols: 1 }]}>
                            {visible.map((item: any) => (
                                <CardForm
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
                                    hasPermission={hasPermission}
                                />
                            ))}
                        </SimpleGrid>
                    </ListState>
                </Paper>
            </Container>

            {/* Portal Components */}
            <AddForm title="إضافة استمارة" opened={openAddModal} onClose={() => setOpenAddModal(false)}/>
            <DeleteForm title="" opened={openDeleteModal} data={selectedData} onClose={() => setOpenDeleteModal(false)}/>

            <UpdateForm title="تعديل الاستمارة" opened={openEditModal} data={selectedData} onClose={() => setOpenEditModal(false)}/>
            <EFormBuilder
                opened={openEForm}
                onClose={() => setOpenEForm(false)}
                players={playersData?.allPlayersClub || []}
                loading={playersLoading}
                club={club}
            />
        </Box>
    );
}
