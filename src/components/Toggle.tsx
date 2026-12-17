interface ToggleProps {
  checked: boolean
  onChange: (next: boolean) => void
  label: string
  description?: string
  id: string
}

export function Toggle({ checked, onChange, label, description, id }: ToggleProps) {
  return (
    <label className="toggle" htmlFor={id}>
      <span className="toggle__text">
        <span className="toggle__label">{label}</span>
        {description && <span className="toggle__desc">{description}</span>}
      </span>
      <span className={`toggle__switch ${checked ? 'is-on' : ''}`}>
        <input
          id={id}
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="toggle__knob" aria-hidden="true" />
      </span>
    </label>
  )
}
