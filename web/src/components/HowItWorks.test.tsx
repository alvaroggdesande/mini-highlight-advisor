import { afterEach, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MantineProvider } from "@mantine/core";
import i18n from "../i18n";
import { HowItWorks } from "./HowItWorks";

afterEach(() => i18n.changeLanguage("en"));

it.each([["en", /see how it works/i], ["es", /mira cómo funciona/i]])(
  "opens the %s video, and loads nothing before that", async (lang, label) => {
    await i18n.changeLanguage(lang);
    render(<MantineProvider><HowItWorks /></MantineProvider>);
    expect(document.querySelector("video")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: label }));
    await screen.findByRole("dialog");
    expect(document.querySelector("video")?.getAttribute("src")).toMatch(new RegExp(`tutorial-${lang}\\.mp4$`));
  });
