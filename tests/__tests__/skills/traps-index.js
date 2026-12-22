import {
  existsSync,
  readFileSync,
} from 'node:fs'
import {
  join,
} from 'node:path'
import {
  fileURLToPath,
} from 'node:url'

/*
 * A row names its owner in prose, because a link from one skill into another is
 * refused. The link check therefore never reads one, and a reference file renamed
 * without its rows would leave the index pointing at nothing.
 */
describe('kit/skills/hor-traps/SKILL.md', () => {
  const skillsPath = fileURLToPath(new URL('../../../kit/skills/', import.meta.url))
  const rows = readFileSync(join(skillsPath, 'hor-traps/SKILL.md'), 'utf8')
    .split('\n')
    .filter(it => it.startsWith('| '))
    .slice(2)

  test('should hold rows', () => {
    expect(rows.length)
      .toBeGreaterThan(0)
  })

  describe('should name a reference file the owning skill carries', () => {
    test.each(rows)('%s', row => {
      const [, skillName, fileName] = row.match(/\| `\/([\w-]+)` \| `([\w.-]+\.md)` \|$/u)

      expect(existsSync(join(skillsPath, skillName, 'references', fileName)))
        .toBe(true)
    })
  })
})
