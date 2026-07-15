import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import vm from 'node:vm'
import ts from 'typescript'

const rootDir = process.cwd()
const moduleCache = new Map()
const nodeRequire = createRequire(import.meta.url)

function loadTs(relativePath) {
  const absolutePath = path.resolve(rootDir, relativePath)

  if (moduleCache.has(absolutePath)) {
    return moduleCache.get(absolutePath).exports
  }

  const source = fs.readFileSync(absolutePath, 'utf8')
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText
  const cjsModule = { exports: {} }
  moduleCache.set(absolutePath, cjsModule)

  const localRequire = (request) => {
    if (request.startsWith('.')) {
      const resolved = path.resolve(path.dirname(absolutePath), `${request}.ts`)
      return loadTs(path.relative(rootDir, resolved))
    }

    return nodeRequire(request)
  }

  vm.runInNewContext(
    js,
    {
      exports: cjsModule.exports,
      module: cjsModule,
      require: localRequire,
      console,
    },
    { filename: absolutePath }
  )

  return cjsModule.exports
}

const { MOCK_CATALOG } = loadTs('src/lib/mock-data.ts')
const { searchProducts } = loadTs('src/lib/semantic-search.ts')

const cases = [
  {
    query: 'камчатский краб',
    mustIncludeCategory: 'рыба и морепродукты',
  },
  {
    query: 'чай клубника',
    mustIncludeCategory: 'чай',
    mustNotIncludeCategory: 'фрукты и ягоды',
  },
  {
    query: 'томат',
    mustIncludeCategory: 'овощи и грибы',
    mustNotIncludeCategory: 'вода,соки,напитки',
  },
  {
    query: 'сыр яблочный',
    mustIncludeCategory: 'сыр,масло,яйца',
    mustNotIncludeCategory: 'фрукты и ягоды',
  },
  {
    query: 'соус',
    mustIncludeCategory: 'соусы и приправы',
  },
  {
    query: 'что есть из сладкого',
    mustIncludeCategory: 'кондитерские изделия',
    mustNotIncludeCategory: 'сыр,масло,яйца',
  },
  {
    query: 'курица',
    mustIncludeCategory: 'мясо и птица',
    mustNotIncludeCategory: 'бакалея',
  },
  {
    query: 'клубника',
    mustIncludeCategory: 'фрукты и ягоды',
    mustNotIncludeCategory: 'бакалея',
  },
  {
    query: 'вишня',
    mustIncludeCategory: 'фрукты и ягоды',
    mustNotIncludeCategory: 'бакалея',
  },
  {
    query: 'кулбника',
    mustIncludeCategory: 'фрукты и ягоды',
    mustNotIncludeCategory: 'бакалея',
  },
  {
    query: 'помидоы',
    mustIncludeCategory: 'овощи и грибы',
    mustNotIncludeCategory: 'вода,соки,напитки',
  },
  {
    query: 'курциа',
    mustIncludeCategory: 'мясо и птица',
    mustNotIncludeCategory: 'соусы и приправы',
  },
  {
    query: 'хозтовары',
    maxResults: 0,
  },
  {
    query: 'салфетки',
    maxResults: 0,
  },
  {
    query: 'ром',
    maxResults: 0,
  },
]

let failures = 0

for (const testCase of cases) {
  const results = searchProducts(MOCK_CATALOG, testCase.query, 'Все', 'Все').slice(0, 10)
  const categories = new Set(results.map(({ product }) => product.category))
  const topCategory = results[0]?.product.category
  const errors = []

  if (testCase.mustIncludeCategory && !categories.has(testCase.mustIncludeCategory)) {
    errors.push(`missing category "${testCase.mustIncludeCategory}" in top 10`)
  }

  if (testCase.mustNotIncludeCategory && categories.has(testCase.mustNotIncludeCategory)) {
    errors.push(`unexpected category "${testCase.mustNotIncludeCategory}" in top 10`)
  }

  if (testCase.mustIncludeCategory && topCategory !== testCase.mustIncludeCategory) {
    errors.push(`top category is "${topCategory}", expected "${testCase.mustIncludeCategory}"`)
  }

  if (typeof testCase.maxResults === 'number' && results.length > testCase.maxResults) {
    errors.push(`got ${results.length} results, expected at most ${testCase.maxResults}`)
  }

  if (errors.length > 0) {
    failures += 1
    console.error(`FAIL ${testCase.query}: ${errors.join('; ')}`)
    console.error(results.slice(0, 5).map(({ product }) => `  ${product.category}: ${product.name}`).join('\n'))
  } else {
    console.log(`PASS ${testCase.query}`)
  }
}

if (failures > 0) {
  process.exitCode = 1
}
