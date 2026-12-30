import { Alert, Box, Button, Group, Loader, Stack, Text } from "@mantine/core";
import { Check, InfoCircle, X, Upload } from "tabler-icons-react";
import React, { useRef } from "react";
import Modal, { Props as ModalProps } from "./Modal";
import { Dropzone, MS_EXCEL_MIME_TYPE } from "@mantine/dropzone";
import { fileRejected } from "../../lib/fileNotices";
import { MAX_UPLOAD_SIZE } from "../../lib/helpers/uploadLimits";
import { usePlayersImport } from "../Import/usePlayersImport";
import { PlayersImportReview, confirmLabel } from "../Import/PlayersImportReview";
import { ImportHistory } from "../Import/ImportHistory";

type Props = {
    // team id (passed from the team card)
    data?: string;
} & ModalProps;

// يُختار الملف فتُعرض معاينته: كم سيُضاف، وأول الصفوف كما قرأها النظام، والصفوف التي فيها مشكلة
// برقمها وسببها — ثم «تأكيد» يكتبها كلها أو لا شيء (2026-12-30). كان يكتب صفّاً صفّاً بلا معاينة.
export const AddListPlayers = ({ data, ...props }: Props) => {
    const openRef = useRef<() => void>(null);
    const flow = usePlayersImport(data);

    const closeModal = () => {
        flow.reset();
        props.onClose();
    };

    return (
        <Modal
            {...props}
            onClose={closeModal}
            title="إضافة لاعبين من إكسل"
            footer={
                <Box py={16} px={20} bg="slate.0">
                    <Group position="right" spacing="xs">
                        <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal} disabled={flow.loading}>إغلاق</Button>
                        {!flow.result ? (
                            <Button rightIcon={<Check size={15} />} onClick={flow.confirm} loading={flow.loading && !!flow.preview} disabled={!flow.canConfirm}>
                                {confirmLabel(flow)}
                            </Button>
                        ) : null}
                    </Group>
                </Box>
            }
        >
            <Stack p={20} spacing="md">
                <Alert variant="light" color="cyan" icon={<InfoCircle />}>
                    يُقرأ الملف حسب عناوين الأعمدة (حتى 10 ميجابايت):
                    <Text size="sm" mt={6} weight={600}>الاسم · الرقم المدني · تاريخ الميلاد · رقم الهاتف</Text>
                    <Text size="xs" color="dimmed" mt={6}>
                        تُعرض معاينةٌ قبل الحفظ، ولا يُضاف شيءٌ حتى تؤكّد. والمكرّر يُتخطّى ويُذكر مكانه.
                    </Text>
                </Alert>

                {!flow.result ? (
                    <Box>
                        <Text size="sm" mb={10}>
                            ملف الإكسل
                            {flow.file ? <Text color="green" span> — {flow.file.name}</Text> : null}
                        </Text>
                        <Dropzone
                            openRef={openRef}
                            activateOnClick={false}
                            multiple={false}
                            onDrop={(files) => { void flow.choose(files[0]); }}
                            styles={{ inner: { pointerEvents: "all" } }}
                            maxSize={MAX_UPLOAD_SIZE}
                            onReject={fileRejected(MAX_UPLOAD_SIZE)}
                            accept={MS_EXCEL_MIME_TYPE}
                            disabled={flow.loading}
                            style={{ borderColor: flow.file ? "green" : "#9ca3af", background: flow.file ? "#0080002e" : "#fff" }}
                        >
                            <Group position="center" py="md">
                                <Button leftIcon={<Upload size={16} />} onClick={() => (openRef.current ? openRef.current() : undefined)} disabled={flow.loading}>
                                    {flow.file ? "اختر ملفاً آخر" : "اختر ملف / اسحب ملف إلى هنا"}
                                </Button>
                            </Group>
                        </Dropzone>
                    </Box>
                ) : null}

                {flow.loading ? (
                    <Group position="center" spacing="sm">
                        <Loader size="sm" />
                        <Text size="sm">{flow.preview ? "جارٍ حفظ اللاعبين… قد يستغرق دقيقة للملفات الكبيرة" : "جارٍ قراءة الملف…"}</Text>
                    </Group>
                ) : null}

                <PlayersImportReview flow={flow} />
                {props.opened && data && !flow.preview ? <ImportHistory idTeam={data} kind="players" /> : null}
            </Stack>
        </Modal>
    );
};
