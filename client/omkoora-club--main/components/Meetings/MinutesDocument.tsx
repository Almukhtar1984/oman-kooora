import { Box, Button, Group, Modal } from "@mantine/core";
import React, { useMemo, useRef, useState } from "react";
import { Printer } from "tabler-icons-react";
import { getImageUrl } from "../../lib/helpers/image";
import { minutesHtml } from "../../lib/helpers/minutesPrint";
import { LETTER_SANDBOX, printHtmlDocument } from "../../lib/helpers/officialLetter";

// المحضر كما يُطبع: ما يُقرأ على الشاشة هو الورقة نفسها. في إطارٍ معزول لا يعمل فيه
// سكربت، يطول بطول المحضر. الملف نفسه في اللوحتين.

export const printMinutes = (doc: any) => printHtmlDocument(minutesHtml(doc, { logoUrl: getImageUrl }));

export const MinutesDocument = ({ doc }: { doc: any }) => {
    const ref = useRef<HTMLIFrameElement>(null);
    const [height, setHeight] = useState(600);
    const html = useMemo(() => minutesHtml(doc, { logoUrl: getImageUrl }), [doc]);

    const fit = () => {
        const body = ref.current?.contentDocument?.documentElement;
        if (body?.scrollHeight) setHeight(Math.min(body.scrollHeight + 2, 20_000));
    };

    return (
        <Box sx={{ border: "1px solid #E5E7EB", borderRadius: 8, overflow: "hidden", background: "#fff" }}>
            <iframe
                ref={ref}
                title={`المحضر ${doc?.reference || ""}`}
                srcDoc={html}
                sandbox={LETTER_SANDBOX}
                onLoad={fit}
                style={{ width: "100%", height, border: 0, display: "block", background: "white" }}
            />
        </Box>
    );
};

/** نسخةٌ سابقة من المحضر، بتوقيعاتها يوم اعتُمدت. */
export const MinutesVersionModal = ({ doc, onClose }: { doc: any | null; onClose: () => void }) => (
    <Modal opened={Boolean(doc)} onClose={onClose} size="xl" title={doc ? `${doc.reference} — النسخة ${doc.version}` : ""}>
        {doc ? (
            <>
                <Group position="right" mb="sm">
                    <Button size="xs" variant="light" leftIcon={<Printer size={14} />} onClick={() => printMinutes(doc)}>طباعة / حفظ PDF</Button>
                </Group>
                <MinutesDocument doc={doc} />
            </>
        ) : null}
    </Modal>
);
