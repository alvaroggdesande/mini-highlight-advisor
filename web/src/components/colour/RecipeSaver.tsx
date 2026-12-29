import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Group, Text, TextInput } from "@mantine/core";
import { useProjectStore, activeBookOf } from "../../store/projectStore";
import { addRecipes } from "../../lib/browserStore";

export function RecipeSaver() {
  const { t } = useTranslation();
  const book = useProjectStore((s) => activeBookOf(s));
  const [name, setName] = useState("");
  const [toast, setToast] = useState(false);
  const [refused, setRefused] = useState(false);

  if (!book) return null;
  const activeRegion = book.selected === 0 ? book.whole : book.drawn[book.selected - 1];
  const palette = activeRegion?.palette ?? [];

  const handleSave = () => {
    if (!name.trim()) return;
    const steps = palette.map((p, i) => ({ label: `step ${i + 1}`, hex: p.hex, paint_ref: p.name !== "custom" ? p.name : null }));
    try { addRecipes([{ name: name.trim(), steps }]); } catch { setRefused(true); return; }
    setRefused(false);
    setToast(true); setName("");
    setTimeout(() => setToast(false), 2000);
  };

  return (
    <Group gap="xs" mt="xs">
      <TextInput size="xs" value={name} placeholder={t("colour.recipe_name")}
        onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
      <Button size="xs" onClick={handleSave} disabled={!name.trim()}>{t("colour.save_recipe")}</Button>
      {toast && <Text size="xs" c="green">{t("colour.recipe_saved")}</Text>}
      {refused && <Text size="xs" c="red">{t("storage.refused")}</Text>}
    </Group>
  );
}
