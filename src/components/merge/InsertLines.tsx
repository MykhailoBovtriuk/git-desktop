import type { Side } from '../../lib/merge-conflicts';

const COLOR = { ours: 'bg-blue', theirs: 'bg-green' };

/** Zero height, so the result does not jump while the pointer passes over the arrows. */
export function InsertLines({ sides }: { sides: Side[] }) {
  if (!sides.length) return null;
  return (
    <div aria-hidden className="relative h-0">
      <div className="absolute inset-x-0 -translate-y-1/2 flex flex-col gap-0.5 pointer-events-none">
        {sides.map(side => (
          <div key={side} data-testid={`insert-${side}`} className={`h-0.5 ${COLOR[side]}`} />
        ))}
      </div>
    </div>
  );
}
