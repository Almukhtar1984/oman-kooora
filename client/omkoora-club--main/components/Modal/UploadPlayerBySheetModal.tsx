import {
  Alert, Box, Button, Group, Loader, Select, Stack, Text,
} from "@mantine/core";
import { Check, ChevronDown, Upload, X } from "tabler-icons-react";
import React, { useEffect, useMemo, useRef, useState } from "react";
import Modal, { Props as ModalProps } from "./Modal";
import { useAllTeams } from "../../graphql";
import { Dropzone } from "@mantine/dropzone";
import useStore from "../../store/useStore";
import { fileRejected } from "../../lib/fileNotices";
import { usePlayersImport } from "../Import/usePlayersImport";
import { PlayersImportReview, confirmLabel } from "../Import/PlayersImportReview";

type Props = {
  opened: boolean;
  onClose: () => void;
} & ModalProps;

const MAX_FILE_BYTES = 6 * 1024 ** 2;

// رفع ملف لاعبين لفريقٍ من فرق النادي: الفريق ثم الملف، فمعاينةٌ قبل الحفظ، ثم «تأكيد» يكتب
// الخطة نفسها كلها أو لا شيء (2026-12-30).
export const UploadPlayerBySheetModal = ({
  title,
  opened,
  onClose,
  ...props
}: Props) => {
  const userData = useStore((state: any) => state.userData);
  const [teamId, setTeamId] = useState<string>("");
  const [getAllTeam, { data: dataAllTeams, loading: loadingTeams, error: errorTeams }] = useAllTeams();
  const openRef = useRef<() => void>(null);
  const flow = usePlayersImport(teamId);

  useEffect(() => {
    const idClub = userData?.person?.clubManagement?.club?.id;
    if (opened && idClub) getAllTeam({ variables: { idClub } });
    // eslint-disable-next-line
  }, [opened, userData]);

  const allTeams = useMemo(
    () => (dataAllTeams?.allTeam || []).map((team: any) => ({ value: team?.id, label: team?.name })),
    [dataAllTeams],
  );

  const closeModal = () => {
    onClose();
    flow.reset();
    setTeamId("");
  };

  return (
    <Modal
      {...props}
      opened={opened}
      onClose={closeModal}
      title="رفع ملف لاعبين"
      footer={
        <Box py={16} px={20} bg="slate.0">
          <Group position={"right"} spacing={"xs"}>
            <Button variant="outline" rightIcon={<X size={15} />} bg="white" onClick={closeModal} disabled={flow.loading}>
              {flow.result ? "إغلاق" : "إلغاء"}
            </Button>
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
        <Box>
          <Alert variant="light" color="yellow">اختر الفريق ثم ملف الإكسل أو CSV — تُعرض معاينةٌ قبل الحفظ.</Alert>
          {/* «إذا رفعنا بالأكسل يكون تم القبول» (العميل، 2026-12-04). */}
          <Text size="xs" color="dimmed" mt={6}>
            اللاعبون المرفوعون من النادي يُقبلون مباشرة، دون طلبات تسجيل ودون رسوم.
          </Text>
        </Box>
        {!flow.result ? (
          <>
            <Select
              label="اختر الفريق"
              placeholder={loadingTeams ? "يتم التحميل..." : "اختر الفريق"}
              data={allTeams}
              searchable
              nothingFound="لا يوجد فرق"
              rightSection={<ChevronDown size={16} />}
              value={teamId}
              onChange={(value) => { setTeamId(value || ""); flow.reset(); }}
              disabled={loadingTeams || flow.loading}
              required
            />
            <Box>
              <Text size="sm" mb={10}>
                ملف الإكسل أو CSV للاعبين
                {flow.file ? <Text color="green" span> — {flow.file.name}</Text> : null}
              </Text>
              <Dropzone
                openRef={openRef}
                onDrop={(files) => { void flow.choose(files[0]); }}
                multiple={false}
                accept={[".xlsx", ".xls", ".csv"]}
                maxSize={MAX_FILE_BYTES}
                onReject={fileRejected(MAX_FILE_BYTES)}
                disabled={flow.loading || !teamId}
                styles={{ inner: { pointerEvents: "all" } }}
              >
                <Group position="center" spacing="sm">
                  <Button onClick={() => openRef.current?.()} leftIcon={<Upload size={18} />} variant="light" disabled={flow.loading || !teamId}>
                    {teamId ? "اختر ملف / اسحب ملف إلى هنا" : "اختر الفريق أولاً"}
                  </Button>
                </Group>
              </Dropzone>
            </Box>
          </>
        ) : null}
        {flow.loading ? (
          <Group position="center" spacing="sm">
            <Loader size="sm" />
            <Text size="sm">{flow.preview ? "جارٍ حفظ اللاعبين…" : "جارٍ قراءة الملف…"}</Text>
          </Group>
        ) : null}
        {errorTeams ? <Alert color="red">حدث خطأ في تحميل الفرق</Alert> : null}
        <PlayersImportReview flow={flow} />
      </Stack>
    </Modal>
  );
};
