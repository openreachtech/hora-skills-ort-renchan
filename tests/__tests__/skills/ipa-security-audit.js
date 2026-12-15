import {
  spawnSync,
} from 'node:child_process'
import {
  readFileSync,
} from 'node:fs'
import {
  join,
} from 'node:path'
import {
  fileURLToPath,
} from 'node:url'

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
const skillPath = join(repoRoot, 'kit/skills/hor-security-audit/SKILL.md')

const checkSlugs = [
  '24-csrf',
  '25-session-management',
  '26-path-traversal',
  '27-xss',
  '28-http-header-injection',
  '29-mail-header-injection',
  '30-clickjacking',
]

function loadExpectation ({
  slug,
}) {
  return JSON.parse(
    readFileSync(join(repoRoot, 'tests/fixtures/ipa-security-audit', slug, 'expected.json'), 'utf8')
  )
}

function extractCheckSection ({
  referenceContent,
  ruleHeading,
}) {
  const start = referenceContent.indexOf(ruleHeading)

  if (start === -1) {
    return ''
  }

  const nextHeadingOffset = referenceContent.indexOf('\n## ', start + ruleHeading.length)

  if (nextHeadingOffset === -1) {
    return referenceContent.slice(start)
  }

  return referenceContent.slice(start, nextHeadingOffset)
}

function extractGrepPatterns ({
  sectionText,
}) {
  const matches = sectionText.matchAll(/git grep -nE "((?:[^"\\]|\\.)*)"/gu)

  return Array.from(matches, match => match[1].replace(/\\"/gu, '"'))
}

describe('kit/skills/hor-security-audit/SKILL.md', () => {
  describe('checklist rows for checks 24 to 30', () => {
    const skillContent = readFileSync(skillPath, 'utf8')

    const cases = [
      {
        input: 24,
        expected: '| 24 | CSRF protection on state-changing operations | [auth-and-transport.md](./references/auth-and-transport.md) |',
      },
      {
        input: 25,
        expected: '| 25 | Session management (cookie flags, fixation, revocation, lifetime, entropy, no URL tokens) | [auth-and-transport.md](./references/auth-and-transport.md) |',
      },
      {
        input: 26,
        expected: '| 26 | Path traversal and unchecked file paths | [code-safety.md](./references/code-safety.md) |',
      },
      {
        input: 27,
        expected: '| 27 | Cross-site scripting (XSS) | [code-safety.md](./references/code-safety.md) |',
      },
      {
        input: 28,
        expected: '| 28 | HTTP header injection (CRLF) | [application-surface.md](./references/application-surface.md) |',
      },
      {
        input: 29,
        expected: '| 29 | Mail header injection | [application-surface.md](./references/application-surface.md) |',
      },
      {
        input: 30,
        expected: '| 30 | Clickjacking protection (`CSP frame-ancestors` / `X-Frame-Options`) | [application-surface.md](./references/application-surface.md) |',
      },
    ]

    test.each(cases)('check $input', ({ expected }) => {
      expect(skillContent)
        .toContain(expected)
    })
  })

  describe('optional session flag bullet removed after promotion', () => {
    test('should not leave Cookie / session flags as optional', () => {
      const skillContent = readFileSync(skillPath, 'utf8')

      expect(skillContent)
        .not.toContain('**Cookie / session flags**')
    })
  })

  describe('IPA 11-item guideline mapping table', () => {
    const skillContent = readFileSync(skillPath, 'utf8')

    const cases = [
      { input: 1, expected: '| 1 | SQL injection | 1 | | |' },
      { input: 2, expected: '| 2 | OS command injection | 1, 2 | | |' },
      { input: 3, expected: '| 3 | Unchecked path names / directory traversal | 26 | | |' },
      { input: 4, expected: '| 4 | Flawed session management | 23, 25 | | |' },
      { input: 5, expected: '| 5 | Cross-site scripting (XSS) | 27 | | |' },
      { input: 6, expected: '| 6 | Cross-site request forgery (CSRF) | 24 | | |' },
      { input: 7, expected: '| 7 | HTTP header injection | 28 | | |' },
      { input: 8, expected: '| 8 | Mail header injection | 29 | | |' },
      { input: 9, expected: '| 9 | Clickjacking | 30 | | |' },
      { input: 10, expected: '| 10 | Buffer overflow | N/A for pure JS/TS (note native addons or binary parsers) | | |' },
      { input: 11, expected: '| 11 | Missing access control / authorization | 6, 7 | | |' },
    ]

    test.each(cases)('IPA item $input', ({ expected }) => {
      expect(skillContent)
        .toContain(expected)
    })
  })
})

describe('tests/fixtures/ipa-security-audit/*/expected.json', () => {
  describe('rule and verdict conditions pinned to reference files', () => {
    const cases = checkSlugs.map(slug => ({ input: slug }))

    test.each(cases)('$input', ({ input }) => {
      const expectation = loadExpectation({ slug: input })
      const referenceContent = readFileSync(join(repoRoot, expectation.referenceFile), 'utf8')
      const sectionText = extractCheckSection({
        referenceContent,
        ruleHeading: expectation.rule,
      })

      expect(sectionText)
        .toContain(expectation.rule)
      expect(sectionText)
        .toContain(expectation.cases.vulnerable.condition)
      expect(sectionText)
        .toContain(expectation.cases.clean.condition)
      expect(sectionText)
        .toContain(expectation.cases.na.condition)
    })
  })

  describe('POSIX grep patterns compile and match fixture samples', () => {
    const cases = checkSlugs.map(slug => ({ input: slug }))

    test.each(cases)('$input', ({ input }) => {
      const expectation = loadExpectation({ slug: input })
      const referenceContent = readFileSync(join(repoRoot, expectation.referenceFile), 'utf8')
      const sectionText = extractCheckSection({
        referenceContent,
        ruleHeading: expectation.rule,
      })
      const patterns = extractGrepPatterns({ sectionText })

      expect(patterns.length)
        .toBeGreaterThan(0)

      const results = patterns.map(pattern => {
        const result = spawnSync('grep', ['-E', pattern], {
          input: `${expectation.sample}\n`,
          encoding: 'utf8',
        })

        expect(result.status)
          .not.toBe(2)

        return result.status === 0
      })

      expect(results)
        .toContain(true)
    })
  })
})
