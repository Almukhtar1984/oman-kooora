import { Alert, Box, Button, Center, Group, Loader, Stack, Text, ThemeIcon, Title } from "@mantine/core";
import { Dropzone, FileWithPath } from "@mantine/dropzone";
import { RichTextEditor } from "@mantine/tiptap";
import { Editor } from "@tiptap/react";
import React from "react";
import { AlertCircle, Check, Paperclip, Upload } from "tabler-icons-react";
import { fileRejected } from "../../lib/uploadGuard";

// قطعٌ مشتركة لصفحتي «الأخبار» و«الاستمارات» ونوافذهما، بأسلوب «الاجتماعات»:
// عناوين الأقسام، وأزرار النافذة، وحالات القائمة (تحميل، خطأ، فراغ). الملف نفسه في اللوحتين.

/** عنوان النافذة. */
export const ModalTitle = ({ children }: { children: React.ReactNode }) => (
    <Text weight={700} size="lg">{children}</Text>
);

/** قسمٌ في نافذة: عنوانه بلون الصفحة ثم حقوله. */
export const Section = ({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) => (
    <Box>
        <Title order={5} color="#1E3A8A" mb={hint ? 2 : "xs"}>{title}</Title>
        {hint ? <Text size="xs" color="dimmed" mb="xs">{hint}</Text> : null}
        {children}
    </Box>
);

type ActionsProps = {
    onCancel: () => void;
    submitLabel: string;
    loading?: boolean;
    /** زرّ الحفظ يرسل هذا النموذج (form="…")، أو يستدعي onSubmit. */
    form?: string;
    onSubmit?: () => void;
    color?: string;
    disabled?: boolean;
};

/** أزرار النافذة: «إلغاء» ثم الحفظ. */
export const ModalActions = ({ onCancel, submitLabel, loading, form, onSubmit, color, disabled }: ActionsProps) => (
    <Group position="right" spacing="xs" mt="lg" pt="md" sx={{ borderTop: "1px solid #E5E7EB" }}>
        <Button variant="default" onClick={onCancel}>إلغاء</Button>
        <Button
            color={color}
            loading={loading}
            disabled={disabled}
            leftIcon={<Check size={16} />}
            {...(form ? { type: "submit" as const, form } : { onClick: onSubmit })}
        >
            {submitLabel}
        </Button>
    </Group>
);

type ListStateProps = {
    loading: boolean;
    error?: unknown;
    onRetry?: () => void;
    empty: boolean;
    emptyIcon: React.ReactNode;
    emptyText: string;
    emptyAction?: React.ReactNode;
    children: React.ReactNode;
};

/** القائمة أو حالتها: تحميل، أو خطأ بزرّ إعادة، أو فراغ بزرّ إضافة. */
export const ListState = ({ loading, error, onRetry, empty, emptyIcon, emptyText, emptyAction, children }: ListStateProps) => {
    if (loading) return <Center h={180} aria-busy="true"><Loader size="sm" /></Center>;
    if (error) {
        return (
            <Alert color="red" icon={<AlertCircle size={18} />} title="تعذّر تحميل البيانات">
                <Group position="apart" spacing="sm">
                    <Text size="sm">تحقّق من الاتصال ثم أعد المحاولة.</Text>
                    {onRetry ? <Button size="xs" variant="light" color="red" onClick={onRetry}>إعادة المحاولة</Button> : null}
                </Group>
            </Alert>
        );
    }
    if (empty) {
        return (
            <Stack align="center" spacing={6} py="xl">
                {emptyIcon}
                <Text color="dimmed">{emptyText}</Text>
                {emptyAction}
            </Stack>
        );
    }
    return <>{children}</>;
};

/** محرّر نصّ الخبر بأدواته. */
export const NewsEditor = ({ editor, minHeight = 200 }: { editor: Editor | null; minHeight?: number }) => (
    <RichTextEditor editor={editor} mih={minHeight}>
        <RichTextEditor.Toolbar sticky stickyOffset={0}>
            <RichTextEditor.ControlsGroup>
                <RichTextEditor.Bold />
                <RichTextEditor.Italic />
                <RichTextEditor.Underline />
                <RichTextEditor.Strikethrough />
                <RichTextEditor.ClearFormatting />
                <RichTextEditor.Highlight />
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
                <RichTextEditor.H2 />
                <RichTextEditor.H3 />
                <RichTextEditor.H4 />
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
                <RichTextEditor.Blockquote />
                <RichTextEditor.Hr />
                <RichTextEditor.BulletList />
                <RichTextEditor.OrderedList />
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
                <RichTextEditor.Link />
                <RichTextEditor.Unlink />
            </RichTextEditor.ControlsGroup>
            <RichTextEditor.ControlsGroup>
                <RichTextEditor.AlignRight />
                <RichTextEditor.AlignCenter />
                <RichTextEditor.AlignJustify />
                <RichTextEditor.AlignLeft />
            </RichTextEditor.ControlsGroup>
        </RichTextEditor.Toolbar>
        <RichTextEditor.Content />
    </RichTextEditor>
);

type DropProps = {
    files: File[];
    onDrop: (files: FileWithPath[]) => void;
    accept: string[];
    multiple?: boolean;
    /** نصّ المنطقة قبل الاختيار. */
    label: string;
    hint: string;
};

/** منطقة الإفلات، وأسماء ما اختير تحتها. */
export const FilesDrop = ({ files, onDrop, accept, multiple = false, label, hint }: DropProps) => (
    <Box>
        <Dropzone onDrop={onDrop} multiple={multiple} maxSize={3 * 1024 ** 2} onReject={fileRejected(3 * 1024 ** 2)} accept={accept} radius="md" p="md">
            <Group position="center" spacing="sm" sx={{ pointerEvents: "none" }} noWrap>
                <ThemeIcon size={40} radius="md" variant="light"><Upload size={20} /></ThemeIcon>
                <Box>
                    <Text size="sm" weight={600}>{label}</Text>
                    <Text size="xs" color="dimmed">{hint}</Text>
                </Box>
            </Group>
        </Dropzone>
        {files.length ? (
            <Stack spacing={4} mt="xs">
                {files.map((file, index) => (
                    <Group key={`${file.name}-${index}`} spacing={6} noWrap sx={{ minWidth: 0 }}>
                        <Paperclip size={14} color="#2F9E44" style={{ flexShrink: 0 }} />
                        <Text size="xs" color="teal.8" lineClamp={1}>{file.name}</Text>
                    </Group>
                ))}
            </Stack>
        ) : null}
    </Box>
);

type ConfirmProps = { icon: React.ReactNode; color: string; title: string; children?: React.ReactNode };

/** نصّ نافذة التأكيد: أيقونة بلون الفعل، والسؤال، وما يُعرف عن العنصر. */
export const ConfirmBody = ({ icon, color, title, children }: ConfirmProps) => (
    <Stack align="center" spacing={6} py="md" sx={{ textAlign: "center" }}>
        <ThemeIcon size={52} radius="xl" variant="light" color={color}>{icon}</ThemeIcon>
        <Text weight={700} size="lg">{title}</Text>
        {children}
    </Stack>
);
