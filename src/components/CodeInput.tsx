import { useState } from 'react'

interface CodeInputProps {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
}

export default function CodeInput({
  id,
  label,
  value,
  onChange,
  placeholder = 'Coller ton code ici',
  disabled = false,
}: CodeInputProps) {
  const [feedback, setFeedback] = useState<'idle' | 'copied' | 'error'>('idle')

  const pasteCode = async () => {
    try {
      if (!navigator.clipboard?.readText) throw new Error('Clipboard unavailable')
      const text = (await navigator.clipboard.readText()).trim()
      const compactText = text.replace(/\s+/g, '')
      const embeddedCode = compactText.match(/[a-f0-9]{64}/i)?.[0]
      onChange(embeddedCode || text)
      setFeedback('idle')
    } catch {
      setFeedback('error')
    }
  }

  const copyCode = async () => {
    if (!value) return
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(value)
      setFeedback('copied')
    } catch {
      setFeedback('error')
    }
  }

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-[11px] font-bold uppercase tracking-wider text-gray-300 mb-1.5">
        {label}
      </label>
      <input
        id={id}
        value={value}
        onChange={(event) => {
          onChange(event.target.value)
          setFeedback('idle')
        }}
        required
        minLength={64}
        maxLength={64}
        autoComplete="one-time-code"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        disabled={disabled}
        placeholder={placeholder}
        className="w-full px-4 py-3 rounded-xl text-white placeholder-gray-500 bg-white/[0.05] border border-white/[0.14] focus:border-[#ffcf00] focus:bg-white/[0.08] outline-none text-sm transition-all duration-200 font-mono disabled:opacity-50"
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={pasteCode}
          disabled={disabled}
          className="flex-1 py-2 px-3 rounded-xl text-xs font-bold text-gray-300 bg-white/[0.05] border border-white/[0.1] hover:bg-white/[0.09] hover:text-white transition-colors disabled:opacity-50"
        >
          Coller le code
        </button>
        <button
          type="button"
          onClick={copyCode}
          disabled={disabled || !value}
          className="flex-1 py-2 px-3 rounded-xl text-xs font-bold text-[#ffcf00] bg-[#ffcf00]/10 border border-[#ffcf00]/20 hover:bg-[#ffcf00]/20 transition-colors disabled:opacity-50"
        >
          Copier
        </button>
      </div>
      {feedback !== 'idle' && (
        <p aria-live="polite" className={`text-[11px] ${feedback === 'copied' ? 'text-green-400' : 'text-red-400'}`}>
          {feedback === 'copied'
            ? 'Code copié dans le presse-papiers.'
            : 'Presse-papiers indisponible. Utilise Cmd+V ou Ctrl+V.'}
        </p>
      )}
    </div>
  )
}
