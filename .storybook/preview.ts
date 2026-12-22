import type { Preview } from "@storybook/html-vite";

export default {
  parameters: { layout: "fullscreen" },
  initialGlobals: { lang: "en" },
  globalTypes: {
    lang: { description: "Language", toolbar: { icon: "globe", dynamicTitle: true, items: [{ value: "en", title: "English" }, { value: "ja", title: "日本語" }] } },
  },
} satisfies Preview;
