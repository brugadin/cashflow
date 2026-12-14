import React from 'react'

// Legacy SPA links use the same validated landing page as direct links.
export function InvitePage() {
  React.useEffect(() => {
    const target = new URL('/invite.html', window.location.origin)
    const token = new URLSearchParams(window.location.search).get('i')
    if (token) target.hash = 'i=' + encodeURIComponent(token)
    window.location.replace(target.href)
  }, [])
  return <p>Opening invitation…</p>
}
