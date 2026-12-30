const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)]
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

// Hero: tie each card to the passage it came from.
{
  const scene = $('#scene'), svg = $('.threads')
  const draw = () => {
    const o = scene.getBoundingClientRect()
    svg.innerHTML = $$('.card').filter(c => c.offsetParent && c.dataset.from).map((c, i) => {
      // The card's place on the page before it's turned or moved by its animation.
      const x = c.offsetLeft + c.parentNode.offsetLeft + c.offsetWidth / 2, y = c.offsetTop + c.offsetHeight - 3
      const lines = [...document.getElementById(c.dataset.from).getClientRects()].filter(r => r.width > 60), d = 1.4 + i * .4
      // Down the middle of the book to the edge of the passage, or straight down onto it.
      const side = c.dataset.edge !== undefined && lines.sort((a, b) => a.left - b.left)[0], r = side || lines[0]
      const X = side ? r.left - o.left - 14 : Math.min(Math.max(x, r.left - o.left + 24), r.right - o.left - 24), Y = side ? r.top - o.top + r.height / 2 : r.top - o.top + 2
      return `<path pathLength="1" style="animation-delay:${d}s" d="M${X} ${Y}C${side ? `${x + 6} ${Y - 10} ${x} ${Y - 60}` : `${X} ${(Y + y) / 2} ${x} ${(Y + y) / 2}`} ${x} ${y}"/><circle style="animation-delay:${d}s" cx="${X}" cy="${Y}" r="6"/>`
    }).join('')
  }
  document.fonts.ready.then(() => { svg.classList.add('fresh'); draw() })
  const again = () => { svg.classList.remove('fresh'); draw() }
  addEventListener('resize', again)
  for (const c of $$('.card')) c.onclick = () => { c.setAttribute('aria-expanded', c.getAttribute('aria-expanded') !== 'true'); again() }
}

// A page whose words go as time passes. What's highlighted stays.
{
  const words = []
  for (const node of [...$('#fading').childNodes]) if (node.nodeType === 3) {
    const f = document.createDocumentFragment()
    for (const w of node.data.split(/(\s+)/)) {
      if (!w.trim()) { f.append(w); continue }
      const s = document.createElement('span')
      s.textContent = w
      words.push([s, (Math.sin(words.length * 127.1) * 43758.5453 % 1 + 1) % 1])
      f.append(s)
    }
    node.replaceWith(f)
  }
  const when = $('#when')
  const show = () => {
    const w = +when.value, t = (w / 26) ** .6 * 1.25, months = Math.round(w / 4.33)
    for (const [s, at] of words) s.style.opacity = Math.min(1, Math.max(.05, 1 - (t - at * .85) / .4))
    $('#ago').textContent = !w ? 'you just finished' : w < 5 ? `${w} week${w > 1 ? 's' : ''}` : `${months} month${months > 1 ? 's' : ''}`
  }
  when.oninput = show
  show()
}

// A whole book of small pages, full of color at the start and blank at the end.
{
  const wall = $('#wall')
  const draw = () => {
    const W = wall.clientWidth, w = W < 700 ? 54 : 78, gap = w * .2, cols = Math.ceil(W / (w + gap)) + 1, rows = 4, h = w * 1.4
    const off = (W - cols * (w + gap) + gap) / 2, total = cols * rows
    let seed = 7, out = ''
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
    for (let p = 0; p < total; p++) {
      const x = off + p % cols * (w + gap), y = Math.floor(p / cols) * (h + gap), m = w * .13, step = (h - 2 * m) / 13, share = p < total * .68 ? .34 : 0
      out += `<rect class="tiny" x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>`
      for (let l = 0, run = 0; l < 13; l++) {
        if (!run && rand() < share / 2) run = 1 + Math.floor(rand() * 3)
        const kept = run > 0
        if (kept) run--
        out += `<rect class="${kept ? 'kept' : 'line'}" ${kept ? `style="transition-delay:${p * 18}ms"` : ''} x="${x + m}" y="${y + m + l * step}" width="${(w - 2 * m) * (l % 5 === 4 ? .6 : 1)}" height="${step * (kept ? .78 : .42)}"/>`
      }
    }
    const H = rows * (h + gap) - gap - h * .45
    wall.setAttribute('viewBox', `0 0 ${W} ${H}`)
    wall.style.height = `${H}px`
    wall.innerHTML = out
  }
  draw()
  let was = innerWidth
  addEventListener('resize', () => { if (innerWidth !== was) { was = innerWidth; draw() } })
  if (!calm && wall.getBoundingClientRect().top > innerHeight) {
    wall.classList.add('wait')
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { wall.classList.remove('wait'); seen.disconnect() } }, { threshold: .35 })
    seen.observe(wall)
  }
}
