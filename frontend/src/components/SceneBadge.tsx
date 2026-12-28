export default function SceneBadge({ scene }: { scene: string }) {
  return (
    <span className="inline-block rounded-md bg-line/60 px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-muted">
      {scene}
    </span>
  )
}
