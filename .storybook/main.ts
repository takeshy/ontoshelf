import { spawn } from "node:child_process";
import type { StorybookConfig } from "@storybook/html-vite";
import type { Plugin } from "vite";

/** The stories show the browser files that the servers send, so a change to them builds those files again. */
function rebuild(): Plugin {
  let last = Promise.resolve(), timer: NodeJS.Timeout | undefined;
  return {
    name: "ontoshelf-rebuild", apply: "serve",
    configureServer(server) {
      const build = () => new Promise<void>((done) => {
        spawn(process.execPath, ["scripts/build.mjs", "board", "ontoshelf", "stories"], { stdio: "inherit" })
          .on("exit", (code) => { if (code === 0) server.ws.send({ type: "full-reload" }); done(); });
      });
      server.watcher.on("change", (file) => {
        if (!/[\\/](shared|web)[\\/].*\.(ts|css)$|parts\.ts$/.test(file)) return;
        clearTimeout(timer);
        timer = setTimeout(() => { last = last.then(build); }, 100);
      });
    },
  };
}

export default {
  framework: "@storybook/html-vite",
  stories: ["../stories/*.stories.ts"],
  staticDirs: [
    ...["board", "packages/ontoshelf", "stories"].map((root) => ({ from: `../${root}/dist/assets`, to: "/assets" })),
    { from: "../board/dist/runtime", to: "/runtime" },
  ],
  features: { controls: false, sidebarOnboardingChecklist: false },
  core: { disableTelemetry: true, disableWhatsNewNotifications: true },
  viteFinal: (config) => ({ ...config, plugins: [...(config.plugins || []), rebuild()] }),
} satisfies StorybookConfig;
