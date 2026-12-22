import type { Preview } from "@storybook/html-vite";

export default {
  parameters: { layout: "fullscreen" },
  initialGlobals: { lang: "ja" },
  globalTypes: {
    lang: { description: "Language", toolbar: { icon: "globe", dynamicTitle: true, items: [{ value: "ja", title: "日本語" }, { value: "en", title: "English" }] } },
  },
} satisfies Preview;
