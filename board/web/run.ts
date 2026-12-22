import { api, el, say } from "../../shared/web/common.ts";

const form = document.getElementById("add") as HTMLFormElement, status = document.getElementById("added")!;
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  status.textContent = say("Reading…", "読んでいます…");
  try {
    const { name, site } = await api<{ name: string; site: string }>("/open/sites", { site: new FormData(form).get("site") });
    status.replaceChildren(say("Listed: ", "載りました："), el("a", { href: site }, name));
  } catch (error) { status.textContent = (error as Error).message; }
});
