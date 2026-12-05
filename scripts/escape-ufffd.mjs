// The artifact host rejects a literal U+FFFD; ProseMirror ships one inside a template string.
import { readFileSync, writeFileSync } from 'node:fs'
const p = process.argv[2] ?? 'dist-single/index.html'
writeFileSync(p, readFileSync(p, 'utf8').replaceAll('�', '\\uFFFD'))
