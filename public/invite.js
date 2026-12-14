// An invitation is an opaque credential. Never display claims from an unsigned URL.
(() => {
  'use strict'
  const message = document.getElementById('invite-content')
  const button = document.getElementById('accept-btn')
  const page = new URL(location.href)
  const tokens = [...page.searchParams.getAll('i'), ...new URLSearchParams(page.hash.slice(1)).getAll('i')]
  history.replaceState(null, '', page.pathname)

  function destination() {
    if (tokens.length !== 1 || !/^[a-zA-Z0-9_-]{1,16384}$/.test(tokens[0])) return null
    try {
      const raw = atob(tokens[0].replace(/-/g, '+').replace(/_/g, '/'))
      if (!raw.startsWith('https://') || /[\x00-\x20\\\x7f]/.test(raw)) return null
      const url = new URL(raw)
      if (url.protocol !== 'https:' || url.origin !== page.origin || url.username || url.password || url.hash) return null
      const params = url.searchParams
      if (url.pathname === '/' && Array.from(params).length === 1 && params.get('invite')) return url.href
      if (url.pathname !== '/.auth/invitations/accept' || !url.search) return null
      const seen = new Set()
      for (const [key] of params) {
        const name = key.toLowerCase()
        if (seen.has(name) || /redirect|returnurl|callback|continue|next/.test(name)) return null
        seen.add(name)
      }
      const expiration = params.get('se')
      if (expiration !== null && !(Date.parse(expiration) > Date.now())) return null
      return url.href
    } catch {
      return null
    }
  }

  function invalid() {
    message.className = 'status expired'
    message.textContent = 'This invitation is invalid or expired. Ask the administrator for a new link.'
    button.disabled = true
    button.hidden = true
  }

  if (!destination()) return invalid()
  message.className = 'status pending'
  message.textContent = 'Continue to Azure to verify this invitation. Only proceed if you expected it.'
  button.disabled = false
  button.hidden = false
  button.addEventListener('click', () => {
    const target = destination()
    if (!target) return invalid()
    location.replace(target)
  })
})()
