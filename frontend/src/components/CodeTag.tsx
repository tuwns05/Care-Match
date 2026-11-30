export function CodeTag({ children }: { children: string }) {
  return (
    <span className="inline-flex items-center rounded-[6px] border border-hairline bg-surface px-2 py-0.5 font-mono text-[12px] leading-4 text-ink-secondary">
      {children}
    </span>
  );
}
