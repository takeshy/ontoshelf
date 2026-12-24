// The pages of a site made of files alone. They were written on some day, so what is over by now is moved here.
import { localTimes } from "../../../shared/web/common.ts";

const now = Date.now();
for (const item of document.querySelectorAll<HTMLElement>("#coming li")) {
  if (Date.parse(item.querySelector<HTMLElement>("[data-end]")!.dataset.end!) <= now) document.querySelector("#past ul")!.prepend(item);
}
for (const part of document.querySelectorAll<HTMLElement>("[data-until]")) if (Date.parse(part.dataset.until!) <= now) part.remove();
for (const part of document.querySelectorAll<HTMLElement>("[data-from]")) part.hidden = Date.parse(part.dataset.from!) > now;
const some = (id: string) => !!document.querySelector(`#${id} li`), coming = document.getElementById("coming");
if (coming) { document.getElementById("past")!.hidden = !some("past"); coming.querySelector<HTMLElement>(":scope > p")!.hidden = some("coming"); }
localTimes();
