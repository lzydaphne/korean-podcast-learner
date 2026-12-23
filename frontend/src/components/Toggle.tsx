interface Props {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}

export default function Toggle({ label, checked, onChange }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={`min-h-10 shrink-0 rounded-full px-3.5 text-sm whitespace-nowrap transition-colors ${
        checked
          ? 'bg-fill font-semibold text-white'
          : 'bg-card text-muted hover:text-ink'
      }`}
      onClick={() => onChange(!checked)}
    >
      {label}
    </button>
  )
}
