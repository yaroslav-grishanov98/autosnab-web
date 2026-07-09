import fs from 'node:fs'
import path from 'node:path'

const rootDir = process.cwd()
const logPath = path.resolve(rootDir, process.argv[2] ?? 'logs/search-events.jsonl')
const feedbackActions = new Set(['bad_result', 'expected_product_missing'])

function readEvents() {
  if (!fs.existsSync(logPath)) {
    return []
  }

  return fs
    .readFileSync(logPath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line)
      } catch (error) {
        return {
          timestamp: null,
          metadata: { action: 'invalid_jsonl' },
          error: `line ${index + 1}: ${error.message}`,
        }
      }
    })
}

const events = readEvents()
const feedbackEvents = events.filter((event) => feedbackActions.has(event.metadata?.action))

if (!feedbackEvents.length) {
  console.log(`No search feedback events found in ${path.relative(rootDir, logPath)}.`)
  process.exit(0)
}

console.log(`Search feedback from ${path.relative(rootDir, logPath)}\n`)

for (const [index, event] of feedbackEvents.entries()) {
  const action = event.metadata?.action
  const feedback = event.metadata?.feedback ?? {}
  const selectedProduct = event.metadata?.selectedProduct
  const topResults = Array.isArray(event.topResults) ? event.topResults.slice(0, 5) : []

  console.log(`${index + 1}. ${action} | ${event.timestamp}`)
  console.log(`   query: ${event.query}`)

  if (feedback.expectedProduct) {
    console.log(`   expected: ${feedback.expectedProduct}`)
  }

  if (feedback.comment) {
    console.log(`   comment: ${feedback.comment}`)
  }

  if (selectedProduct?.name) {
    const rank = selectedProduct.rank ? `#${selectedProduct.rank}` : 'unranked'
    console.log(`   selected: ${rank} ${selectedProduct.name}`)
  }

  if (topResults.length) {
    console.log('   top:')
    for (const item of topResults) {
      console.log(`     - ${item.name}${item.category ? ` [${item.category}]` : ''}`)
    }
  }

  console.log('')
}
