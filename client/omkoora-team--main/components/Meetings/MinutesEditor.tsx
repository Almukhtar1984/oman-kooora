import { Alert, Button, Group, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { Link, RichTextEditor } from "@mantine/tiptap";
import Highlight from "@tiptap/extension-highlight";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import { useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, DeviceFloppy, Send } from "tabler-icons-react";
import { useSaveMeetingMinutes, useSubmitMeetingMinutes } from "../../graphql";
import { draftFrom, isDirty, isStaleError, MinutesDraft, submitProblemOf, toMinutesInput } from "../../lib/helpers/minutes";
import { errorText, toast } from "./feedback";

// محرّر المحضر (وثيقة العميل، القسم 7): «محرر نصوص يسمح لمقرر الاجتماع بكتابة وتنسيق
// المحضر، مع إمكانية حفظه كمسودة والعودة إليه». الحضور وجدول الأعمال ومناقشات البنود
// تُضاف من الاجتماع نفسه، فلا تُكتب هنا مرةً ثانية. الملف نفسه في اللوحتين.

type Props = { minutes: any; onDirtyChange?: (dirty: boolean) => void };

export const MinutesEditor = ({ minutes, onDirtyChange }: Props) => {
    const saved = draftFrom(minutes);
    const [draft, setDraft] = useState<MinutesDraft>(saved);
    // ما فتحه الكاتب: إن حفظ غيره بعده رفض الخادم، وبقي ما كتبه هنا.
    const [revision, setRevision] = useState<number>(minutes.revision);
    const [problem, setProblem] = useState<string | null>(null);
    const [stale, setStale] = useState(false);
    const [save, { loading: saving }] = useSaveMeetingMinutes();
    const [submit, { loading: submitting }] = useSubmitMeetingMinutes();
    const base = useRef<MinutesDraft>(saved);

    const editor = useEditor({
        extensions: [StarterKit, Underline, Link, Highlight, TextAlign.configure({ types: ["heading", "paragraph"] })],
        content: saved.bodyHtml,
        onUpdate: ({ editor: current }) => setDraft((value) => ({ ...value, bodyHtml: current.getHTML() })),
    });

    const dirty = isDirty(draft, base.current);

    const load = (next: any) => {
        const fresh = draftFrom(next);
        base.current = fresh;
        setDraft(fresh);
        setRevision(next.revision);
        setStale(false);
        if (editor && !editor.isDestroyed && editor.getHTML() !== fresh.bodyHtml) editor.commands.setContent(fresh.bodyHtml, false);
    };

    // نسخةٌ أحدث من الخادم: تُحمَّل إن لم يكتب شيئاً، وإلا لا يُمسّ ما كتبه.
    useEffect(() => {
        if (minutes.revision === revision) return;
        if (dirty) setStale(true);
        else load(minutes);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [minutes.revision]);

    useEffect(() => { onDirtyChange?.(dirty); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => () => onDirtyChange?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps

    // إغلاق الصفحة قبل الحفظ يسأل أولاً.
    useEffect(() => {
        if (!dirty || typeof window === "undefined") return undefined;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, [dirty]);

    const fail = (error: any) => {
        if (isStaleError(error)) setStale(true);
        setProblem(errorText(error));
    };

    /** يحفظ ويعيد رقم النسخة بعد الحفظ، أو null إن رُفض. */
    const persist = async (): Promise<number | null> => {
        setProblem(null);
        try {
            const { data } = await save({ variables: { id: minutes.id, revision, input: toMinutesInput(draft) } });
            const next = data?.saveMeetingMinutes;
            if (!next) return null;
            load(next);
            return next.revision;
        } catch (error) {
            fail(error);
            return null;
        }
    };

    const onSave = async () => { if (await persist() !== null) toast().success("حُفظت المسودة"); };

    const onSubmit = async () => {
        const missing = submitProblemOf(draft);
        if (missing) { setProblem(missing); return; }
        const current = dirty ? await persist() : revision;
        if (current === null) return;
        try {
            await submit({ variables: { id: minutes.id, revision: current } });
            toast().success("أُرسل المحضر للمراجعة");
        } catch (error) {
            fail(error);
        }
    };

    return (
        <Stack spacing="sm">
            <Text size="sm" weight={500}>نص المحضر</Text>
            <RichTextEditor editor={editor} sx={{ "& .ProseMirror": { minHeight: 220 } }}>
                <RichTextEditor.Toolbar>
                    <RichTextEditor.ControlsGroup>
                        <RichTextEditor.Bold /><RichTextEditor.Italic /><RichTextEditor.Underline /><RichTextEditor.Highlight /><RichTextEditor.ClearFormatting />
                    </RichTextEditor.ControlsGroup>
                    <RichTextEditor.ControlsGroup><RichTextEditor.H2 /><RichTextEditor.H3 /></RichTextEditor.ControlsGroup>
                    <RichTextEditor.ControlsGroup>
                        <RichTextEditor.BulletList /><RichTextEditor.OrderedList /><RichTextEditor.Blockquote />
                    </RichTextEditor.ControlsGroup>
                    <RichTextEditor.ControlsGroup>
                        <RichTextEditor.AlignRight /><RichTextEditor.AlignCenter /><RichTextEditor.AlignJustify /><RichTextEditor.AlignLeft />
                    </RichTextEditor.ControlsGroup>
                    <RichTextEditor.ControlsGroup><RichTextEditor.Link /><RichTextEditor.Unlink /></RichTextEditor.ControlsGroup>
                </RichTextEditor.Toolbar>
                <RichTextEditor.Content />
            </RichTextEditor>
            <Text size="xs" color="dimmed">الحضور والغياب، وجدول الأعمال، ومناقشات كل بند تُضاف إلى المحضر من الاجتماع تلقائياً.</Text>

            <Textarea label="الملاحظات الختامية" autosize minRows={2} maxLength={5000} value={draft.closingNotes}
                onChange={(event) => setDraft({ ...draft, closingNotes: event.currentTarget.value })} />
            <TextInput type="time" label="وقت انتهاء الاجتماع" withAsterisk sx={{ maxWidth: 220 }} value={draft.endedAt}
                onChange={(event) => setDraft({ ...draft, endedAt: event.currentTarget.value })} />

            {stale ? (
                <Alert color="orange" icon={<AlertCircle size={16} />} title="حُفظت نسخةٌ أحدث من هذا المحضر">
                    <Text size="sm">عدّله شخصٌ آخر بعد أن فتحته. انسخ ما كتبته، ثم حمّل النسخة الأحدث وأضفه إليها.</Text>
                    <Button mt="xs" size="xs" variant="light" color="orange" onClick={() => load(minutes)} disabled={minutes.revision === revision}>
                        تحميل النسخة الأحدث
                    </Button>
                </Alert>
            ) : problem ? <Alert color="red" icon={<AlertCircle size={16} />}>{problem}</Alert> : null}

            <Group position="right" spacing="xs">
                {dirty ? <Text size="xs" color="orange">تعديلات لم تُحفظ</Text> : null}
                <Button variant="default" leftIcon={<DeviceFloppy size={16} />} loading={saving} disabled={!dirty || stale} onClick={onSave}>حفظ المسودة</Button>
                <Button leftIcon={<Send size={16} />} loading={submitting} disabled={saving || stale} onClick={onSubmit}>إرسال للمراجعة</Button>
            </Group>
        </Stack>
    );
};

export default MinutesEditor;
