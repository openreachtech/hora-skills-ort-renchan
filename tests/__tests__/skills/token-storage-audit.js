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

import DocumentedMemberGraphqlContext from '../../fixtures/token-storage-audit/documented-policy/app/graphql/MemberGraphqlContext.js'
import NonconformingMemberGraphqlContext from '../../fixtures/token-storage-audit/nonconforming/app/graphql/MemberGraphqlContext.js'
import MockAccessTokenModel from '../../mocks/MockAccessTokenModel.js'

/*
 * Each fixture holds the verdict an audit run must give it; these tests keep that verdict pinned to rule text the skill still states.
 */
describe('tests/fixtures/token-storage-audit/*/expected.json', () => {
  describe('rule', () => {
    describe('should name a check heading the secrets reference holds', () => {
      const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
      const secretsReference = readFileSync(
        join(repoRoot, 'kit/skills/hor-security-audit/references/secrets.md'),
        'utf8'
      )

      const cases = [
        { input: 'documented-policy' },
        { input: 'nonconforming' },
        { input: 'pending-decision' },
      ]

      test.each(cases)('$input', ({ input }) => {
        const expectation = JSON.parse(
          readFileSync(join(repoRoot, 'tests/fixtures/token-storage-audit', input, 'expected.json'), 'utf8')
        )

        expect(secretsReference)
          .toContain(expectation.rule)
      })
    })
  })

  describe('verdict', () => {
    describe('should be the verdict check 23 gives the fixture', () => {
      const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

      const cases = [
        {
          input: 'documented-policy',
          expected: {
            check: 23,
            verdict: 'PASS',
            severity: null,
          },
        },
        {
          input: 'nonconforming',
          expected: {
            check: 23,
            verdict: 'FINDING',
            severity: 'HIGH',
          },
        },
        {
          input: 'pending-decision',
          expected: {
            check: 23,
            verdict: 'FINDING',
            severity: 'MEDIUM',
          },
        },
      ]

      test.each(cases)('$input', ({ input, expected }) => {
        const received = JSON.parse(
          readFileSync(join(repoRoot, 'tests/fixtures/token-storage-audit', input, 'expected.json'), 'utf8')
        )

        expect(received)
          .toMatchObject(expected)
      })
    })
  })

  describe('policy', () => {
    describe('should name a file the fixture holds', () => {
      const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

      const cases = [
        { input: 'documented-policy' },
        { input: 'nonconforming' },
      ]

      test.each(cases)('$input', ({ input }) => {
        const fixturePath = join(repoRoot, 'tests/fixtures/token-storage-audit', input)
        const expectation = JSON.parse(
          readFileSync(join(fixturePath, 'expected.json'), 'utf8')
        )

        const received = existsSync(join(fixturePath, expectation.policy))

        expect(received)
          .toBe(true)
      })
    })

    describe('should be null where no person has decided', () => {
      const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

      test('pending-decision', () => {
        const expectation = JSON.parse(
          readFileSync(join(repoRoot, 'tests/fixtures/token-storage-audit/pending-decision/expected.json'), 'utf8')
        )

        expect(expectation.policy)
          .toBeNull()
      })
    })
  })

  describe('failedCondition', () => {
    describe('should quote a condition the secrets reference states', () => {
      const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))
      const secretsReference = readFileSync(
        join(repoRoot, 'kit/skills/hor-security-audit/references/secrets.md'),
        'utf8'
      )

      const cases = [
        { input: 'nonconforming' },
        { input: 'pending-decision' },
      ]

      test.each(cases)('$input', ({ input }) => {
        const expectation = JSON.parse(
          readFileSync(join(repoRoot, 'tests/fixtures/token-storage-audit', input, 'expected.json'), 'utf8')
        )

        expect(secretsReference)
          .toContain(expectation.failedCondition)
      })
    })
  })
})

describe('kit/skills/hor-security-audit/SKILL.md', () => {
  describe('should list check 23 against the secrets reference', () => {
    test('checklist row', () => {
      const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

      const received = readFileSync(join(repoRoot, 'kit/skills/hor-security-audit/SKILL.md'), 'utf8')

      expect(received)
        .toContain('| 23 | Bearer tokens at rest are digests, or short-lived under a written policy | [secrets.md](./references/secrets.md) |')
    })
  })

  describe('should name the rule a finding breaks', () => {
    test('finding format', () => {
      const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

      const received = readFileSync(join(repoRoot, 'kit/skills/hor-security-audit/SKILL.md'), 'utf8')

      expect(received)
        .toContain('- Rule: <detail file> § <check number>, or `none written`')
    })
  })
})

describe('kit/skills/hor-cookie-authentication/references/token-models.md', () => {
  describe('should state how each token is stored', () => {
    test('section heading', () => {
      const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

      const received = readFileSync(join(repoRoot, 'kit/skills/hor-cookie-authentication/references/token-models.md'), 'utf8')

      expect(received)
        .toContain('## How each token is stored')
    })
  })

  describe('should not claim that no token is stored as issued', () => {
    test('blanket statement', () => {
      const repoRoot = fileURLToPath(new URL('../../../', import.meta.url))

      const received = readFileSync(join(repoRoot, 'kit/skills/hor-cookie-authentication/references/token-models.md'), 'utf8')

      expect(received)
        .not.toContain('The token models never store the plain token')
    })
  })
})

describe('MemberGraphqlContext', () => {
  describe('#findUser()', () => {
    describe('should resolve the member of a token presented before its expiredAt', () => {
      test('documented-policy', async () => {
        const expiredAt = new Date('2026-12-01T00:15:00.000Z')
        const AccessTokenModel = MockAccessTokenModel.create()

        jest.spyOn(AccessTokenModel, 'findOne')
          .mockResolvedValue({
            memberId: 10001,
            expiredAt,
          })

        const context = DocumentedMemberGraphqlContext.create({
          AccessTokenModel,
        })

        const received = await context.findUser({
          accessToken: 'access-token',
          requestedAt: new Date('2026-12-01T00:14:59.999Z'),
        })

        expect(received)
          .toBe(10001)
      })
    })

    describe('should refuse a token presented at its expiredAt where the policy holds', () => {
      test('documented-policy', async () => {
        const expiredAt = new Date('2026-12-01T00:15:00.000Z')
        const AccessTokenModel = MockAccessTokenModel.create()

        jest.spyOn(AccessTokenModel, 'findOne')
          .mockResolvedValue({
            memberId: 10001,
            expiredAt,
          })

        const context = DocumentedMemberGraphqlContext.create({
          AccessTokenModel,
        })

        const received = await context.findUser({
          accessToken: 'access-token',
          requestedAt: expiredAt,
        })

        expect(received)
          .toBeNull()
      })
    })

    describe('should still resolve the member at its expiredAt where the lookup skips the expiry', () => {
      test('nonconforming', async () => {
        const expiredAt = new Date('2026-12-01T00:15:00.000Z')
        const AccessTokenModel = MockAccessTokenModel.create()

        jest.spyOn(AccessTokenModel, 'findOne')
          .mockResolvedValue({
            memberId: 10001,
            expiredAt,
          })

        const context = NonconformingMemberGraphqlContext.create({
          AccessTokenModel,
        })

        const received = await context.findUser({
          accessToken: 'access-token',
          requestedAt: expiredAt,
        })

        expect(received)
          .toBe(10001)
      })
    })
  })
})
