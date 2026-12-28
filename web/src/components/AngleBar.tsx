import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button, Group, Stack } from "@mantine/core";
import { useProjectStore } from "../store/projectStore";
import { uploadPhoto } from "../api/client";
import { useCutout } from "../hooks/useCutout";
import { downscaleImage } from "../lib/downscale";

export function AngleBar() {
  const { t } = useTranslation();
  const angles = useProjectStore((s) => s.angles);
  const active = useProjectStore((s) => s.activeAngle);
  const addAngle = useProjectStore((s) => s.addAngle);
  const switchAngle = useProjectStore((s) => s.switchAngle);
  const setError = useProjectStore((s) => s.setError);
  const { cutOut, dialog } = useCutout();
  const fileRef = useRef<HTMLInputElement>(null);

  if (angles.length === 0) return null;

  async function onAdd(file: File) {
    try {
      const photo = await downscaleImage(file);
      const cut = await cutOut(photo);
      if (cut) addAngle(await uploadPhoto(cut, cut === photo ? file.name : "cutout.png"));
    }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  return (
    <Stack gap="xs" mb="sm">
      {dialog}
      <Group gap="xs" wrap="wrap">
        {angles.map((a, i) => (
          <Button key={a.id} size="xs"
            variant={i === active ? "filled" : "default"}
            onClick={() => switchAngle(i)}>
            {a.label}
          </Button>
        ))}
        <Button size="xs" variant="subtle" onClick={() => fileRef.current?.click()}>{t("angles.add")}</Button>
        <input ref={fileRef} type="file" accept="image/png,image/jpeg" style={{ display: "none" }}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onAdd(f); }} />
      </Group>
    </Stack>
  );
}
