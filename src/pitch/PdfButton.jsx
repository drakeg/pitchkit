// "Download PDF" opens the browser's print dialog; print styles strip the page
// chrome so "Save as PDF" produces a clean one-page pitch. No extra dependency.
export default function PdfButton({ locked = false }) {
  if (locked) return <a className="btn btn-secondary" href="/billing">Download PDF (Athlete Pro)</a>
  return <button className="btn btn-secondary" onClick={() => window.print()}>Download PDF</button>
}
