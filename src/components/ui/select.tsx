import * as React from 'react'

type Props = React.SelectHTMLAttributes<HTMLSelectElement> & {
  onValueChange?: (v: any) => void
}

export function Select({ onValueChange, onChange, className, children, ...rest }: Props){
  return (
    <select
      {...rest}
      onChange={(e)=>{
        onChange?.(e)
        onValueChange?.((e.target as HTMLSelectElement).value)
      }}
      className={`border rounded px-2 py-1 text-sm ${className||''}`}
    >
      {children}
    </select>
  )
}

export const SelectTrigger: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, ...rest }) => (
  <div {...rest}>{children}</div>
)
export const SelectContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ children, ...rest }) => (
  <div {...rest}>{children}</div>
)
export const SelectItem: React.FC<React.OptionHTMLAttributes<HTMLOptionElement>> = ({ children, ...rest }) => (
  <option {...rest}>{children}</option>
)
export const SelectValue: React.FC = () => null
