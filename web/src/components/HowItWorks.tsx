import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Modal } from "@mantine/core";
import { track } from "../lib/track";

// Served by the landing page (GitHub Pages): the app's free host only has 5 GB of traffic a month.
const VIDEOS = "https://alvaroggdesande.github.io/mini-highlight-advisor/";

/** Link to the short silent tutorial. Nothing is downloaded until it is opened. */
export function HowItWorks() {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const file = `${VIDEOS}tutorial-${i18n.language?.startsWith("es") ? "es" : "en"}`;
  return (
    <>
      <Button variant="subtle" size="xs" style={{ alignSelf: "flex-start" }}
        onClick={() => { setOpen(true); track("video opened"); }}>
        ▶ {t("intro.video")}
      </Button>
      <Modal opened={open} onClose={() => setOpen(false)} title={t("intro.video_title")} centered>
        <video src={`${file}.mp4`} poster={`${file}.jpg`} controls autoPlay muted playsInline
          aria-label={t("intro.video_title")}
          style={{ display: "block", margin: "0 auto", maxWidth: "100%", maxHeight: "75dvh" }} />
      </Modal>
    </>
  );
}
