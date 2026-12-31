// الخطاب الرسمي داخل الرسالة: حاله (موقّع أم لا)، ومعاينته، وتوقيعه، وطباعته.
//
// العميل (2026-12-08): «زر طباعة بتنسيقٍ رسمي يحفظ الشعارين والتوقيع والختم ورقم
// المعاملة وتاريخها». الطباعة من إطارٍ معزول مخفي — لا نافذة منبثقة يمنعها
// المتصفح — والرسالة غير الموقّعة تُطبع بلا توقيع ولا ختم، لأن الخادم لا يرسل
// صورتيهما إلا لرسالةٍ وُقّعت برمزها.
// وحجم الخط 14 أو 16 أو 18 نقطة يُختار بجانب زر الطباعة، ويتذكّره المتصفح (العميل، 2026-12-31).
// الملف نفسه في لوحتَي النادي والفريق.

import React, { useEffect, useMemo, useState } from "react";
import { Alert, Badge, Box, Button, Group, Paper, SegmentedControl, Text, Tooltip } from "@mantine/core";
import { AlertCircle, Eye, EyeOff, FileText, Printer, Signature } from "tabler-icons-react";

import { useOfficialLetter } from "../../graphql";
import { getImageUrl } from "../../lib/helpers/image";
import {
    DEFAULT_LETTER_FONT_SIZE, LETTER_FONT_SIZES, LETTER_SANDBOX, letterDate, officialLetterHtml, OfficialLetterData,
    printHtmlDocument, readLetterFontSize, saveLetterFontSize, showsSignature,
} from "../../lib/helpers/officialLetter";
import { errorMessage } from "../../lib/helpers/signaturePin";
import { SignMessageModal } from "./SignMessageModal";

type Props = {
    idMessage?: string | null;
    opened?: boolean;
    /** صور المرفقات الممسوحة — تُطبع صفحاتٍ بعد الخطاب. */
    attachments?: string[];
};

const NO_ATTACHMENTS: string[] = [];

export const OfficialLetterPanel = ({ idMessage, opened = true, attachments = NO_ATTACHMENTS }: Props) => {
    const [getLetter, { data, loading, error }] = useOfficialLetter();
    const [signed, setSigned] = useState<OfficialLetterData | null>(null);
    const [preview, setPreview] = useState(false);
    const [signing, setSigning] = useState(false);
    // من المتصفح بعد التحميل: الصفحة تُبنى على الخادم بلا localStorage.
    const [fontSize, setFontSize] = useState<number>(DEFAULT_LETTER_FONT_SIZE);
    useEffect(() => { setFontSize(readLetterFontSize()); }, []);

    useEffect(() => {
        setSigned(null);
        setPreview(false);
        if (opened && idMessage) getLetter({ variables: { idMessage } });
    }, [idMessage, opened]);

    const letter: OfficialLetterData | null = signed || data?.officialLetter || null;
    const html = useMemo(
        () => (letter ? officialLetterHtml(letter, { logoUrl: getImageUrl, attachments, fontSize }) : ""),
        [letter, attachments, fontSize],
    );

    if (!idMessage) return null;

    const sealed = letter ? showsSignature(letter) : false;
    const status = !letter ? null : sealed
        ? <Badge color="green" variant="light">{letter.withStamp ? "موقّعة ومختومة" : "موقّعة"}</Badge>
        : letter.signed
            ? <Badge color="orange" variant="light">التوقيع لا يطابق النص</Badge>
            : <Badge color="gray" variant="light">غير موقّعة</Badge>;

    return (
        <Paper withBorder radius="md" p="md" sx={{ backgroundColor: "#F8FAFC" }}>
            <Group position="apart" align="center" spacing="xs">
                <Group spacing={8}>
                    <FileText size={18} color="#1E3A8A" />
                    <Text weight={700} size="sm">الخطاب الرسمي</Text>
                    {status && (sealed && letter?.senderName
                        ? <Tooltip label={`${letter.senderName}${letter.signedAt ? ` — ${letterDate(letter.signedAt)}` : ""}`}>{status}</Tooltip>
                        : status)}
                </Group>
                <Group spacing={6}>
                    <Button
                        size="xs"
                        variant="subtle"
                        leftIcon={preview ? <EyeOff size={14} /> : <Eye size={14} />}
                        onClick={() => setPreview((value) => !value)}
                        disabled={!letter}
                    >
                        {preview ? "إخفاء المعاينة" : "معاينة الخطاب"}
                    </Button>
                    {letter?.canSign && (
                        <Button size="xs" leftIcon={<Signature size={14} />} onClick={() => setSigning(true)}>
                            {letter.canStamp ? "توقيع وختم" : "توقيع"}
                        </Button>
                    )}
                    <Tooltip label="حجم الخط في الخطاب (نقطة، كما في Word)">
                        <SegmentedControl
                            size="xs"
                            aria-label="حجم الخط"
                            value={String(fontSize)}
                            onChange={(value) => setFontSize(saveLetterFontSize(value))}
                            data={LETTER_FONT_SIZES.map((size) => ({ value: String(size), label: String(size) }))}
                            disabled={!letter}
                        />
                    </Tooltip>
                    <Button
                        size="xs"
                        variant="light"
                        leftIcon={<Printer size={14} />}
                        onClick={() => printHtmlDocument(html)}
                        disabled={!letter}
                    >
                        طباعة الخطاب الرسمي
                    </Button>
                </Group>
            </Group>

            {loading && !letter && <Text size="xs" color="dimmed" mt={8}>جارٍ تجهيز الخطاب…</Text>}
            {error && !letter && (
                <Alert color="red" icon={<AlertCircle size={16} />} mt="sm">
                    {errorMessage(error, "تعذّر تجهيز الخطاب الرسمي")}
                </Alert>
            )}
            {letter?.signed && !letter.signatureValid && (
                <Alert color="orange" icon={<AlertCircle size={16} />} mt="sm">
                    عُدّل نص الرسالة بعد توقيعها، فلا يظهر عليها التوقيع ولا الختم.
                </Alert>
            )}
            {letter?.party === "sender" && !letter.signed && !letter.canSign && letter.signBlocker && (
                <Text size="xs" color="dimmed" mt={8}>لا يمكن التوقيع الآن: {letter.signBlocker}</Text>
            )}

            {preview && letter && (
                <Box mt="sm" sx={{ height: 560, border: "1px solid #E5E7EB", borderRadius: 8, overflow: "hidden", background: "#fff" }}>
                    <iframe
                        title="معاينة الخطاب الرسمي"
                        srcDoc={html}
                        sandbox={LETTER_SANDBOX}
                        style={{ width: "100%", height: "100%", border: 0, background: "white" }}
                    />
                </Box>
            )}

            {letter?.canSign && (
                <SignMessageModal
                    opened={signing}
                    onClose={() => setSigning(false)}
                    idMessage={idMessage}
                    canStamp={letter.canStamp}
                    onSigned={(next) => {
                        if (next) setSigned(next);
                        setPreview(true);
                    }}
                />
            )}
        </Paper>
    );
};
