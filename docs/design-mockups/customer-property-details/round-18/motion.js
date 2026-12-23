// 고객 상세의 오프라인 시안에만 연결한다. 서비스 적용 시 해당 화면의 effect로 옮긴다.
(() => {
  if (document.body.dataset.page !== 'c') return
  const idleMs = 350
  const bar = () => document.querySelector('main > div.fixed:has(a[href*="/schedules/new?customerId="])')
  let lastY = scrollY
  let timer

  function show() {
    clearTimeout(timer)
    bar()?.removeAttribute('data-folded')
  }

  function onScroll() {
    const y = scrollY
    if (y === lastY) return
    lastY = y
    const current = bar()
    if (!current || current.matches(':focus-within')) return
    current.setAttribute('data-folded', '')
    clearTimeout(timer)
    timer = setTimeout(show, idleMs)
  }

  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('pageshow', show)
  document.addEventListener('focusin', event => {
    if (bar()?.contains(event.target)) show()
  })
})()