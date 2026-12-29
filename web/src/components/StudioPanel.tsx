import { useTranslation } from "react-i18next";
import { Box, Button, Stack } from "@mantine/core";
import { PreviewImage } from "./PreviewImage";
import { QualityAlert } from "./QualityAlert";
import { RegionTable } from "./RegionTable";
import { GeneratePanel } from "./colour/GeneratePanel";
import { BandEditor } from "./colour/BandEditor";
import { SaveSharePanel } from "./colour/SaveSharePanel";
import { useProjectStore, activeAngleOf } from "../store/projectStore";

export function StudioPanel({ onGoToPaint }: { onGoToPaint: () => void }) {
  const { t } = useTranslation();
  const resultToken = useProjectStore((s) => activeAngleOf(s)?.resultToken);
  return (
    <div className="studio">
      <Box data-testid="studio-preview" className="studio-preview">
        <QualityAlert />
        <PreviewImage />
        <Button mt="sm" fullWidth variant="light" disabled={!resultToken} onClick={onGoToPaint}>
          {t("studio.go_to_paint")}
        </Button>
      </Box>
      <Stack data-testid="studio-editor" className="studio-editor" gap="xl">
        <RegionTable />
        <GeneratePanel />
        <BandEditor />
        <SaveSharePanel />
      </Stack>
    </div>
  );
}
