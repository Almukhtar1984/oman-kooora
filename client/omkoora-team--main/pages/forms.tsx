import { Box, Button, Container, Group, Paper, SimpleGrid, Stack, Text, TextInput, Title } from "@mantine/core";
import { FileText, Files, Lock, Search } from "tabler-icons-react";
import Head from "next/head";
import React, { useEffect, useMemo, useState } from "react";
import { filterForms } from "../lib/helpers/news";
import { useAllForm, useAllPlayers } from "../graphql";
import { EFormBuilder } from "../components/EForms/EFormBuilder";
import useStore from "../store/useStore";
import CardForm from "../components/Card/CardForm";
import { ListState } from "../components/News/NewsParts";
import SavedEForms from "../components/EForms/SavedEForms";

// الاستمارات بتصميم «المراسلات» و«الاجتماعات»: استمارات النادي يحمّلها الفريق،
// والاستمارة الإلكترونية، وبحثٌ واحد، وحالات التحميل والخطأ والفراغ.

export default function Forms() {
    const userData = useStore((state: any) => state.userData);
    const [searchValue, setSearchValue] = useState<string>("");

    const [getAllForms, { loading, error, data: dataAllForms, refetch }] = useAllForm();

    // الاستمارة الإلكترونية: لاعبو الفريق يُجلبون حين تُفتح وحدها.
    const [openEForm, setOpenEForm] = useState<boolean>(false);
    const [getPlayers, { data: playersData, loading: playersLoading }] = useAllPlayers();
    const team = userData?.person?.member?.team;
    useEffect(() => {
        if (openEForm && team?.id) getPlayers({ variables: { idTeam: team.id }, fetchPolicy: "cache-first" });
    }, [openEForm, team?.id]);

    const idClub = team?.club?.id;
    useEffect(() => {
        if (team?.id) getAllForms({ variables: { idClub } });
    }, [team?.id, idClub]);

    useEffect(() => {
        useStore.setState({ isLayoutDisabled: false });
    }, []);

    const classification = userData?.person?.member?.classification;
    const role = classification === null || classification === undefined ? "" : classification === "رئيس" ? "1" : "2";
    const permissions: string[] = userData?.permission?.forms ? String(userData.permission.forms).split(",") : [];
    const hasPermission = (permission: string) => role === "1" || permissions.includes(permission);

    const forms: any[] = dataAllForms?.allForms || [];
    const visible = useMemo(() => filterForms(forms, searchValue), [forms, searchValue]);
    const filtered = Boolean(searchValue.trim());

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
                    <Button variant="light" leftIcon={<FileText size={16} />} onClick={() => setOpenEForm(true)}>
                        استمارة إلكترونية
                    </Button>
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
                        emptyText={filtered ? "لا استمارات تطابق البحث" : "لم يُضف النادي استمارات بعد"}
                    >
                        <SimpleGrid cols={3} spacing="md" breakpoints={[{ maxWidth: "lg", cols: 2 }, { maxWidth: "sm", cols: 1 }]}>
                            {visible.map((item: any) => <CardForm key={item.id} data={item} />)}
                        </SimpleGrid>
                    </ListState>
                </Paper>
            </Container>

            <EFormBuilder
                opened={openEForm}
                onClose={() => setOpenEForm(false)}
                players={playersData?.allPlayers || []}
                loading={playersLoading}
                club={team?.club}
                team={team}
            />
        </Box>
    );
}
