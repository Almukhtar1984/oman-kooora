import {ActionIcon, Alert, Box, Button, Container, Group, Paper, Stack, Text, TextInput, Title} from "@mantine/core";
import {ArrowRight, InfoCircle, Paperclip, Plus, Trash} from "tabler-icons-react";
import Head from "next/head";
import Link from "next/link";
import React, {useEffect, useState} from "react";
import {Notyf} from "notyf";

import {useMemberAttachmentRequirements, useSetMemberAttachmentRequirements} from "../graphql";
import DataState from "../components/Loading/DataState";
import {
    MAX_REQUIREMENTS, MAX_REQUIREMENT_LENGTH, cleanRequirements, requirementsChanged,
} from "../lib/helpers/memberRequirements";

// مرفقات «تسجيل عضو جديد» — النادي يكتب ما يطلبه (العميل، 2026-12-06).
//
// «خلي النادي هو يكتب ايش المرفقات… يجب أن يرفق كذا وكذا بناءً على طلب النادي».
// المنصة لا تطلب صور البطاقة المدنية («مسؤولية قانونية»)؛ النادي يكتب بنوده،
// فتظهر للفريق في نافذة التسجيل، ولكلّ بندٍ ملفٌ يُرفق باسمه.

export default function MemberRequirements() {
    const {data, loading} = useMemberAttachmentRequirements();
    const [save, {loading: saving}] = useSetMemberAttachmentRequirements();
    const saved: string[] = data?.memberAttachmentRequirements || [];
    const [items, setItems] = useState<string[]>([]);

    useEffect(() => { setItems(saved.length ? saved : []); }, [JSON.stringify(saved)]);

    const clean = cleanRequirements(items);
    const changed = requirementsChanged(saved, items);
    const notyf = () => new Notyf({position: {x: "right", y: "bottom"}});

    const onSave = () => {
        save({variables: {items: clean}})
            .then(() => notyf().success("تم حفظ المرفقات المطلوبة — تظهر للفرق في «تسجيل عضو جديد»"))
            .catch((e: any) => notyf().error({message: e?.graphQLErrors?.[0]?.message || "تعذّر الحفظ", duration: 8000}));
    };

    return (
        <>
            <Head><title>مرفقات تسجيل العضو</title></Head>
            <Container size="md" py="lg">
                <Group position="apart" mb="md">
                    <Group spacing={8}>
                        <Paperclip size={22}/>
                        <Title order={3}>مرفقات تسجيل العضو</Title>
                    </Group>
                    <Link href="/requests" passHref>
                        <Button component="a" variant="subtle" leftIcon={<ArrowRight size={16}/>}>الطلبات</Button>
                    </Link>
                </Group>

                <Alert color="blue" icon={<InfoCircle size={16}/>} mb="md">
                    اكتب ما يجب أن يُرفق مع طلب «تسجيل عضو جديد» — مثلاً: صورة البطاقة الشخصية، شهادة اللياقة.
                    يظهر كل بندٍ للفريق في نافذة التسجيل بحقلٍ مستقل، ولا يُرسل الطلب حتى يُرفق له ملف.
                    وتبقى للفريق «مرفقات أخرى» يكتب اسم كلٍّ منها.
                </Alert>

                <DataState loading={loading && !data} empty={false} variant="rows" loadingLabel="جارٍ تحميل المرفقات المطلوبة">
                    <Paper withBorder radius="md" p="lg">
                        <Stack spacing="sm">
                            {items.length === 0 ? (
                                <Text size="sm" color="dimmed">
                                    لم تطلب أي مرفقات بعد — يُرسل الفريق استمارة طلب العضوية (وتعهد ولي الأمر لمن هو دون 18) وما يشاء من مرفقات أخرى.
                                </Text>
                            ) : null}
                            {items.map((item, index) => (
                                <Group key={index} noWrap spacing="xs" align="flex-start">
                                    <Text size="sm" weight={700} color="gray.6" mt={8} w={24}>{index + 1}.</Text>
                                    <TextInput
                                        sx={{flex: 1}}
                                        placeholder="اسم المرفق المطلوب"
                                        maxLength={MAX_REQUIREMENT_LENGTH}
                                        value={item}
                                        aria-label={`المرفق المطلوب ${index + 1}`}
                                        onChange={(event) => {
                                            const value = event.currentTarget.value;
                                            setItems((current) => current.map((old, i) => (i === index ? value : old)));
                                        }}
                                    />
                                    <ActionIcon
                                        color="red" variant="light" size={36}
                                        aria-label={`حذف المرفق ${index + 1}`}
                                        onClick={() => setItems((current) => current.filter((_, i) => i !== index))}
                                    >
                                        <Trash size={16}/>
                                    </ActionIcon>
                                </Group>
                            ))}
                            <Box>
                                <Button
                                    variant="light" size="xs" leftIcon={<Plus size={14}/>}
                                    disabled={items.length >= MAX_REQUIREMENTS}
                                    onClick={() => setItems((current) => current.concat(""))}
                                >
                                    إضافة مرفق مطلوب
                                </Button>
                                <Text size="xs" color="dimmed" mt={4}>حتى {MAX_REQUIREMENTS} مرفقات.</Text>
                            </Box>
                            <Group position="right">
                                <Button loading={saving} disabled={!changed} onClick={onSave}>حفظ</Button>
                            </Group>
                        </Stack>
                    </Paper>
                </DataState>
            </Container>
        </>
    );
}
