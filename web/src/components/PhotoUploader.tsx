import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Button, Group, Image, Paper, Stack, Text, Title, UnstyledButton } from "@mantine/core";
import { listSamplePhotos, sampleBook, samplePhotoBlob, uploadPhoto } from "../api/client";
import type { SampleBook, SamplePhoto } from "../api/types";
import { useProjectStore } from "../store/projectStore";
import { useCutout } from "../hooks/useCutout";
import { downscaleImage } from "../lib/downscale";
import { ErrorNotice } from "./ErrorNotice";
import { HowItWorks } from "./HowItWorks";
import { PhotoTips } from "./PhotoTips";
import { track } from "../lib/track";

export function PhotoUploader() {
  const { t } = useTranslation();
  const initFromPhoto = useProjectStore((s) => s.initFromPhoto);
  const [samples, setSamples] = useState<SamplePhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { cutOut, dialog } = useCutout();
  const [tipsOpen, setTipsOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { listSamplePhotos().then(setSamples).catch(() => setSamples([])); }, []);

  async function handleBlob(blob: Blob, name: string, step: string, book?: SampleBook) {
    setBusy(true); setError(null);
    try { initFromPhoto(await uploadPhoto(await downscaleImage(blob), name), book); track(step); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  /** The user's own photo: find the mini first, then upload only that. */
  async function handleFile(file: File) {
    setBusy(true); setError(null);
    try {
      const photo = await downscaleImage(file);
      const cut = await cutOut(photo);
      if (cut) await handleBlob(cut, cut === photo ? file.name : "cutout.png", "own photo uploaded");
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  async function openSample(s: SamplePhoto) {
    setBusy(true); setError(null);
    try {
      const [blob, book] = await Promise.all([
        samplePhotoBlob(s.id), s.has_book ? sampleBook(s.id) : undefined]);
      await handleBlob(blob, `${s.id}.png`, "sample opened", book);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <Stack gap="sm" mt="md">
      {dialog}
      <Stack gap={4}>
        <Title order={4}>{t("intro.headline")}</Title>
        <Text size="sm" c="dimmed">{t("intro.sub")}</Text>
      </Stack>
      <Group gap="md" wrap="wrap">
        {(["step1", "step2", "step3"] as const).map((k, i) => (
          <Group key={k} gap={6} wrap="nowrap">
            <Badge circle variant="light">{i + 1}</Badge>
            <Text size="sm">{t(`intro.${k}`)}</Text>
          </Group>
        ))}
      </Group>
      <HowItWorks />
      <Button size="md" style={{ alignSelf: "flex-start" }} loading={busy} onClick={() => fileRef.current?.click()}>
        {t("upload.button")}
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg"
        style={{ display: "none" }}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) handleFile(f); }}
      />
      {samples.length > 0 && (
        <>
          <Text size="sm" c="dimmed">{t("upload.or_sample")}</Text>
          <Group gap="sm" align="stretch">
            {samples.map((s) => (
              <UnstyledButton key={s.id} disabled={busy} onClick={() => openSample(s)}
                style={{ opacity: busy ? 0.5 : 1 }}>
                <Paper withBorder p="xs" w={150}>
                  <Image src={`/api/samples/photos/${s.id}/thumb`} alt="" h={120} fit="contain" />
                  <Text size="sm" fw={600} ta="center" mt={4}>{s.name}</Text>
                  <Text size="xs" c="dimmed" ta="center">
                    {s.has_book ? t("upload.sample_coloured") : t("upload.sample_primed")}
                  </Text>
                </Paper>
              </UnstyledButton>
            ))}
          </Group>
        </>
      )}
      {error && <ErrorNotice message={t("errors.upload")} detail={error} />}
      <Button variant="subtle" size="xs" style={{ alignSelf: "flex-start" }}
        onClick={() => setTipsOpen((o) => !o)}>
        {tipsOpen ? "▾" : "▸"} {t("tips.title")}
      </Button>
      {tipsOpen && <Paper withBorder p="sm"><PhotoTips /></Paper>}
    </Stack>
  );
}
