import { ActionIcon, Box, BoxProps, Button, Group, Menu, Paper, Stack, Text, ThemeIcon } from "@mantine/core";
import { Clock, DotsVertical, Download, Edit, FileText, Trash } from "tabler-icons-react";
import React from "react";
import { getImageUrl } from "../../lib/helpers/image";
import { newsAgo } from "../../lib/helpers/news";

// بطاقة استمارة: الأيقونة والعنوان، والجهة والتاريخ، وزرّ التحميل. الاستمارات استمارات
// النادي، والفريق يحمّلها فقط.

type Props = {
    data?: any;
    onEditModal?: (callback?: () => any) => void;
    onDeleteModal?: (callback?: () => any) => void;
    hasPermission?: (permission: string) => boolean;
} & BoxProps;

const CardForm = ({ data, onEditModal, onDeleteModal, hasPermission, ...props }: Props) => {
    const canEdit = Boolean(onEditModal && hasPermission?.("3"));
    const canDelete = Boolean(onDeleteModal && hasPermission?.("4"));
    const when = newsAgo(data?.createdAt);

    return (
        <Paper
            {...props}
            withBorder
            radius="md"
            p="md"
            sx={(theme) => ({ height: "100%", display: "flex", flexDirection: "column", transition: "box-shadow 150ms ease", "&:hover": { boxShadow: theme.shadows.sm } })}
        >
            <Group position="apart" noWrap align="flex-start" spacing="sm">
                <Group noWrap spacing="sm" align="flex-start" sx={{ minWidth: 0 }}>
                    <ThemeIcon size={44} radius="md" variant="light" color="blue" sx={{ flexShrink: 0 }}>
                        <FileText size={22} />
                    </ThemeIcon>
                    <Box sx={{ minWidth: 0 }}>
                        <Text weight={700} color="#1E3A8A" lineClamp={2}>{data?.subject}</Text>
                        <Group spacing={8} mt={2}>
                            {data?.club?.name ? <Text size="xs" color="dimmed" lineClamp={1}>{data.club.name}</Text> : null}
                            {when ? (
                                <Group spacing={4} noWrap>
                                    <Clock size={13} color="#868E96" />
                                    <Text size="xs" color="dimmed">{when}</Text>
                                </Group>
                            ) : null}
                        </Group>
                    </Box>
                </Group>
                {canEdit || canDelete ? (
                    <Menu withinPortal position="bottom-end" shadow="md">
                        <Menu.Target>
                            <ActionIcon aria-label={`خيارات الاستمارة ${data?.subject || ""}`}>
                                <DotsVertical size={16} color="#868E96" />
                            </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                            {canEdit ? <Menu.Item icon={<Edit size={14} />} onClick={() => onEditModal?.(() => data)}>تعديل</Menu.Item> : null}
                            {canDelete ? <Menu.Item color="red" icon={<Trash size={14} />} onClick={() => onDeleteModal?.(() => data)}>حذف</Menu.Item> : null}
                        </Menu.Dropdown>
                    </Menu>
                ) : null}
            </Group>

            <Stack mt="md" sx={{ marginTop: "auto" }} pt="md">
                {data?.file ? (
                    <Button
                        variant="light"
                        fullWidth
                        leftIcon={<Download size={16} />}
                        component="a"
                        target="_blank"
                        rel="noopener noreferrer"
                        href={getImageUrl(data.file)}
                    >
                        تحميل الاستمارة
                    </Button>
                ) : (
                    <Text size="sm" color="dimmed" ta="center">لا ملف مرفق</Text>
                )}
            </Stack>
        </Paper>
    );
};

export default CardForm;
