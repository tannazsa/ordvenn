// "Report a problem" link: opens a prefilled email draft (no address)
// containing the item id. Use on every card and text.

export function reportMailto(itemId: string, context?: string): string {
  const subject = `Problem report: ${itemId}`;
  const body = `Item: ${itemId}\n${context ? `Content: ${context}\n` : ''}\nWhat is wrong:\n\n`;
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function ReportLink({ itemId, context }: { itemId: string; context?: string }) {
  return (
    <a className="tap report-link" href={reportMailto(itemId, context)}>
      Report a problem
    </a>
  );
}
