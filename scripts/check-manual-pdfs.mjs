#!/usr/bin/env node
import { checkCommittedManualPdfs } from './manual-pdfs.mjs'

const errors = await checkCommittedManualPdfs()
if (errors.length > 0) {
  for (const error of errors) {
    console.error(`✗ ${error}`)
  }
  process.exit(1)
}

console.log('✓ Committed manual PDFs match the current markdown')
