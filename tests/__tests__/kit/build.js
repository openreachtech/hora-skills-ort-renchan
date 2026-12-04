import {
  execFileSync,
} from 'node:child_process'
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import {
  join,
} from 'node:path'
import {
  fileURLToPath,
} from 'node:url'

describe('.claude/skills/build/scripts/build.js', () => {
  describe('stack declaration output', () => {
    const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

    beforeAll(() => {
      rmSync(
        join(repoRoot, 'dist'),
        {
          recursive: true,
          force: true,
        }
      )
      mkdirSync(
        join(repoRoot, 'dist/stack'),
        {
          recursive: true,
        }
      )
      writeFileSync(
        join(repoRoot, 'dist/stack/removed-page.md'),
        '# A page kit/stack/ no longer holds\n'
      )
      execFileSync(
        'node',
        ['.claude/skills/build/scripts/build.js'],
        {
          cwd: repoRoot,
        }
      )
    })

    describe('when the build has run', () => {
      test('should copy kit/hora-package.json to dist/ byte for byte', () => {
        const actual = readFileSync(join(repoRoot, 'dist/hora-package.json'))
        const expected = readFileSync(join(repoRoot, 'kit/hora-package.json'))

        expect(actual)
          .toEqual(expected)
      })

      test('should hold exactly the stack pages kit/stack/ holds', () => {
        const actual = readdirSync(join(repoRoot, 'dist/stack'), { recursive: true })
          .toSorted()
        const expected = readdirSync(join(repoRoot, 'kit/stack'), { recursive: true })
          .toSorted()

        expect(actual)
          .toEqual(expected)
      })

      const cases = [
        { relativePath: 'stack/origins/renchan.md' },
        { relativePath: 'stack/origins/renchan.ja.md' },
        { relativePath: 'stack/middleware.md' },
        { relativePath: 'stack/middleware.ja.md' },
        { relativePath: 'stack/artifacts.md' },
        { relativePath: 'stack/artifacts.ja.md' },
      ]

      test.each(cases)('should copy kit/$relativePath byte for byte', ({ relativePath }) => {
        const actual = readFileSync(join(repoRoot, 'dist', relativePath))
        const expected = readFileSync(join(repoRoot, 'kit', relativePath))

        expect(actual)
          .toEqual(expected)
      })
    })
  })
})
