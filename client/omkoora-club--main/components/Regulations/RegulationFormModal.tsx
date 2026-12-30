import { Alert, Box, Button, Group, Loader, Modal, Overlay, Stack, Text, TextInput, Textarea } from "@mantine/core";
import { Dropzone } from "@mantine/dropzone";
import { Check, FileText, InfoCircle, Send, Upload, X } from "tabler-icons-react";
import React, { useEffect, useRef, useState } from "react";
import { Notyf } from "notyf";

import { useCreateClubRegulation, useUpdateClubRegulation } from "../../graphql";
import {
    DESCRIPTION_MAX, MAX_PDF_BYTES, Regulation, TITLE_MAX, formProblem, isPublished, pdfProblem, serverMessage,
} from "../../lib/helpers/regulations";

// إضافة لائحة أو نظام، وتعديلها واستبدال ملفها (العميل، 2026-12-24).
//
// «حفظ كمسودة» لا يراها إلا النادي، و«حفظ ونشر» تظهر لكل فرقه ويصلها إشعار. واستبدال
// ملف لائحةٍ منشورة يصل فرقَها إصداره الجديد، والنسخة السابقة تبقى محفوظة.

type Props = {
    opened: boolean;
    onClose: () => void;
    // null: إضافة.
    regulation?: Regulation | null;
    idClub?: string | null;
    // هل له أن ينشر؟ (مفتاح «تعديل» في صلاحيات الاستمارات، أو رئيس النادي)
    canPublish: boolean;
};

const notyf = () => new Notyf({ position: { x: "right", y: "bottom" } });

const PDF_ACCEPT = { "application/pdf": [".pdf", ".PDF"] };

export const RegulationFormModal = ({ opened, onClose, regulation, idClub, canPublish }: Props) => {
    const editing = Boolean(regulation);
    const published = isPublished(regulation);
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const openRef = useRef<() => void>(null);

    const [create, { loading: creating }] = useCreateClubRegulation();
    const [update, { loading: updating }] = useUpdateClubRegulation();
    const saving = creating || updating;

    useEffect(() => {
        if (!opened) return;
        setTitle(regulation?.title || "");
        setDescription(regulation?.description || "");
        setFile(null);
        setProblem(null);
    }, [opened, regulation?.id, regulation?.title, regulation?.description]);

    const close = () => {
        if (saving) return;
        onClose();
    };

    const pick = (files: File[]) => {
        const chosen = files?.[0] || null;
        const why = pdfProblem(chosen);
        setProblem(why);
        setFile(why ? null : chosen);
    };

    const save = (publish: boolean) => {
        const why = formProblem({ title, file }, { requireFile: !editing });
        setProblem(why);
        if (why) return;

        const content: Record<string, any> = { title: title.trim(), description: description.trim() };
        if (file) content.file = file;
        if (publish) content.publish = true;

        const done = publish
            ? "نُشرت اللائحة — تظهر الآن لكل فرق النادي ووصلها إشعار"
            : editing
                ? (file && published ? "حُفظ الإصدار الجديد — وصل فرقَ النادي إشعارٌ به" : "حُفظت التعديلات")
                : "حُفظت اللائحة مسودةً — لا تراها الفرق حتى تنشرها";

        const request = editing
            ? update({ variables: { id: regulation!.id, content } })
            : create({ variables: { content: { ...content, id_club: idClub || undefined } } });

        request
            .then(() => { notyf().success(done); onClose(); })
            .catch((error: any) => setProblem(serverMessage(error)));
    };

    return (
        <Modal
            opened={opened}
            onClose={close}
            centered
            size="lg"
            title={<Text weight={700}>{editing ? "تعديل اللائحة" : "إضافة لائحة أو نظام"}</Text>}
        >
            {saving ? (
                <Overlay opacity={0.9} color="#fff" zIndex={5}>
                    <Stack align="center" justify="center" h="100%">
                        <Loader size="lg" variant="dots" />
                        <Text weight={500}>{file ? "يُرفع الملف — انتظر قليلاً" : "يُحفظ…"}</Text>
                    </Stack>
                </Overlay>
            ) : null}

            <Stack spacing="md">
                <TextInput
                    label="العنوان"
                    placeholder="مثلاً: لائحة الانضباط"
                    withAsterisk
                    maxLength={TITLE_MAX}
                    value={title}
                    onChange={(event) => setTitle(event.currentTarget.value)}
                />
                <Textarea
                    label="وصف مختصر"
                    placeholder="ما الذي تنظّمه هذه اللائحة، ولمن"
                    autosize
                    minRows={2}
                    maxRows={6}
                    maxLength={DESCRIPTION_MAX}
                    value={description}
                    onChange={(event) => setDescription(event.currentTarget.value)}
                />

                <Box>
                    <Text size="sm" weight={500} mb={6}>
                        {editing ? "استبدال الملف (اختياري)" : "ملف اللائحة"}
                        {!editing ? <Text span color="red"> *</Text> : null}
                    </Text>
                    <Dropzone
                        openRef={openRef}
                        activateOnClick={false}
                        multiple={false}
                        maxSize={MAX_PDF_BYTES - 1}
                        accept={PDF_ACCEPT}
                        onDrop={pick}
                        onReject={(rejected) => pick(rejected.map((item) => item.file))}
                        styles={{ inner: { pointerEvents: "all" } }}
                    >
                        <Stack align="center" spacing={6} py="xs">
                            <FileText size={28} strokeWidth={1.5} />
                            {file ? (
                                <Text size="sm" color="green.8" weight={500}>{file.name}</Text>
                            ) : (
                                <Text size="sm" color="dimmed">PDF فقط، حتى 10 ميغابايت</Text>
                            )}
                            <Button
                                size="xs"
                                variant="light"
                                leftIcon={<Upload size={14} />}
                                onClick={() => openRef.current?.()}
                            >
                                {file ? "اختيار ملفٍ آخر" : "اختر ملفاً أو اسحبه إلى هنا"}
                            </Button>
                        </Stack>
                    </Dropzone>
                    {editing ? (
                        <Text size="xs" color="dimmed" mt={6}>
                            الإصدار الحالي {regulation?.version || 1}. ملفٌ جديد يصبح الإصدار {(regulation?.version || 1) + 1}،
                            ويبقى السابق محفوظاً في «النسخ السابقة»{published ? "، ويصل فرقَ النادي إشعارٌ به" : ""}.
                        </Text>
                    ) : null}
                </Box>

                {problem ? (
                    <Alert color="red" icon={<InfoCircle size={16} />} role="alert">{problem}</Alert>
                ) : null}

                <Group position="right" spacing="xs" mt="xs">
                    <Button variant="default" leftIcon={<X size={15} />} onClick={close} disabled={saving}>إلغاء</Button>
                    {!published ? (
                        <Button variant="light" leftIcon={<Check size={15} />} onClick={() => save(false)} loading={saving}>
                            {editing ? "حفظ" : "حفظ كمسودة"}
                        </Button>
                    ) : (
                        <Button leftIcon={<Check size={15} />} onClick={() => save(false)} loading={saving}>حفظ</Button>
                    )}
                    {!published && canPublish ? (
                        <Button leftIcon={<Send size={15} />} onClick={() => save(true)} loading={saving}>حفظ ونشر</Button>
                    ) : null}
                </Group>
            </Stack>
        </Modal>
    );
};

export default RegulationFormModal;
