import "server-only";

/**
 * The smallest markdown reader that can render an Area-Library brief.
 *
 * Deliberately not a general markdown library. The 21 briefs were generated
 * by one script from one template, so the syntax they use is a closed set:
 * pipe tables, dash lists, "###" subheads, bold, italic and links. A full
 * parser would be a dependency, a bundle and a surface area, all to read
 * files whose shape we control.
 *
 * Anything it does not recognise falls through as an escaped paragraph, so an
 * unexpected construct prints as plain text rather than disappearing.
 */

export function esc(value: string): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Host only, for the printed copy where a link is not clickable. */
function hostOf(url: string): string {
  const match = String(url).match(/^https?:\/\/([^/]+)/i);
  return match ? match[1].replace(/^www\./i, "") : "";
}

/**
 * Inline markup, run over already-escaped text.
 *
 * Escaping first and marking up second is the safe order: esc() only touches
 * & < > and ", none of which are markdown syntax, so the two passes cannot
 * interfere.
 */
function inline(escaped: string, showHost: boolean): string {
  return escaped
    /* The brief template uses "->" as a call-to-action marker. Barlow Semi
       Condensed is subset for this project and has no arrow glyph, so the
       character printed as a tofu box on the first proof. A CSS triangle is
       the same signal and depends on no font at all. */
    .replace(/\u2192\s*/g, '<span class="arw"></span>')
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
      (_match, text: string, url: string) =>
        showHost
          ? `<a href="${url}">${text}</a><span class="host">${hostOf(url)}</span>`
          : `<a href="${url}">${text}</a>`,
    )
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}

function isTableRow(line: string): boolean {
  return line.trim().startsWith("|");
}

/** "|---|---:|" is a separator, not data. */
function isTableRule(line: string): boolean {
  return /^\s*\|[\s:|-]+\|\s*$/.test(line);
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((cell) => cell.trim());
}

/** ":---" / "---:" / ":---:" -> the CSS text-align the source asked for. */
function alignments(rule: string): string[] {
  return cells(rule).map((spec) => {
    const left = spec.startsWith(":");
    const right = spec.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    return "left";
  });
}

function renderTable(lines: string[], showHost: boolean): string {
  const [head, rule, ...body] = lines;
  const align = isTableRule(rule ?? "") ? alignments(rule) : [];
  const cellAlign = (index: number): string => align[index] ?? "left";

  const headHtml = cells(head)
    .map(
      (cell, index) =>
        `<th style="text-align:${cellAlign(index)}">${inline(esc(cell), showHost)}</th>`,
    )
    .join("");

  const rows = (isTableRule(rule ?? "") ? body : [rule, ...body])
    .filter((line) => line && isTableRow(line))
    .map(
      (line) =>
        `<tr>${cells(line)
          .map(
            (cell, index) =>
              `<td style="text-align:${cellAlign(index)}">${inline(esc(cell), showHost)}</td>`,
          )
          .join("")}</tr>`,
    )
    .join("");

  /* A two-column table with an empty header row is the template's key/value
     block, not a real table. Dropping the blank header keeps it from printing
     as an empty grey strip. */
  const blankHead = cells(head).every((cell) => cell === "");

  return `<table>${blankHead ? "" : `<thead><tr>${headHtml}</tr></thead>`}<tbody>${rows}</tbody></table>`;
}

export type MarkdownOptions = {
  /** Print each link's host after it, for a copy that gets printed out. */
  showHost?: boolean;
};

/** Render one brief section to HTML. */
export function renderMarkdown(
  source: string,
  options: MarkdownOptions = {},
): string {
  const showHost = options.showHost === true;
  const lines = String(source ?? "").replace(/\r\n/g, "\n").split("\n");

  const out: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];

    if (line.trim() === "") {
      index += 1;
      continue;
    }

    if (isTableRow(line)) {
      const block: string[] = [];
      while (index < lines.length && isTableRow(lines[index])) {
        block.push(lines[index]);
        index += 1;
      }
      out.push(renderTable(block, showHost));
      continue;
    }

    if (/^\s*-\s+/.test(line)) {
      const items: string[] = [];
      while (index < lines.length && lines[index].trim() !== "") {
        const current = lines[index];
        if (/^\s*-\s+/.test(current)) {
          items.push(current.replace(/^\s*-\s+/, ""));
        } else if (items.length > 0) {
          /* A wrapped continuation line belongs to the bullet above it. */
          items[items.length - 1] += ` ${current.trim()}`;
        }
        index += 1;
      }
      out.push(
        `<ul>${items
          .map((item) => `<li>${inline(esc(item), showHost)}</li>`)
          .join("")}</ul>`,
      );
      continue;
    }

    const heading = line.match(/^(#{2,4})\s+(.*)$/);
    if (heading) {
      const level = Math.min(heading[1].length + 1, 6);
      out.push(`<h${level}>${inline(esc(heading[2]), showHost)}</h${level}>`);
      index += 1;
      continue;
    }

    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() !== "" &&
      !isTableRow(lines[index]) &&
      !/^\s*-\s+/.test(lines[index]) &&
      !/^#{2,4}\s+/.test(lines[index])
    ) {
      paragraph.push(lines[index].trim());
      index += 1;
    }

    const text = paragraph.join(" ");
    /* A paragraph that is entirely italic is the template's aside voice. */
    const aside = /^\*[^*].*\*$/.test(text);
    out.push(
      `<p${aside ? ' class="aside"' : ""}>${inline(esc(text), showHost)}</p>`,
    );
  }

  return out.join("\n");
}
