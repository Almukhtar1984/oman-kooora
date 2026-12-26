import { Alert, Badge, Box, Button, Container, Group, Paper, SimpleGrid, Stack, Text, TextInput, Title } from "@mantine/core";
import { Download, Gavel, InfoCircle, Search } from "tabler-icons-react";
import Head from "next/head";
import React, { useEffect, useMemo, useState } from "react";

import { useClubRegulations } from "../graphql";
import DataState from "../components/Loading/DataState";
import useStore from "../store/useStore";
import { getImageUrl } from "../lib/helpers/image";
import { formatDay } from "../lib/helpers/date";
import { Regulation, isRecent, searchRegulations } from "../lib/helpers/regulations";

// «اللوائح والأنظمة» من نادي الفريق (العميل، 2026-12-24): ما نشره النادي من لوائحه
// وأنظمته وتعليماته، يطّلع عليه الفريق ويحمّل ملفه. الإضافة والتعديل للنادي وحده —
// والخادم يعيد للفريق المنشورة من لوائح ناديه فقط، بآخر إصدارٍ لملفها.

export default function Regulations() {
    const userData = useStore((state: any) => state.userData);
    const clubName = userData?.person?.member?.team?.club?.name;
    const { data, loading, error } = useClubRegulations();
    const [search, setSearch] = useState("");

    useEffect(() => { useStore.setState({ isLayoutDisabled: false }); }, []);

    const rows: Regulation[] = useMemo(() => data?.clubRegulations || [], [data]);
    const shown = useMemo(() => searchRegulations(rows, search), [rows, search]);

    return (
        <Box bg="gray.0" sx={{ minHeight: "100%" }}>
            <Head><title>اللوائح والأنظمة</title></Head>
            <Container size="lg" py="lg">
                <Box mb="md">
                    <Group spacing={10}>
                        <Gavel size={22} />
                        <Title order={3} color="gray.8">اللوائح والأنظمة</Title>
                    </Group>
                    <Text size="sm" color="gray.6">
                        {clubName ? `لوائح ${clubName} وأنظمته وتعليماته` : "لوائح ناديكم وأنظمته وتعليماته"} كما نشرها النادي —
                        اطّلع عليها وحمّل ملفاتها. وحين يحدّث النادي لائحةً يظهر هنا إصدارها الجديد.
                    </Text>
                </Box>

                {error ? (
                    <Alert color="red" icon={<InfoCircle size={16} />} mb="md" role="alert">
                        {error.graphQLErrors?.[0]?.message || "تعذّر تحميل اللوائح — حدّث الصفحة"}
                    </Alert>
                ) : null}

                {rows.length > 3 ? (
                    <TextInput
                        mb="md"
                        maw={360}
                        icon={<Search size={16} />}
                        placeholder="بحث في العناوين والأوصاف"
                        aria-label="بحث في اللوائح"
                        value={search}
                        onChange={(event) => setSearch(event.currentTarget.value)}
                    />
                ) : null}

                <DataState
                    loading={loading && !data}
                    empty={!error && !shown.length}
                    variant="cards"
                    count={3}
                    loadingLabel="جارٍ تحميل اللوائح"
                    emptyLabel={rows.length ? "لا لائحة تطابق البحث" : "لم ينشر النادي لوائح بعد"}
                >
                    <SimpleGrid cols={3} spacing="md" breakpoints={[{ maxWidth: "md", cols: 2 }, { maxWidth: "sm", cols: 1 }]}>
                        {shown.map((regulation) => (
                            <Paper key={regulation.id} withBorder radius="md" p="md" bg="white" data-testid="regulation-card">
                                <Stack spacing={10} h="100%">
                                    <Group spacing={6}>
                                        <Badge color="blue" variant="outline">الإصدار {regulation.version || 1}</Badge>
                                        {isRecent(regulation.published_at) ? <Badge color="green">جديدة</Badge> : null}
                                    </Group>
                                    <Box>
                                        <Text weight={700}>{regulation.title}</Text>
                                        {regulation.description ? (
                                            <Text size="sm" color="dimmed" mt={4} sx={{ whiteSpace: "pre-line" }}>{regulation.description}</Text>
                                        ) : null}
                                    </Box>
                                    <Text size="xs" color="dimmed">آخر تحديث {formatDay(regulation.published_at || regulation.updatedAt)}</Text>
                                    {regulation.file ? (
                                        <Button
                                            mt="auto"
                                            variant="light"
                                            leftIcon={<Download size={16} />}
                                            component="a"
                                            href={getImageUrl(regulation.file)}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            تحميل PDF
                                        </Button>
                                    ) : null}
                                </Stack>
                            </Paper>
                        ))}
                    </SimpleGrid>
                </DataState>
            </Container>
        </Box>
    );
}
