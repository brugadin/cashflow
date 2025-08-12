import * as React from 'react'

type Props = React.HTMLAttributes<HTMLDivElement>

export function Card(props: Props){
  return <div className={`rounded border border-neutral-200 bg-white shadow-sm ${props.className||''}`}>{props.children}</div>
}
export function CardContent(props: Props){
  return <div className={`p-4 ${props.className||''}`}>{props.children}</div>
}
