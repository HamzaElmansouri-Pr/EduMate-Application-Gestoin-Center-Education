import React, {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
} from "react";
import arabic from "./ar.json";
const Language = createContext(null);
export const useLocale = () => useContext(Language);
export function Locale({ children }) {
  const [ar, change] = useState(
    () => localStorage.getItem("edu:language") === "ar",
  );
  useLayoutEffect(() => {
    document.documentElement.lang = ar ? "ar" : "fr";
    document.documentElement.dir = ar ? "rtl" : "ltr";
  }, [ar]);
  const t = (text) => (ar && Object.hasOwn(arabic, text) ? arabic[text] : text);
  return (
    <Language.Provider
      value={{
        ar,
        t,
        locale: ar ? "ar-MA-u-nu-latn" : "fr-FR",
        toggle() {
          localStorage.setItem("edu:language", ar ? "fr" : "ar");
          change(!ar);
        },
      }}
    >
      {children}
    </Language.Provider>
  );
}
export function LanguageSwitch() {
  const { ar, toggle } = useLocale();
  return (
    <button
      className="language"
      type="button"
      lang={ar ? "fr" : "ar"}
      onClick={toggle}
    >
      {ar ? "Français" : "العربية"}
    </button>
  );
}
