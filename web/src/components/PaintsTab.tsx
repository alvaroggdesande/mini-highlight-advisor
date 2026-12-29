import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Divider, Group, Stack, Text } from "@mantine/core";
import { downloadFile, jsonBlob, listInFile } from "../lib/browserStore";
import { useCatalogStore } from "../store/catalogStore";
import { PaintInventory } from "./PaintInventory";

export function PaintsTab() {
  const { t } = useTranslation();
  const addOwned = useCatalogStore((s) => s.addOwned);
  const notSaved = useCatalogStore((s) => s.notSaved);
  const ownedCodes = useCatalogStore((s) => s.ownedCodes);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleExport = () => downloadFile(jsonBlob({ owned: [...ownedCodes].sort() }), "my_paints.json");

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    setImporting(true); setMessage(null);
    try {
      const count = addOwned(listInFile(await file.text(), "owned"));
      setMessage({ kind: "ok", text: t("paints.import_success", { count }) });
    } catch (err) {
      setMessage({ kind: "err", text: t("paints.import_error", { err: String(err) }) });
    } finally { setImporting(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  return (
    <Stack gap="sm" p="xs">
      <PaintInventory />
      <Divider />
      <Stack gap="xs">
        <Text size="xs" c="dimmed">{t("paints.manage_section")} · {t("storage.here_only")}</Text>
        {notSaved && <Text size="sm" c="red">{t("storage.refused")}</Text>}
        <Group gap="xs" wrap="wrap">
          {ownedCodes.size > 0 && (
            <Button size="xs" variant="default" onClick={handleExport}>{t("paints.export_btn")}</Button>
          )}
          <Button size="xs" variant="default" loading={importing} onClick={() => fileRef.current?.click()}>
            {t("paints.import_btn")}
          </Button>
          <input ref={fileRef} type="file" accept=".json" style={{ display: "none" }} onChange={handleImport} />
        </Group>
        {message && <Text size="sm" c={message.kind === "ok" ? "green" : "red"}>{message.text}</Text>}
      </Stack>
    </Stack>
  );
}
