import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import es from "./locales/es.json";
import { firstLanguage, rememberLanguage } from "./language";

i18n.use(initReactI18next).init({
  lng: firstLanguage(),
  fallbackLng: "en",
  resources: { en: { translation: en }, es: { translation: es } },
  interpolation: { escapeValue: false },
});

rememberLanguage(i18n.language);
i18n.on("languageChanged", rememberLanguage);

export default i18n;
