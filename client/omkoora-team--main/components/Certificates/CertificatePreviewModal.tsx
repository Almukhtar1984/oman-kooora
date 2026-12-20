// شهادة الانتساب: معاينتها كما تُطبع، وطباعتها (العميل، 2026-12-20).
//
// تُقرأ من الخادم عند الفتح — بصورتي التوقيع والختم للفريق وناديه وحدهما — وتُعرض في إطارٍ
// معزول بلا سكربتات، وتُطبع منه A4 أفقية. والملغاة والمنتظرة تُعرضان بعلامةٍ فوقهما.
// الملف نفسه في لوحتَي النادي والفريق.

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Badge, Box, Button, Center, Group, Loader, Modal, Text } from "@mantine/core";
import { AlertCircle, Printer } from "tabler-icons-react";

import { useTeamCertificate } from "../../graphql";
import { getImageUrl } from "../../lib/helpers/image";
import { LETTER_SANDBOX, printHtmlDocument } from "../../lib/helpers/officialLetter";
import { errorMessage } from "../../lib/helpers/signaturePin";
import {
    CERTIFICATE_STATUS_COLORS, CERTIFICATE_STATUS_LABELS, showsCertificateSignature, teamCertificateHtml,
} from "../../lib/helpers/teamCertificate";

// الصفحة كما تُطبع: A4 أفقية (297×210 مم ≈ 1123×794 نقطة) وهامش المعاينة حولها. تُصغَّر في
// النافذة لتُرى كاملة، والطباعة بحجمها.
const PAGE_WIDTH = 1143;
const PAGE_HEIGHT = 814;

/** عرض العنصر كلما تغيّر — يُقاس حين يظهر، لا حين تُفتح النافذة (المعاينة تظهر بعد التحميل). */
const useWidth = () => {
    const [width, setWidth] = useState(0);
    const observer = useRef<ResizeObserver | null>(null);
    const ref = useCallback((node: HTMLDivElement | null) => {
        observer.current?.disconnect();
        observer.current = null;
        if (!node) return;
        setWidth(node.getBoundingClientRect().width);
        if (typeof ResizeObserver !== "undefined") {
            observer.current = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
            observer.current.observe(node);
        }
    }, []);
    useEffect(() => () => observer.current?.disconnect(), []);
    return { ref, width };
};

type Props = {
    id?: string | null;
    opened: boolean;
    onClose: () => void;
};

export const CertificatePreviewModal = ({ id, opened, onClose }: Props) => {
    const [load, { data, loading, error }] = useTeamCertificate();
    const { ref: frameBox, width } = useWidth();
    // تُرى الصفحة كاملةً في النافذة: لا أعرض من الإطار، ولا أطول مما يتّسع له الارتفاع.
    const roomHeight = typeof window === "undefined" ? PAGE_HEIGHT : Math.max(320, window.innerHeight - 250);
    const scale = width ? Math.min(1, width / PAGE_WIDTH, roomHeight / PAGE_HEIGHT) : 1;
    const inset = width ? Math.max(0, (width - PAGE_WIDTH * scale) / 2) : 0;

    useEffect(() => {
        if (opened && id) load({ variables: { id } });
    }, [opened, id]);

    const certificate = data?.teamCertificate?.id === id ? data.teamCertificate : null;
    const html = useMemo(() => (certificate ? teamCertificateHtml(certificate, { logoUrl: getImageUrl }) : ""), [certificate]);
    const printable = Boolean(certificate) && certificate.status === "issued";

    return (
        <Modal
            opened={opened}
            onClose={onClose}
            centered
            size={1180}
            title={(
                <Group spacing={8}>
                    <Text weight={700}>{certificate?.title || "شهادة الانتساب"}</Text>
                    {certificate && (
                        <Badge color={CERTIFICATE_STATUS_COLORS[certificate.status] || "gray"} variant="light">
                            {CERTIFICATE_STATUS_LABELS[certificate.status] || certificate.statusLabel}
                        </Badge>
                    )}
                </Group>
            )}
            styles={{ header: { direction: "rtl" }, body: { direction: "rtl" } }}
        >
            {loading && !certificate && <Center py="xl"><Loader size="sm" /></Center>}
            {error && !certificate && (
                <Alert color="red" icon={<AlertCircle size={16} />}>{errorMessage(error, "تعذّر تحميل الشهادة")}</Alert>
            )}
            {certificate && (
                <>
                    {certificate.status === "cancelled" && (
                        <Alert color="red" icon={<AlertCircle size={16} />} mb="sm">
                            أُلغيت هذه الشهادة فلا تُعتمد{certificate.cancelReason ? ` — السبب: ${certificate.cancelReason}` : ""}.
                        </Alert>
                    )}
                    {certificate.status === "issued" && !showsCertificateSignature(certificate) && (
                        <Alert color="orange" icon={<AlertCircle size={16} />} mb="sm">
                            لا يظهر التوقيع على هذه الشهادة — تواصل مع النادي.
                        </Alert>
                    )}
                    <Box
                        ref={frameBox}
                        sx={{ height: PAGE_HEIGHT * scale, border: "1px solid #E5E7EB", borderRadius: 8, overflow: "hidden", background: "#eef1f6", position: "relative" }}
                    >
                        <iframe
                            title={`معاينة ${certificate.title || "الشهادة"}`}
                            srcDoc={html}
                            sandbox={LETTER_SANDBOX}
                            style={{
                                width: PAGE_WIDTH, height: PAGE_HEIGHT, border: 0, position: "absolute", top: 0, right: inset,
                                transform: `scale(${scale})`, transformOrigin: "top right",
                            }}
                        />
                    </Box>
                    <Group position="apart" mt="sm">
                        <Text size="xs" color="dimmed">
                            {printable ? "تُطبع على ورقة A4 أفقية." : "تُطبع الشهادة بعد صدورها."}
                        </Text>
                        <Button leftIcon={<Printer size={16} />} disabled={!printable} onClick={() => printHtmlDocument(html)}>
                            طباعة الشهادة
                        </Button>
                    </Group>
                </>
            )}
        </Modal>
    );
};

export default CertificatePreviewModal;
