/* eslint-disable @typescript-eslint/no-require-imports -- 시안 빌드 스크립트(Node에서 직접 실행) */
// 실행 위치와 무관하게 round-17 원본은 읽기만 한다.
const fs = require('node:fs')
const path = require('node:path')
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8')
const template = read('../round-17/detail.html')
const marker = '<link rel="stylesheet" href="visit.css">'
if (!template.includes(marker) || !template.includes('</body></html>')) throw Error('round-17 구조를 확인하세요.')
const motion = read('motion.js')
const output = template
  .replace(marker, '<link rel="stylesheet" href="../round-17/visit.css"><link rel="stylesheet" href="motion.css">')
  .replace('</body></html>', () => '<script>\n' + motion + '\n</script></body></html>')
fs.writeFileSync(path.join(__dirname, 'detail.html'), output)