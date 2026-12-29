import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Button, Stack } from "@mantine/core";
import { PreviewImage } from "./PreviewImage";
import { ShareCardDialog } from "./ShareCardDialog";
import { QualityAlert } from "./QualityAlert";
import { RegionTable } from "./RegionTable";
import { GeneratePanel } from "./colour/GeneratePanel";
import { BandEditor } from "./colour/BandEditor";
import { GlowButton } from "./GlowDialog";
import { SaveSharePanel } from "./colour/SaveSharePanel";
import { useProjectStore, activeAngleOf } from "../store/projectStore";

export function StudioPanel({ onGoToPaint }: { onGoToPaint: () => void }) {
  const { t } = useTranslation();
  const resultToken = useProjectStore((s) => activeAngleOf(s)?.resultToken);
  const analyzing = useProjectStore((s) => activeAngleOf(s)?.analyzing);
  const [sharing, setSharing] = useState(false);
  return (
    <div className="studio">
      <Box data-testid="studio-preview" className="studio-preview">
        <QualityAlert />
        <PreviewImage />
        <Button mt="sm" fullWidth variant="light" disabled={!resultToken} onClick={onGoToPaint}>
          {t("studio.go_to_paint")}
        </Button>
        <Button mt={4} fullWidth variant="subtle" size="xs" disabled={!resultToken || analyzing}
          onClick={() => setSharing(true)}>
          {t("card.button")}
        </Button>
        {sharing && <ShareCardDialog onClose={() => setSharing(false)} />}
      </Box>
      <Stack data-testid="studio-editor" className="studio-editor" gap="xl">
        <RegionTable />
        <GeneratePanel />
        <BandEditor />
        <Stack gap={4}>
          <GlowButton />
          <SaveSharePanel />
        </Stack>
      </Stack>
    </div>
  );
}
