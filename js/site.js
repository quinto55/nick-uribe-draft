const $ = s => document.querySelector(s)

const menuBtn = $('.menu-btn')
if (menuBtn) {
  const setMenu = open => menuBtn.setAttribute('aria-expanded', open)
  menuBtn.addEventListener('click', () => setMenu(menuBtn.getAttribute('aria-expanded') !== 'true'))
  document.addEventListener('click', e => { if (!menuBtn.contains(e.target)) setMenu(false) })
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || menuBtn.getAttribute('aria-expanded') !== 'true') return
    setMenu(false)
    menuBtn.focus()
  })
}

const viewer = $('#viewer')
if (viewer) {
  const thumbs = [...document.querySelectorAll('.gallery a')]
  const photo = viewer.querySelector('img')
  let current = 0
  const show = i => {
    current = i
    const { alt, width, height } = thumbs[current].querySelector('img').attributes
    photo.src = thumbs[current].getAttribute('href')
    photo.alt = alt.value
    photo.setAttribute('width', width.value)
    photo.setAttribute('height', height.value)
  }
  // Steps through the photos the filter is showing.
  const step = by => {
    const shown = thumbs.filter(t => !t.parentElement.hidden)
    show(thumbs.indexOf(shown[(shown.indexOf(thumbs[current]) + by + shown.length) % shown.length]))
  }
  const filters = [...document.querySelectorAll('.filters button')]
  filters.forEach(button => button.addEventListener('click', () => {
    filters.forEach(f => f.setAttribute('aria-pressed', f === button))
    for (const { parentElement: li } of thumbs) li.hidden = !!button.dataset.show && !li.dataset.tags.split(' ').includes(button.dataset.show)
  }))
  thumbs.forEach((thumb, i) => thumb.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return // let "open in a new tab" work
    e.preventDefault()
    show(i)
    viewer.showModal()
  }))
  $('#prev').addEventListener('click', () => step(-1))
  $('#next').addEventListener('click', () => step(1))
  $('#close').addEventListener('click', () => viewer.close())
  viewer.addEventListener('click', e => { if (e.target === viewer) viewer.close() })
  viewer.addEventListener('keydown', e => {
    if (e.key === 'ArrowLeft') step(-1)
    if (e.key === 'ArrowRight') step(1)
  })
  viewer.addEventListener('close', () => thumbs[current].focus())
}

const form = $('#contact-form')
if (form) form.addEventListener('submit', e => {
  e.preventDefault()
  const status = $('#form-status')
  status.textContent = ''
  for (const field of form.querySelectorAll('[required]')) if (!field.value.trim()) field.value = ''
  if (!form.reportValidity()) return
  // No server: this opens the visitor's own app with the message filled in, and they press send.
  const { name, message } = form.elements
  const body = encodeURIComponent(`${message.value.trim()}\n\n${name.value.trim()}`)
  const byEmail = e.submitter?.value === 'email'
  location.href = byEmail ? `mailto:book@nicolasuribecuts.com?subject=${encodeURIComponent('Haircut question')}&body=${body}` : `sms:+13524189409?&body=${body}`
  status.textContent = `Your ${byEmail ? 'email' : 'messages'} app should open with this filled in. Press send there. If nothing opens, call or text Nick at (352) 418-9409.`
})

const clip = $('#working')
if (clip && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  // Play only on screen. Autoplay can be refused, and the controls are there if so.
  new IntersectionObserver(([e]) => { e.isIntersecting ? clip.play().catch(() => {}) : clip.pause() }, { threshold: .4 }).observe(clip)
}
