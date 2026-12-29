export function ChangedDot({ title }: { title: string }) {
  return (
    <span title={title} className="text-yellow text-xs shrink-0 px-1">
      ●
    </span>
  );
}
