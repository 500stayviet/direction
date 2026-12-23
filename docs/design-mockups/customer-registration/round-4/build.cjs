/* eslint-disable @typescript-eslint/no-require-imports -- 시안 빌드 스크립트(Node에서 직접 실행) */
// round-1의 오프라인 시안을 읽어서 고객 등록 첫 질문용 사본을 만든다.
const fs = require('node:fs')
const path = require('node:path')
const original = fs.readFileSync(path.join(__dirname, '../round-1/form.html'), 'utf8')
const marker = '<link rel="stylesheet" href="style.css">'
if (!original.includes(marker)) throw new Error('기존 스타일 연결을 확인하세요.')
const styles = `<link rel="stylesheet" href="../round-1/style.css">
<link rel="stylesheet" href="deal.css">
<script>document.documentElement.dataset.dealView=new URLSearchParams(location.search).get("dealView")||"A"</script>`
fs.writeFileSync(path.join(__dirname, 'form.html'), original.replace(marker,styles))
