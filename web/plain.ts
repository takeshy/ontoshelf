import { page } from "./common.ts";
// Sign-in for an application in a small window ends here.
if (page.close) setTimeout(() => window.close(), 600);
