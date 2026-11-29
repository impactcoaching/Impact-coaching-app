/**
 * A "PDF" button that opens two choices: white (print-friendly) or black (on brand).
 * No JavaScript needed: it's a <details> menu with two download links.
 * up: open above the button (near the bottom of a page). left: line up with the button's left edge.
 */
export function PdfDownload({ href, label = "PDF", primary, up, left }: { href: string; label?: string; primary?: boolean; up?: boolean; left?: boolean }) {
  const join = href.includes("?") ? "&" : "?";
  return (
    <details className={["pdfmenu", up ? "up" : "", left ? "left" : ""].join(" ").trim()}>
      <summary className={`btn${primary ? " primary" : ""}`}>{label}</summary>
      <div className="pdfmenu-list">
        <a href={`${href}${join}theme=light`} download>
          <b>Print-friendly</b>
          <span>White pages, light on ink</span>
        </a>
        <a href={`${href}${join}theme=dark`} download>
          <b>On brand</b>
          <span>Black pages, best on a phone</span>
        </a>
      </div>
    </details>
  );
}
