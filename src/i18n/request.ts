import { getRequestConfig } from "next-intl/server";

// Single language for now (design §11 Q2). Adding one = add messages/<locale>.json + a picker.
export const DEFAULT_LOCALE = "en";

export default getRequestConfig(async () => {
  const locale = DEFAULT_LOCALE;
  return {
    locale,
    timeZone: process.env.FACTORY_TZ,
    messages: (await import(`./messages/${locale}.json`)).default,
  };
});
