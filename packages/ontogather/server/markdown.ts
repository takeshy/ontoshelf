import { micromark } from "micromark";
import { gfm, gfmHtml } from "micromark-extension-gfm";

/**
 * The organizer's Markdown as HTML. micromark shows raw HTML as text and drops addresses such as
 * javascript:, so nothing the organizer types can run. The replacements below only meet tags that
 * micromark wrote itself, because every < of the text is escaped.
 */
export function markdown(text: string): string {
  return micromark(text, { extensions: [gfm()], htmlExtensions: [gfmHtml()] })
    // The page has its own title and headings above these.
    .replace(/<(\/?)h([1-6])>/g, (_, end, n) => `<${end}h${Math.min(6, Number(n) + 2)}>`)
    .replace(/<p>[\s\S]*?<\/p>/g, (p) => p.replace(/(?<!<br \/>)\n/g, "<br />\n"))
    .replace(/<a href=/g, '<a rel="nofollow ugc noopener noreferrer" href=').replace(/<img /g, '<img loading="lazy" ')
    .replace(/<table>/g, '<div class="table"><table>').replace(/<\/table>/g, "</table></div>");
}
const SIGNS: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&amp;": "&" };
/** Its sentences alone, for the line under a search result or a shared link. Tables and code say nothing there. */
export const plainText = (text: string) => markdown(text).replace(/<(table|pre)>[\s\S]*?<\/\1>/g, " ").replace(/<\/?(?:a|strong|em|code|del)\b[^>]*>/g, "").replace(/<[^>]*>/g, " ").replace(/&(?:lt|gt|quot|amp);/g, (s) => SIGNS[s]).replace(/\s+/g, " ").trim();
